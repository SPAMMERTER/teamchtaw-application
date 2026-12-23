import { createFileRoute } from "@tanstack/react-router";
import { Navbar } from "@/components/site/Navbar";
import { HeroCarousel } from "@/components/site/HeroCarousel";
import { GuideSection, ContactSection, DownloadSection, Footer } from "@/components/site/Sections";
import { FAQ, SEO_COPY, homeHead, serializeJsonLd, structuredData } from "@/lib/seo";
import { useSiteCopy } from "@/lib/site-language";
import { useEffect } from "react";

export const Route = createFileRoute("/")({
  head: ({ match }) => homeHead(match.context.siteLanguage),
  component: Index,
});

function Index() {
  const { language } = useSiteCopy();
  const copy = SEO_COPY[language];
  useEffect(() => {
    const head = homeHead(language);
    document.title = copy.title;
    for (const meta of head.meta) {
      const attribute = "name" in meta ? "name" : "property" in meta ? "property" : null;
      if (!attribute) continue;
      const value =
        attribute === "name"
          ? (meta as { name: string }).name
          : (meta as { property: string }).property;
      document
        .querySelector(`meta[${attribute}="${value}"]`)
        ?.setAttribute("content", (meta as { content: string }).content);
    }
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", head.links[0]!.href);
  }, [language, copy]);
  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main-content" className="pt-20 md:pt-24">
        <HeroCarousel />
        <section className="mx-auto max-w-7xl px-4 py-16 md:px-8" aria-labelledby="site-heading">
          <h1 id="site-heading" className="font-display text-4xl md:text-6xl">
            {copy.heading}
          </h1>
          <div className="mt-5 max-w-3xl space-y-4 text-lg text-muted-foreground">
            {copy.intro.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
        <GuideSection />
        <section
          id="faq"
          className="mx-auto max-w-7xl px-4 py-16 md:px-8"
          aria-labelledby="faq-heading"
        >
          <h2 id="faq-heading" className="font-display text-4xl md:text-6xl">
            {copy.faqTitle}
          </h2>
          <div className="mt-8 max-w-3xl divide-y rounded-2xl border px-6">
            {FAQ[language].map(([question, answer]) => (
              <details key={question} className="py-5">
                <summary className="cursor-pointer text-lg font-semibold">{question}</summary>
                <p className="mt-3 leading-relaxed text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <ContactSection />
        <DownloadSection />
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData(language)) }}
      />
    </div>
  );
}
