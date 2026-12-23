import { synchronizeSessionCalendar } from "../src/polls/session-calendar";

function fixture(status = "OPEN") {
  const session = { id: "session", authorId: "organizer", type: "SESSION", archivedAt: null as Date | null, status,
    votes: [{ userId: "student", user: { role: "USER" }, options: [{ optionId: "chosen", option: { position: 0 } }] }] };
  const rows = new Map<string, { userId: string; selectedSlotId: string | null; status: string }>();
  const tx = { poll: { findUnique: jest.fn(async () => session) }, sessionCalendarEntry: {
    deleteMany: jest.fn(async ({ where }) => { for (const [id] of rows) if (!where.userId || !where.userId.notIn.includes(id)) rows.delete(id); }),
    upsert: jest.fn(async ({ where, create, update }) => {
      const id = where.userId_sessionId.userId;
      rows.set(id, rows.has(id) ? { ...rows.get(id), ...update } : create);
    }),
  } };
  const sync = () => synchronizeSessionCalendar(tx as never, session.id);
  return { session, rows, tx, sync };
}
it.each(["OPEN", "CLOSED", "CANCELLED"])("synchronizes organizer and student for %s without duplicate entries", async status => {
  const f = fixture(status); await f.sync(); await f.sync();
  expect(f.rows.size).toBe(2);
  expect(f.rows.get("organizer")?.selectedSlotId).toBeNull();
  expect(f.rows.get("student")).toMatchObject({ selectedSlotId: "chosen", status: status === "CLOSED" ? "COMPLETED" : status === "CANCELLED" ? "CANCELLED" : "UPCOMING" });
});
it("replaces selected slots and removes withdrawn votes", async () => {
  const f = fixture(); await f.sync();
  f.session.votes[0]!.options[0]!.optionId = "replacement"; await f.sync();
  expect(f.rows.get("student")?.selectedSlotId).toBe("replacement");
  f.session.votes = []; await f.sync(); expect([...f.rows.keys()]).toEqual(["organizer"]);
});
it("chooses a stable historical slot without rewriting legacy votes", async () => {
  const f = fixture("CLOSED"); f.session.votes[0]!.options.unshift({ optionId: "later", option: { position: 1 } });
  const before = structuredClone(f.session.votes); await f.sync();
  expect(f.rows.get("student")?.selectedSlotId).toBe("chosen"); expect(f.session.votes).toEqual(before);
});
it("removes calendar entries on explicit archival without touching votes", async () => {
  const f = fixture(); await f.sync(); f.session.archivedAt = new Date(); await f.sync();
  expect(f.rows.size).toBe(0); expect(f.session.votes).toHaveLength(1);
});
