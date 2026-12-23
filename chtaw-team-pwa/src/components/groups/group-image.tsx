"use client";
import { useCopy } from "@/lib/i18n";
import { PrivateImage } from "@/components/private-image";
import { BrandLogo } from "@/components/brand-logo";
import { groupInitials } from "./group-image-viewer";
import styles from "./available-groups.module.css";

export function GroupImage({ group, onPreview }: {
  group: { name: string; image?: string | null; isGeneral?: boolean };
  onPreview: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const { t } = useCopy();
  const initials = <span className={styles.initials} aria-hidden="true">{groupInitials(group.name)}</span>;
  const fallback = group.isGeneral ? <BrandLogo className={styles.systemLogo} /> : initials;
  if (!group.image) return <span className={styles.avatar} aria-hidden="true">{fallback}</span>;
  return <button type="button" className={styles.avatar} aria-label={t("Agrandir la photo de {group}", { group: group.name })} onClick={onPreview}>
    <PrivateImage src={group.image} alt="" fallback={fallback} />
  </button>;
}
