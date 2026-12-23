import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { ThrottlerStorage } from "@nestjs/throttler";
import { randomUUID } from "node:crypto";
import { hash } from "argon2";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import { configureApp } from "../src/bootstrap";
import { PrismaService } from "../src/prisma/prisma.module";
import { NotificationsWorker } from "../src/notifications/notifications.worker";

type Person = { id: string; token: string };
type Session = { id: string; options: { id: string; label: string; startsAt: string; endsAt: string; capacity: number }[] };
type Notice = { id: string; entityId: string; pinned: boolean; pollType?: string; readAt: string | null };
describe("Recipient-specific priority notifications, PostgreSQL and authenticated Socket.IO", () => {
  let app: INestApplication, db: PrismaService, worker: NotificationsWorker, origin: string;
  const people: Record<string, Person> = {}, groups: string[] = [];
  let schedule = 0;
  const api = () => request(app.getHttpServer());
  const auth = (name = "student") => ({ Authorization: `Bearer ${people[name]!.token}` });
  const list = async (name = "student", query: Record<string, string | number> = {}) => (await api().get("/api/v1/notifications").query({ limit: 100, ...query }).set(auth(name)).expect(200)).body as { items: Notice[]; unreadCount: number; nextCursor: string | null };
  const data = (groupIds = groups.slice(0, 2)) => {
    const start = Date.now() + (500 + ++schedule) * 86400000;
    return { type: "SESSION", question: "Priority Bac Sport", singleChoice: true, status: "OPEN", groupIds, options: ["Morning", "Afternoon"], capacities: [20, 20], startsAt: [0, 3].map(hours => new Date(start + hours * 3600000).toISOString()) };
  };
  const create = async (name = "coach", groupIds = groups.slice(0, 2)) => {
    const input = data(groupIds);
    const poll = (await api().post(`/api/v1/groups/${groupIds[0]}/polls`).set(auth(name)).send(input).expect(201)).body as Session;
    await worker.work(); return { poll, input };
  };
  const notification = async (poll: Session, name = "student") => {
    const row = (await list(name)).items.find(item => item.entityId === poll.id);
    if (!row) throw Error("Owned fixture notification missing"); return row;
  };
  const vote = (poll: Session, optionIds: string[], name = "student", replace = false) => api()[replace ? "put" : "post"](`/api/v1/polls/${poll.id}/votes`).set(auth(name)).send({ optionIds });
  beforeAll(async () => {
    if (process.env.CHTAW_ISOLATED_TESTS !== "1") throw Error("Isolated runner required");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false })); await app.listen(0, "127.0.0.1");
    db = app.get(PrismaService); worker = app.get(NotificationsWorker);
    origin = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const password = "Disposable-Priority-2026!", passwordHash = await hash(password);
    for (const [name, role] of [["admin", "ADMIN"], ["coach", "COLLABORATOR"], ["student", "USER"], ["another", "USER"], ["outsider", "USER"]] as const) {
      const user = await db.user.create({ data: { email: `${randomUUID()}@priority.invalid`, firstName: name, lastName: "Team", role, status: "APPROVED", emailVerified: true, activatedAt: new Date(), passwordHash } });
      const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
      people[name] = { id: user.id, token: login.body.accessToken };
    }
    for (let index = 0; index < 3; index++) groups.push((await db.group.create({ data: { name: `Priority group ${index}`, members: { create: (index === 2 ? ["admin", "coach"] : ["admin", "coach", "student", "another"]).map(name => ({ userId: people[name]!.id })) } } })).id);
  });
  afterAll(async () => { await app?.close(); });

  it("puts session polls before newer messages and ordinary polls before pagination, newest pins first", async () => {
    const first = await create("admin"), second = await create();
    await db.notification.updateMany({ where: { entityId: first.poll.id }, data: { createdAt: new Date("2020-01-01T00:00:00Z") } });
    const message = (await api().post(`/api/v1/groups/${groups[0]}/messages`).set(auth("admin")).send({ text: "Newest ordinary message" }).expect(201)).body;
    const ordinary = (await api().post(`/api/v1/groups/${groups[0]}/polls`).set(auth("admin")).send({ question: "Sondage de séance — ordinary title spoof", options: ["Yes", "No"], singleChoice: true }).expect(201)).body;
    await worker.work();
    const page1 = await list("student", { limit: 1 }); expect(page1.items[0]).toMatchObject({ entityId: second.poll.id, pinned: true, pollType: "SESSION" });
    const page2 = await list("student", { limit: 1, cursor: page1.nextCursor! }); expect(page2.items[0]).toMatchObject({ entityId: first.poll.id, pinned: true });
    const page3 = await list("student", { limit: 1, cursor: page2.nextCursor! }); expect(page3.items[0]).toMatchObject({ entityId: ordinary.id, pinned: false, pollType: "ORDINARY" });
    expect((await list()).items.find(item => item.entityId === message.id)?.pinned).toBe(false);
    expect(await db.notification.count({ where: { userId: people.student!.id, entityId: second.poll.id } })).toBe(1);
  });
  it("keeps read/opened pins, unpins only the voter, and repins an authorized withdrawal", async () => {
    const { poll } = await create(), row = await notification(poll);
    await api().patch(`/api/v1/notifications/${row.id}/read`).set(auth()).expect(200);
    expect(await notification(poll)).toMatchObject({ pinned: true, readAt: expect.any(String) });
    const opened = await api().post(`/api/v1/notifications/${row.id}/open`).set(auth()).expect(200);
    expect(opened.body).toMatchObject({ retained: true, href: `/app/groups/${(await db.notification.findUniqueOrThrow({ where: { id: row.id } })).groupId}?poll=${poll.id}` });
    await vote(poll, [poll.options[0]!.id]).expect(201);
    expect((await notification(poll)).pinned).toBe(false); expect((await notification(poll, "another")).pinned).toBe(true);
    await vote(poll, [], "student", true).expect(200);
    expect((await notification(poll)).pinned).toBe(true);
    expect(await db.notification.count({ where: { id: row.id } })).toBe(1);
  });
  it("uses the last actual end, unpins without data deletion, and keeps one shared notification", async () => {
    const { poll } = await create();
    await db.pollOption.update({ where: { id: poll.options[0]!.id }, data: { startsAt: new Date(Date.now() - 7200000), endsAt: new Date(Date.now() - 1800000) } });
    expect((await notification(poll)).pinned).toBe(true);
    await db.pollOption.update({ where: { id: poll.options[1]!.id }, data: { startsAt: new Date(Date.now() - 7200000), endsAt: new Date(Date.now() - 1800000) } });
    expect((await notification(poll)).pinned).toBe(false);
    expect(await db.poll.count({ where: { id: poll.id } })).toBe(1);
    expect(await db.notification.count({ where: { entityId: poll.id, userId: people.student!.id } })).toBe(1);
  });
  it("removes cancelled/deleted notifications and never recreates obsolete outbox entries", async () => {
    const { poll, input } = await create();
    await api().patch(`/api/v1/polls/${poll.id}`).set(auth("coach")).send({ ...input, groupIds: undefined, status: "CANCELLED" }).expect(200);
    await worker.work(); expect((await list()).items.some(item => item.entityId === poll.id)).toBe(false);
    expect(await db.notification.count({ where: { entityId: poll.id } })).toBe(0);
    const another = await create("admin");
    await api().delete(`/api/v1/polls/${another.poll.id}`).set(auth("admin")).expect(204);
    expect((await list()).items.some(item => item.entityId === another.poll.id)).toBe(false);
  });
  it("manual dismissal preserves the source and votes and survives a later shared-group delivery", async () => {
    const { poll } = await create("admin", [groups[0]!]);
    await vote(poll, [poll.options[0]!.id]).expect(201);
    const row = await notification(poll);
    await api().delete(`/api/v1/notifications/${row.id}`).set(auth()).expect(200);
    await api().post(`/api/v1/polls/${poll.id}/groups`).set(auth("admin")).send({ groupIds: [groups[1]!] }).expect(201);
    await worker.work();
    expect(await db.notification.count({ where: { userId: people.student!.id, entityId: poll.id } })).toBe(0);
    expect(await db.pollVote.count({ where: { pollId: poll.id, userId: people.student!.id } })).toBe(1);
    expect(await db.poll.count({ where: { id: poll.id } })).toBe(1);
  });
  it("rejects cross-user access and never promotes inaccessible or mismatched group sources", async () => {
    const secret = await create("admin", [groups[2]!]);
    expect((await list()).items.some(item => item.entityId === secret.poll.id)).toBe(false);
    const own = await create(), row = await notification(own.poll);
    for (const action of ["read", "open"]) await api()[action === "read" ? "patch" : "post"](`/api/v1/notifications/${row.id}/${action}`).set(auth("outsider")).expect(404);
    await api().delete(`/api/v1/notifications/${row.id}`).set(auth("outsider")).expect(404);
    const forged = await db.notification.create({ data: { userId: people.student!.id, groupId: groups[0]!, entityId: secret.poll.id, type: "POLL", title: "Sondage de séance", body: "", sourceKey: randomUUID(), expiresAt: new Date(Date.now() + 60000) } });
    expect((await list()).items.some(item => item.id === forged.id)).toBe(false);
    await api().post(`/api/v1/notifications/${forged.id}/open`).set(auth()).expect(404);
    expect((await list("outsider")).items).toHaveLength(0);
  });
  it("signals read and delete changes to an authenticated second device through existing Socket.IO", async () => {
    const { poll } = await create(), row = await notification(poll);
    const socket: Socket = io(`${origin}/community`, { auth: { token: people.student!.token }, transports: ["websocket"], reconnection: false, forceNew: true, autoConnect: false });
    const event = (name: string) => new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(Error("Owned notification event timed out")), 5000); socket.once(name, () => { clearTimeout(timer); resolve(); }); });
    try {
      const ready = event("session:ready"); socket.connect(); await ready;
      const changed = event("notification:changed"); await api().patch(`/api/v1/notifications/${row.id}/read`).set(auth()).expect(200); await changed;
      expect((await notification(poll)).pinned).toBe(true);
      const removed = event("notification:changed"); await api().delete(`/api/v1/notifications/${row.id}`).set(auth()).expect(200); await removed;
      expect((await list()).items.some(item => item.id === row.id)).toBe(false);
    } finally { socket.close(); }
  });
});
