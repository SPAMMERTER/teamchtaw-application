"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Eye, RotateCcw, Search, Trash2 } from "lucide-react";
import { useCopy } from "@/lib/i18n";
import { tablePage } from "@/lib/pagination";
import { runSelectedActions } from "@/features/bulk-actions";
import { useCommunity } from "@/stores/community";
import { contactService, type ContactSummary, type ContactRequest } from "@/services/contact.service";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { TablePagination } from "@/components/ui/table-pagination";
import members from "./members-panel.module.css";
import bulk from "./bulk-actions.module.css";
import styles from "./contact-screen.module.css";

const subjects: Record<string, string> = { registration: "Inscription au service", approval: "Validation du compte", login: "Problème de connexion", sessions: "Séances et groupes", other: "Autre demande" };
type StatusFilter = "ALL" | ContactSummary["status"];
export function ContactScreen() {
  const { t, locale } = useCopy();
  const id = useId();
  const [items, setItems] = useState<ContactSummary[]>([]);
  const [selected, setSelected] = useState<ContactRequest | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<ContactSummary[]>([]);
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [more, setMore] = useState(false);
  const flight = useRef(true);
  const selectedItems = items.filter(item => selectedIds.includes(item.id));
  const needle = search.trim().toLocaleLowerCase(locale);
  const filtered = items.filter(item => (status === "ALL" || item.status === status) && `${item.name} ${t(subjects[item.subject] ?? "Autre demande")}`.toLocaleLowerCase(locale).includes(needle))
    .sort((a, b) => (a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) * (order === "desc" ? -1 : 1));
  const currentPage = tablePage(filtered, page);
  const pageIds = currentPage.items.map(item => item.id);
  const pageSelected = pageIds.filter(value => selectedIds.includes(value)).length;
  const tabs: { value: StatusFilter; label: string; count: number }[] = [
    { value: "ALL", label: "Toutes les demandes", count: items.length },
    { value: "NEW", label: "À traiter", count: items.filter(item => item.status === "NEW").length },
    { value: "PROCESSED", label: "Traitées", count: items.filter(item => item.status === "PROCESSED").length },
  ];
  const date = (value: string) => new Date(value).toLocaleString(locale, { timeZone: "Africa/Tunis", dateStyle: "short", timeStyle: "short" });
  async function load(cursor?: string) {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError("");
    try {
      const rows = await contactService.list(cursor);
      setItems(current => cursor ? [...new Map([...current, ...rows].map(item => [item.id, item])).values()] : rows);
      if (!cursor) { setSelectedIds([]); setPage(1); }
      setMore(rows.length === 50); setLoaded(true);
    } catch { setError("Impossible de charger les demandes. Réessayez."); }
    finally { flight.current = false; setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    void contactService.list().then(rows => {
      if (active) { setItems(rows); setMore(rows.length === 50); setLoaded(true); }
    }).catch(() => { if (active) setError("Impossible de charger les demandes. Réessayez."); })
      .finally(() => { if (active) { flight.current = false; setBusy(false); } });
    return () => { active = false; };
  }, []);
  async function open(itemId: string) {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError("");
    try { setSelected(await contactService.get(itemId)); }
    catch { setError("Impossible de charger les demandes. Réessayez."); }
    finally { flight.current = false; setBusy(false); }
  }
  async function mark() {
    if (!selected || flight.current) return;
    flight.current = true; setBusy(true); setError("");
    try {
      const updated = await contactService.update(selected.id, selected.status === "NEW" ? "PROCESSED" : "NEW");
      setSelected(updated); setItems(current => current.map(row => row.id === updated.id ? updated : row));
    } catch { setError("Impossible de modifier la demande. Réessayez."); }
    finally { flight.current = false; setBusy(false); }
  }
  function confirmDelete(targets: ContactSummary[]) {
    setSelected(null); setError(""); setNotice(""); setDeleting([...targets]);
  }
  async function remove() {
    if (!deleting.length || flight.current) return;
    flight.current = true; setBusy(true); setError("");
    let reload = false;
    const owner = useCommunity.getState().session?.userId;
    try {
      const result = await runSelectedActions(deleting, item => contactService.remove(item.id), () => useCommunity.getState().session?.userId === owner);
      const deleted = new Set(result.succeeded);
      setItems(current => current.filter(item => !deleted.has(item.id)));
      setSelectedIds(current => [...new Set([...current.filter(value => !deleted.has(value)), ...result.failed.map(({ item }) => item.id)])]);
      setNotice(t("{count} demande(s) supprimée(s).", { count: result.succeeded.length }));
      if (result.failed.length) setError("Certaines demandes n’ont pas pu être supprimées. Elles restent sélectionnées.");
      setDeleting([]);
      reload = result.succeeded.length > 0 && items.every(item => deleted.has(item.id)) && more;
    } finally { flight.current = false; setBusy(false); }
    if (reload) await load();
  }
  return <div className="admin-page">
    <header className="page-heading"><div><span className="eyebrow">{t("ESPACE ADMIN · CONTACT")}</span><h1 id={`${id}-heading`}>{t("Demandes du site vitrine")}</h1><p className="muted">{t("Consultez les messages des visiteurs et répondez par e-mail.")}</p></div><Button disabled={busy} onClick={() => { setNotice(""); void load(); }}>{t("Actualiser")}</Button></header>
    <section className={`panel requests-panel ${members.panel} ${styles.panel}`} aria-labelledby={`${id}-heading`}>
      <div className={members.tabsShell}><div className="request-status-tabs" role="tablist" aria-label={t("Statut des demandes")}>
        {tabs.map((tab, index) => <button key={tab.value} type="button" role="tab" id={`${id}-${tab.value}`} aria-selected={status === tab.value} aria-controls={`${id}-results`} tabIndex={status === tab.value ? 0 : -1} disabled={busy} onClick={() => { setStatus(tab.value); setPage(1); }} onKeyDown={event => {
          const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
          if (next === null) return;
          event.preventDefault(); setStatus(tabs[next].value); setPage(1); document.getElementById(`${id}-${tabs[next].value}`)?.focus();
        }}>{t(tab.label)}<span>{tab.count}</span></button>)}
      </div></div>
      <div className={`request-primary-filters ${styles.filters}`}>
        <label className="request-search">{t("Rechercher une demande")}<span className="request-search-input"><Search size={18} aria-hidden="true" /><input type="search" value={search} maxLength={254} disabled={busy} placeholder={t("Nom ou objet…")} onChange={event => { setSearch(event.target.value); setPage(1); }} /></span></label>
        <label>{t("Trier par date")}<select value={order} disabled={busy} onChange={event => { setOrder(event.target.value); setPage(1); }}><option value="desc">{t("Les plus récentes")}</option><option value="asc">{t("Les plus anciennes")}</option></select></label>
        <Button variant="ghost" disabled={busy} onClick={() => { setStatus("ALL"); setSearch(""); setOrder("desc"); setPage(1); }}><RotateCcw size={16} aria-hidden="true" />{t("Réinitialiser")}</Button>
      </div>
      <div role="tabpanel" id={`${id}-results`} aria-labelledby={`${id}-${status}`} aria-busy={busy}>
        {error && !selected && <p role="alert" className="error">{t(error)}</p>}
        {notice && <p role="status">{notice}</p>}
        <p className="request-results-count" role="status">{busy ? t("Chargement…") : t("{count} résultat(s) sur {total} demande(s) chargée(s)", { count: filtered.length, total: items.length })}</p>
        <label className={bulk.pageSelection}><input className={bulk.selection} type="checkbox" checked={pageIds.length > 0 && pageSelected === pageIds.length} aria-checked={pageSelected > 0 && pageSelected < pageIds.length ? "mixed" : pageIds.length > 0 && pageSelected === pageIds.length} ref={input => { if (input) input.indeterminate = pageSelected > 0 && pageSelected < pageIds.length; }} disabled={busy || !pageIds.length} onChange={event => setSelectedIds(current => event.target.checked ? [...new Set([...current, ...pageIds])] : current.filter(value => !pageIds.includes(value)))} />{t("Sélectionner les demandes de cette page")}</label>
        <div className={bulk.toolbar} aria-label={t("Actions sur les demandes sélectionnées")}><strong>{t("{count} sélectionné(s)", { count: selectedItems.length })}</strong><div className="row wrap"><Button size="sm" variant="destructive" disabled={busy || !selectedItems.length} onClick={() => confirmDelete(selectedItems)}><Trash2 size={15} aria-hidden="true" />{t("Supprimer la sélection")} ({selectedItems.length})</Button><Button size="sm" variant="ghost" disabled={busy || !selectedItems.length} onClick={() => setSelectedIds([])}>{t("Effacer la sélection")}</Button></div></div>
        <div className={`table-wrap request-table ${styles.table}`} role="region" aria-label={t("Liste des demandes de contact")} tabIndex={0}>
          <table><caption className="sr-only">{t("Demandes de contact correspondant aux filtres")}</caption><thead><tr><th scope="col"><span className="sr-only">{t("Sélection")}</span></th><th scope="col">{t("Contact")}</th><th scope="col">{t("Objet")}</th><th scope="col">{t("Date")}</th><th scope="col">{t("Statut")}</th><th scope="col">{t("Actions")}</th></tr></thead><tbody>
            {loaded && !filtered.length && <tr><td colSpan={6} className={styles.empty}>{t(items.length ? "Aucune demande ne correspond aux filtres." : "Aucune demande reçue.")}</td></tr>}
            {currentPage.items.map(item => <tr key={item.id} className={styles.row} data-selected={selectedIds.includes(item.id)}>
              <td className={styles.selection} data-label={t("Sélection")}><input className={bulk.selection} type="checkbox" aria-label={t("Sélectionner la demande de {name}", { name: item.name })} checked={selectedIds.includes(item.id)} disabled={busy} onChange={event => setSelectedIds(current => event.target.checked ? [...current, item.id] : current.filter(value => value !== item.id))} /></td>
              <td className={styles.identity} data-label={t("Contact")}><strong>{item.name}</strong></td>
              <td className={styles.subject} data-label={t("Objet")}>{t(subjects[item.subject] ?? "Autre demande")}</td>
              <td className={styles.date} data-label={t("Date")}><time dateTime={item.createdAt}>{date(item.createdAt)}</time></td>
              <td className={`${styles.status} ${members.status}`} data-label={t("Statut")}><span className={`badge ${item.status === "NEW" ? "pending" : "approved"}`}>{t(item.status === "NEW" ? "À traiter" : "Traitée")}</span></td>
              <td className={styles.actionsCell} data-label={t("Actions")}><div className={`${members.actions} ${styles.actions}`}><Button size="sm" variant="secondary" aria-label={t("Consulter la demande de {name}", { name: item.name })} disabled={busy} onClick={() => void open(item.id)}><Eye size={15} aria-hidden="true" />{t("Consulter")}</Button><Button size="sm" variant="destructive" aria-label={t("Supprimer la demande de {name}", { name: item.name })} disabled={busy} onClick={() => confirmDelete([item])}><Trash2 size={15} aria-hidden="true" />{t("Supprimer")}</Button></div></td>
            </tr>)}
          </tbody></table>
        </div>
        <TablePagination page={currentPage.page} total={filtered.length} disabled={busy} onChange={setPage} />
        {more && <div className={styles.more}><Button variant="secondary" disabled={busy} onClick={() => void load(items.at(-1)?.id)}>{t("Charger la suite")}</Button><span className="small muted">{t("Les filtres portent sur les demandes chargées.")}</span></div>}
      </div>
    </section>
    <Modal open={Boolean(selected)} onClose={() => { if (!busy) { setSelected(null); setError(""); } }} title={t("Demande de contact")}>
      {selected && <div style={{ overflowWrap: "anywhere" }}><h3>{selected.name}</h3><p>{t(subjects[selected.subject] ?? "Autre demande")}</p><p>{selected.email}</p><time dateTime={selected.createdAt}>{date(selected.createdAt)}</time><p style={{ whiteSpace: "pre-wrap", marginBlock: "1rem" }}>{selected.message}</p><p>{t(selected.status === "NEW" ? "À traiter" : "Traitée")}</p>{error && <p role="alert">{t(error)}</p>}
        <div className="row wrap"><a className="button" href={`mailto:${encodeURIComponent(selected.email)}?subject=${encodeURIComponent(`Chtaw Team — ${t(subjects[selected.subject] ?? "Autre demande")}`)}`}>{t("Répondre par e-mail")}</a><Button disabled={busy} onClick={() => void mark()}>{t(selected.status === "NEW" ? "Marquer comme traitée" : "Rouvrir la demande")}</Button><Button variant="destructive" disabled={busy} onClick={() => confirmDelete([selected])}><Trash2 size={15} aria-hidden="true" />{t("Supprimer")}</Button></div>
      </div>}
    </Modal>
    <Modal open={deleting.length > 0} onClose={() => { if (!busy) setDeleting([]); }} title={t(deleting.length === 1 ? "Supprimer cette demande ?" : "Supprimer les demandes sélectionnées ?")}>
      <div className="form-stack"><p>{t("Les demandes sélectionnées seront définitivement supprimées. Cette action est irréversible.")}</p><ul className={bulk.targets}>{deleting.map(item => <li key={item.id}><strong>{item.name}</strong><span className="small muted">{t(subjects[item.subject] ?? "Autre demande")} · {date(item.createdAt)}</span></li>)}</ul><div className="row wrap"><Button variant="secondary" disabled={busy} onClick={() => setDeleting([])}>{t("Annuler")}</Button><Button variant="destructive" disabled={busy || !deleting.length} onClick={() => void remove()}>{busy ? t("Traitement…") : t("Confirmer la suppression ({count})", { count: deleting.length })}</Button></div></div>
    </Modal>
  </div>;
}
