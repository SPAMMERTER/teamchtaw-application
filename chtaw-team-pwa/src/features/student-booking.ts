import type { Group, Poll, PollOption } from "@/types";
import { activityStatus } from "./session-polls";
import { pollGroupIds } from "./poll-groups";
import { pollStatistics } from "./poll-statistics";

// Match the existing calendarPhase projection: legacy slots last 90 minutes
// when no valid end is saved. Reaching the first slot's end never ends a poll.
export function sessionSlotEnd(option: Pick<PollOption, "startsAt" | "endsAt">) {
  const start = Date.parse(option.startsAt ?? "");
  const end = Date.parse(option.endsAt ?? "");
  return Number.isFinite(end) && end > start ? end : start + 90 * 60000;
}

export function availableStudentSessions(polls: Poll[], groups: Group[], owner: string, now: number) {
  const allowed = new Map(groups.filter(group => group.memberIds.includes(owner)).map(group => [group.id, group]));
  return [...new Map(polls.map(poll => [poll.id, poll])).values()].flatMap(poll => {
    if (poll.type !== "SESSION" || poll.archivedAt || poll.status === "CANCELLED") return [];
    const audience = pollGroupIds(poll).filter(id => allowed.has(id));
    const groupId = audience.includes(poll.groupId) ? poll.groupId : audience[0];
    if (!groupId) return [];
    const vote = poll.votes.find(vote => vote.userId === owner);
    const selected = poll.options.filter(option => vote?.optionIds.includes(option.id));
    const booked = selected.length > 0;
    const open = activityStatus(poll, now) === "OPEN";
    const slots = pollStatistics(poll).choices.filter(option => sessionSlotEnd(option) > now).map(option => {
      const mine = selected.some(selected => selected.id === option.id);
      const capacity = option.capacity != null && option.capacity > 0 ? option.capacity : null;
      const full = capacity !== null && option.count >= capacity;
      const state = mine ? "BOOKED" : !open || Date.parse(option.startsAt ?? "") <= now ? "CLOSED" : full ? "FULL" : "TO_VOTE";
      return { ...option, capacity, booked: mine, state, fill: capacity === null ? null : Math.min(100, Math.max(0, option.count / capacity * 100)) };
    });
    if (!slots.length) return [];
    return [{ poll, groupId, groups: audience.map(id => allowed.get(id)!), booked, toVote: open && !booked,
      selected, slots, href: `/app/groups/${encodeURIComponent(groupId)}?poll=${encodeURIComponent(poll.id)}` }];
  }).sort((a, b) => Date.parse(a.slots[0].startsAt!) - Date.parse(b.slots[0].startsAt!) || a.poll.id.localeCompare(b.poll.id));
}
