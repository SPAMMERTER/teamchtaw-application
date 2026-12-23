import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { ThrottlerStorage } from "@nestjs/throttler";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { hash } from "argon2";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { PrismaService } from "../src/prisma/prisma.module";
import { configureApp } from "../src/bootstrap";

type Identity = { id: string; token: string };
type Session = { id: string; options: { id: string }[] };
describe("Automatic personal calendars: PostgreSQL and authenticated HTTP", () => {
  let app: INestApplication, db: PrismaService;
  let admin: Identity, coach: Identity, otherCoach: Identity, student: Identity, outsider: Identity;
  let groups: string[];
  let schedule = 0;
  const api = () => request(app.getHttpServer());
  const auth = (actor: Identity) => ({ Authorization: `Bearer ${actor.token}` });
  const data = () => {
    const start = Date.now() + (800 + ++schedule) * 86400000;
    return { type: "SESSION", question: "Calendar training", singleChoice: true, status: "OPEN", groupIds: groups,
      options: ["Morning", "Afternoon"], capacities: [10, 10],
      startsAt: [0, 2].map(hours => new Date(start + hours * 3600000).toISOString()) };
  };
  const create = async (actor: Identity) => {
    const input = data();
    const poll = (await api().post(`/api/v1/groups/${groups[0]}/polls`).set(auth(actor)).send(input).expect(201)).body as Session;
    return { poll, input };
  };
  const vote = (poll: Session, actor: Identity, optionIds: string[], replace = false) => api()[replace ? "put" : "post"](`/api/v1/polls/${poll.id}/votes`).set(auth(actor)).send({ optionIds });
  const calendar = async (actor: Identity) => (await api().get("/api/v1/calendar/me?limit=100").set(auth(actor)).expect(200)).body.items as { id: string; userId: string; sessionId: string; selectedSlotId: string | null; status: string; temporalStatus: string; attendanceLocked: boolean; slots: { id: string; startsAt: string; endsAt: string }[] }[];
  beforeAll(async () => {
    const name = process.env.ISOLATED_TEST_DATABASE;
    if (!name || !/^chtaw_test_[a-f0-9]{12}$/.test(name) || new URL(process.env.TEST_DATABASE_URL!).pathname !== `/${name}`) throw Error("Use the isolated runner.");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false }));
    await app.listen(0, "127.0.0.1"); db = app.get(PrismaService);
    const password = "Disposable-Calendar-Training-2026!", passwordHash = await hash(password);
    const identity = async (role: "ADMIN" | "COLLABORATOR" | "USER"): Promise<Identity> => {
      const user = await db.user.create({ data: { email: `${randomUUID()}@calendar.invalid`, passwordHash, role, status: "APPROVED", emailVerified: true,
        firstName: "Calendar", lastName: "Fixture", ...(role === "COLLABORATOR" ? { activatedAt: new Date() } : {}) } });
      const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
      return { id: user.id, token: login.body.accessToken };
    };
    admin = await identity("ADMIN"); coach = await identity("COLLABORATOR"); otherCoach = await identity("COLLABORATOR"); student = await identity("USER"); outsider = await identity("USER");
    groups = [];
    for (let i = 0; i < 2; i++) {
      const group = await db.group.create({ data: { name: "Calendar group " + i } }); groups.push(group.id);
      await db.groupMember.createMany({ data: [coach, otherCoach, student].map(user => ({ userId: user.id, groupId: group.id })) });
    }
  });
  afterAll(async () => {
    // Do not leave fixture outbox work for unrelated suites sharing this disposable DB.
    if (db && groups) await db.notificationEvent.deleteMany({ where: { message: { groupId: { in: groups } } } });
    await app?.close();
  });

  it("filters student months by selected Tunis slot, paginates, retains completed entries and isolates accounts", async () => {
    const one = await create(coach), two = await create(coach);
    for (const { poll } of [one, two]) await vote(poll, student, [poll.options[0]!.id]).expect(201);
    // These UTC instants belong to December and January respectively in Tunis.
    await db.pollOption.update({ where: { id: one.poll.options[0]!.id }, data: { startsAt: new Date("2026-11-30T23:15:00Z"), endsAt: new Date("2026-12-01T00:45:00Z") } });
    await db.pollOption.update({ where: { id: two.poll.options[0]!.id }, data: { startsAt: new Date("2026-12-31T23:15:00Z"), endsAt: new Date("2027-01-01T00:45:00Z") } });
    await db.sessionCalendarEntry.updateMany({ where: { sessionId: one.poll.id }, data: { status: "COMPLETED" } });
    const december = (await api().get("/api/v1/calendar/me?month=2026-12&limit=1").set(auth(student)).expect(200)).body;
    expect(december.items).toHaveLength(1);
    expect(december.items[0]).toMatchObject({ sessionId: one.poll.id, status: "COMPLETED", selectedSlotId: one.poll.options[0]!.id });
    expect(december.items[0].groups).toHaveLength(2);
    expect(december.items[0].slots).toHaveLength(1);
    expect(december.nextCursor).toBeNull();
    const january = (await api().get("/api/v1/calendar/me?month=2027-01").set(auth(student)).expect(200)).body;
    expect(january.items.map((row: { sessionId: string }) => row.sessionId)).toEqual([two.poll.id]);
    const privateMonth = (await api().get("/api/v1/calendar/me?month=2026-12").set(auth(outsider)).expect(200)).body;
    expect(privateMonth.items).toEqual([]);
    await vote(two.poll, student, [two.poll.options[1]!.id], true).expect(200);
    expect((await api().get("/api/v1/calendar/me?month=2027-01").set(auth(student)).expect(200)).body.items).toEqual([]);
  });

  it.each(["2026-13", "2026-00", "2026-1", "invalid"])("rejects malformed month %s", async month => {
    await api().get(`/api/v1/calendar/me?month=${month}`).set(auth(student)).expect(400);
  });

  it.each(["admin", "collaborator"])("adds the %s organizer immediately, including unvalidated slots", async role => {
    const actor = role === "admin" ? admin : coach, { poll } = await create(actor);
    const entry = (await calendar(actor)).find(row => row.sessionId === poll.id)!;
    expect(entry).toMatchObject({ userId: actor.id, selectedSlotId: null, status: "UPCOMING" });
    expect(entry.slots).toHaveLength(2);
    expect(Date.parse(entry.slots[0]!.endsAt) - Date.parse(entry.slots[0]!.startsAt)).toBe(90 * 60000);
    expect((await calendar(student)).some(row => row.sessionId === poll.id)).toBe(false);
  });

  it("adds, updates in place, and withdraws a student's single reservation across shared groups", async () => {
    const { poll } = await create(coach);
    await vote(poll, student, [poll.options[0]!.id]).expect(201);
    const original = (await calendar(student)).find(row => row.sessionId === poll.id)!;
    expect(original.selectedSlotId).toBe(poll.options[0]!.id); expect(original.slots).toHaveLength(1);
    await vote(poll, student, [poll.options[1]!.id], true).expect(200);
    const updated = (await calendar(student)).filter(row => row.sessionId === poll.id);
    expect(updated).toHaveLength(1); expect(updated[0]).toMatchObject({ id: original.id, selectedSlotId: poll.options[1]!.id });
    await vote(poll, student, [], true).expect(200);
    expect((await calendar(student)).some(row => row.sessionId === poll.id)).toBe(false);
  });

  it.each(["admin", "collaborator"])("removes all entries when the %s deletes a session", async role => {
    const actor = role === "admin" ? admin : coach, { poll } = await create(actor);
    await vote(poll, student, [poll.options[0]!.id]).expect(201);
    await api().delete(`/api/v1/polls/${poll.id}`).set(auth(actor)).expect(204);
    expect(await db.sessionCalendarEntry.count({ where: { sessionId: poll.id } })).toBe(0);
  });

  it("uses explicit closure, retains the slot and entry identity, and removes entries on archival deletion", async () => {
    const { poll, input } = await create(coach);
    await vote(poll, student, [poll.options[1]!.id]).expect(201);
    const original = (await calendar(student)).find(row => row.sessionId === poll.id)!;
    await api().patch(`/api/v1/polls/${poll.id}`).set(auth(coach)).send({ ...input, groupIds: undefined, status: "CLOSED" }).expect(200);
    expect((await calendar(student)).find(row => row.sessionId === poll.id)).toMatchObject({ id: original.id, selectedSlotId: poll.options[1]!.id, status: "COMPLETED" });
    expect((await calendar(coach)).find(row => row.sessionId === poll.id)?.status).toBe("COMPLETED");
    await vote(poll, student, [], true).expect(409);
    await db.poll.update({ where: { id: poll.id }, data: { attendanceLockedAt: new Date() } });
    await api().delete(`/api/v1/polls/${poll.id}`).set(auth(coach)).expect(204);
    expect((await db.poll.findUniqueOrThrow({ where: { id: poll.id } })).archivedAt).not.toBeNull();
    expect(await db.pollVote.count({ where: { pollId: poll.id } })).toBe(1);
    expect(await db.sessionCalendarEntry.count({ where: { sessionId: poll.id } })).toBe(0);
  });

  it("serializes concurrent changes and rejects duplicate rows and cross-session slots", async () => {
    const { poll } = await create(coach), other = await create(coach);
    const results = await Promise.all([0, 1, 0, 1].map(i => vote(poll, student, [poll.options[i]!.id], true)));
    expect(results.every(result => result.status === 200)).toBe(true);
    const rows = await db.sessionCalendarEntry.findMany({ where: { userId: student.id, sessionId: poll.id } });
    expect(rows).toHaveLength(1);
    const selection = await db.pollVoteOption.findFirstOrThrow({ where: { pollId: poll.id, vote: { userId: student.id } } });
    expect(rows[0]!.selectedSlotId).toBe(selection.optionId);
    await expect(db.sessionCalendarEntry.create({ data: { userId: student.id, sessionId: poll.id } })).rejects.toMatchObject({ code: "P2002" });
    await expect(db.sessionCalendarEntry.update({ where: { id: rows[0]!.id }, data: { selectedSlotId: other.poll.options[0]!.id } })).rejects.toMatchObject({ code: "P2003" });
  });

  it("protects privacy and collaborator ownership", async () => {
    const { poll } = await create(coach);
    await vote(poll, student, [poll.options[0]!.id]).expect(201);
    expect((await calendar(outsider)).some(row => row.sessionId === poll.id)).toBe(false);
    expect((await calendar(otherCoach)).some(row => row.sessionId === poll.id)).toBe(false);
    await api().get(`/api/v1/calendar/me?userId=${student.id}`).set(auth(outsider)).expect(400);
    await api().get("/api/v1/calendar/me").expect(401);
    const own = await api().get("/api/v1/calendar/me").set(auth(student)).expect(200);
    expect(own.headers["cache-control"]).toBe("private, no-store");
    await api().delete(`/api/v1/polls/${poll.id}`).set(auth(otherCoach)).expect(403);
  });

  it("rolls back a vote change if calendar persistence fails", async () => {
    const { poll } = await create(coach);
    await vote(poll, student, [poll.options[0]!.id]).expect(201);
    // Inject a real database failure: interactive transactions use their own delegates.
    await db.$executeRawUnsafe(`CREATE FUNCTION calendar_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW."sessionId"::text = TG_ARGV[0] THEN RAISE EXCEPTION 'Simulated calendar persistence failure'; END IF; RETURN NEW; END $$`);
    await db.$executeRawUnsafe(`CREATE TRIGGER calendar_test_failure BEFORE INSERT OR UPDATE ON "SessionCalendarEntry" FOR EACH ROW EXECUTE FUNCTION calendar_test_failure('${poll.id}')`);
    try { await vote(poll, student, [poll.options[1]!.id], true).expect(500); }
    finally {
      await db.$executeRawUnsafe('DROP TRIGGER calendar_test_failure ON "SessionCalendarEntry"');
      await db.$executeRawUnsafe('DROP FUNCTION calendar_test_failure()');
    }
    expect((await calendar(student)).find(row => row.sessionId === poll.id)?.selectedSlotId).toBe(poll.options[0]!.id);
    const selection = await db.pollVoteOption.findFirstOrThrow({ where: { pollId: poll.id, vote: { userId: student.id } } });
    expect(selection.optionId).toBe(poll.options[0]!.id);
  });

  it("keeps business state while exposing correct temporal state for old OPEN sessions", async () => {
    const { poll } = await create(coach);
    await vote(poll, student, [poll.options[0]!.id]).expect(201);
    await api().delete(`/api/v1/polls/${poll.id}/options/${poll.options[0]!.id}`).set(auth(coach)).expect(200);
    expect((await calendar(student)).some(row => row.sessionId === poll.id)).toBe(false);
    expect((await calendar(coach)).find(row => row.sessionId === poll.id)?.slots).toHaveLength(1);
    await db.pollOption.update({ where: { id: poll.options[1]!.id }, data: { startsAt: new Date("2020-01-01T10:00:00Z"), endsAt: new Date("2020-01-01T11:30:00Z") } });
    expect((await calendar(coach)).find(row => row.sessionId === poll.id)).toMatchObject({status:"UPCOMING",temporalStatus:"PAST",attendanceLocked:false});
  });


  it("derives the global temporal phase from all slots and preserves attendance metadata",async()=>{
    const {poll}=await create(coach),now=Date.now();
    const update=async(index:number,start:number,end:number)=>db.pollOption.update({where:{id:poll.options[index]!.id},data:{startsAt:new Date(now+start),endsAt:new Date(now+end)}});
    await update(0,-7200000,-3600000);await update(1,3600000,7200000);
    expect((await calendar(coach)).find(row=>row.sessionId===poll.id)?.temporalStatus).toBe("UPCOMING");
    await update(0,-3600000,3600000);
    expect((await calendar(coach)).find(row=>row.sessionId===poll.id)?.temporalStatus).toBe("IN_PROGRESS");
    await update(0,-7200000,-3600000);await update(1,-3600000,-600000);
    await db.poll.update({where:{id:poll.id},data:{attendanceLockedAt:new Date()}});
    expect((await calendar(coach)).find(row=>row.sessionId===poll.id)).toMatchObject({status:"UPCOMING",temporalStatus:"PAST",attendanceLocked:true});
  });
  it("backfills completed sessions and current votes idempotently without changing historical votes", async () => {
    const { poll, input } = await create(admin);
    await vote(poll, student, [poll.options[0]!.id]).expect(201);
    await api().patch(`/api/v1/polls/${poll.id}`).set(auth(admin)).send({ ...input, groupIds: undefined, status: "CLOSED" }).expect(200);
    const before = await db.pollVote.findMany({ where: { pollId: poll.id }, include: { options: true } });
    await db.sessionCalendarEntry.deleteMany({ where: { sessionId: poll.id } });
    const migration = await readFile("prisma/migrations/20261205120000_personal_session_calendar/migration.sql", "utf8");
    const backfill = migration.slice(migration.indexOf('INSERT INTO "SessionCalendarEntry"'), migration.lastIndexOf("COMMIT;"));
    const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
    try { await client.connect(); await client.query(backfill); await client.query(backfill); } finally { await client.end(); }
    expect(await db.sessionCalendarEntry.count({ where: { sessionId: poll.id, status: "COMPLETED" } })).toBe(2);
    expect(await db.pollVote.findMany({ where: { pollId: poll.id }, include: { options: true } })).toEqual(before);
  });
});
