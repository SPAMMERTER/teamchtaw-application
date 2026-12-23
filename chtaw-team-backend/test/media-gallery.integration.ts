import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { ThrottlerStorage, ThrottlerStorageService } from "@nestjs/throttler";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import * as argon2 from "argon2";
import { io } from "socket.io-client";
import { PrismaService } from "../src/prisma/prisma.module";
import { configureApp } from "../src/bootstrap";
import { PostgresMediaStorage } from "../src/uploads/storage.module";
import { ThumbnailsService } from "../src/uploads/thumbnails.module";

describe("Independent media gallery, authorization and PostgreSQL plans", () => {
  let app: INestApplication, db: PrismaService;
  let limiter = new ThrottlerStorageService();
  const password = "Gallery-Disposable-Fixture-2026!";
  const users: Record<string, { id: string; token: string }> = {};
  const groups = new Map<number, string>();
  const api = () => request(app.getHttpServer());
  const auth = (role = "USER") => ({ Authorization: `Bearer ${users[role]!.token}` });
  const measurements: unknown[] = [];
  beforeAll(async () => {
    if (process.env.CHTAW_ISOLATED_TESTS !== "1") throw Error("Owned test database required");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage)
      .useValue({ increment: (...args: Parameters<ThrottlerStorageService["increment"]>) => limiter.increment(...args) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false })); await app.init(); db = app.get(PrismaService);
    const hash = await argon2.hash(password);
    for (const role of ["ADMIN", "USER", "COLLABORATOR", "OUTSIDER", "PENDING"] as const) {
      const user = await db.user.create({ data: { email: `gallery-${role.toLowerCase()}-${randomUUID()}@test.invalid`, firstName: role, lastName: "Fixture", passwordHash: hash,
        role: role === "OUTSIDER" || role === "PENDING" ? "USER" : role, status: role === "PENDING" ? "PENDING" : "APPROVED",
        ...(role === "COLLABORATOR" ? { activatedAt: new Date() } : {}) } });
      const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
      users[role] = { id: user.id, token: login.body.accessToken as string };
    }
    for (const total of [0, 1, 2, 3, 4, 100, 1000, 10000]) {
      const group = await db.group.create({ data: { name: `Gallery ${total}`, members: { create: ["ADMIN", "USER", "COLLABORATOR"].map(role => ({ userId: users[role]!.id })) } } });
      groups.set(total, group.id);
      for (let offset = 0; offset < total; offset += 500) {
        const media = Array.from({ length: Math.min(500, total - offset) }, (_, index) => ({ id: randomUUID(), groupId: group.id, uploaderId: users.ADMIN!.id,
          storageKey: randomUUID() + ".webp", mimeType: "image/webp", size: 50000, width: 1280, height: 720,
          createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, Math.floor((offset + index) / 5))) }));
        await db.media.createMany({ data: media });
        await db.message.createMany({ data: media.map(item => ({ id: randomUUID(), groupId: group.id, authorId: users.ADMIN!.id, kind: "photo" as const, mediaId: item.id, createdAt: item.createdAt })) });
      }
    }
  }, 90000);
  beforeEach(() => { limiter.onApplicationShutdown(); limiter = new ThrottlerStorageService(); });
  afterAll(async () => {
    await mkdir(path.resolve("../review/media-gallery"), { recursive: true });
    await writeFile(path.resolve("../review/media-gallery/postgres-measurements.json"), JSON.stringify(measurements, null, 2));
    limiter.onApplicationShutdown(); await app?.close();
  });
  it.each([0, 1, 2, 3, 4, 100, 1000, 10000])("returns exact count and at most three metadata records for %i photos", async total => {
    const start = performance.now();
    const response = await api().get(`/api/v1/groups/${groups.get(total)}/media/summary`).set(auth()).expect(200);
    measurements.push({ kind: "summary", total, milliseconds: performance.now() - start, jsonBytes: Buffer.byteLength(JSON.stringify(response.body)) });
    expect(response.body.total).toBe(total); expect(response.body.items).toHaveLength(Math.min(3, total));
    expect(response.headers["cache-control"]).toBe("private, no-store");
    if (total) { expect(response.body.items[0]).toHaveProperty("thumbnailUrl"); expect(response.body.items[0]).not.toHaveProperty("storageKey"); }
  });
  it("uses stable cursor boundaries despite ties, insertion and deletion of the anchor", async () => {
    const group = groups.get(10000)!;
    const first = (await api().get(`/api/v1/groups/${group}/media`).set(auth()).expect(200)).body;
    expect(first.items).toHaveLength(24); expect(first.hasMore).toBe(true);
    const boundary = first.items.at(-1)!;
    await api().delete(`/api/v1/groups/${group}/messages/${boundary.id}`).set(auth("ADMIN")).expect(200);
    const second = (await api().get(`/api/v1/groups/${group}/media?cursor=${encodeURIComponent(first.nextCursor)}`).set(auth()).expect(200)).body;
    expect(second.items).toHaveLength(24);
    expect(new Set([...first.items, ...second.items].map((item: { id: string }) => item.id)).size).toBe(48);
    for (const item of second.items) expect(item.createdAt < boundary.createdAt || item.createdAt === boundary.createdAt && item.id < boundary.id).toBe(true);
    await api().get(`/api/v1/groups/${groups.get(4)}/media?cursor=${encodeURIComponent(first.nextCursor)}`).set(auth()).expect(400);
    await api().get(`/api/v1/groups/${group}/media?limit=49`).set(auth()).expect(400);
    await api().get(`/api/v1/groups/${group}/media?cursor=not-json`).set(auth()).expect(400);
  });
  it("uses the gallery index and records a deep-page query plan, not OFFSET", async () => {
    const group = groups.get(10000)!;
    await db.$executeRawUnsafe('ANALYZE "Message"'); await db.$executeRawUnsafe('ANALYZE "Media"');
    const anchor = await db.message.findFirstOrThrow({ where: { groupId: group, kind: "photo" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip: 100 });
    const plan = await db.$queryRawUnsafe<unknown[]>('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT m.id FROM "Message" m JOIN "Media" media ON media.id=m."mediaId" AND media."groupId"=m."groupId" WHERE m."groupId"=$1::uuid AND m.kind=\'photo\' AND (m."createdAt",m.id)<($2::timestamp,$3::uuid) ORDER BY m."createdAt" DESC,m.id DESC LIMIT 25', group, anchor.createdAt, anchor.id);
    measurements.push({ kind: "deep-page-plan", plan });
    expect(JSON.stringify(plan)).toContain("Index");
    const cursor = Buffer.from(JSON.stringify([group, anchor.createdAt.toISOString(), anchor.id])).toString("base64url");
    for (let i = 0; i < 10; i++) {
      const start = performance.now(); const response = await api().get(`/api/v1/groups/${group}/media?cursor=${cursor}`).set(auth()).expect(200);
      measurements.push({ kind: "deep-page-http", milliseconds: performance.now() - start, jsonBytes: Buffer.byteLength(JSON.stringify(response.body)) });
    }
  });
  it("authorizes metadata, counts, thumbnails and originals; revocation applies immediately", async () => {
    const group = groups.get(0)!;
    const bytes = await sharp({ create: { width: 1280, height: 720, channels: 3, background: "#7139ca" } }).png().toBuffer();
    const upload = await api().post(`/api/v1/groups/${group}/photos`).set(auth("ADMIN")).attach("file", bytes, "fixture.png").expect(201);
    const mediaId = upload.body.photoUrl.split("/").at(-1);
    const paths = [`/groups/${group}/media`, `/groups/${group}/media/summary`, `/uploads/${mediaId}`, `/uploads/${mediaId}/thumbnail`];
    for (const endpoint of paths) {
      await api().get("/api/v1" + endpoint).expect(401);
      await api().get("/api/v1" + endpoint).set(auth("OUTSIDER")).expect(403);
      await api().get("/api/v1" + endpoint).set(auth("PENDING")).expect(403);
    }
    const original = await api().get(`/api/v1/uploads/${mediaId}`).set(auth()).expect(200);
    const thumb = await api().get(`/api/v1/uploads/${mediaId}/thumbnail`).set(auth()).expect(200);
    expect((await sharp(thumb.body as Buffer).metadata()).width).toBe(384);
    expect((await sharp(original.body as Buffer).metadata()).width).toBe(1280);
    expect(thumb.headers["cache-control"]).toBe("private, no-store");
    await api().delete(`/api/v1/groups/${group}/members/${users.USER!.id}`).set(auth("ADMIN")).expect(200);
    for (const endpoint of paths) await api().get("/api/v1" + endpoint).set(auth()).expect(403);
    await api().delete(`/api/v1/groups/${group}/messages/${upload.body.id}`).set(auth("ADMIN")).expect(200);
    await api().get(`/api/v1/uploads/${mediaId}`).set(auth("ADMIN")).expect(404);
    await api().get(`/api/v1/uploads/${mediaId}/thumbnail`).set(auth("ADMIN")).expect(404);
    const summary = await api().get(`/api/v1/groups/${group}/media/summary`).set(auth("ADMIN")).expect(200);
    expect(summary.body.total).toBe(0);
  });
  it("persists legacy derivatives in PostgreSQL with the expanded key length", async () => {
    const storage = new PostgresMediaStorage(db);
    const key = randomUUID() + ".webp";
    const source = await sharp({ create: { width: 900, height: 600, channels: 3, background: "purple" } }).webp().toBuffer();
    await storage.put(key, source);
    const bytes = await new ThumbnailsService(storage).get(key);
    expect((await sharp(bytes).metadata()).width).toBe(384);
    const stored = await db.storedMedia.findUniqueOrThrow({ where: { key: key.replace(".webp", ".thumb.webp") } });
    expect(Buffer.from(stored.content)).toEqual(bytes);
    expect(Buffer.from((await db.storedMedia.findUniqueOrThrow({ where: { key } })).content)).toEqual(source);
  });
  it("publishes creation/deletion through the existing authenticated Socket.IO connection", async () => {
    await app.listen(0, "127.0.0.1");
    const address = app.getHttpServer().address() as { port: number };
    const socket = io(`http://127.0.0.1:${address.port}/community`, { auth: { token: users.ADMIN!.token }, transports: ["websocket"], reconnection: false, forceNew: true });
    const event = (name: string) => new Promise<Record<string, string>>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Local socket event timed out")), 5000);
      socket.once(name, payload => { clearTimeout(timer); resolve(payload as Record<string, string>); });
    });
    try {
      await event("session:ready");
      const groupId = groups.get(4)!;
      const joined = await new Promise<{ ok: boolean }>(resolve => socket.emit("group:join", { groupId }, resolve)); expect(joined.ok).toBe(true);
      const created = event("message:created");
      const bytes = await sharp({ create: { width: 500, height: 400, channels: 3, background: "purple" } }).png().toBuffer();
      const upload = await api().post(`/api/v1/groups/${groupId}/photos`).set(auth("ADMIN")).attach("file", bytes, "socket.png").expect(201);
      expect((await created).id).toBe(upload.body.id);
      const removed = event("message:deleted");
      await api().delete(`/api/v1/groups/${groupId}/messages/${upload.body.id}`).set(auth("ADMIN")).expect(200);
      expect((await removed).messageId).toBe(upload.body.id);
    } finally { socket.close(); }
  });
  it("rejects an otherwise valid access token once its real login session is revoked", async () => {
    const groupId = groups.get(100)!;
    const media = await db.media.findFirstOrThrow({ where: { groupId } });
    await db.refreshSession.updateMany({ where: { userId: users.COLLABORATOR!.id }, data: { revokedAt: new Date() } });
    for (const endpoint of [`groups/${groupId}/media`, `groups/${groupId}/media/summary`, `uploads/${media.id}`, `uploads/${media.id}/thumbnail`])
      await api().get("/api/v1/" + endpoint).set(auth("COLLABORATOR")).expect(401);
  });
});
