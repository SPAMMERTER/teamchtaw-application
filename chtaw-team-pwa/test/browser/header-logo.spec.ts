import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";

for (const role of ["USER", "ADMIN", "COLLABORATOR"] as const) {
  for (const language of ["fr", "en"] as const) {
    test(`${role} ${language}: theme logos load and switch without navigation`, async ({ page }, info) => {
      const initial = language === "fr" ? "light" : "dark";
      await fixture(page, role, initial, language);
      // All API and realtime requests are intercepted by the local fixture.
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto("/app/settings");
      const header = page.locator(".workspace-topbar");
      const purple = header.locator('img[src$="chtaw-team-purple-clean.png"]');
      const white = header.locator('img[src$="chtaw-team-white.png"]');
      const logo = header.getByRole("img", { name: "Team Chtaw", exact: true });
      await expect(logo).toHaveCount(1);
      for (const image of [purple, white]) {
        await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
        await expect(image).toHaveCSS("object-fit", "contain");
      }
      const assertTheme = async (theme: string) => {
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(purple).toHaveCSS("opacity", theme === "light" ? "1" : "0");
        await expect(white).toHaveCSS("opacity", theme === "dark" ? "1" : "0");
      };
      await assertTheme(initial);
      const wordmark = header.getByText("Team Chtaw", { exact: true });
      await expect(wordmark).toBeVisible();
      await expect(wordmark).toHaveCSS("font-family", /Chtaw Allura/);
      const before = await logo.boundingBox();
      const title = await wordmark.boundingBox();
      const actions = await header.locator(".workspace-topbar-actions").boundingBox();
      expect(before!.x + before!.width).toBeLessThanOrEqual(title!.x);
      expect(title!.x + title!.width).toBeLessThanOrEqual(actions!.x);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await page.evaluate(() => { (window as Window & { logoTestMarker?: boolean }).logoTestMarker = true; });
      const themeSelect = page.locator('select').filter({ has: page.locator('option[value="system"]') });
      for (const theme of ["light", "dark"] as const) {
        await themeSelect.selectOption(theme);
        await assertTheme(theme);
        expect(await logo.boundingBox()).toEqual(before);
        await header.screenshot({ path: info.outputPath(`${theme}-header.png`) });
      }
      expect(await page.evaluate(() => (window as Window & { logoTestMarker?: boolean }).logoTestMarker)).toBe(true);
      await page.reload();
      await assertTheme("dark");
      expect(errors).toEqual([]);
    });
  }
}
