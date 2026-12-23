import { expect, it } from "vitest";
import { priorityNotifications } from "./notification-priority";
import type { AppNotification } from "@/services/notifications.service";
import type { Poll } from "@/types";
const now = Date.parse("2026-12-09T08:00:00Z");
const session: AppNotification = { id: "pinned", type: "POLL", pollType: "SESSION", groupId: "g", groupName: "Team", senderName: "Coach", entityId: "poll", title: "Coach", body: "Training", readAt: null, optionId: null, pinned: true, pinUntil: "2026-12-09T12:00:00Z", createdAt: "2026-12-08T08:00:00Z" };
const ordinary = { ...session, id: "ordinary", type: "MESSAGE" as const, pollType: undefined, createdAt: "2026-12-09T08:00:00Z" };
const poll: Poll = { id: "poll", groupId: "g", authorId: "coach", question: "Training", type: "SESSION", singleChoice: true, votes: [], status: "OPEN", options: [{ id: "slot", label: "Morning", startsAt: "2026-12-09T10:30:00Z", endsAt: "2026-12-09T12:00:00Z" }] };
it("prioritizes genuine session polls even above newer ordinary notifications", () => {
  expect(priorityNotifications([ordinary, session], [], "student", now).map(row => row.id)).toEqual(["pinned", "ordinary"]);
});
it("does not infer pinning from a title, body or an ordinary poll", () => {
  expect(priorityNotifications([{ ...ordinary, title: "Sondage de séance", pinned: true }, { ...session, id: "ordinary-poll", pollType: "ORDINARY", pinned: true }], [], "student", now).every(row => !row.pinned)).toBe(true);
});
it("keeps read sessions pinned and sorts pins newest first", () => {
  expect(priorityNotifications([{ ...session, readAt: "2026-12-09T07:00:00Z" }, { ...session, id: "newer", createdAt: "2026-12-09T07:00:00Z" }], [], "student", now).map(row => [row.id, row.pinned])).toEqual([["newer", true], ["pinned", true]]);
});
it("unpins after an own vote, repins after withdrawal, and ignores other voters", () => {
  expect(priorityNotifications([session], [{ ...poll, votes: [{ userId: "student", optionIds: ["slot"] }] }], "student", now)[0].pinned).toBe(false);
  expect(priorityNotifications([{ ...session, pinned: false }], [poll], "student", now)[0].pinned).toBe(true);
  expect(priorityNotifications([session], [{ ...poll, votes: [{ userId: "other", optionIds: ["slot"] }] }], "student", now)[0].pinned).toBe(true);
});
it("unpins at the actual end without removing the notification", () => {
  const result = priorityNotifications([session], [], "student", Date.parse(session.pinUntil!));
  expect(result).toHaveLength(1); expect(result[0].pinned).toBe(false);
});
it("removes cancelled notifications from the current view", () => {
  expect(priorityNotifications([session], [{ ...poll, status: "CANCELLED" }], "student", now)).toEqual([]);
});
