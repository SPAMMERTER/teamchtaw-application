"use client";
import { Download, LockKeyhole, MoreVertical, Copy, Share, ArrowUpRight, Star, BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { useCopy } from "@/lib/i18n";
import styles from "./installation.module.css";

export function InstallationIllustration({ device }: { device: "desktop" | "android" | "ios" }) {
  const { t } = useCopy();
  return <figure className={styles.illustration} aria-label={t(device === "desktop" ? "Icône d’installation dans la barre d’adresse" : device === "android" ? "Option d’installation dans le menu Chrome" : "Bouton Partager de Safari")}>
    <div className={device === "desktop" ? styles.browser : `${styles.phone} ${device === "ios" ? styles.iphone : styles.android}`} aria-hidden="true">
      {device === "desktop" ? <div className={styles.browserTabs}><span>Team Chtaw　 ×</span><span>＋</span></div> : <div className={styles.phoneStatus}><span>10:24</span><span>●　▰</span></div>}
      {device !== "ios" && <div className={styles.address}><LockKeyhole size={12} /><span>app.teamchtaw.com</span><Star size={15} />{device === "desktop" ? <Download className={styles.highlight} size={25} /> : <MoreVertical className={styles.highlight} size={22} />}</div>}
      {device === "android" ? <div className={styles.mockMenu}><div><Download size={24} />{t("Ajouter à l’écran d’accueil")}</div></div> : <div className={styles.mockPage}><span>Team Chtaw</span><div /><div /></div>}
      {device === "desktop" && <span className={styles.tooltip}>{t("Installer l’application")}</span>}
      {device === "ios" && <><span className={styles.shareTooltip}>{t("Partager")}</span><div className={styles.safari}><ChevronLeft size={22} /><ChevronRight size={22} /><Share className={styles.highlight} size={27} /><BookOpen size={22} /><Copy size={22} /></div><div className={styles.homeIndicator} /></>}
      <ArrowUpRight className={styles.pointer} size={38} />
    </div>
    <figcaption>{t(device === "desktop" ? "Icône d’installation dans la barre d’adresse" : device === "android" ? "Option d’installation dans le menu Chrome" : "Bouton Partager de Safari")}</figcaption>
  </figure>;
}
