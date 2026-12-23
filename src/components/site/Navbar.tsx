import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Menu, X } from "lucide-react";
import logo from "@/assets/team-chtaw-logo-transparent.png";
import { PWA_URL } from "@/lib/site";
import { useSiteCopy } from "@/lib/site-language";
import { localizedInstallUrl } from "@/lib/site-copy";
import { LanguageSelect } from "./LanguageSelect";

const LINKS = [
  { id: "accueil", label: "Accueil" },
  { id: "guide", label: "Guide" },
  { id: "contact", label: "Contact" },
  { id: "telechargement", label: "Téléchargement" },
];

export function Navbar() {
  const { t, language } = useSiteCopy();
  const [active, setActive] = useState("accueil");
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll);
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    LINKS.forEach((l) => {
      const el = document.getElementById(l.id);
      if (el) obs.observe(el);
    });
    return () => {
      window.removeEventListener("scroll", onScroll);
      obs.disconnect();
    };
  }, []);

  const linkHref = (id: string) =>
    id === "telechargement" ? localizedInstallUrl(PWA_URL, language) || `#${id}` : `#${id}`;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
        scrolled
          ? "glass border-b py-2 shadow-lg shadow-black/20"
          : "border-b border-border/50 bg-background/75 py-2 shadow-lg shadow-black/20 backdrop-blur-md"
      }`}
    >
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
        <div className="flex items-center gap-8">
          <a
            href="#accueil"
            onClick={() => setOpen(false)}
            aria-label={t("Team Chtaw — Accueil")}
            className="shrink-0 transition-transform hover:scale-105"
          >
            <img
              src={logo}
              alt="Team Chtaw"
              width={176}
              height={99}
              className="block h-auto w-24 max-w-none object-contain md:w-32"
            />
          </a>
          <ul className="hidden items-center gap-1 lg:flex">
            {LINKS.map((l) => (
              <li key={l.id}>
                <a
                  href={linkHref(l.id)}
                  onClick={() => setOpen(false)}
                  className={`relative rounded-full px-4 py-2 text-sm font-semibold uppercase tracking-wide transition-colors ${
                    active === l.id
                      ? "text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {active === l.id && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 -z-10 rounded-full bg-primary"
                      transition={{ type: "spring", stiffness: 400, damping: 32 }}
                    />
                  )}
                  {t(l.label)}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-3">
          <LanguageSelect />
          <button
            className="lg:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-label={t(open ? "Fermer le menu" : "Menu")}
            aria-expanded={open}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="glass overflow-hidden border-b lg:hidden"
          >
            <div className="flex flex-col gap-1 px-4 py-4">
              {LINKS.map((l) => (
                <a
                  key={l.id}
                  href={linkHref(l.id)}
                  onClick={() => setOpen(false)}
                  className="py-2 text-left font-semibold uppercase"
                >
                  {t(l.label)}
                </a>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
