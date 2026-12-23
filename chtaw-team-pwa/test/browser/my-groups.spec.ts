import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fixture } from "./fixtures";

const photo = readFileSync(new URL("../../../src/assets/slide-training.jpg", import.meta.url));
for (const language of ["fr", "en"]) for (const theme of ["light", "dark"]) {
  test(`${language} ${theme}: member images, fallbacks, counts and independent navigation`, async ({ page }) => {
    await fixture(page, "USER", theme, language);
    const en = language === "en";
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3023", "Access-Control-Allow-Credentials": "true" };
    const member = { description: "", color: "#aabbcc", isGeneral: false, memberIds: ["fixture-account"] };
    await page.route("**/api/v1/groups", route => route.fulfill({ headers, json: [
      { ...member, id: "photo", name: "Team Training", image: "/api/v1/uploads/photo" },
      { ...member, id: "none", name: "Sans Photo" },
      { ...member, id: "broken", name: "Photo Indisponible", image: "/api/v1/uploads/broken" },
    ] }));
    await page.route("**/api/v1/uploads/*", route => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /);
      return route.request().url().endsWith("broken")
        ? route.fulfill({ headers, status: 404, json: { message: "Image indisponible." } })
        : route.fulfill({ headers, contentType: "image/jpeg", body: photo });
    });
    await page.route("**/api/v1/groups/directory", route => route.fulfill({ headers, json: [
      { id: "other", name: "Autre Groupe", image: null, isGeneral: false, isMember: false, requestStatus: null },
      { id: "photo", name: "Team Training", isGeneral: false, isMember: true, requestStatus: "APPROVED" },
    ] }));
    await page.goto("/app/groups", { waitUntil: "domcontentloaded" });
    const mine = page.getByRole("region", { name: en ? "My groups" : "Mes groupes", exact: true });
    const available = page.getByRole("region", { name: en ? "Available groups" : "Groupes disponibles", exact: true });
    await expect(mine.getByText("3", { exact: true })).toBeVisible();
    await expect(available.getByText("1", { exact: true })).toBeVisible();
    await expect(mine.getByText("SP", { exact: true })).toBeVisible();
    await expect(mine.getByText("PI", { exact: true })).toBeVisible();
    const avatar = mine.getByRole("button", { name: en ? "Enlarge photo of Team Training" : "Agrandir la photo de Team Training" });
    await expect.poll(() => avatar.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    const before = page.url();
    await avatar.click();
    const viewer = page.getByRole("dialog", { name: "Team Training", exact: true });
    const image = viewer.getByRole("img");
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(page.url()).toBe(before);
    expect(await image.evaluate(node => getComputedStyle(node).objectFit)).toBe("contain");
    await page.screenshot({ path: test.info().outputPath("my-groups-lightbox.png") });
    await image.click();
    await expect(viewer).toBeVisible();
    await viewer.getByRole("button", { name: en ? "Close" : "Fermer", exact: true }).click();
    await expect(avatar).toBeFocused();
    await avatar.click();
    if (test.info().project.use.hasTouch) await page.touchscreen.tap(2, 2);
    else await page.mouse.click(2, 2);
    await expect(viewer).toHaveCount(0);
    await expect(mine.getByRole("link", { name: en ? "Open conversation" : "Ouvrir la conversation" }).first()).toHaveAttribute("href", "/app/groups/photo");
    await available.getByRole("searchbox").fill("inexistant");
    await expect(available.getByText("1", { exact: true })).toBeVisible();
    await available.getByRole("searchbox").fill("");
    await available.getByRole("searchbox").blur();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath("available-section.png"), fullPage: true });
    await mine.getByRole("heading", { level: 2 }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("groups-page.png"), fullPage: true });
  });
}
