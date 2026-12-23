"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, BadgeCheck, LoaderCircle, Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/lib/i18n";
import { destination } from "@/lib/utils";
import { usePreferences } from "@/stores/preferences";
import { useCommunity } from "@/stores/community";
import { firebaseEnabled } from "@/services/firebase";
import { emailVerificationService, verificationErrorCode, verificationSessionExpired } from "@/services/email-verification.service";
import styles from "./verify-email-screen.module.css";

const cooldownKey = (uid: string) => `chtaw-verification-resend:${uid}`;
function savedDeadline(uid: string) {
  try {
    const value = Number(sessionStorage.getItem(cooldownKey(uid)));
    return Number.isFinite(value) && value > Date.now() ? Math.min(value, Date.now() + 60000) : 0;
  } catch { return 0; }
}

export function VerifyEmailScreen() {
  const { t, language } = useCopy();
  const setLanguage = usePreferences(state => state.setLanguage);
  const router = useRouter();
  const [user, setUser] = useState<{ uid: string; email: string | null } | null>(null);
  const [loading, setLoading] = useState(firebaseEnabled);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState<"check" | "resend" | "leave" | null>(null);
  const [notice, setNotice] = useState<{ text: string; success?: boolean } | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);
  const lock = useRef(false);
  const activeUid = useRef<string | null>(null);
  const mounted = useRef(false);
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    mounted.current = true;
    let unsubscribe: (() => void) | undefined;
    if (firebaseEnabled) {
      try {
        unsubscribe = emailVerificationService.observe(identity => {
          if (!mounted.current) return;
          activeUid.current = identity?.uid ?? null;
          setUser(identity); setExpired(!identity); setLoading(false);
          setDeadline(identity ? savedDeadline(identity.uid) : 0); setNow(Date.now());
          setNotice(null);
        }, () => { activeUid.current = null; setLoading(false); setExpired(true); });
      } catch { setLoading(false); setExpired(true); }
    }
    return () => { mounted.current = false; activeUid.current = null; unsubscribe?.(); };
  }, []);
  useEffect(() => {
    if (!deadline) return;
    const update = () => { const current = Date.now(); setNow(current); if (current >= deadline) setDeadline(0); };
    update();
    const interval = setInterval(update, 250);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", update); };
  }, [deadline]);

  function rememberDeadline(uid: string, value: number) {
    setDeadline(value); setNow(Date.now());
    try {
      if (value) sessionStorage.setItem(cooldownKey(uid), String(value));
      else sessionStorage.removeItem(cooldownKey(uid));
    } catch {}
  }
  async function returnToLogin() {
    if (lock.current) return;
    lock.current = true; setBusy("leave");
    try {
      // A surviving app cookie would otherwise make /login immediately send
      // an unverified user back here after Firebase's in-memory session expires.
      await useCommunity.getState().logout();
      if (mounted.current) router.replace("/login");
    } catch {
      if (mounted.current) setNotice({ text: "Impossible de terminer la demande. Veuillez réessayer." });
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  }
  async function run(action: "check" | "resend") {
    if (lock.current || !user || expired || (action === "resend" && Date.now() < deadline)) return;
    const uid = user.uid;
    lock.current = true; setBusy(action); setNotice(null);
    if (action === "resend") rememberDeadline(uid, Date.now() + 60000);
    try {
      if (action === "resend") {
        await emailVerificationService.resend(uid, language);
        if (mounted.current && activeUid.current === uid) {
          rememberDeadline(uid, Date.now() + 60000);
          setNotice({ text: "E-mail envoyé. Pensez à vérifier vos indésirables.", success: true });
        }
      } else {
        const account = await emailVerificationService.check(uid);
        if (!mounted.current || activeUid.current !== uid) return;
        if (!account) { setNotice({ text: "Votre adresse n'est pas encore confirmée. Ouvrez le lien reçu, puis réessayez." }); return; }
        await useCommunity.getState().restore();
        if (!mounted.current || activeUid.current !== uid) return;
        const state = useCommunity.getState();
        const current = state.users.find(item => item.id === state.session?.userId);
        if (!current || current.id !== account.id || !current.emailVerified) throw Error("Account state unavailable.");
        router.replace(destination(current));
      }
    } catch (error) {
      if (!mounted.current || activeUid.current !== uid) return;
      if (verificationSessionExpired(error)) { setExpired(true); setNotice(null); }
      else {
        const code = verificationErrorCode(error);
        if (action === "resend" && code !== "auth/too-many-requests" && code !== "auth/quota-exceeded") rememberDeadline(uid, 0);
        else if (action === "resend") rememberDeadline(uid, Date.now() + 60000);
        setNotice({ text: ["auth/too-many-requests", "auth/quota-exceeded"].includes(code) ? "Trop de demandes. Patientez avant de réessayer."
          : code === "auth/network-request-failed" ? "Vérifiez votre connexion internet, puis réessayez."
          : "Impossible de terminer la demande. Veuillez réessayer." });
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  return <main className={styles.screen}>
    <header className={styles.header}>
      <div className={styles.languages} role="group" aria-label={t("Langue")}>
        <button type="button" lang="fr" aria-label="Français" aria-pressed={language === "fr"} onClick={() => setLanguage("fr")}>FR</button>
        <span aria-hidden="true">/</span>
        <button type="button" lang="en" aria-label="English" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
      </div>
      <BrandLogo className={styles.logo} />
    </header>
    <section className={styles.content} aria-labelledby="verify-email-title">
      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.orbit} /><span className={styles.spark} />
        <div className={styles.envelope}><Mail size={68} strokeWidth={1.25} /><span className={styles.check}><BadgeCheck size={30} strokeWidth={1.8} /></span></div>
      </div>
      <h1 id="verify-email-title">{t("Vérifiez votre e-mail")}</h1>
      <p className={styles.description}>{t("Nous vous avons envoyé un lien de confirmation à votre adresse e-mail.")}</p>
      {loading ? <p className={styles.sessionStatus} role="status"><LoaderCircle size={16} className={styles.spinner} aria-hidden="true" />{t("Chargement de votre session…")}</p>
        : !firebaseEnabled ? <p className={styles.sessionStatus} role="status">{t("La vérification est momentanément indisponible.")}</p>
        : expired || !user ? <div className={styles.reconnect}>
          <p role="status">{t("Votre session a expiré. Reconnectez-vous pour reprendre la vérification.")}</p>
          <Button asChild className={styles.primary}><Link href="/login" aria-disabled={busy !== null} onClick={event => { event.preventDefault(); void returnToLogin(); }}>{t("Se reconnecter")}<ArrowRight size={18} aria-hidden="true" /></Link></Button>
        </div> : <>
          {user.email && <div className={styles.email}><Mail size={17} aria-hidden="true" /><span>{user.email}</span></div>}
          <Button className={styles.primary} disabled={busy !== null} onClick={() => void run("check")}>
            {busy === "check" ? <><LoaderCircle size={18} className={styles.spinner} aria-hidden="true" />{t("Vérification en cours…")}</> : <>{t("J'ai confirmé mon adresse")}<ArrowRight size={18} aria-hidden="true" /></>}
          </Button>
          <div className={styles.resend}><p>{t("Vous n'avez pas reçu l'e-mail ?")}</p>
            <button type="button" disabled={busy !== null || seconds > 0} onClick={() => void run("resend")}>
              {busy === "resend" ? t("Envoi en cours…") : seconds > 0 ? t("Nouvel envoi dans {seconds} s", { seconds }) : t("Renvoyer l'e-mail")}
            </button>
          </div>
        </>}
      <div className={styles.notice} role="status" aria-live="polite" aria-atomic="true">
        {notice && <p className={notice.success ? styles.success : undefined}>{notice.success && <BadgeCheck size={16} aria-hidden="true" />}{t(notice.text)}</p>}
      </div>
      <p className={styles.info}><ShieldCheck size={17} aria-hidden="true" /><span>{t("Après confirmation, votre compte sera soumis à la validation de l'administrateur.")}</span></p>
      <Link className={styles.back} href="/login" aria-disabled={busy !== null} onClick={event => { event.preventDefault(); void returnToLogin(); }}><ArrowLeft size={15} aria-hidden="true" />{t("Retour à la connexion")}</Link>
    </section>
  </main>;
}
