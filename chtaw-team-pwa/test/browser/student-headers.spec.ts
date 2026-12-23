import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";

const pages = [
  { path: "/app", fr: ["BIENVENUE DANS LA TEAM", "Accueil", "Retrouvez votre communauté et vos activités."], en: ["WELCOME TO THE TEAM", "Home", "Find your community and activities."] },
  { path: "/app/calendar", fr: ["RÉSERVEZ VOS SÉANCES", "Séances", "Consultez et réservez vos séances."], en: ["BOOK YOUR SESSIONS", "Sessions", "Browse and book your sessions."] },
  { path: "/app/attendance", fr: ["SUIVEZ VOTRE PROGRESSION", "Mes présences", "Consultez votre historique de présences et d'absences."], en: ["TRACK YOUR PROGRESS", "My attendance", "View your personal history and confirmed attendance."] },
  { path: "/app/groups", fr: ["VOTRE COMMUNAUTÉ", "Groupes", "Retrouvez votre équipe et découvrez de nouveaux groupes."], en: ["YOUR COMMUNITY", "Groups", "Find your team and discover new groups."] },
];
for (const language of ["fr", "en"] as const) for (const theme of ["light", "dark"]) {
  test(`${language} ${theme}: four consistent student headers`, async ({ page }, info) => {
    await fixture(page, "USER", theme, language);
    if (info.project.metadata.standalone) await page.addInitScript(() => {
      // Simulate the installed display mode; actual OS installation is outside this browser test.
      Object.defineProperty(navigator, "standalone", { value: true });
      const original = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const media = original(query);
        if (query === "(display-mode: standalone)") Object.defineProperty(media, "matches", { value: true });
        return media;
      };
    });
    await page.route("**/api/v1/groups/directory", route => route.fulfill({ headers: { "Access-Control-Allow-Origin": route.request().headers()["origin"] || "http://127.0.0.1:3031", "Access-Control-Allow-Credentials": "true" }, json: [] }));
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const geometry: { width: number; height: number; x: number; y: number }[] = [];
    for (const entry of pages) {
      await page.goto(entry.path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      const header = page.locator("[data-student-page-header]");
      await expect(header).toHaveCount(1);
      const [intro, title, description] = entry[language];
      await expect(header.getByText(intro!, { exact: true })).toBeVisible();
      await expect(header.getByRole("heading", { level: 1 })).toHaveText(title! + ".");
      await expect(header.getByText(description!, { exact: true })).toBeVisible();
      if (entry.path === "/app") {
        await expect(header.getByText("1", { exact: true })).toBeVisible();
        await expect(page.getByRole("searchbox", { name: language === "fr" ? "Rechercher un groupe" : "Search groups" })).toBeVisible();
      }
      await expect.poll(() => header.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1);
      geometry.push((await header.boundingBox())!);
      expect(await header.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath(entry.path === "/app" ? "conversations.png" : entry.path.split("/").at(-1)! + ".png"), fullPage: true, animations: "disabled" });
      // Change the existing theme attribute without navigation and check CSS responds.
      const before = await header.getByRole("heading").evaluate(node => getComputedStyle(node).color);
      await page.evaluate(next => { document.documentElement.dataset.theme = next; }, theme === "light" ? "dark" : "light");
      await expect.poll(() => header.getByRole("heading").evaluate(node => getComputedStyle(node).color)).not.toBe(before);
    }
    for (const rect of geometry.slice(1)) {
      expect(Math.abs(rect.width - geometry[0]!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(rect.height - geometry[0]!.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(rect.x - geometry[0]!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(rect.y - geometry[0]!.y)).toBeLessThanOrEqual(1);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(() => page.locator("[data-student-page-header]").evaluate(node => getComputedStyle(node).animationName)).toBe("none");
    expect(errors).toEqual([]);
  });
}
