import { BRAND, FOOTER_CONTACT, SITE_URL, SOCIAL_LINKS } from "./site";
import type { SiteLanguage } from "./site-copy";

export const SEO_COPY = {
  fr: {
    title: "Team Chtaw",
    description:
      "Préparez l’épreuve de gymnastique du baccalauréat avec un enseignant d’éducation physique et sportive. Bénéficiez d’un accompagnement personnalisé et d’un entraînement structuré avec Team Chtaw.",
    heading: "TEAM CHTAW : VOTRE RÉUSSITE AU BAC SPORT",
    intro: [
      "Préparez votre épreuve de gymnastique du baccalauréat avec un enseignant d’éducation physique et sportive spécialisé.",
      "Bénéficiez d’un accompagnement personnalisé et d’un entraînement structuré.",
      "Grâce à l’application Team Chtaw, retrouvez vos groupes d’entraînement, réservez vos créneaux de séance et consultez votre historique de présence.",
    ],
    faqTitle: "Questions fréquentes sur Team Chtaw",
    imageAlt: "Team Chtaw — préparation aux examens physiques",
  },
  en: {
    title: "Team Chtaw",
    description:
      "Prepare for physical exams with Team Chtaw: coaching, training groups, sessions and attendance tracking. Use the app on Android, iPhone or in your browser.",
    heading: "TEAM CHTAW: YOUR SUCCESS IN THE BAC SPORT EXAM",
    intro: [
      "Prepare for your baccalaureate gymnastics exam with a specialized physical education teacher.",
      "Benefit from personalized support and structured training.",
      "With the Team Chtaw app, find your training groups, book session times and check your attendance history.",
    ],
    faqTitle: "Frequently asked questions about Team Chtaw",
    imageAlt: "Team Chtaw — physical exam preparation",
  },
} as const;

export const FAQ = {
  fr: [
    [
      "À quoi sert l’application Team Chtaw ?",
      "Team Chtaw accompagne la préparation aux examens physiques. L’application rassemble vos groupes, les échanges, les sondages, les séances et votre historique personnel de présences.",
    ],
    [
      "Comment installer Team Chtaw sur Android ou iPhone ?",
      "Sur Android, ouvrez la page d’installation dans un navigateur compatible et confirmez l’installation si elle est proposée. Sur iPhone ou iPad, ouvrez l’application dans Safari, puis utilisez Partager et Sur l’écran d’accueil. Vous pouvez aussi utiliser votre navigateur sans installer l’application.",
    ],
    [
      "Comment accéder aux groupes et aux séances ?",
      "Créez votre compte dans l’application avec vos informations et votre établissement. L’administration examine votre inscription et vous affecte aux groupes. Un compte validé est nécessaire pour accéder aux échanges et aux séances.",
    ],
    [
      "Comment choisir un créneau d’entraînement ?",
      "Dans votre groupe, ouvrez la séance et votez pour un créneau encore ouvert et disposant de places. Respectez les règles de vote affichées : un horaire commencé ou complet n’est plus disponible.",
    ],
  ],
  en: [
    [
      "What is the Team Chtaw app for?",
      "Team Chtaw supports physical exam preparation. The app brings together your groups, conversations, polls, sessions and personal attendance history.",
    ],
    [
      "How do I install Team Chtaw on Android or iPhone?",
      "On Android, open the installation page in a compatible browser and confirm installation if offered. On iPhone or iPad, open the app in Safari, then use Share and Add to Home Screen. You can also use your browser without installing the app.",
    ],
    [
      "How do I access groups and sessions?",
      "Create your account in the app with your details and school. The administration reviews your registration and assigns you to groups. An approved account is required to access conversations and sessions.",
    ],
    [
      "How do I choose a training session time?",
      "In your group, open the session and vote for a time slot that is still open and has places available. Follow the displayed voting rules: slots that have started or are full are no longer available.",
    ],
  ],
} as const;

export const pageUrl = (language: SiteLanguage) =>
  `${SITE_URL}/${language === "en" ? "?lang=en" : ""}`;

export function homeHead(language: SiteLanguage) {
  const copy = SEO_COPY[language];
  const image = `${SITE_URL}/images/chtaw-motion-wide-v1.webp`;
  return {
    meta: [
      { title: copy.title },
      { name: "description", content: copy.description },
      { name: "robots", content: "index, follow, max-image-preview:large" },
      { property: "og:site_name", content: BRAND },
      { property: "og:type", content: "website" },
      { property: "og:title", content: copy.title },
      { property: "og:description", content: copy.description },
      { property: "og:url", content: pageUrl(language) },
      { property: "og:locale", content: language === "fr" ? "fr_TN" : "en_US" },
      { property: "og:image", content: image },
      { property: "og:image:width", content: "1920" },
      { property: "og:image:height", content: "480" },
      { property: "og:image:alt", content: copy.imageAlt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: copy.title },
      { name: "twitter:description", content: copy.description },
      { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: copy.imageAlt },
    ],
    links: [
      { rel: "canonical", href: pageUrl(language) },
      { rel: "alternate", hrefLang: "fr", href: pageUrl("fr") },
      { rel: "alternate", hrefLang: "en", href: pageUrl("en") },
      { rel: "alternate", hrefLang: "x-default", href: pageUrl("fr") },
    ],
  };
}

export function structuredData(language: SiteLanguage) {
  const copy = SEO_COPY[language];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: BRAND,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/team-chtaw-icon.png`,
        email: FOOTER_CONTACT.email,
        telephone: FOOTER_CONTACT.phone,
        sameAs: SOCIAL_LINKS.map((link) => link.href),
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: BRAND,
        url: `${SITE_URL}/`,
        inLanguage: ["fr", "en"],
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "WebPage",
        "@id": `${pageUrl(language)}#webpage`,
        url: pageUrl(language),
        name: copy.title,
        description: copy.description,
        inLanguage: language,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${pageUrl(language)}#faq`,
        inLanguage: language,
        mainEntity: FAQ[language].map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  };
}

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

export function sitemapXml() {
  const alternates = `<xhtml:link rel="alternate" hreflang="fr" href="${pageUrl("fr")}"/><xhtml:link rel="alternate" hreflang="en" href="${pageUrl("en")}"/><xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl("fr")}"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${(["fr", "en"] as const).map((language) => `<url><loc>${pageUrl(language)}</loc>${alternates}</url>`).join("")}</urlset>`;
}

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
