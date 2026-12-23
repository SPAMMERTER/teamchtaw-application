import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { ThrottlerStorage } from "@nestjs/throttler";
import { randomUUID } from "node:crypto";
import { hash } from "argon2";
import request from "supertest";
import { PrismaService } from "../src/prisma/prisma.module";
import { configureApp } from "../src/bootstrap";

describe("Message history: latest-first bounded pagination", () => {
  let app: INestApplication, db: PrismaService, groupId: string;
  const identities: { id: string; token: string; role: string }[] = [];
  let expected: string[];
  const api = () => request(app.getHttpServer());
  beforeAll(async () => {
    if (!/^chtaw_test_[a-f0-9]{12}$/.test(process.env.ISOLATED_TEST_DATABASE ?? "")) throw Error("Use isolated tests.");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage).useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false })); await app.listen(0, "127.0.0.1"); db = app.get(PrismaService);
    const password = "Disposable-Messages-2026!", passwordHash = await hash(password);
    for (const role of ["ADMIN", "COLLABORATOR", "USER"] as const) {
      const user = await db.user.create({ data: { email: `${randomUUID()}@messages.invalid`, passwordHash, firstName: "Message", lastName: "Fixture", role, status: "APPROVED", emailVerified: true, ...(role === "COLLABORATOR" ? { activatedAt: new Date() } : {}) } });
      const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
      identities.push({ id: user.id, token: login.body.accessToken, role });
    }
    groupId = (await db.group.create({ data: { name: "Owned message history", members: { create: identities.map(user => ({ userId: user.id })) } } })).id;
    const rows = Array.from({ length: 1000 }, (_, i) => ({ id: randomUUID(), groupId, authorId: identities[0]!.id, text: `Historical https://example.com/?a=${i}&b=team`, createdAt: new Date(Date.UTC(2020, 0, 1, 0, Math.floor(i / 2))) }));
    await db.message.createMany({ data: rows });
    expected = rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id)).map(row => row.id);
  });
  afterAll(async () => { if (db && groupId) await db.notificationEvent.deleteMany({ where: { message: { groupId } } }); await app?.close(); });
  it.each([0, 1, 2])("returns only the latest 30 messages to authorized identity %i", async index => {
    const page = (await api().get(`/api/v1/groups/${groupId}/messages?limit=30`).auth(identities[index]!.token, { type: "bearer" }).expect(200)).body;
    expect(page.items.map((row: { id: string }) => row.id)).toEqual(expected.slice(0, 30));
    expect(page.items[0].text).toContain("https://example.com/"); expect(page.nextCursor).toBe(expected[29]);
  });
  it("walks all 1000 messages without duplicates and preserves ties in chronological order", async () => {
    const seen: string[] = []; let cursor: string | null = null;
    do {
      const response: request.Response = await api().get(`/api/v1/groups/${groupId}/messages`).query({ limit: 30, ...(cursor ? { cursor } : {}) }).auth(identities[2]!.token, { type: "bearer" }).expect(200);
      expect(response.body.items.length).toBeLessThanOrEqual(30);
      seen.push(...response.body.items.map((row: { id: string }) => row.id)); cursor = response.body.nextCursor;
    } while (cursor);
    expect(seen).toEqual(expected); expect(new Set(seen).size).toBe(1000);
  });
});
