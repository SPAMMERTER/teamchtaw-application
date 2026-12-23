"use client";
import { useMemo } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Check, Users } from "lucide-react";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { availableStudentSessions, sessionSlotEnd } from "@/features/student-booking";
import { useSessionClock } from "@/hooks/use-session-clock";
import { CALENDAR_TIME_ZONE } from "@/features/admin-calendar";
import { Button } from "./ui/button";
import styles from "./available-sessions.module.css";

export function AvailableSessions() {
  const store = useCommunity();
  const { t, locale } = useCopy();
  const now = useSessionClock(store.polls);
  const sessions = useMemo(() => availableStudentSessions(store.polls, store.groups, store.session?.userId ?? "", now), [store.polls, store.groups, store.session?.userId, now]);
  const date = (value: string) => new Date(value).toLocaleDateString(locale, { timeZone: CALENDAR_TIME_ZONE, weekday: "long", day: "numeric", month: "short" });
  const time = (value: number) => new Date(value).toLocaleTimeString(locale, { timeZone: CALENDAR_TIME_ZONE, hour: "2-digit", minute: "2-digit" });
  const labels = { BOOKED: "Réservée", TO_VOTE: "À voter", FULL: "Complet", CLOSED: "Fermé" };
  return <section className={styles.section} aria-labelledby="available-sessions-title">
    <div className={styles.heading}><CalendarDays size={21} aria-hidden="true" /><h2 id="available-sessions-title">{t("Séances disponibles")}</h2></div>
    {store.loading && !sessions.length && <p role="status" className="small muted">{t("Chargement…")}</p>}
    {store.syncErrors.polls && <div role="alert"><p>{t("Les séances n’ont pas pu être actualisées.")}</p><Button variant="secondary" onClick={() => void store.sync()}>{t("Réessayer")}</Button></div>}
    {!store.loading && !store.syncErrors.polls && !sessions.length && <p className={`small muted ${styles.empty}`}>{t("Aucune séance disponible pour le moment.")}</p>}
    <div className={styles.sessions}>{sessions.map(({ poll, groups, href, selected, slots }) => <article key={poll.id} className={styles.session} data-session-id={poll.id}>
      <header className={styles.sessionHeading}>
        <Link href={href} className={styles.sessionLink} aria-label={t("Consulter le sondage : {name}", { name: poll.question })}>
          <span className={styles.sessionIcon}><CalendarDays size={23} aria-hidden="true" /></span>
          <div className={styles.sessionCopy}><h3>{poll.question}</h3><span className={styles.groups}>{groups.map(group => <span className={styles.groupBadge} key={group.id}><Users size={12} aria-hidden="true" />{group.isGeneral ? "Team Chtaw" : group.name}</span>)}</span></div>
          <ArrowUpRight className={styles.sessionArrow} size={20} aria-hidden="true" />
        </Link>
      </header>
      <div className={styles.sessionBody}>
      {selected.filter(slot => sessionSlotEnd(slot) <= now).map(slot => <p key={slot.id} className={styles.previous}>{t("Votre réservation")} · {date(slot.startsAt!)} · {t("Créneau terminé")}</p>)}
      <div className={styles.slots}>{slots.map(slot => <Link key={slot.id} href={href} className={styles.slot} data-state={slot.state} aria-label={`${poll.question} · ${date(slot.startsAt!)} · ${time(Date.parse(slot.startsAt!))} – ${time(sessionSlotEnd(slot))} · ${t(labels[slot.state as keyof typeof labels])}`}>
        <span className={styles.calendarIcon}><CalendarDays size={21} aria-hidden="true" /></span>
        <span className={styles.slotContent}>
          <span className={styles.slotHeading}><strong>{date(slot.startsAt!)}</strong><span className={styles.status} data-state={slot.state}>{slot.booked && <Check size={12} aria-hidden="true" />}{t(labels[slot.state as keyof typeof labels])}</span></span>
          <span className={styles.time}>{time(Date.parse(slot.startsAt!))} – {time(sessionSlotEnd(slot))}</span>
          <span className={styles.stats}>{slot.capacity === null ? t("{count} votes", { count: slot.count }) : <>{slot.count}/{slot.capacity}<span aria-hidden="true"> · </span>{t("{count} places restantes", { count: Math.max(0, slot.capacity - slot.count) })}</>}</span>
          {slot.fill !== null && <span className={styles.progress} role="progressbar" aria-label={`${poll.question} · ${t("{count} votes", { count: slot.count })}`} aria-valuemin={0} aria-valuemax={slot.capacity!} aria-valuenow={Math.min(slot.capacity!, slot.count)}><span style={{ width: `${slot.fill}%` }} /></span>}
          {slot.booked && <span className={styles.selected}>{t("Votre créneau sélectionné")}</span>}
        </span>
        <ArrowUpRight className={styles.arrow} size={18} aria-hidden="true" />
      </Link>)}</div>
      </div>
    </article>)}</div>
  </section>;
}
