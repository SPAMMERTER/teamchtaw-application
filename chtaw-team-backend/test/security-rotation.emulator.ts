import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { INestApplication } from "@nestjs/common";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { PrismaService } from "../src/prisma/prisma.module";
import { configureApp } from "../src/bootstrap";
import { validateEnvironment } from "../src/config/environment";

describe("Rotation rehearsal with official logins and Firebase Emulator only", () => {
  let app: INestApplication, db: PrismaService, firebase: App;
  const password = randomBytes(24).toString("hex");
  const accounts: { id: string; uid: string; email: string; role: string; accessToken: string; refreshToken: string }[] = [];
  const api = () => request(app.getHttpServer());
  async function openApp() {
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService).useValue(new ConfigService(validateEnvironment({ ...process.env }))).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false }));
    await app.init(); db = app.get(PrismaService);
  }
  async function counts() {
    return {
      users: await db.user.count(), groups: await db.group.count(), messages: await db.message.count(),
      polls: await db.poll.count(), participants: await db.sessionParticipant.count(), marks: await db.sessionMark.count(),
    };
  }
  beforeAll(async () => {
    require("../scripts/test-safety.cjs").assertTestContext();
    process.env.AUTH_PROVIDER = "firebase";
    firebase = initializeApp({ projectId: "demo-chtaw-collaborator" }, "rotation-fixtures");
    await openApp();
    for (const role of ["ADMIN", "COLLABORATOR", "USER"] as const) {
      const email = `rotation-${randomUUID()}@emulator.invalid`;
      const identity = await getAuth(firebase).createUser({ email, password, emailVerified: true });
      const user = await db.user.create({ data: {
        email, firebaseUid: identity.uid, passwordHash: "unused-emulator-fixture", firstName: "Rotation", lastName: role,
        role, status: "APPROVED", emailVerified: true, ...(role === "COLLABORATOR" ? { activatedAt: new Date() } : {}),
      } });
      const login = (await api().post("/api/v1/auth/login").send({ email, password }).expect(200)).body;
      expect(login.user.role).toBe(role);
      accounts.push({ id: user.id, uid: identity.uid, email, role, accessToken: login.accessToken, refreshToken: login.refreshToken });
    }
    // Nonempty business fixtures make the preservation assertions meaningful.
    const admin = accounts[0]!;
    const group = (await api().post("/api/v1/groups").auth(admin.accessToken, { type: "bearer" }).send({ name: "Rotation rehearsal" }).expect(201)).body;
    await api().post(`/api/v1/groups/${group.id}/messages`).auth(admin.accessToken, { type: "bearer" }).send({ text: "Preserve this message" }).expect(201);
    const poll = await db.poll.create({ data: { authorId: admin.id, groupId: group.id, question: "Preserve attendance", type: "SESSION",
      options: { create: { label: "Test slot", position: 0 } }, participants: { create: { userId: accounts[2]!.id } } }, include: { options: true } });
    await db.sessionMark.create({ data: { pollId: poll.id, userId: accounts[2]!.id, optionId: poll.options[0]!.id } });
  });
  afterAll(async () => { await app?.close(); if (firebase) await deleteApp(firebase); });

  it("rejects old access/refresh tokens after session revocation, even before JWT rotation", async () => {
    await db.refreshSession.updateMany({ where: { userId: { in: accounts.map(account => account.id) } }, data: { revokedAt: new Date() } });
    for (const account of accounts) {
      await api().get("/api/v1/auth/me").auth(account.accessToken, { type: "bearer" }).expect(401);
      await api().post("/api/v1/auth/refresh").send({ refreshToken: account.refreshToken }).expect(401);
    }
  });
  it("rotates both local JWT keys, revokes Firebase sessions and preserves business records", async () => {
    const before = await counts();
    const oldAccessSecret = process.env.JWT_ACCESS_SECRET;
    const oldRefreshSecret = process.env.JWT_REFRESH_SECRET;
    for (const account of accounts) await getAuth(firebase).revokeRefreshTokens(account.uid);
    await app.close();
    process.env.JWT_ACCESS_SECRET = randomBytes(48).toString("hex");
    process.env.JWT_REFRESH_SECRET = randomBytes(48).toString("hex");
    await openApp();
    for (const account of accounts) {
      await api().get("/api/v1/auth/me").auth(account.accessToken, { type: "bearer" }).expect(401);
      await api().post("/api/v1/auth/refresh").send({ refreshToken: account.refreshToken }).expect(401);
    }
    // Firebase revocation compares auth_time in whole seconds.
    await new Promise(resolve => setTimeout(resolve, 1200));
    for (const account of accounts) {
      const login = (await api().post("/api/v1/auth/login").send({ email: account.email, password }).expect(200)).body;
      const jwt = new JwtService();
      expect(() => jwt.verify(login.accessToken, { secret: oldAccessSecret })).toThrow();
      expect(() => jwt.verify(login.refreshToken, { secret: oldRefreshSecret })).toThrow();
      expect(jwt.verify(login.accessToken, { secret: process.env.JWT_ACCESS_SECRET }).typ).toBe("access");
      expect(jwt.verify(login.refreshToken, { secret: process.env.JWT_REFRESH_SECRET }).typ).toBe("refresh");
      expect(login.user).toMatchObject({ id: account.id, role: account.role, status: "APPROVED" });
      await api().get("/api/v1/auth/me").auth(login.accessToken, { type: "bearer" }).expect(200);
      await api().get("/api/v1/admin/collaborators").auth(login.accessToken, { type: "bearer" }).expect(account.role === "ADMIN" ? 200 : 403);
      await api().post("/api/v1/auth/logout").auth(login.accessToken, { type: "bearer" }).expect(204);
    }
    expect(await counts()).toEqual(before);
  });
});
