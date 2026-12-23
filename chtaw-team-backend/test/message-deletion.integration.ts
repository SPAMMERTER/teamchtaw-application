import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { ThrottlerStorage } from "@nestjs/throttler";
import { randomUUID } from "node:crypto";
import { hash } from "argon2";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import { PrismaService } from "../src/prisma/prisma.module";
import { configureApp } from "../src/bootstrap";
import { MediaCleanupService } from "../src/uploads/thumbnails.module";

describe("Message deletion: real authenticated HTTP, ownership and Socket.IO", () => {
  let app: INestApplication, db: PrismaService, origin: string;
  const users: Record<string, { id: string; token: string }> = {};
  const api = () => request(app.getHttpServer());
  const auth = (role: string) => ({ Authorization: `Bearer ${users[role]!.token}` });
  beforeAll(async () => {
    if (process.env.CHTAW_ISOLATED_TESTS !== "1") throw Error("Owned test database required");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false }));
    await app.listen(0, "127.0.0.1"); db = app.get(PrismaService);
    origin = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const password = "Disposable-Deletion-2026!", passwordHash = await hash(password);
    for (const role of ["ADMIN", "USER", "COLLABORATOR", "OUTSIDER", "REVOKED"] as const) {
      const user = await db.user.create({ data: {
        email: `${randomUUID()}@deletion.invalid`, firstName: "Deletion", lastName: role,
        role: role === "OUTSIDER" || role === "REVOKED" ? "USER" : role,
        passwordHash, status: "APPROVED", emailVerified: true, activatedAt: new Date(),
      } });
      const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
      users[role] = { id: user.id, token: login.body.accessToken };
    }
  });
  afterAll(async () => { await app?.close(); });
  const group = async (privateChat = false) => db.group.create({ data: {
    name: privateChat ? "Private conversation" : "Team conversation",
    members: { create: (privateChat ? ["USER", "COLLABORATOR"] : ["USER", "COLLABORATOR", "ADMIN"]).map(role => ({ userId: users[role]!.id })) },
  } });
  function event(socket: Socket, name: string) {
    return new Promise<{ messageId: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Owned socket event timed out")), 5000);
      socket.once(name, payload => { clearTimeout(timer); resolve(payload); });
    });
  }
  for (const privateChat of [false, true]) for (const role of ["USER", "COLLABORATOR"]) {
    it(`${role} deletes only their own message in ${privateChat ? "private" : "group"} chat and notifies both participants`, async () => {
      const conversation = await group(privateChat), other = role === "USER" ? "COLLABORATOR" : "USER";
      const path = `/api/v1/groups/${conversation.id}/messages`;
      const older = (await api().post(path).set(auth(other)).send({ text: "Earlier message remains" }).expect(201)).body;
      const own = (await api().post(path).set(auth(role)).send({ text: "Own latest message" }).expect(201)).body;
      await api().delete(`${path}/${older.id}`).set(auth(role)).expect(403);
      await api().delete(`${path}/${own.id}`).set(auth(other)).expect(403);
      await api().delete(`${path}/${own.id}`).expect(401);
      await api().delete(`${path}/${own.id}`).set(auth("OUTSIDER")).expect(403);
      expect(await db.message.count({ where: { id: own.id } })).toBe(1);
      const sockets = [role, other].map(name => io(`${origin}/community`, {
        auth: { token: users[name]!.token }, transports: ["websocket"], reconnection: false, forceNew: true, autoConnect: false,
      }));
      try {
        for (const socket of sockets) {
          const ready = event(socket, "session:ready"); socket.connect(); await ready;
          const joined = await socket.timeout(5000).emitWithAck("group:join", { groupId: conversation.id });
          expect(joined.ok).toBe(true);
        }
        const removed = sockets.map(socket => event(socket, "message:deleted"));
        await api().delete(`${path}/${own.id}`).set(auth(role)).expect(200);
        expect((await Promise.all(removed)).map(payload => payload.messageId)).toEqual([own.id, own.id]);
        expect(await db.message.count({ where: { id: own.id } })).toBe(0);
        const history = await api().get(path).set(auth(other)).expect(200);
        expect(history.body.items[0].id).toBe(older.id);
      } finally { sockets.forEach(socket => socket.close()); }
    });
  }
  it("preserves admin moderation without group membership", async () => {
    const conversation = await group(true);
    for (const role of ["ADMIN", "USER", "COLLABORATOR"]) {
      const own = await db.message.create({ data: { groupId: conversation.id, authorId: users[role]!.id, text: "Moderated" } });
      await api().delete(`/api/v1/groups/${conversation.id}/messages/${own.id}`).set(auth("ADMIN")).expect(200);
    }
  });
  it("denies the original author after membership is removed and prevents group ID substitution", async () => {
    const conversation = await group(), wrong = await group();
    for (const role of ["USER", "COLLABORATOR"]) {
      const own = await db.message.create({ data: { groupId: conversation.id, authorId: users[role]!.id, text: "Access boundary" } });
      await api().delete(`/api/v1/groups/${wrong.id}/messages/${own.id}`).set(auth(role)).expect(404);
      await db.groupMember.delete({ where: { groupId_userId: { groupId: conversation.id, userId: users[role]!.id } } });
      await api().delete(`/api/v1/groups/${conversation.id}/messages/${own.id}`).set(auth(role)).expect(403);
      expect(await db.message.count({ where: { id: own.id } })).toBe(1);
    }
  });
  it("rejects a revoked login session on a direct DELETE request", async () => {
    const conversation = await group();
    await db.groupMember.create({ data: { groupId: conversation.id, userId: users.REVOKED!.id } });
    const own = await db.message.create({ data: { groupId: conversation.id, authorId: users.REVOKED!.id, text: "Revoked session boundary" } });
    await db.refreshSession.updateMany({ where: { userId: users.REVOKED!.id }, data: { revokedAt: new Date() } });
    await api().delete(`/api/v1/groups/${conversation.id}/messages/${own.id}`).set(auth("REVOKED")).expect(401);
    expect(await db.message.count({ where: { id: own.id } })).toBe(1);
  });
  it.each([false, true])("retires own media only if unused elsewhere, retained=%s", async retained => {
    const conversation = await group(), key = randomUUID() + ".webp";
    const media = await db.media.create({ data: {
      groupId: conversation.id, uploaderId: users.USER!.id, storageKey: key,
      mimeType: "image/webp", size: 1, width: 1, height: 1,
    } });
    const own = await db.message.create({ data: { groupId: conversation.id, authorId: users.USER!.id, kind: "photo", mediaId: media.id } });
    if (retained) await db.group.update({ where: { id: conversation.id }, data: { imageMediaId: media.id } });
    await api().delete(`/api/v1/groups/${conversation.id}/messages/${own.id}`).set(auth("USER")).expect(200);
    // The existing cleanup runs asynchronously; await the same idempotent routine.
    await app.get(MediaCleanupService).removeUnreferenced(media.id, conversation.id);
    expect(await db.media.count({ where: { id: media.id } })).toBe(retained ? 1 : 0);
  });
});
