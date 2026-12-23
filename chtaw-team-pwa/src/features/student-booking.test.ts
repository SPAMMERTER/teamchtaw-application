import { describe, expect, it } from "vitest";
import { availableStudentSessions, sessionSlotEnd } from "./student-booking";
import type { Group, Poll } from "@/types";
const now = Date.parse("2026-12-09T08:00:00Z");
const groups: Group[] = ["general", "g1", "g2"].map((id, i) => ({ id, name: id, isGeneral: !i, color: "#765432", description: "", memberIds: id === "g2" ? ["other"] : ["student"] }));
const session = (id = "session", groupId = "general"): Poll => ({ id, groupId, authorId: "coach", question: id, type: "SESSION", status: "OPEN", singleChoice: true, votes: [], options: [{ id: "slot", label: "Morning", startsAt: "2026-12-09T09:00:00Z", endsAt: "2026-12-09T10:30:00Z", capacity: 20, voteCount: 15 }] });
const rows = (polls: Poll[], time = now) => availableStudentSessions(polls, groups, "student", time);
describe("Student available sessions projection", () => {
  it("combines general and joined private groups, never an unjoined group", () => {
    expect(rows([session("one"), session("two", "g1"), session("secret", "g2")]).map(row => row.poll.id)).toEqual(["one", "two"]);
  });
  it("deduplicates shared sessions and targets an accessible secondary conversation", () => {
    const shared = { ...session("shared", "g2"), groupIds: ["g2", "g1", "general"] };
    const result = rows([shared, shared]);
    expect(result).toHaveLength(1);
    expect(result[0].groupId).toBe("g1");
    expect(result[0].groups.map(group => group.id)).toEqual(["g1", "general"]);
    expect(result[0].href).toBe("/app/groups/g1?poll=shared");
  });
  it("excludes ordinary polls, archives, cancellations and finished sessions", () => {
    expect(rows([{ ...session(), type: "ORDINARY" }, { ...session(), archivedAt: "2026-12-01" }, { ...session(), status: "CANCELLED" }])).toEqual([]);
    expect(rows([session()], Date.parse("2026-12-09T10:30:00Z"))).toEqual([]);
  });
  it("keeps a multi-slot session until the last slot ends and hides ended options", () => {
    const poll = session();
    poll.options.push({ ...poll.options[0], id: "later", startsAt: "2026-12-10T09:00:00Z", endsAt: "2026-12-10T10:30:00Z" });
    expect(rows([poll], Date.parse("2026-12-09T10:30:00Z"))[0].slots.map(slot => slot.id)).toEqual(["later"]);
    expect(rows([poll], Date.parse("2026-12-10T10:30:00Z"))).toEqual([]);
  });
  it("keeps ongoing and manually closed sessions consultable until their actual end", () => {
    expect(rows([session()], Date.parse("2026-12-09T09:05:00Z"))[0].slots[0].state).toBe("CLOSED");
    const row = rows([{ ...session(), status: "CLOSED" }])[0];
    expect(row.toVote).toBe(false); expect(row.slots[0].state).toBe("CLOSED");
  });
  it("uses the real aggregate count for capacity rather than the private list of voters", () => {
    expect(rows([session()])[0].slots[0]).toMatchObject({ count: 15, capacity: 20, fill: 75 });
  });
  it("never invents a maximum or a fill percentage for legacy unlimited slots", () => {
    const poll = session(); poll.options[0].capacity = null;
    expect(rows([poll])[0].slots[0]).toMatchObject({ capacity: null, fill: null, count: 15 });
  });
  it("identifies a full slot and keeps an existing reservation visible", () => {
    const poll = session(); poll.options[0].voteCount = 20;
    expect(rows([poll])[0].slots[0].state).toBe("FULL");
    poll.votes = [{ userId: "student", optionIds: ["slot"] }];
    expect(rows([poll])[0]).toMatchObject({ booked: true, toVote: false, slots: [{ state: "BOOKED", booked: true, fill: 100 }] });
  });
  it("does not treat a withdrawn or invalid option as a valid booking", () => {
    for (const optionIds of [[], ["deleted-option"]]) expect(rows([{ ...session(), votes: [{ userId: "student", optionIds }] }])[0]).toMatchObject({ booked: false, toVote: true });
  });
  it("follows the calendar's 90 minute fallback for legacy or invalid ends", () => {
    expect(sessionSlotEnd({ startsAt: "2026-12-09T09:00:00Z" })).toBe(Date.parse("2026-12-09T10:30:00Z"));
    expect(sessionSlotEnd({ startsAt: "2026-12-09T09:00:00Z", endsAt: "2026-12-09T08:00:00Z" })).toBe(Date.parse("2026-12-09T10:30:00Z"));
  });
});
