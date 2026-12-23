"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Images } from "lucide-react";
import { useMediaGallery } from "@/hooks/use-media-gallery";
import { useCopy } from "@/lib/i18n";
import { mediaCopy, photoCount } from "@/lib/media-copy";
import type { SharedMedia } from "@/services/media.service";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { MediaThumbnail } from "./media-thumbnail";
import { MediaGrid } from "./media-grid";
import { MediaViewer } from "./media-viewer";
import styles from "./shared-media.module.css";

export function SharedMoments({ groupId, name }: { groupId: string; name: string }) {
  const { t, locale } = useCopy();
  const gallery = useMediaGallery(groupId);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<SharedMedia | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const photoTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (open && !gallery.items.length && !gallery.loading && !gallery.error && gallery.hasMore) void gallery.loadMore();
  }, [open, gallery.items.length, gallery.loading, gallery.error, gallery.hasMore, gallery.loadMore]);
  const items = open ? gallery.items : gallery.summary?.items ?? [];
  const index = selected ? items.findIndex(item => item.id === selected.id) : -1;
  const current = selected && items.find(item => item.id === selected.id);
  useEffect(() => {
    if (open && selected && index >= items.length - 3 && gallery.hasMore && !gallery.loading && !gallery.error) void gallery.loadMore();
  }, [open, selected, index, items.length, gallery.hasMore, gallery.loading, gallery.error, gallery.loadMore]);
  if (gallery.denied) return <p role="alert">{t(mediaCopy.denied)}</p>;
  return <section className={styles.preview} aria-label={t(mediaCopy.moments)}>
    <div className={styles.heading}><h3>{t(mediaCopy.moments)}</h3>{gallery.summary && <span className={styles.count}>{photoCount(gallery.summary.total, locale)}</span>}
      <Button size="sm" variant="ghost" onClick={event => { trigger.current = event.currentTarget; setOpen(true); }}>{t(mediaCopy.all)}</Button></div>
    {gallery.error && <div className={styles.error} role="alert"><p>{t(mediaCopy.error)}</p><Button size="sm" variant="secondary" onClick={() => void gallery.refresh()}>{t(mediaCopy.retry)}</Button></div>}
    {!gallery.summary && !gallery.error && <div className={styles.previewGrid} role="status" aria-label={t(mediaCopy.loading)}>{[0, 1, 2].map(id => <span className={styles.skeleton} key={id} />)}</div>}
    {gallery.summary?.total === 0 && <div className={styles.empty}><Images size={28} aria-hidden="true" /><p>{t(mediaCopy.empty)}</p></div>}
    <div className={styles.previewGrid}>{gallery.summary?.items.map((item, index) => {
      const extra = index === 2 ? gallery.summary!.total - 3 : 0;
      return <button type="button" key={item.id} className={styles.tile} aria-label={extra > 0 ? t(mediaCopy.more, { count: extra }) : t(mediaCopy.open, { date: new Date(item.createdAt).toLocaleDateString(locale) })} onClick={event => {
        photoTrigger.current = event.currentTarget;
        if (extra > 0) setOpen(true); else setSelected(item);
      }}><MediaThumbnail src={item.thumbnailUrl} />{extra > 0 && <span className={styles.more}>+{new Intl.NumberFormat(locale).format(extra)}</span>}</button>;
    })}</div>
    {open && <Modal open title={t(mediaCopy.title)} onClose={() => { setSelected(null); setOpen(false); }} className={styles.gallery} overlayClassName={styles.galleryOverlay} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
      <div className={styles.galleryHeading}><Button size="icon" variant="secondary" aria-label={t(mediaCopy.back)} onClick={() => { setSelected(null); setOpen(false); }}><ArrowLeft size={20} /></Button><div><h3>{name}</h3>{gallery.summary && <p>{photoCount(gallery.summary.total, locale)}</p>}</div></div>
      {!gallery.loading && !gallery.error && gallery.summary?.total === 0 && <div className={styles.empty}><Images size={32} /><p>{t(mediaCopy.empty)}</p></div>}
      <MediaGrid items={gallery.items} loading={gallery.loading} hasMore={gallery.hasMore} error={gallery.error} loadMore={() => void gallery.loadMore()} open={(item, element) => { photoTrigger.current = element; setSelected(item); }} />
      {gallery.error && <div className={styles.error} role="alert"><p>{t(mediaCopy.error)}</p><Button variant="secondary" onClick={() => { void gallery.refresh(); void gallery.loadMore(); }}>{t(mediaCopy.retry)}</Button></div>}
    </Modal>}
    {current && <MediaViewer item={current} close={() => setSelected(null)} restoreFocus={() => {
      if (photoTrigger.current?.isConnected) photoTrigger.current.focus({ preventScroll: true }); else trigger.current?.focus({ preventScroll: true });
    }} previous={index > 0 ? () => setSelected(items[index - 1] ?? null) : undefined} next={index >= 0 && index < items.length - 1 ? () => {
      setSelected(items[index + 1] ?? null);
      if (open && index >= items.length - 3 && gallery.hasMore) void gallery.loadMore();
    } : undefined} />}
  </section>;
}
