"use client";
import type { LucideIcon } from "lucide-react";
import { useCopy } from "@/lib/i18n";
import styles from "./student-page-header.module.css";

export function StudentPageHeader({ introduction, title, description, icon: Icon, count, children }: {
  introduction: string;
  title: string;
  description: string;
  icon: LucideIcon;
  count?: number;
  children?: React.ReactNode;
}) {
  const { t } = useCopy();
  return <header className={styles.header} data-student-page-header>
    <div className={styles.copy}>
      <p className={styles.introduction}>{t(introduction)}</p>
      <div className={styles.titleRow}>
        <h1 className={styles.title}>{t(title)}<span className={styles.dot} aria-hidden="true">.</span></h1>
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </div>
      <p className={styles.description}>{t(description)}</p>
      {children && <div className={styles.extras}>{children}</div>}
    </div>
    <div className={styles.illustration} aria-hidden="true">
      <span className={styles.circle} /><span className={styles.diamond} /><span className={styles.spark} />
      <span className={styles.icon}><Icon strokeWidth={1.7} /></span>
    </div>
  </header>;
}
