"use client";
import { useEffect, useRef, useState } from "react";
import { calendarService, type SessionCalendarEntry } from "@/services/calendar.service";
import { useCommunity } from "@/stores/community";

export function useStudentCalendar(month: string) {
  const owner = useCommunity(state => state.session?.userId);
  const cache = useRef(new Map<string, SessionCalendarEntry[]>());
  const [view, setView] = useState<{ owner?: string; month?: string; entries: SessionCalendarEntry[]; loading: boolean; error: boolean }>({ entries: [], loading: true, error: false });
  const retry = useRef(() => {});
  useEffect(() => { cache.current.clear(); }, [owner]);
  useEffect(() => {
    if (!owner) return;
    let active = true, flight: AbortController | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const months = cache.current;
    const load = async () => {
      flight?.abort();
      const controller = new AbortController(); flight = controller;
      setView({ owner, month, entries: months.get(month) ?? [], loading: true, error: false });
      try {
        const entries = await calendarService.month(month, controller.signal);
        if (!active || controller.signal.aborted) return;
        months.set(month, entries);
        // Bound the per-account cache while retaining recently visited months.
        if (months.size > 6) months.delete(months.keys().next().value!);
        setView({ owner, month, entries, loading: false, error: false });
      } catch {
        if (active && !controller.signal.aborted) setView({ owner, month, entries: months.get(month) ?? [], loading: false, error: true });
      }
    };
    const invalidate = () => {
      months.clear(); flight?.abort(); clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 80);
    };
    retry.current = () => { void load(); };
    const unsubscribe = useCommunity.subscribe((state, previous) => {
      if (state.polls !== previous.polls || (state.connection === "online" && previous.connection !== "online")) invalidate();
    });
    window.addEventListener("focus", invalidate);
    window.addEventListener("online", invalidate);
    if (months.has(month)) setView({ owner, month, entries: months.get(month)!, loading: false, error: false });
    else void load();
    return () => { active = false; flight?.abort(); clearTimeout(timer); unsubscribe(); window.removeEventListener("focus", invalidate); window.removeEventListener("online", invalidate); };
  }, [owner, month]);
  return { ...(view.owner === owner && view.month === month ? view : { entries: [], loading: true, error: false }), retry: () => retry.current() };
}
