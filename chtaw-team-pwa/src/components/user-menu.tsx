"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Moon, Settings, Sun, UserRound } from "lucide-react";
import { Avatar, attempt } from "@/components/shared";
import { useCommunity } from "@/stores/community";
import { useCopy } from "@/lib/i18n";
import type { User } from "@/types";
export function UserMenu({ user }: { user: User }) {
  const theme = useCommunity((state) => state.theme);
  const { t } = useCopy();
  const menu = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  useEffect(() => {
    const outside = (event: Event) => { if (event.target instanceof Node && !menu.current?.contains(event.target)) menu.current?.removeAttribute("open"); };
    document.addEventListener("pointerdown", outside);
    // Safari can blur the summary with relatedTarget=null before dispatching
    // a tapped item's click. Close on an actual outside focus target instead.
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);
  const close = () => menu.current?.removeAttribute("open");
  return <details className="user-menu" ref={menu}
    onKeyDown={(event) => { if (event.key === "Escape") { close(); menu.current?.querySelector("summary")?.focus(); } }}>
    <summary aria-label={t("Menu utilisateur de {name}", { name: user.firstName })}><Avatar user={{ ...user, firstName: user.firstName.trim().toLocaleLowerCase(), lastName: user.lastName.trim().toLocaleLowerCase() }} /></summary>
    <nav aria-label={t("Mon profil")}>
      <Link href="/app/profile" onClick={close}><UserRound size={17} />{t("Mon profil")}</Link>
      <Link href="/app/settings" onClick={close}><Settings size={17} />{t("Paramètres")}</Link>
      {user.role === "ADMIN" && <button type="button" onClick={() => { useCommunity.getState().toggleTheme(); close(); }}>{theme === "light" ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}{t(theme === "light" ? "Mode sombre" : "Mode clair")}</button>}
      <button type="button" data-confirm-navigation onClick={() => { close(); void attempt(async () => { await useCommunity.getState().logout(); router.replace("/login"); }); }}><LogOut size={17} />{t("Déconnexion")}</button>
    </nav>
  </details>;
}
