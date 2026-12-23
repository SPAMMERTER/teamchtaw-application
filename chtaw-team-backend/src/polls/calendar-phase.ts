export type CalendarPhase = "UPCOMING" | "IN_PROGRESS" | "PAST" | "CANCELLED";
// CalendarEntry.status describes the saved business lifecycle, not wall time.
// Derive this projection at read time; never rewrite voting/attendance state.
export function calendarPhase(cancelled: boolean, slots: { startsAt: Date | null; endsAt: Date | null }[], now = Date.now()): CalendarPhase | null {
  if (cancelled) return "CANCELLED";
  const dates = slots.filter(slot => slot.startsAt).map(slot => {
    const start = slot.startsAt!.getTime(), candidate = slot.endsAt?.getTime();
    return { start, end: candidate !== undefined && candidate > start ? candidate : start + 90 * 60000 };
  });
  if (!dates.length) return null;
  if (dates.some(slot => slot.start <= now && now < slot.end)) return "IN_PROGRESS";
  return dates.some(slot => slot.start > now) ? "UPCOMING" : "PAST";
}
