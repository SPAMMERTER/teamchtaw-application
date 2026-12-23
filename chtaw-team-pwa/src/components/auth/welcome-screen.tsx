"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, UserPlus } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { notificationLoginDestination } from "@/features/notification-navigation";
import { useCopy } from "@/lib/i18n";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import { AuthBackground } from "./auth-background";
import backgroundStyles from "./auth-background.module.css";
import styles from "./welcome-screen.module.css";

export function WelcomeScreen() {
  const { t } = useCopy();
  const language = usePreferences(state => state.language);
  const setLanguage = usePreferences(state => state.setLanguage);
  const store = useCommunity();
  const currentUser = store.users.find(user => user.id === store.session?.userId);
  const router = useRouter();

  useEffect(() => {
    if (currentUser) router.replace(notificationLoginDestination(currentUser, window.location.search));
  }, [currentUser, router]);

  return <main className={`${backgroundStyles.panel} ${styles.screen}`}>
    <AuthBackground />
    <header className={styles.header}>
      <BrandLogo className={styles.logo} />
      <div className={styles.languages} role="group" aria-label={language === "fr" ? "Langue" : "Language"}>
        <button type="button" lang="fr" aria-label="Français" aria-pressed={language === "fr"} onClick={() => setLanguage("fr")}>FR</button>
        <button type="button" lang="en" aria-label="English" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
      </div>
    </header>
    <section className={styles.center} aria-labelledby="welcome-title">
      <h1 id="welcome-title" className="eyebrow">{t("BIENVENUE DANS LA TEAM")}</h1>
      <div className={styles.actions}>
        <Link href="/login" className={`btn btn-primary ${styles.action}`}>
          {t("Se connecter")}<ArrowRight size={20} aria-hidden="true" />
        </Link>
        <Link href="/register" className={`btn btn-secondary ${styles.action}`}>
          {t("Créer un compte")}<UserPlus size={20} aria-hidden="true" />
        </Link>
      </div>
    </section>
    <div className={styles.balance} aria-hidden="true" />
  </main>;
}
