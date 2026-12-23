"use client";
import { useEffect, useRef, useState } from "react";
import { attendanceService, type StudentAttendanceBatch, type StudentAttendanceCard } from "@/services/attendance.service";
import { useCommunity } from "@/stores/community";

interface View {
  owner?: string; items: StudentAttendanceCard[]; stats?: StudentAttendanceBatch["stats"];
  loading: boolean; busy: boolean; error: string; hasNextPage: boolean;
}
const initial: View = { items: [], loading: true, busy: false, error: "", hasNextPage: false };

export function useStudentAttendance() {
  const owner = useCommunity(state => state.session?.userId);
  const [view, setView] = useState<View>(initial);
  const actions = useRef({ more: () => {}, retry: () => {} });
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    const items = new Map<string, StudentAttendanceCard>();
    let stats: StudentAttendanceBatch["stats"], cursor: string | null = null;
    let loaded = false, hasNextPage = false, busy = false, failure = "", reset = false;
    const changed = new Set<string>();
    let retry = () => { void load(); };
    const valid = () => !controller.signal.aborted && useCommunity.getState().session?.userId === owner;
    const publish = () => {
      if (valid()) setView({ owner, items: [...items.values()].sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.id.localeCompare(a.id)), stats,
        loading: !loaded && !failure, busy, error: failure, hasNextPage });
    };
    const fetch = async (filters: Parameters<typeof attendanceService.studentHistory>[0]) => {
      const result = await attendanceService.studentHistory(filters, controller.signal);
      if (result.userId !== owner) throw Error("La session a changé.");
      return result;
    };
    const merge = (result: StudentAttendanceBatch) => {
      for (const item of result.items) items.set(item.id, item);
      if (result.stats) stats = result.stats;
    };
    async function load() {
      if (!valid() || busy || (loaded && !hasNextPage)) return;
      busy = true; failure = ""; publish();
      try {
        const result = await fetch({ cursor: cursor ?? undefined, includeStats: !loaded });
        if (!valid()) return;
        merge(result); cursor = result.nextCursor; hasNextPage = result.hasNextPage; loaded = true;
      } catch (reason) {
        if (!valid()) return;
        failure = reason instanceof Error ? reason.message : "Une erreur est survenue.";
        retry = () => { void load(); };
      } finally { busy = false; publish(); if (!failure) void flush(); }
    }
    async function flush() {
      if (!valid() || busy || !loaded || (!reset && !changed.size)) return;
      busy = true; failure = ""; publish();
      const reconnect = reset; reset = false;
      const ids = reconnect ? [...items.keys()] : [...changed]; changed.clear();
      try {
        if (reconnect) {
          const first = await fetch({ includeStats: true });
          if (!valid()) return;
          const hasNewSessions = first.items.some(item => !items.has(item.id));
          merge(first);
          if (hasNewSessions || items.size <= 10) { cursor = first.nextCursor; hasNextPage = first.hasNextPage; }
        }
        for (let offset = 0; offset < ids.length; offset += 10) {
          const batchIds = ids.slice(offset, offset + 10);
          const result = await fetch({ ids: batchIds, includeStats: !reconnect && offset === 0 });
          if (!valid()) return;
          for (const id of batchIds) items.delete(id);
          merge(result);
        }
      } catch (reason) {
        if (!valid()) return;
        reset ||= reconnect;
        for (const id of ids) changed.add(id);
        failure = reason instanceof Error ? reason.message : "Une erreur est survenue.";
        retry = () => { void flush(); };
      } finally { busy = false; publish(); if (!failure) void flush(); }
    }
    const refresh = () => { reset = true; void flush(); };
    const unsubscribe = useCommunity.subscribe((state, previous) => {
      if (!valid()) return;
      if (state.connection === "online" && previous.connection !== "online") refresh();
      if (state.polls !== previous.polls) {
        const before = new Map(previous.polls.map(poll => [poll.id, poll]));
        for (const poll of state.polls) { if (before.get(poll.id) !== poll) changed.add(poll.id); before.delete(poll.id); }
        for (const id of before.keys()) changed.add(id);
        // Shared-group events and burst corrections are coalesced before fetching.
        queueMicrotask(() => { void flush(); });
      }
    });
    actions.current = { more: () => { void load(); }, retry: () => retry() };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    void load();
    return () => { controller.abort(); unsubscribe(); window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); };
  }, [owner]);
  return { ...(view.owner === owner ? view : initial), loadMore: () => actions.current.more(), retry: () => actions.current.retry() };
}
