"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CalendarCheck, Plus, RefreshCw } from "lucide-react";
import { usePersonalCalendar } from "@/hooks/use-personal-calendar";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { addCalendarDays, calendarDay, calendarWeek, CALENDAR_TIME_ZONE, isCalendarDay } from "@/features/admin-calendar";
import { calendarEntriesByDay, calendarEntryPhase, calendarSlotTimes, type CalendarPhase } from "@/features/calendar-day-entries";
import type { SessionCalendarEntry } from "@/services/calendar.service";
import { StudentPageHeader } from "./student-page-header";
import { studentPageHeaders } from "@/lib/student-page-header-copy";
import { Button } from "./ui/button";
import { Modal } from "./ui/dialog";
import { SessionManagement } from "./admin/session-management";
import { PollVoteResults } from "./admin/poll-vote-results";
import { PollCard } from "./polls/poll-card";
import styles from "./student-month-calendar.module.css";
import controls from "./personal-calendar.module.css";
import { CalendarGrid, CalendarSessionCard } from "./shared-calendar";

export function PersonalCalendar({ initialWeek = "" }: { initialWeek?: string }) {
  const { entries, loading, error, refresh } = usePersonalCalendar();
  const { t, locale } = useCopy();
  const store = useCommunity();
  const actor = store.users.find(user => user.id === store.session?.userId);
  const student = actor?.role === "USER";
  const prefix = actor?.role === "COLLABORATOR" ? "/collaborator" : "/admin";
  const [selected, setSelected] = useState(() => isCalendarDay(initialWeek) ? initialWeek : calendarDay(Date.now()));
  const [mode, setMode] = useState<"month" | "week" | "day">(isCalendarDay(initialWeek) ? "week" : "month");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const [group, setGroup] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, []);
  const today = calendarDay(now), month = selected.slice(0, 7);
  const first = mode === "month" ? calendarWeek(month + "-01") : mode === "week" ? calendarWeek(selected) : selected;
  const nextMonth = new Date(month + "-01T12:00:00Z"); nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const end = addCalendarDays(nextMonth.toISOString().slice(0, 10), -1);
  const count = Math.ceil((Math.round((Date.parse(end) - Date.parse(first)) / 86400000) + 1) / 7) * 7;
  const days = Array.from({ length: mode === "month" ? count : mode === "week" ? 7 : 1 }, (_, i) => addCalendarDays(first, i));
  const byDay = useMemo(() => calendarEntriesByDay(entries, group), [entries, group]);
  const visible = byDay.get(selected) ?? [];
  const detail = entries.find(entry => entry.id === detailId);
  const detailPhase = detail ? calendarEntryPhase(detail, now) : null;
  const poll = store.polls.find(item => item.id === detail?.sessionId);
  const canManage = !student && !!poll && (actor?.role === "ADMIN" || poll.authorId === actor?.id);
  const labels: Record<CalendarPhase, string> = { UPCOMING: "À venir", IN_PROGRESS: "En cours", PAST: "Passée", CANCELLED: "Annulée" };
  const date = (value: string) => new Date(value).toLocaleString(locale, { timeZone: CALENDAR_TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const move = (offset: number) => {
    if (mode !== "month") setSelected(addCalendarDays(selected, offset * (mode === "week" ? 7 : 1)));
    else { const value = new Date(month + "-01T12:00:00Z"); value.setUTCMonth(value.getUTCMonth() + offset); const target = value.toISOString().slice(0, 7); setSelected(target === today.slice(0, 7) ? today : target + "-01"); }
  };
  const times = (entry: SessionCalendarEntry, full = false) => entry.slots.map(slot => {
    const { start, end } = calendarSlotTimes(slot);
    return <div key={slot.id}><p className="small muted">{slot.label}</p>{Number.isFinite(start) && <>
      <p className={styles.time}><time dateTime={slot.startsAt!}>{full ? date(slot.startsAt!) : new Date(start).toLocaleTimeString(locale, { timeZone: CALENDAR_TIME_ZONE, hour: "2-digit", minute: "2-digit" })}</time> – <time dateTime={new Date(end).toISOString()}>{full ? date(new Date(end).toISOString()) : new Date(end).toLocaleTimeString(locale, { timeZone: CALENDAR_TIME_ZONE, hour: "2-digit", minute: "2-digit" })}</time></p>
      <p className="small muted">{t("Durée")} : {Math.round((end - start) / 60000)} min</p>
    </>}</div>;
  });
  const businessBadge = (entry: SessionCalendarEntry) => entry.attendanceLocked ? <span className={`${styles.status} ${controls.businessBadge}`} data-state="COMPLETED">{t("Pointage effectué")}</span> : entry.status === "COMPLETED" ? <span className={`${styles.status} ${controls.businessBadge}`} data-state="COMPLETED">{t("Achevée")}</span> : null;
  if (!actor) return null;
  return <div className={`account-page ${styles.page} ${controls.page}`}>
    <StudentPageHeader {...studentPageHeaders.calendar} icon={CalendarDays} />
    {!student && <div className={controls.create}><Button asChild><Link href={`${prefix}/polls?create=session`}><Plus size={18} aria-hidden="true" />{t("Créer un sondage de séance")}</Link></Button></div>}
    {error && <div role="alert"><p>{t(error)}</p><Button onClick={refresh}>{t("Réessayer")}</Button></div>}
    <div className={controls.filters}>
      <label>{t("Vue")}<select value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="month">{t("Mois")}</option><option value="week">{t("Semaine")}</option><option value="day">{t("Jour")}</option></select></label>
      <label>{t("Groupe")}<select value={group} onChange={event => setGroup(event.target.value)}><option value="">{t("Tous les groupes")}</option>{[...new Map(entries.flatMap(entry => entry.groups).map(item => [item.id, item])).values()].map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    </div>
    <CalendarGrid selected={selected} today={today} month={month} days={days} counts={new Map([...byDay].map(([day, entries]) => [day, entries.length]))} loading={loading} move={move} onSelect={setSelected} view={mode} toolbarClassName={controls.navigation} navigationActions={<>
      <Button className={controls.today} variant="secondary" onClick={() => { const current = Date.now(); setNow(current); setSelected(calendarDay(current)); }}><CalendarCheck size={16} aria-hidden="true" />{t("Aujourd’hui")}</Button>
      <Button size="icon" variant="secondary" aria-label={t("Actualiser")} title={t("Actualiser")} disabled={loading} onClick={refresh}><RefreshCw size={18} aria-hidden="true" className={loading ? controls.spinning : undefined} /></Button>
    </>} />
    <section className={styles.details} aria-labelledby="personal-calendar-date" aria-busy={loading}>
      <h2 id="personal-calendar-date" aria-live="polite">{t("Séances du {date}", { date: new Date(selected + "T12:00:00Z").toLocaleDateString(locale.startsWith("en") ? "en-US" : locale, { timeZone: CALENDAR_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }) })}</h2>
      {loading && <p role="status" className="small muted">{t("Chargement…")}</p>}
      {visible.map(entry => { const phase = calendarEntryPhase(entry, now)!; return <CalendarSessionCard key={entry.sessionId} title={entry.title} state={phase} label={t(labels[phase])} groups={entry.groups.map(item => item.name).join(" · ")} organizer={`${entry.organizer.firstName} ${entry.organizer.lastName}`}>
        {businessBadge(entry)}{times(entry)}<Button variant="secondary" onClick={() => { setDetailId(entry.id); setManage(false); }}>{t("Détails et créneaux")}</Button>
      </CalendarSessionCard>; })}
      {!visible.length && !loading && !error && <p className={controls.empty}>{t("Aucune séance pour cette journée")}</p>}
    </section>
    {detail && !manage && <Modal open title={t("Détails et créneaux")} onClose={() => setDetailId(null)}><h3>{detail.title}</h3><p>{detail.description}</p><p>{detail.groups.map(item => item.name).join(" · ")}</p><p>{t("Organisateur")} : {detail.organizer.firstName} {detail.organizer.lastName}</p>{detailPhase && <p className="small muted">{t("Statut global")} : <span className={styles.status} data-state={detailPhase}>{t(labels[detailPhase])}</span></p>}{businessBadge(detail)}{times(detail, true)}{student && poll && <PollCard poll={poll} hideDeleteAction />}{!student && poll && <PollVoteResults poll={poll} />}{canManage && <Button onClick={() => { setManage(true); }}>{t("Gérer la séance")}</Button>}</Modal>}
    {manage && poll && <SessionManagement poll={poll} close={() => setManage(false)} />}
  </div>;
}
