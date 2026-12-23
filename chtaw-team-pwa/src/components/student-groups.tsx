"use client";
import { StudentPageHeader } from "./student-page-header";
import { studentPageHeaders } from "@/lib/student-page-header-copy";
import { useRef, useState } from "react";
import Link from "next/link";
import { UsersRound, LockKeyhole, ShieldCheck, Check, MessageCircle } from "lucide-react";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { AvailableGroups } from "./groups/available-groups";
import { GroupImage } from "./groups/group-image";
import { GroupImageViewer } from "./groups/group-image-viewer";
import { Button } from "./ui/button";
import styles from "./groups/available-groups.module.css";

export function StudentGroups() {
  const store = useCommunity();
  const { t, error } = useCopy();
  const actor = store.users.find(user => user.id === store.session?.userId);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const photoTrigger = useRef<HTMLButtonElement | null>(null);
  if (actor?.role !== "USER") return null;
  const groups = store.groups.filter(group => group.memberIds.includes(actor.id));
  const photo = groups.find(group => group.id === photoId);
  return <div className="account-page">
    <StudentPageHeader {...studentPageHeaders.groups} icon={UsersRound} />
    <section className={`personal-session-section ${styles.showcase}`} aria-labelledby="student-my-groups">
      <div className={styles.sectionHeading}><h2 id="student-my-groups">{t("Mes groupes")}</h2><span className={styles.count}>{groups.length}</span></div>
      {store.loading && <p role="status">{t("Chargement…")}</p>}
      {store.syncErrors.groups && <div role="alert"><p>{error(store.syncErrors.groups)}</p><Button onClick={() => void store.sync()}>{t("Réessayer")}</Button></div>}
      {!store.loading && !store.syncErrors.groups && !groups.length && <p className={styles.empty}>{t("Vous n’appartenez encore à aucun groupe.")}</p>}
      <ul className={styles.list}>{groups.map(group => <li className={styles.card} key={group.id}>
        <GroupImage group={group} onPreview={event => { photoTrigger.current = event.currentTarget; setPhotoId(group.id); }} />
        <div className={styles.identity}><h3>{group.name}</h3><span className={styles.privacy}>{group.isGeneral ? <ShieldCheck size={12} aria-hidden="true" /> : <LockKeyhole size={12} aria-hidden="true" />}{t(group.isGeneral ? "Groupe système" : "Groupe privé")}</span><span className={styles.member}><Check size={12} aria-hidden="true" />{t("Membre")}</span></div>
        <Button asChild variant="secondary" className={styles.join}><Link href={`/app/groups/${group.id}`}><MessageCircle size={15} aria-hidden="true" />{t("Ouvrir la conversation")}</Link></Button>
      </li>)}</ul>
    </section>
    <section className="personal-session-section"><AvailableGroups inline /></section>
    {photo?.image && <GroupImageViewer group={photo} close={() => setPhotoId(null)} restoreFocus={() => photoTrigger.current?.focus()} />}
  </div>;
}
