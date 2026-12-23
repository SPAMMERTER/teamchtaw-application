"use client";
import { DeleteContent } from "@/components/delete-content";
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, ChartNoAxesColumn, Check, Users } from "lucide-react";
import type { Poll } from "@/types";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { attempt } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { pollStatistics, canReadPollVoters } from "@/features/poll-statistics";
import { PollVoteResults } from "../admin/poll-vote-results";
import { Modal } from "../ui/dialog";
import dialogStyles from "./poll-dialog.module.css";
import styles from "./poll-card.module.css";
export function PollCard({ poll, hideDeleteAction = false, readOnly = false }: { poll: Poll; showResults?: boolean; hideDeleteAction?: boolean; readOnly?: boolean }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [voting, setVoting] = useState(false);
  const [editing, setEditing] = useState(false);
  const store = useCommunity();
  const { t, locale } = useCopy();
  const actor = store.users.find(user => user.id === store.session?.userId);
  const mine = useMemo(() => readOnly ? undefined : poll.votes.find(v => v.userId === store.session?.userId), [poll.votes, store.session?.userId, readOnly]);
  const stats = useMemo(() => pollStatistics(poll), [poll]);
  const canView = !readOnly && canReadPollVoters(poll, actor);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const isSession = poll.type === "SESSION";
  const globallyClosed = (!!poll.status && poll.status !== "OPEN") || (isSession
    ? poll.options.every(option => !option.startsAt || Date.parse(option.startsAt) <= now)
    : (!!poll.endsAt && Date.parse(poll.endsAt) <= now) || !!poll.attendanceLockedAt);
  const closed = (!!poll.status && poll.status !== "OPEN") || (isSession
    ? !!mine?.attendanceLocked || !!poll.participationLockedUserIds?.includes(store.session?.userId ?? "") || (mine?.optionIds.length ?? 0) > 1 ||
      !!mine?.optionIds.some((id) => { const o = poll.options.find((o) => o.id === id); return !o?.startsAt || Date.parse(o.startsAt) <= now; })
    : (!!poll.endsAt && Date.parse(poll.endsAt) <= now) || !!poll.attendanceLockedAt);
  const adminSession =
    poll.type === "SESSION" &&
    store.users.find((u) => u.id === store.session?.userId)?.role !== "USER";
  const choices = editing ? selected : (mine?.optionIds ?? selected);
  return (
    <article className={`poll-card ${styles.card}${poll.type === "SESSION" ? " session-poll" : ""}`} data-can-view-votes={canView} onClick={event => {
      const target = event.target as Element;
      if (!canView || !event.currentTarget.contains(target) || target.closest("button,a,input,textarea,select,summary,[role=button],[role=menu]")) return;
      event.stopPropagation(); setResultsOpen(true);
    }}>
      <span className="eyebrow">
        {isSession ? <CalendarPlus size={17} /> : <ChartNoAxesColumn size={17} />}{" "}
        {poll.type === "SESSION" ? t("SONDAGE DE SÉANCE") : t("SONDAGE DE LA TEAM")}
      </span>
      <h3>{poll.question}</h3>
      {isSession && !!poll.groups?.length && <p className="small muted">{t("Groupes concernés")} : {poll.groups.map(group => group.name).join(" · ")}</p>}
      {!readOnly && !hideDeleteAction && <DeleteContent poll={poll} />}
      {poll.description && <p>{poll.description}</p>}
      {isSession && (mine?.optionIds.length ?? 0) > 1 && <p role="status">{t("Votes historiques multiples : contactez l’organisateur pour régulariser votre choix.")}</p>}
      {poll.status === "CANCELLED" && (
        <p role="status">{t("Séance annulée · Exclue du calcul des absences")}</p>
      )}
      <p className="tiny muted">
        {(isSession || poll.singleChoice) ? t("Une seule réponse") : t("Plusieurs réponses possibles")}
        {globallyClosed
          ? t(" · Terminé")
          : !isSession && poll.endsAt
            ? t(" · Jusqu’au {date}", { date: new Date(poll.endsAt).toLocaleString(locale) })
            : ""}
      </p>
      <span className="badge">{t(poll.status === "CANCELLED" ? "Annulé" : globallyClosed ? "Clôturé" : "Ouvert")}</span>
      <div className="poll-options">
        {stats.choices.map((o) => {
          const { count, percent } = o;
          const slotClosed = isSession && (!o.startsAt || Date.parse(o.startsAt) <= now);
          const full = isSession && o.capacity != null && count >= o.capacity;
          return (
            <button
              className={`poll-option ${styles.option} ${choices.includes(o.id) ? "selected" : ""}`}
              key={o.id}
              aria-label={o.label}
              aria-pressed={choices.includes(o.id)}
              aria-describedby={isSession ? `slot-state-${o.id}` : undefined}
              disabled={readOnly || (!!mine && !editing) || closed || voting || adminSession || slotClosed || (isSession && !mine?.optionIds.includes(o.id) && (full || o.capacity == null))}
              onClick={() =>
                setSelected(
                  (isSession || poll.singleChoice)
                    ? (isSession && selected.includes(o.id) ? [] : [o.id])
                    : selected.includes(o.id)
                      ? selected.filter((id) => id !== o.id)
                      : [...selected, o.id],
                )
              }
            >
              <span className="poll-progress" style={{ width: `${percent}%` }} aria-hidden="true" />
              <span className="poll-label">
                <span>
                  {choices.includes(o.id) ? <Check size={15} /> : <span className="radio-dot" />}
                  {o.startsAt ? (
                    <span className="session-option-text">
                      {o.label}
                      <small>
                        {new Date(o.startsAt).toLocaleString(locale, { timeZone: "Africa/Tunis" })} – {new Date(o.endsAt ?? Date.parse(o.startsAt) + 5400000).toLocaleTimeString(locale, {timeZone:"Africa/Tunis",hour:"2-digit",minute:"2-digit"})}
                        {isSession ? (o.endsAt && o.startsAt && Date.parse(o.endsAt) - Date.parse(o.startsAt) !== 5400000 ? ` · ${Math.round((Date.parse(o.endsAt) - Date.parse(o.startsAt)) / 60000)} min (historique)` : " · 1 h 30") : ""}
                      </small>
                    </span>
                  ) : (
                    o.label
                  )}
                </span>
                {isSession && <b id={`slot-state-${o.id}`}>{count} / {o.capacity ?? "?"} · {slotClosed || poll.status === "CLOSED" || poll.status === "CANCELLED" ? t("Clôturé") : full ? t("Complet") : o.capacity == null ? t("Capacité à définir") : t("Ouvert")}</b>}
                {!isSession && <b>{count} · {percent}%</b>}
              </span>
              {isSession && <span className={styles.optionStats}>{t("{count} votes",{count})} · {percent}%{o.capacity != null && <> · {t("{count} places disponibles",{count:Math.max(0,o.capacity-count)})}</>}</span>}
            </button>
          );
        })}
      </div>
      <p className={styles.caption}>{t(stats.participantCount ? "Les pourcentages représentent la part des participants, pas le taux de remplissage." : "Aucun vote pour le moment.")}</p>
      <div className={`row between ${styles.footer}`}>
        <span className="tiny muted">
          {t(stats.participantCount === 1 ? "{count} participant" : "{count} participants", { count: stats.participantCount })}
          {mine ? t(" · Vous avez voté") : ""}
          {!isSession && !poll.singleChoice && <> · {t("{count} réponses sélectionnées", {count: stats.responseCount})}</>}
        </span>
        {canView && <Button size="sm" variant="secondary" onClick={event => {event.stopPropagation();setResultsOpen(true);}}><Users size={15}/>{t("Voir les votes")}</Button>}
        {!readOnly && mine && poll.type === "SESSION" && !closed && !editing && !adminSession && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelected(mine.optionIds);
              setEditing(true);
            }}
          >{t("Modifier mon vote")}</Button>
        )}
        {!readOnly && (!mine || editing) && !closed && !adminSession && (
          <Button
            size="sm"
            disabled={(!selected.length && !(editing && isSession)) || voting}
            onClick={() => {
              setVoting(true);
              void attempt(async () => {
                await store.vote(poll.id, selected, editing);
                setEditing(false);
              }, "Votre vote a été enregistré").finally(() => setVoting(false));
            }}
          >
            {editing ? t(selected.length ? "Confirmer la modification" : "Retirer mon vote") : t("Confirmer le vote")}
          </Button>
        )}
      </div>
      {mine && poll.type === "SESSION" && (
        <p className="tiny">
          {t("Vos horaires :")}{" "}
          {poll.options
            .filter((o) => mine.optionIds.includes(o.id))
            .map(
              (o) =>
                `${o.label}${o.startsAt ? ` (${new Date(o.startsAt).toLocaleString(locale, { timeZone: "Africa/Tunis" })})` : ""}`,
            )
            .join(", ")}
        </p>
      )}
      <Modal open={resultsOpen && canView} onClose={() => setResultsOpen(false)} title={t("Résultats du sondage")} className={dialogStyles.sheet}><PollVoteResults poll={poll} paginated /></Modal>
    </article>
  );
}
