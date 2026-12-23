import { calendarDay } from "./admin-calendar";
import type { SessionCalendarEntry } from "@/services/calendar.service";
export type CalendarPhase = "UPCOMING" | "IN_PROGRESS" | "PAST" | "CANCELLED";
type Slot = SessionCalendarEntry["slots"][number];
export function calendarSlotTimes(slot: Slot) {
  const start = Date.parse(slot.startsAt ?? ""), end = Date.parse(slot.endsAt ?? "");
  return { start, end: Number.isFinite(end) && end > start ? end : start + 90 * 60000 };
}
export function calendarEntryPhase(entry: Pick<SessionCalendarEntry, "status" | "slots">, now: number): CalendarPhase | null {
  if (entry.status === "CANCELLED") return "CANCELLED";
  const slots = entry.slots.map(calendarSlotTimes).filter(slot => Number.isFinite(slot.start));
  if (!slots.length) return null;
  if (slots.some(slot => slot.start <= now && now < slot.end)) return "IN_PROGRESS";
  return slots.some(slot => slot.start > now) ? "UPCOMING" : "PAST";
}
// Like the student calendar, associate each slot with its start date in Tunis.
// Merge shared/paginated duplicates before counting distinct sessions per day.
export function calendarEntriesByDay(entries: SessionCalendarEntry[], group = "") {
  const unique = new Map<string, SessionCalendarEntry>();
  for (const entry of entries) {
    const old = unique.get(entry.sessionId);
    unique.set(entry.sessionId, old ? { ...old,
      slots: [...new Map([...old.slots, ...entry.slots].map(slot => [slot.id, slot])).values()],
      groups: [...new Map([...old.groups, ...entry.groups].map(item => [item.id, item])).values()],
    } : entry);
  }
  const days = new Map<string, SessionCalendarEntry[]>();
  for (const entry of unique.values()) {
    if (group && !entry.groups.some(item => item.id === group)) continue;
    const slotsByDay = new Map<string, Slot[]>();
    for (const slot of entry.slots) {
      const { start } = calendarSlotTimes(slot);
      if (!Number.isFinite(start)) continue;
      const day = calendarDay(start);
      slotsByDay.set(day, [...(slotsByDay.get(day) ?? []), slot]);
    }
    for (const [day, slots] of slotsByDay) {
      slots.sort((a,b) => calendarSlotTimes(a).start - calendarSlotTimes(b).start || a.id.localeCompare(b.id));
      days.set(day, [...(days.get(day) ?? []), { ...entry, slots }]);
    }
  }
  for (const entries of days.values()) entries.sort((a,b) => calendarSlotTimes(a.slots[0]!).start - calendarSlotTimes(b.slots[0]!).start || a.sessionId.localeCompare(b.sessionId));
  return days;
}
