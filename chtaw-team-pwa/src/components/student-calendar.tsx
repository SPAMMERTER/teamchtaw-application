"use client";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { addCalendarDays, calendarDay, calendarWeek, CALENDAR_TIME_ZONE } from "@/features/admin-calendar";
import { useStudentCalendar } from "@/hooks/use-student-calendar";
import { Button } from "./ui/button";
import { StudentPageHeader } from "./student-page-header";
import { studentPageHeaders } from "@/lib/student-page-header-copy";
import { CalendarGrid, CalendarSessionCard } from "./shared-calendar";
import styles from "./student-month-calendar.module.css";
import { AvailableSessions } from "./available-sessions";

function MonthlyCalendar() {
  const { t, locale } = useCopy();
  const english = locale.startsWith("en");
  const [now, setNow] = useState(() => Date.now());
  const today = calendarDay(now);
  const [selected, setSelected] = useState(() => calendarDay(Date.now()));
  const month = selected.slice(0, 7);
  const { entries, loading, error, retry } = useStudentCalendar(month);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  const byDay = useMemo(() => {
    const days = new Map<string, typeof entries>();
    const seen = new Set<string>();
    for (const entry of entries) {
      const slot = entry.slots.find(slot => slot.id === entry.selectedSlotId);
      if (!slot?.startsAt || seen.has(entry.sessionId)) continue;
      seen.add(entry.sessionId);
      const day = calendarDay(slot.startsAt);
      days.set(day, [...(days.get(day) ?? []), entry]);
    }
    for (const rows of days.values()) rows.sort((a, b) => (a.slots[0]?.startsAt ?? "").localeCompare(b.slots[0]?.startsAt ?? ""));
    return days;
  }, [entries]);
  const first = calendarWeek(month + "-01");
  const next = new Date(month + "-01T12:00:00Z"); next.setUTCMonth(next.getUTCMonth() + 1);
  const end = addCalendarDays(next.toISOString().slice(0, 10), -1);
  const count = Math.ceil((Math.round((Date.parse(end) - Date.parse(first)) / 86400000) + 1) / 7) * 7;
  const days = Array.from({ length: count }, (_, i) => addCalendarDays(first, i));
  const formatDay = (day: string, options: Intl.DateTimeFormatOptions) => new Date(day + "T12:00:00Z").toLocaleDateString(english ? "en-US" : locale, { timeZone: CALENDAR_TIME_ZONE, ...options });
  const move = (offset: number) => {
    const value = new Date(month + "-01T12:00:00Z"); value.setUTCMonth(value.getUTCMonth() + offset);
    const target = value.toISOString().slice(0, 7);
    setSelected(target === today.slice(0, 7) ? today : target + "-01");
  };
  return <div className={`account-page ${styles.page}`}>
    <StudentPageHeader {...studentPageHeaders.calendar} icon={CalendarDays} />
    <AvailableSessions />
    <h2 className={styles.calendarTitle}>{t("Mon calendrier")}</h2>
    <CalendarGrid selected={selected} today={today} month={month} days={days} counts={new Map([...byDay].map(([day, entries]) => [day, entries.length]))} loading={loading} move={move} onSelect={setSelected} />
    <section className={styles.details} aria-labelledby="student-calendar-date">
      <h2 id="student-calendar-date" aria-live="polite">{english ? "Sessions on " : "Séances du "}{formatDay(selected, { day: "numeric", month: "long", year: "numeric" })}</h2>
      {loading && <p role="status" className="small muted">{t("Chargement…")}</p>}
      {error && <div role="alert"><p>{t("Le calendrier n’a pas pu être actualisé.")}</p><Button variant="secondary" onClick={retry}>{t("Réessayer")}</Button></div>}
      {!loading && !error && !byDay.get(selected)?.length && <p className={`small muted ${styles.empty}`}>{english ? "No sessions on this day." : "Aucune séance ce jour-là."}</p>}
      {(byDay.get(selected) ?? []).map(entry => {
        const slot = entry.slots.find(slot => slot.id === entry.selectedSlotId)!;
        const start = Date.parse(slot.startsAt!);
        const finish = slot.endsAt ? Date.parse(slot.endsAt) : start + 90 * 60000;
        const state = entry.status === "CANCELLED" ? "CANCELLED" : entry.status === "COMPLETED" || finish <= now ? "COMPLETED" : start <= now ? "IN_PROGRESS" : "UPCOMING";
        const labels = english ? { UPCOMING: "Upcoming", IN_PROGRESS: "In progress", COMPLETED: "Completed", CANCELLED: "Cancelled" } : { UPCOMING: "À venir", IN_PROGRESS: "En cours", COMPLETED: "Achevée", CANCELLED: "Annulée" };
        const time = (value: number) => new Date(value).toLocaleTimeString(locale, { timeZone: CALENDAR_TIME_ZONE, hour: "2-digit", minute: "2-digit" });
        return <CalendarSessionCard key={entry.sessionId} title={entry.title} state={state} label={labels[state]} groups={entry.groups.map(group => group.name).join(" · ")} organizer={`${entry.organizer.firstName} ${entry.organizer.lastName}`}>
          <p className={styles.time}><time dateTime={slot.startsAt!}>{time(start)}</time><span aria-hidden="true"> – </span><time dateTime={new Date(finish).toISOString()}>{time(finish)}</time></p>
        </CalendarSessionCard>;
      })}
    </section>
  </div>;
}
export function StudentCalendar() {
  const student = useCommunity(state => state.users.find(user => user.id === state.session?.userId)?.role === "USER");
  return student ? <MonthlyCalendar /> : null;
}
