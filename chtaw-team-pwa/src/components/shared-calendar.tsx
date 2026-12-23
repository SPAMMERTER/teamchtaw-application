"use client";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCopy } from "@/lib/i18n";
import { CALENDAR_TIME_ZONE } from "@/features/admin-calendar";
import { Button } from "./ui/button";
import styles from "./student-month-calendar.module.css";

export function CalendarGrid({ selected, today, month, days, counts, loading, move, onSelect, controls, navigationActions, toolbarClassName, view = "month" }: {
 selected: string; today: string; month: string; days: string[]; counts: Map<string, number>; loading: boolean;
 move: (offset: number) => void; onSelect: (day: string) => void; controls?: ReactNode; navigationActions?: ReactNode; toolbarClassName?: string; view?: "month" | "week" | "day";
}) {
 const { t, locale } = useCopy();
 const english = locale.startsWith("en");
 const formatDay = (day: string, options: Intl.DateTimeFormatOptions) => new Date(day + "T12:00:00Z").toLocaleDateString(english ? "en-US" : locale, { timeZone: CALENDAR_TIME_ZONE, ...options });
 return (<section className={`panel ${styles.calendar}`} aria-label={t("Mon calendrier")} aria-busy={loading}>
      <div className={[styles.toolbar, toolbarClassName].filter(Boolean).join(" ")}>
        <h2 aria-live="polite">{formatDay(selected, { month: "long", year: "numeric" })}</h2>
        <div className={styles.arrows}>
          {navigationActions}
          <Button size="icon" variant="secondary" aria-label={t("Période précédente")} onClick={() => move(-1)}><ChevronLeft size={18} /></Button>
          <Button size="icon" variant="secondary" aria-label={t("Période suivante")} onClick={() => move(1)}><ChevronRight size={18} /></Button>
        </div>
      </div>
      {controls}
      <div className={styles.grid} data-view={view}>
        {view !== "day" && days.slice(0, 7).map(day => <span className={styles.weekday} key={day} aria-hidden="true">{formatDay(day, { weekday: "short" })}</span>)}
        {days.map(day => <button type="button" key={day} className={styles.day} data-day={day} data-outside={day.slice(0, 7) !== month} data-today={day === today} data-has-sessions={!!counts.get(day)} aria-current={day === today ? "date" : undefined} aria-pressed={selected === day} aria-label={formatDay(day, { dateStyle: "full" })} onClick={() => onSelect(day)}>
          <span>{Number(day.slice(8))}</span>
          {!!counts.get(day) && <span className={styles.counter} aria-label={english ? `${counts.get(day)!} sessions` : `${counts.get(day)!} séances`}>{counts.get(day)!}</span>}
        </button>)}
      </div>
    </section>);
}

export function CalendarSessionCard({ title, state, label, groups, organizer, children }: { title: string; state: string; label: string; groups: string; organizer: string; children: ReactNode }) {
 const { t } = useCopy();
 return <article className={styles.session} data-state={state}>
   <div className={styles.sessionHeading}><h3>{title}</h3><span className={styles.status} data-state={state}>{label}</span></div>
   <p className={styles.groups}>{groups}</p>
   <p className="small muted">{t("Organisateur")} : {organizer}</p>
   {children}
 </article>;
}
