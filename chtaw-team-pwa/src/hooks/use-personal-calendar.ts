"use client";
import { useEffect, useState } from "react";
import { calendarService, type SessionCalendarEntry } from "@/services/calendar.service";
import { useCommunity } from "@/stores/community";

export function usePersonalCalendar() {
  const owner = useCommunity(state => state.session?.userId);
  const polls = useCommunity(state => state.polls);
  const [version, refresh] = useState(0);
  const [state, setState] = useState<{ owner?: string; entries: SessionCalendarEntry[]; loading: boolean; error: string }>({ entries: [], loading: true, error: "" });
  useEffect(() => {
    const update = () => refresh(value => value + 1);
    const timer = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); window.removeEventListener("online", update); };
  }, []);
  useEffect(() => {
    if (!owner) return;
    let active = true;
    const controller = new AbortController();
    queueMicrotask(() => { if (active) setState(previous => ({ owner, entries: previous.owner === owner ? previous.entries : [], loading: true, error: "" })); });
    calendarService.all(controller.signal).then(entries => {
      if (active) setState({ owner, entries, loading: false, error: "" });
    }).catch(() => {
      if (active) setState(previous => ({ owner, entries: previous.owner === owner ? previous.entries : [], loading: false, error: "Le calendrier n’a pas pu être actualisé." }));
    });
    return () => { active = false; controller.abort(); };
  }, [owner, polls, version]);
  return { ...(state.owner === owner ? state : { entries: [], loading: Boolean(owner), error: "" }), refresh: () => refresh(value => value + 1) };
}
