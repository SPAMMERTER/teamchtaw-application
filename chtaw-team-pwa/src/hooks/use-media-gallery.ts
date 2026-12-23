"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/services/api-client";
import { mediaChanges, mediaService, type MediaSummary, type SharedMedia } from "@/services/media.service";
import { useCommunity } from "@/stores/community";

export function mergeMedia(current: SharedMedia[], incoming: SharedMedia[]) {
  return [...new Map([...current, ...incoming].map(item => [item.id, item])).values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}
export function useMediaGallery(groupId: string) {
  const owner = useCommunity(state => state.session);
  const [summary, setSummary] = useState<MediaSummary>();
  const [items, setItems] = useState<SharedMedia[]>([]);
  const [error, setError] = useState(false);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const scope = useRef<{ controller: AbortController; version: number }>(null);
  const pagination = useRef({ cursor: null as string | null, started: false, hasMore: true, busy: false, open: false });
  const removed = useRef(new Set<string>());
  const headDirty = useRef(false);
  const refreshing = useRef(false);
  const refreshAgain = useRef(false);
  const fail = useCallback((reason: unknown) => {
    if (reason instanceof DOMException && reason.name === "AbortError") return;
    if (reason instanceof ApiError && [401, 403, 404, 409].includes(reason.status)) {
      setSummary(undefined); setItems([]); setDenied(true); pagination.current.hasMore = false;
    }
    setError(true);
  }, []);
  const valid = useCallback((current: NonNullable<typeof scope.current>) => scope.current === current && !current.controller.signal.aborted && current.version === api.getSessionVersion(), []);
  const refresh = useCallback(async (): Promise<void> => {
    const current = scope.current;
    if (!current || !valid(current)) return;
    if (refreshing.current) { refreshAgain.current = true; return; }
    refreshing.current = true;
    try {
      const next = await mediaService.summary(groupId, current.controller.signal);
      if (!valid(current)) return;
      setSummary({ ...next, items: next.items.filter(item => !removed.current.has(item.id)) }); setError(false);
      if (pagination.current.open && pagination.current.started && !pagination.current.busy) {
        const head = await mediaService.page(groupId, null, current.controller.signal);
        if (valid(current)) { headDirty.current = false; setItems(previous => mergeMedia(previous, head.items.filter(item => !removed.current.has(item.id)))); }
      } else if (pagination.current.open && pagination.current.started) {
        headDirty.current = true;
      }
    } catch (reason) { if (valid(current)) fail(reason); }
    finally {
      if (valid(current)) {
        refreshing.current = false;
        if (refreshAgain.current) { refreshAgain.current = false; queueMicrotask(() => void refresh()); }
      }
    }
  }, [groupId, valid, fail]);
  const loadMore = useCallback(async () => {
    const current = scope.current, paging = pagination.current;
    if (!current || !valid(current) || paging.busy || !paging.hasMore) return;
    paging.open = true; paging.busy = true; setLoading(true); setError(false);
    const cursor = paging.cursor;
    try {
      const page = await mediaService.page(groupId, cursor, current.controller.signal);
      if (!valid(current)) return;
      if (page.hasMore && (!page.nextCursor || page.nextCursor === cursor)) throw Error("Invalid pagination");
      setItems(previous => mergeMedia(previous, page.items.filter(item => !removed.current.has(item.id))));
      paging.cursor = page.nextCursor; paging.hasMore = page.hasMore; paging.started = true;
      setHasMore(page.hasMore);
    } catch (reason) { if (valid(current)) fail(reason); }
    finally { if (valid(current)) { paging.busy = false; setLoading(false); if (headDirty.current) void refresh(); } }
  }, [groupId, valid, fail, refresh]);
  useEffect(() => {
    const current = { controller: new AbortController(), version: api.getSessionVersion() };
    scope.current = current;
    removed.current.clear(); refreshing.current = false; headDirty.current = false;
    pagination.current = { cursor: null, started: false, hasMore: true, busy: false, open: false };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => { scope.current?.controller.abort(); setItems([]); setSummary(undefined); setDenied(true); };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { void refresh(); }, 120); };
    const unsubscribe = mediaChanges.subscribe(event => {
      if (event.groupId && event.groupId !== groupId) return;
      if (event.removedGroup) { reset(); return; }
      if (event.reset) {
        const open = pagination.current.open;
        scope.current?.controller.abort();
        scope.current = { controller: new AbortController(), version: api.getSessionVersion() };
        pagination.current = { cursor: null, started: false, hasMore: true, busy: false, open };
        refreshing.current = false; refreshAgain.current = false;
        setItems([]); setLoading(false); setHasMore(true); setError(false);
      }
      if (event.item && !removed.current.has(event.item.id)) {
        const item = event.item;
        if (pagination.current.open) setItems(previous => mergeMedia(previous, [item]));
      }
      if (event.removedId) {
        removed.current.add(event.removedId);
        setItems(previous => previous.filter(item => item.id !== event.removedId));
        setSummary(previous => previous ? { ...previous, items: previous.items.filter(item => item.id !== event.removedId) } : previous);
      }
      schedule();
    });
    const clear = api.onClear(reset);
    queueMicrotask(() => { if (valid(current)) { setItems([]); setSummary(undefined); setDenied(false); setHasMore(true); void refresh(); } });
    window.addEventListener("focus", schedule); window.addEventListener("online", schedule);
    return () => { current.controller.abort(); scope.current?.controller.abort(); clearTimeout(timer); unsubscribe(); clear(); window.removeEventListener("focus", schedule); window.removeEventListener("online", schedule); };
  }, [groupId, owner, refresh, valid]);
  return { summary, items, error, denied, loading, hasMore, refresh, loadMore };
}
