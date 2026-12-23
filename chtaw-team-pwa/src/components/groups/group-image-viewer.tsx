"use client";
import { useCopy } from "@/lib/i18n";
import { PrivateImage } from "@/components/private-image";
import { Modal } from "@/components/ui/dialog";
import styles from "./available-groups.module.css";

export function GroupImageViewer({ group, close, restoreFocus }: { group: { name: string; image?: string | null }; close: () => void; restoreFocus: () => void }) {
  const { t } = useCopy();
  if (!group.image) return null;
  return <Modal open className={styles.viewer} overlayClassName={styles.viewerOverlay} onOverlayPointerDown={event => { if (event.target === event.currentTarget && event.button === 0) close(); }} title={group.name} onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }} onClose={close}>
    <div className={styles.stage} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <PrivateImage src={group.image} alt={t("Photo du groupe {group}", { group: group.name })} />
    </div>
    <p className={styles.viewerHint}>{t("Pincez pour zoomer. Échap pour fermer.")}</p>
  </Modal>;
}

export function groupInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.slice(0, 2).map(word => Array.from(word)[0]).join("") : Array.from(words[0] ?? "?").slice(0, 2).join("")).toLocaleUpperCase();
}
