"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, House, Search } from "lucide-react";
import { useCommunity } from "@/stores/community";
import { useNotifications } from "@/stores/notifications";
import { useCopy } from "@/lib/i18n";
import { studentPageHeaders } from "@/lib/student-page-header-copy";
import { StudentPageHeader } from "./student-page-header";
import { Avatar } from "./shared";
import { Button } from "./ui/button";
import styles from "./student-home.module.css";

export function StudentHome() {
  const store = useCommunity();
  const inbox = useNotifications();
  const notifications = inbox.owner === store.session?.userId ? inbox.items : [];
  const { t } = useCopy();
  const [search, setSearch] = useState("");
  const groups = store.groups.filter(group => group.memberIds.includes(store.session?.userId ?? ""));
  const visible = groups.filter(group => (group.isGeneral ? "Team Chtaw" : group.name).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <div className={`account-page ${styles.page}`}>
    <StudentPageHeader {...studentPageHeaders.conversations} icon={House} count={groups.length} />
    <Link className={styles.book} href="/app/calendar"><CalendarDays size={21} aria-hidden="true" /><span>{t("Réservez votre séance")}</span><ArrowRight size={19} aria-hidden="true" /></Link>
    <label className={`search-box ${styles.search}`}><Search size={18} aria-hidden="true" />
      <input type="search" aria-label={t("Rechercher un groupe")} placeholder={t("Rechercher une conversation")} value={search} onChange={event => setSearch(event.target.value)} />
    </label>
    {store.loading && !groups.length && <p role="status" className="small muted">{t("Chargement…")}</p>}
    {store.syncErrors.groups && <div role="alert"><p>{t("Actualisation impossible.")}</p><Button variant="secondary" onClick={() => void store.sync()}>{t("Réessayer")}</Button></div>}
    {[true, false].map(isGeneral => {
      const rows = visible.filter(group => group.isGeneral === isGeneral);
      if (!rows.length) return null;
      return <section key={String(isGeneral)} className={styles.section} aria-labelledby={isGeneral ? "public-group-heading" : "private-groups-heading"}>
        <h2 id={isGeneral ? "public-group-heading" : "private-groups-heading"} className={styles.caption}>{t(isGeneral ? "GROUPE PUBLIC" : "GROUPES PRIVÉS")}<span>{rows.length}</span></h2>
        <div className={styles.list}>{rows.map(group => {
          const unread = notifications.some(item => item.groupId === group.id && !item.readAt && (item.type === "MESSAGE" || item.type === "MENTION"));
          return <Link key={group.id} className={styles.group} href={`/app/groups/${group.id}`}>
            <Avatar group={group} />
            <span className={styles.name}><strong>{group.isGeneral ? "Team Chtaw" : group.name}</strong><span>{group.isGeneral ? t("Groupe général · Toute la communauté") : t("{count} membres", { count: group.memberIds.length })}</span></span>
            {unread && <span className={styles.unread} role="status" aria-label={t("Messages non lus")} />}
            <ArrowRight size={18} className={styles.arrow} aria-hidden="true" />
          </Link>;
        })}</div>
      </section>;
    })}
    {!store.loading && !store.syncErrors.groups && !visible.length && <p className={`small muted ${styles.empty}`}>{t(search ? "Aucun groupe trouvé" : "Vous n’appartenez encore à aucun groupe.")}</p>}
  </div>;
}
