"use client";
import { useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/services/api-client";
import { useCopy } from "@/lib/i18n";
import { Button } from "../ui/button";
import { Modal } from "../ui/dialog";
export function ReportMessage({ groupId, id }: { groupId: string; id: string }) {
  const { t, error } = useCopy();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  return <span data-message-actions><Button size="icon" variant="secondary" aria-label={t("Signaler le message")} onClick={() => setOpen(true)}><Flag size={13} /></Button>
    {open && <Modal open title={t("Signaler le message")} onClose={() => { if (!busy) setOpen(false); }}><form className="form-stack" onSubmit={async event => {
      event.preventDefault(); const reason = new FormData(event.currentTarget).get("reason"); setBusy(true);
      try { await api.request(`/groups/${groupId}/messages/${id}/report`, { method: "POST", body: JSON.stringify({ reason }) }); toast.success(t("Signalement transmis à la modération.")); setOpen(false); }
      catch (cause) { toast.error(error(cause instanceof Error ? cause.message : "Opération impossible.")); }
      finally { setBusy(false); }
    }}><label>{t("Motif")}<textarea name="reason" required minLength={5} maxLength={500} style={{ fontSize: 16 }} /></label><Button disabled={busy} type="submit">{t(busy ? "Traitement…" : "Envoyer le signalement")}</Button></form></Modal>}
  </span>;
}
