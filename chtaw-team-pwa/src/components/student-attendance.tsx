"use client";
import { useEffect, useRef } from "react";
import { ClipboardCheck, CalendarDays, CheckCircle2, Percent, UserX } from "lucide-react";
import { StudentPageHeader } from "./student-page-header";
import { studentPageHeaders } from "@/lib/student-page-header-copy";
import { useStudentAttendance } from "@/hooks/use-student-attendance";
import { useCopy } from "@/lib/i18n";
import { Button } from "./ui/button";
import styles from "./student-attendance.module.css";

export function StudentAttendance() {
  const { t, locale, error } = useCopy();
  const history = useStudentAttendance();
  const sentinel = useRef<HTMLDivElement>(null);
  const more = useRef(history.loadMore);
  useEffect(() => { more.current = history.loadMore; }, [history.loadMore]);
  useEffect(() => {
    if (!history.hasNextPage || history.busy || history.error || typeof IntersectionObserver === "undefined" || !sentinel.current) return;
    const root = sentinel.current.closest(".workspace-content");
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) more.current(); }, { root, rootMargin: "300px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [history.hasNextPage, history.busy, history.error, history.items.length]);
  const stats = history.stats;
  const counted = stats ? stats.present + stats.absent : 0;
  const date = (value: string, timeOnly = false) => new Date(value).toLocaleString(locale, {
    timeZone: "Africa/Tunis", ...(timeOnly ? {} : { day: "numeric" as const, month: "short" as const, year: "numeric" as const }), hour: "2-digit", minute: "2-digit",
  });
  const labels = { PRESENT: "Présent", ABSENT: "Absent", PENDING: "En attente de pointage" };
  return <div className="account-page personal-attendance">
    <StudentPageHeader {...studentPageHeaders.attendance} icon={ClipboardCheck} />
    <div className="personal-stats" aria-label={t("Mes présences")}>
      {[
        { key: "counted", title: t("Séances prises en compte"), Icon: CalendarDays },
        { key: "present", title: t("Présences"), Icon: CheckCircle2 },
        { key: "absent", title: t("Absences"), Icon: UserX },
        { key: "rate", title: t("Taux de présence"), Icon: Percent },
      ].map(({ key, title, Icon }) => <div className="stat-card" key={key}><span><Icon size={18} aria-hidden="true" /> {title}</span><strong>{stats ? key === "counted" ? counted : key === "rate" ? counted ? `${Math.round(stats.present / counted * 100)}%` : "—" : stats[key as "present" | "absent"] : "…"}</strong></div>)}
    </div>
    <section className={`personal-session-section ${styles.history}`} aria-labelledby="my-attendance-history" aria-busy={history.busy}>
      <h2 id="my-attendance-history">{t("Historique de mes présences")}</h2>
      {history.loading && !history.error && <p role="status" className="small muted">{t("Chargement…")}</p>}
      <div className={styles.cards} role="list" aria-label={t("Historique de mes présences")}>{history.items.map(session => <article className={`panel ${styles.card}`} role="listitem" key={session.id}>
        <div><h3>{session.question}</h3><p className="small muted">{session.groupName}</p></div>
        <p className={styles.date}>{session.startsAt ? <time dateTime={session.startsAt}>{date(session.startsAt)}</time> : t("Date non renseignée")}{session.endsAt && <> — <time dateTime={session.endsAt}>{date(session.endsAt, session.startsAt?.slice(0, 10) === session.endsAt.slice(0, 10))}</time></>}</p>
        <span className={`badge ${styles.status} personal-status-${session.attendanceStatus.toLowerCase()}`} data-state={session.attendanceStatus}>{t(labels[session.attendanceStatus])}</span>
      </article>)}</div>
      {!history.loading && !history.error && !history.items.length && <p className="panel muted">{t("Aucune séance dans votre historique")}</p>}
      {history.error && <div role="alert"><p>{error(history.error)}</p><Button variant="secondary" onClick={history.retry}>{t("Réessayer")}</Button></div>}
      {history.busy && history.items.length > 0 && <p className="small muted" role="status">{t("Chargement…")}</p>}
      <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />
      {history.hasNextPage && !history.error && <Button variant="secondary" disabled={history.busy} onClick={history.loadMore}>{t("Charger plus")}</Button>}
      {!history.loading && !history.hasNextPage && !history.error && history.items.length > 0 && <p className="small muted" role="status">{t("Fin de l’historique")}</p>}
    </section>
  </div>;
}