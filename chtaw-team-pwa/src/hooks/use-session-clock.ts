"use client";
import { useEffect, useState } from "react";
import type { Poll } from "@/types";
import { sessionSlotEnd } from "@/features/student-booking";

export function useSessionClock(polls: Poll[]) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) setNow(Date.now()); });
    return () => { active = false; };
  }, [polls]);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const current = Date.now();
    const boundaries = polls.filter(poll => poll.type === "SESSION").flatMap(poll => poll.options.flatMap(option => [Date.parse(option.startsAt ?? ""), sessionSlotEnd(option)]));
    const next = boundaries.reduce((next, value) => value > current && value < next ? value : next, Infinity);
    const timer = Number.isFinite(next) ? setTimeout(update, Math.min(2147483647, Math.max(1, next - current + 1))) : undefined;
    // Resume correctly after mobile/background timer throttling.
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, [polls, now]);
  return now;
}
