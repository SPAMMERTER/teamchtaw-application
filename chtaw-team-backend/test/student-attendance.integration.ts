import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { ThrottlerStorage } from "@nestjs/throttler";
import { randomUUID } from "node:crypto";
import { hash } from "argon2";
import request from "supertest";
import { PrismaService } from "../src/prisma/prisma.module";
import { configureApp } from "../src/bootstrap";

type Identity = { id: string; token: string };
describe("Student attendance cursor history", () => {
  let app: INestApplication, db: PrismaService, admin: Identity, groupId: string, sharedId: string, passwordHash: string;
  const password = "Disposable-Attendance-2026!";
  const api = () => request(app.getHttpServer());
  const auth = (person: Identity) => ({ Authorization: `Bearer ${person.token}` });
  const identity = async (role: "USER" | "ADMIN" = "USER") => {
    const user = await db.user.create({ data: { email: `${randomUUID()}@attendance.invalid`, passwordHash, role, status: "APPROVED", emailVerified: true, firstName: "Fixture", lastName: "Student" } });
    const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
    return { id: user.id, token: login.body.accessToken };
  };
  const seed = async (user: Identity, count: number) => {
    await db.groupMember.createMany({ data: [groupId, sharedId].map(groupId => ({ userId: user.id, groupId })) });
    const rows = Array.from({ length: count }, (_, i) => ({ id: randomUUID(), optionId: randomUUID(), voteId: randomUUID(), startsAt: new Date(Date.UTC(2020, 0, 1 + Math.floor(i / 2))), attendance: i % 3 === 0 ? "PRESENT" as const : i % 3 === 1 ? "ABSENT" as const : "NON_VERIFIE" as const }));
    if (count) await db.$transaction(async tx => {
      await tx.poll.createMany({ data: rows.map(row => ({ id: row.id, groupId, authorId: admin.id, question: "Attendance " + row.id, type: "SESSION", status: "CLOSED", singleChoice: true })) });
      await tx.pollOption.createMany({ data: rows.map(row => ({ id: row.optionId, pollId: row.id, label: "Selected", position: 0, startsAt: row.startsAt, endsAt: new Date(row.startsAt.getTime() + 5400000) })) });
      await tx.pollVote.createMany({ data: rows.map(row => ({ id: row.voteId, pollId: row.id, userId: user.id })) });
      await tx.pollVoteOption.createMany({ data: rows.map(row => ({ voteId: row.voteId, optionId: row.optionId, pollId: row.id, attendance: row.attendance })) });
      await tx.pollGroup.createMany({ data: rows.flatMap(row => [groupId, sharedId].map(groupId => ({ pollId: row.id, groupId }))), skipDuplicates: true });
    }, { timeout: 30000 });
    return rows;
  };
  beforeAll(async () => {
    if (!/^chtaw_test_[a-f0-9]{12}$/.test(process.env.ISOLATED_TEST_DATABASE ?? "")) throw Error("Use the isolated runner.");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage).useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false }));
    await app.listen(0, "127.0.0.1"); db = app.get(PrismaService); passwordHash = await hash(password); admin = await identity("ADMIN");
    groupId = (await db.group.create({ data: { name: "Primary" } })).id;
    sharedId = (await db.group.create({ data: { name: "Shared" } })).id;
  });
  afterAll(async () => { await app?.close(); });
  it.each([0, 7, 10, 100, 500, 1000])("paginates %i voted shared sessions, with stable order and global KPI", async count => {
    const student = await identity(), rows = await seed(student, count);
    const expected = [...rows].sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime() || b.id.localeCompare(a.id));
    const ids: string[] = []; let cursor: string | null = null, first = true;
    do {
      const response: request.Response = await api().get("/api/v1/attendance/me/history").query({ includeStats: String(first), ...(cursor ? { cursor } : {}) }).set(auth(student)).expect(200);
      const page = response.body;
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(page.items.length).toBeLessThanOrEqual(10);
      expect(page.userId).toBe(student.id);
      if (first) expect(page.stats).toEqual({ present: rows.filter(row => row.attendance === "PRESENT").length, absent: rows.filter(row => row.attendance === "ABSENT").length });
      else expect(page.stats).toBeUndefined();
      for (const item of page.items) { expect(item.groupName).toBe("Primary · Shared"); expect(item).not.toHaveProperty("votes"); ids.push(item.id); }
      expect(page.hasNextPage).toBe(Boolean(page.nextCursor)); cursor = page.nextCursor; first = false;
    } while (cursor);
    expect(ids).toEqual(expected.map(row => row.id)); expect(new Set(ids).size).toBe(count);
  }, 60000);
  it("keeps mandatory non-voter KPI, shows only votes, and never invents absent from unmarked slots", async () => {
    const student = await identity(), rows = await seed(student, 3);
    const absent = await db.poll.create({ data: { groupId, authorId: admin.id, question: "Mandatory without vote", type: "SESSION", mandatoryAttendance: true,
      participants: { create: { userId: student.id, absenceConfirmedAt: new Date() } },
      options: { create: { label: "Past", position: 0, startsAt: new Date("2020-01-01"), endsAt: new Date("2020-01-01T01:30:00Z") } } } });
    const page = (await api().get("/api/v1/attendance/me/history").set(auth(student)).expect(200)).body;
    expect(page.items).toHaveLength(3); expect(page.items.some((row: { id: string }) => row.id === absent.id)).toBe(false);
    expect(page.stats).toEqual({ present: 1, absent: 2 });
    expect(page.items.find((item: { id: string }) => item.id === rows[2]!.id).attendanceStatus).toBe("PENDING");
    const old = (await api().get("/api/v1/attendance/me").set(auth(student)).expect(200)).body;
    expect(page.stats).toEqual({ present: old.stats.present, absent: old.stats.absent });
    await db.pollVoteOption.update({ where: { voteId_optionId: { voteId: rows[2]!.voteId, optionId: rows[2]!.optionId } }, data: { attendance: "PRESENT" } });
    const updated = (await api().get("/api/v1/attendance/me/history").query({ ids: rows[2]!.id }).set(auth(student)).expect(200)).body;
    expect(updated.items[0].attendanceStatus).toBe("PRESENT"); expect(updated.stats).toEqual({ present: 2, absent: 2 });
  });
  it("authorizes only the current student and validates cursor and bounded refreshes", async () => {
    const student = await identity(), outsider = await identity(), rows = await seed(student, 1);
    await api().get("/api/v1/attendance/me/history").expect(401);
    await api().get("/api/v1/attendance/me/history").set(auth(admin)).expect(403);
    await api().get("/api/v1/attendance/me/history").query({ userId: student.id }).set(auth(outsider)).expect(400);
    expect((await api().get("/api/v1/attendance/me/history").query({ ids: rows[0]!.id }).set(auth(outsider)).expect(200)).body.items).toEqual([]);
    await api().get("/api/v1/attendance/me/history").query({ cursor: "invalid" }).set(auth(student)).expect(400);
    await api().get("/api/v1/attendance/me/history").query({ ids: Array.from({ length: 11 }, () => randomUUID()).join(",") }).set(auth(student)).expect(400);
  });
});
