"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Clock3, LockKeyhole, Search, ShieldCheck, UserPlus, Users, X } from "lucide-react";
import { groupsService, type AvailableGroup } from "@/services/groups.service";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { GroupImage } from "./group-image";
import { ApiError } from "@/services/api-client";
import { bindWorkspaceViewport } from "@/hooks/use-workspace-viewport";
import { GroupImageViewer } from "./group-image-viewer";
import styles from "./available-groups.module.css";

export function AvailableGroups({ inline = false }: { inline?: boolean }) {
  const { t } = useCopy();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  const actor = useCommunity((state) => state.users.find((user) => user.id === state.session?.userId));
  if (!actor || actor.status !== "APPROVED" || !["USER", "COLLABORATOR"].includes(actor.role)) return null;
  if (inline) return <Directory key={actor.id} owner={actor.id} inline close={() => {}} restoreFocus={() => {}} />;
  return <div className={styles.trigger} ref={trigger}>
    <Button className={styles.browse} aria-haspopup="dialog" onClick={() => setOpen(true)}><Users size={19} aria-hidden="true" /><span>{t("Groupes disponibles")}</span><ArrowRight size={17} aria-hidden="true" /></Button>
    {open && <Directory key={actor.id} owner={actor.id} close={() => setOpen(false)} restoreFocus={() => trigger.current?.querySelector("button")?.focus()} />}
  </div>;
}

function Directory({ owner, close, restoreFocus, inline = false }: { owner: string; close: () => void; restoreFocus: () => void; inline?: boolean }) {
  const { t, error: failure } = useCopy();
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
  useEffect(() => { if (dialog) return bindWorkspaceViewport(dialog); }, [dialog]);
  const photoTrigger = useRef<HTMLButtonElement | null>(null);
  const [groups, setGroups] = useState<AvailableGroup[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [photo, setPhoto] = useState<AvailableGroup | null>(null);
  const pending = useRef(false);
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const memberIds = useCommunity((state) => state.groups.map((group) => group.id).join(","));
  const load = useCallback(async () => {
    if (pending.current) return;
    const version = ++generation.current;
    try {
      const next = await groupsService.directory();
      if (useCommunity.getState().session?.userId !== owner || version !== generation.current) return;
      setGroups(next); setError("");
    } catch (reason) {
      if (useCommunity.getState().session?.userId === owner && version === generation.current)
        setError(reason instanceof Error ? reason.message : "Opération impossible.");
    }
  }, [owner]);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) return load(); });
    const timer = setInterval(() => void load(), 30000);
    return () => { active = false; invalidate(); clearInterval(timer); };
  }, [load, memberIds, invalidate]);
  const available = groups?.filter((group) => !group.isGeneral && !group.isMember);
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const results = available?.filter((group) => terms.every((term) => group.name.toLocaleLowerCase().includes(term)));
  const content = <>
    <section className={`${styles.body}${inline ? ` ${styles.showcase}` : ""}`} aria-label={t("Groupes disponibles")}>
    {inline && <div className={styles.sectionHeading}><h2 id="student-available-groups">{t("Groupes disponibles")}</h2>{available && <span className={styles.count}>{available.length}</span>}</div>}
    <p className={styles.intro}>{t("Découvrez les groupes de la team. Leur contenu reste privé jusqu’à l’acceptation de votre demande.")}</p>
    <label className={styles.search}><Search size={18} aria-hidden="true" /><input aria-label={t("Rechercher un groupe disponible")} placeholder={t("Rechercher un groupe disponible")} type="search" maxLength={80} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    {error && <div role="alert"><p className="error">{failure(error)}</p><Button size="sm" variant="ghost" onClick={() => void load()}>{t("Réessayer")}</Button></div>}
    {!groups && !error && <p role="status" className="small muted">{t("Chargement…")}</p>}
    {available?.length === 0 && <p className={styles.empty}>{t("Aucun autre groupe disponible.")}</p>}
    {!!available?.length && results?.length === 0 && <p className={styles.empty}>{t("Aucun groupe ne correspond à votre recherche.")}</p>}
    <ul className={styles.list}>
    {results?.map((group) => <li key={group.id} className={styles.card}>
      <GroupImage group={group} onPreview={event => { photoTrigger.current = event.currentTarget; setPhoto(group); }} />
      <div className={styles.identity}><h3>{group.name}</h3><span className={styles.privacy}><LockKeyhole size={12} aria-hidden="true" />{t("Groupe privé")}</span></div>
      {group.requestStatus ? <button type="button" disabled className={styles.state} data-status={group.requestStatus}>
        {group.requestStatus === "PENDING" ? <Clock3 size={14} aria-hidden="true" /> : group.requestStatus === "REJECTED" ? <X size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
        {t(group.requestStatus === "PENDING" ? "Demande en attente" : group.requestStatus === "REJECTED" ? "Demande refusée" : "Demande déjà acceptée")}</button> :
        <Button className={`${styles.join} ${inline ? styles.request : ""}`} size="sm" disabled={busy !== null} aria-label={t("Demander à rejoindre {group}", { group: group.name })} onClick={async () => {
          if (pending.current) return;
          pending.current = true; invalidate(); setBusy(group.id); setError("");
          try {
            await groupsService.requestJoin(group.id);
            if (useCommunity.getState().session?.userId === owner)
              setGroups((previous) => previous?.map((item) => item.id === group.id ? { ...item, requestStatus: "PENDING" } : item));
          } catch (reason) {
            if (useCommunity.getState().session?.userId === owner)
              setError(reason instanceof Error ? reason.message : "Opération impossible.");
            if (reason instanceof ApiError && reason.status === 409) { pending.current = false; void load(); }
          } finally { pending.current = false; setBusy(null); }
        }}>{inline && <UserPlus size={15} aria-hidden="true" />}{t(busy === group.id ? "Envoi…" : "Demander à rejoindre")}</Button>}
    </li>)}
    </ul>
    <p className={styles.footnote}><ShieldCheck size={13} aria-hidden="true" />{t("Une seule demande par groupe, même après un refus.")}</p>
    </section>
    {photo?.image && <GroupImageViewer group={photo} close={() => setPhoto(null)} restoreFocus={() => photoTrigger.current?.focus()} />}
  </>;
  return inline ? content : <Modal open contentRef={setDialog} onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }} className={styles.dialog} title={t("Groupes disponibles")} onClose={() => { if (!busy && !photo) close(); }}>{content}</Modal>;
}
