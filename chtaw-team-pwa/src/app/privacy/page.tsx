"use client";
import Link from "next/link";
import { useCopy } from "@/lib/i18n";
export default function PrivacyPage() {
  const { t } = useCopy();
  return <main className="account-page"><h1>{t("Confidentialité et modération")}</h1>
    <section className="panel form-stack"><h2>{t("Supervision des groupes")}</h2><p>{t("Les personnes habilitées peuvent examiner les groupes, leurs membres et leurs contenus pour la sécurité, l’assistance et la modération. Cette consultation ne les inscrit pas aux groupes et ne modifie pas les confirmations de lecture.")}</p>
      <h2>{t("Signalements et messages privés")}</h2><p>{t("Vous pouvez signaler un contenu depuis la conversation. Une consultation de modération exige une justification et laisse une trace de sécurité. Les messages privés, lorsqu’ils existent, ne font pas l’objet d’une consultation générale : seuls les contenus concernés par un signalement ou un besoin légitime documenté peuvent être examinés.")}</p>
      <h2>{t("Gestion des comptes et exportations")}</h2><p>{t("Les accès privilégiés permettent la gestion des comptes, les suspensions et les exports autorisés. Les données d’authentification, mots de passe et secrets ne sont pas exportés. Les opérations sensibles sont journalisées dans un registre protégé.")}</p>
      <h2>{t("Traçabilité")}</h2><p>{t("La discrétion des comptes de supervision dans les interfaces communautaires ne supprime pas leur responsabilité. Les connexions et opérations administratives sensibles restent auditables par les personnes autorisées.")}</p>
      <Link href="/">{t("Retour à l’application")}</Link>
    </section>
  </main>;
}
