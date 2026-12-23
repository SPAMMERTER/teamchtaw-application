"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import { useCopy } from "@/lib/i18n";
import { mediaCopy } from "@/lib/media-copy";
import type { SharedMedia } from "@/services/media.service";
import { PrivateImage } from "@/components/private-image";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import styles from "./shared-media.module.css";

export function MediaViewer({ item, close, previous, next, restoreFocus }: {
  item: SharedMedia; close: () => void; previous?: () => void; next?: () => void; restoreFocus?: () => void;
}) {
  const { t, locale } = useCopy();
  const [zoomState, setZoom] = useState({ id: item.id, value: 1 });
  const zoom = zoomState.id === item.id ? zoomState.value : 1;
  const start = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && previous) { event.preventDefault(); previous(); }
      if (event.key === "ArrowRight" && next) { event.preventDefault(); next(); }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [previous, next]);
  const date = new Date(item.createdAt).toLocaleString(locale, { dateStyle: "long", timeStyle: "short" });
  return <Modal open title={t(mediaCopy.original)} className={styles.viewer} overlayClassName={styles.viewerOverlay}
    onClose={close} onCloseAutoFocus={restoreFocus ? event => { event.preventDefault(); restoreFocus(); } : undefined}
    onOverlayPointerDown={event => { if (event.target === event.currentTarget && event.button === 0) close(); }}>
    <div className={styles.viewerMeta}><time dateTime={item.createdAt}>{date}</time>{item.sender && <span>{item.sender.firstName} {item.sender.lastName}</span>}</div>
    <div className={styles.stage} style={{ touchAction: zoom === 1 ? "pan-y pinch-zoom" : "pan-x pan-y pinch-zoom" }} onPointerDown={event => {
      start.current = event.isPrimary && zoom === 1 ? { x: event.clientX, y: event.clientY } : null;
    }} onPointerCancel={() => { start.current = null; }} onPointerUp={event => {
      const origin = start.current; start.current = null;
      if (!origin || Math.abs(event.clientY - origin.y) > 60) return;
      if (event.clientX - origin.x > 60) previous?.();
      if (origin.x - event.clientX > 60) next?.();
    }}>
      <div className={styles.zoomSurface} style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
        <PrivateImage key={item.id} src={item.originalUrl} alt={t(mediaCopy.original)} draggable={false} />
      </div>
    </div>
    <div className={styles.viewerControls}>
      <Button size="icon" variant="secondary" aria-label={t(mediaCopy.previous)} disabled={!previous} onClick={previous}><ChevronLeft size={20} /></Button>
      <Button size="icon" variant="secondary" aria-label={t(zoom === 1 ? mediaCopy.zoom : mediaCopy.resetZoom)} onClick={() => setZoom({ id: item.id, value: zoom === 1 ? 2 : 1 })}>{zoom === 1 ? <ZoomIn size={20} /> : <ZoomOut size={20} />}</Button>
      <Button size="icon" variant="secondary" aria-label={t(mediaCopy.next)} disabled={!next} onClick={next}><ChevronRight size={20} /></Button>
    </div>
  </Modal>;
}
