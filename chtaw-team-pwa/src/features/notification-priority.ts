import type { AppNotification } from "@/services/notifications.service";
import type { Poll } from "@/types";
import { sessionSlotEnd } from "./student-booking";

export function priorityNotifications(items: AppNotification[], polls: Poll[], owner: string, now: number) {
  const current = new Map(polls.map(poll => [poll.id, poll]));
  return items.flatMap(item => {
    const session = item.type === "POLL" && item.pollType === "SESSION";
    const live = session ? current.get(item.entityId) : undefined;
    if (live?.archivedAt || live?.status === "CANCELLED") return [];
    const pinned = session && (live
      ? live.options.some(option => sessionSlotEnd(option) > now) && !live.votes.some(vote => vote.userId === owner && vote.optionIds.some(id => live.options.some(option => option.id === id)))
      : !!item.pinned && Date.parse(item.pinUntil ?? "") > now);
    return [{ ...item, pinned }];
  }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}
