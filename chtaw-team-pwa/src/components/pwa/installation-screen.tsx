"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronLeft, Globe2, Info, MessageCircle, Monitor, Smartphone, Users } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { useCopy } from "@/lib/i18n";
import { usePreferences, type Language } from "@/stores/preferences";
import { detectInstallPlatform, InstallPWAButton } from "./InstallPWAButton";
import { InstallationVideo } from "./installation-video";
import { InstallationIllustration } from "./installation-illustration";
import { AndroidIcon } from "./android-icon";
import styles from "./installation.module.css";

const subscribe = () => () => {};
const serverPlatform = () => "other" as const;
const devices = [
  { id: "desktop", label: "Ordinateur", icon: Monitor, title: "Installation sur ordinateur", steps: ["Ouvrez cette page dans Chrome ou Edge.", "Cliquez sur l’icône d’installation dans la barre d’adresse.", "Confirmez, puis retrouvez Team Chtaw dans vos applications."] },
  { id: "android", label: "Android", icon: AndroidIcon, title: "Installation sur Android", steps: ["Ouvrez cette page dans Chrome.", "Appuyez sur le menu à trois points du navigateur.", "Sélectionnez « Ajouter à l’écran d’accueil » ou « Installer l’application », selon le navigateur.", "Confirmez l’installation."] },
  { id: "ios", label: "iPhone / iPad", icon: Smartphone, title: "Installation sur iPhone / iPad", steps: ["Ouvrez cette page dans Safari.", "Appuyez sur le bouton Partager.", "Sélectionnez « Sur l’écran d’accueil ».", "Confirmez en appuyant sur « Ajouter »."] },
] as const;
type Device = typeof devices[number]["id"];

export function InstallationScreen({ available }: { available: boolean }) {
  const { t, language } = useCopy();
  const setLanguage = usePreferences(state => state.setLanguage);
  const platform = useSyncExternalStore(subscribe, detectInstallPlatform, serverPlatform);
  const [chosen, setChosen] = useState<Device | null>(null);
  const [guidance, setGuidance] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const selected = chosen ?? (platform === "ios" || platform === "android" ? platform : "desktop");
  const device = devices.find(value => value.id === selected)!;
  const DeviceIcon = device.icon;
  const macSafari = platform === "mac" && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR/.test(navigator.userAgent);
  const steps: readonly string[] = selected === "desktop" && macSafari
    ? ["Ouvrez cette page dans Safari.", "Dans Partager, choisissez « Ajouter au Dock ».", "Confirmez avec « Ajouter » pour retrouver Team Chtaw dans le Dock."]
    : device.steps;
  const prefix = useId();
  const panel = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("lang");
    if (value === "fr" || value === "en") setLanguage(value);
  }, [setLanguage]);
  useEffect(() => { document.title = `${t("Installer Team Chtaw")} · Team Chtaw`; }, [language, t]);
  return <main className={styles.page}>
    <InstallationVideo />
    <header className={styles.header}>
      <a href={`https://teamchtaw.com/?lang=${language}`} aria-label="Team Chtaw"><BrandLogo /></a>
      <label className={styles.language}><Globe2 size={16} aria-hidden="true" /><span className={styles.srOnly}>{t("Langue")}</span>
        <select value={language} onChange={event => setLanguage(event.target.value as Language)}><option value="fr">Français</option><option value="en">English</option></select>
      </label>
    </header>
    <div className={styles.content}>
      <section className={styles.presentation} aria-labelledby="installation-title">
        <span className={styles.eyebrow}>{t("VOTRE ESPACE COMMUNAUTAIRE")}</span>
        <h1 id="installation-title">{t("Votre team,")}{" "}<span>{t("partout avec vous.")}</span></h1>
        <p className={styles.description}>{t("Installez Team Chtaw pour retrouver vos messages, vos séances et votre communauté en un geste.")}</p>
        <ul className={styles.features}>
          {[{icon: MessageCircle, label: "Messages"}, {icon: CalendarDays, label: "Séances"}, {icon: Users, label: "Communauté"}].map(({icon: Icon, label}) => <li key={label}><Icon size={18} aria-hidden="true" />{t(label)}</li>)}
        </ul>
      </section>
      <section className={styles.card} aria-label={t("Installer Team Chtaw")}>
        <div className={styles.appIdentity}>
          {/* This is the icon declared by this PWA's manifest. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/app-v3-192.png" width={56} height={56} alt="" />
          <div><h2>Team Chtaw</h2><p>{t("Votre communauté, en un geste.")}</p></div>
        </div>
        <div className={styles.instructions}>
          <div className={styles.tabs} role="tablist" aria-label={t("Appareil")}>
            {devices.map(({id, label, icon: Icon}, index) => <button key={id} ref={element => { tabs.current[index] = element; }} type="button" role="tab" id={`${prefix}-${id}`} aria-selected={selected === id} aria-controls={`${prefix}-panel`} tabIndex={selected === id ? 0 : -1}
              onClick={() => setChosen(id)} onKeyDown={event => {
                const next = event.key === "ArrowRight" ? (index + 1) % 3 : event.key === "ArrowLeft" ? (index + 2) % 3 : event.key === "Home" ? 0 : event.key === "End" ? 2 : -1;
                if (next < 0) return; event.preventDefault(); setChosen(devices[next]!.id); tabs.current[next]?.focus();
              }}><Icon size={28} aria-hidden="true" /><span>{t(label)}</span></button>)}
          </div>
          {guidance && <p role="status" className={styles.guidance}>{t("Suivez les étapes pour votre appareil.")}</p>}
          <div ref={panel} id={`${prefix}-panel`} role="tabpanel" aria-labelledby={`${prefix}-${selected}`} tabIndex={0} className={styles.steps}>
            {selected === "ios" && <p className={styles.warning}><Info size={25} aria-hidden="true" /><span>{t("L’installation automatique n’est pas disponible sur iPhone / iPad.")}</span></p>}
            <h3><DeviceIcon size={26} aria-hidden="true" />{t(device.title)}</h3>
            <ol>{steps.map(step => <li key={step}>{t(step)}</li>)}</ol>
            {selected !== "ios" && <p className={styles.info}><Info size={24} aria-hidden="true" /><span>{t(platform === "ios" ? "Sur cet appareil, utilisez Safari et les instructions iPhone / iPad." : canInstall ? "Vous pouvez également cliquer directement sur le bouton Installer Team Chtaw ci-dessous." : "L’installation directe n’est pas disponible dans ce navigateur. Suivez les étapes ci-dessus pour installer l’application.")}</span></p>}
            <InstallationIllustration device={selected} />
          </div>
        </div>
        <div className={styles.actions}>
          <InstallPWAButton showStatus compact requireNative hideButton={selected === "ios" || platform === "ios"} onAvailabilityChange={setCanInstall} label={t("Installer Team Chtaw")} className={styles.installButton} onInstructions={() => { setGuidance(true); panel.current?.focus({preventScroll: true}); }} />
        </div>
        <div className={styles.browserBox}><Monitor size={24} aria-hidden="true" /><div><p>{t("L’application reste accessible dans votre navigateur.")}</p>
          {available ? <Link href="/" className={styles.openApp}>{t("Ouvrir l’application")}</Link> : <p role="status">{t("L’accès aux comptes sera ouvert prochainement.")}</p>}
        </div></div>
      </section>
    </div>
    <footer className={styles.footer}><a href={`https://teamchtaw.com/?lang=${language}`}><ChevronLeft size={16} aria-hidden="true" />{t("Retour au site vitrine")}</a></footer>
  </main>;
}
