"use client";
import { useEffect, useState } from "react";
import type { AppNotification } from "@/services/notifications.service";
import type { Poll } from "@/types";
import { sessionSlotEnd } from "@/features/student-booking";

export function useNotificationClock(items: AppNotification[], polls: Poll[]) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) setNow(Date.now()); });
    return () => { active = false; };
  }, [items, polls]);
  useEffect(() => {
    let active = true;
    const update = () => { if (active) setNow(Date.now()); };
    const current = Date.now();
    const boundaries = [...items.map(item => Date.parse(item.pinUntil ?? "")), ...polls.filter(poll => poll.type === "SESSION").flatMap(poll => poll.options.map(sessionSlotEnd))];
    const next = boundaries.reduce((next, value) => value > current && value < next ? value : next, Infinity);
    const timer = Number.isFinite(next) ? setTimeout(update, Math.min(2147483647, Math.max(1, next - current + 1))) : undefined;
    window.addEventListener("focus", update); document.addEventListener("visibilitychange", update);
    return () => { active = false; clearTimeout(timer); window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, [items, polls, now]);
  return now;
}
