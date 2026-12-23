"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { MediaThumbnail } from "./media-thumbnail";
import { useCopy } from "@/lib/i18n";
import { mediaCopy } from "@/lib/media-copy";
import type { SharedMedia } from "@/services/media.service";
import styles from "./shared-media.module.css";

type Row = { top: number; height: number; month?: string; items?: SharedMedia[] };
export function mediaRows(items: SharedMedia[], columns: number, width: number, locale: string) {
  const rows: Row[] = []; let top = 0, month = "";
  const height = (width - (columns - 1) * 8) / columns;
  for (const item of items) {
    const key = item.createdAt.slice(0, 7);
    if (key !== month) {
      month = key;
      rows.push({ top, height: 42, month: new Date(key + "-01T12:00:00Z").toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" }) }); top += 42;
    }
    const last = rows.at(-1);
    if (last?.items && last.items.length < columns) last.items.push(item);
    else { rows.push({ top, height, items: [item] }); top += height + 8; }
  }
  return { rows, height: top };
}
export function MediaGrid({ items, loading, hasMore, error, loadMore, open }: {
  items: SharedMedia[]; loading: boolean; hasMore: boolean; error: boolean; loadMore: () => void;
  open: (item: SharedMedia, trigger: HTMLButtonElement) => void;
}) {
  const { t, locale } = useCopy();
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const [measure, setMeasure] = useState({ width: 360, height: 600, top: 0 });
  const sentinel = useRef<HTMLDivElement>(null);
  const columns = measure.width >= 1000 ? 6 : measure.width >= 700 ? 5 : measure.width >= 500 ? 4 : 3;
  const layout = useMemo(() => mediaRows(items, columns, measure.width, locale), [items, columns, measure.width, locale]);
  useEffect(() => {
    if (!viewport) return;
    let frame = 0;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (viewport.clientWidth) setMeasure({ width: viewport.clientWidth, height: viewport.clientHeight, top: viewport.scrollTop }); }); };
    const resize = new ResizeObserver(update); resize.observe(viewport); update();
    viewport.addEventListener("scroll", update, { passive: true });
    return () => { cancelAnimationFrame(frame); resize.disconnect(); viewport.removeEventListener("scroll", update); };
  }, [viewport]);
  useEffect(() => {
    if (!viewport || !sentinel.current || loading || error || !hasMore) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) loadMore(); }, { root: viewport, rootMargin: "400px" });
    observer.observe(sentinel.current); return () => observer.disconnect();
  }, [viewport, loading, error, hasMore, loadMore, layout.height]);
  const overscan = 400;
  const visible = layout.rows.filter(row => row.top + row.height >= measure.top - overscan && row.top <= measure.top + measure.height + overscan);
  return <div className={styles.scroll} ref={setViewport} aria-label={t(mediaCopy.title)} tabIndex={0} data-media-scroll>
    <div style={{ height: layout.height, position: "relative" }} data-media-virtual-grid data-loaded-media={items.length}>
      {visible.map(row => row.month ? <h3 className={styles.month} style={{ top: row.top, height: row.height }} key={row.top}>{row.month}</h3> :
        <div className={styles.gridRow} style={{ top: row.top, height: row.height, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} key={row.top}>
          {row.items?.map(item => <button key={item.id} type="button" className={styles.tile} data-media-id={item.id}
            aria-label={t(mediaCopy.open, { date: new Date(item.createdAt).toLocaleDateString(locale) })} onClick={event => open(item, event.currentTarget)}>
            <MediaThumbnail src={item.thumbnailUrl} />
          </button>)}
        </div>)}
    </div>
    {loading && <div className={styles.skeletonGrid} role="status" aria-label={t(mediaCopy.loading)}>{Array.from({ length: 6 }, (_, id) => <span className={styles.skeleton} key={id} />)}</div>}
    <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />
  </div>;
}
