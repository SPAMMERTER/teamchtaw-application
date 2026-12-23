import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fixture } from "./fixtures";

const ids = [1, 2, 3, 4].map(value => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`);
const photoId = "00000000-0000-4000-8000-000000000099";
const image = `/api/v1/groups/directory/${ids[0]}/image/${photoId}`;
const photo = readFileSync(new URL("../../../src/assets/slide-training.jpg", import.meta.url));

for (const role of ["USER", "COLLABORATOR"] as const) for (const theme of ["light", "dark"]) for (const language of ["fr", "en"]) {
  test(`${role} ${theme} ${language}: search, photos, lightbox and request rules`, async ({ page }) => {
    const en = language === "en";
    await fixture(page, role, theme, language);
    let joined = false, sends = 0;
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3023", "Access-Control-Allow-Credentials": "true" };
    await page.route("**/api/v1/groups/**", async route => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/groups/directory") return route.fulfill({ headers, json: [
        { id: ids[0], name: "Team Training", image, isGeneral: false, isMember: false, requestStatus: joined ? "PENDING" : null },
        { id: ids[1], name: "Atelier Danse", image: null, isGeneral: false, isMember: false, requestStatus: "PENDING" },
        { id: ids[2], name: "Club Musique", image: null, isGeneral: false, isMember: false, requestStatus: "REJECTED" },
        { id: ids[3], name: "Groupe actuel", image: null, isGeneral: false, isMember: true, requestStatus: "APPROVED" },
      ] });
      if (path === image) {
        expect(route.request().headers().authorization).toMatch(/^Bearer /);
        return route.fulfill({ headers: { ...headers, "Cache-Control": "private, no-store" }, contentType: "image/jpeg", body: photo });
      }
      if (path === `/api/v1/groups/${ids[0]}/join-requests`) {
        expect(route.request().method()).toBe("POST"); sends++; joined = true;
        return route.fulfill({ headers, status: 201, json: { id: "fixture-request", status: "PENDING" } });
      }
      throw Error("Unexpected private group content request: " + path);
    });
    await page.goto(role === "USER" ? "/app/groups" : "/app");
    const trigger = page.getByRole("button", { name: en ? "Available groups" : "Groupes disponibles", exact: true });
    if (role !== "USER") {
      await expect(trigger).toBeVisible();
      expect(await trigger.evaluate(node => getComputedStyle(node).backgroundImage)).toContain("linear-gradient");
      await page.screenshot({ path: test.info().outputPath("trigger.png") });
      await trigger.click();
    }
    const directory = page.getByRole(role === "USER" ? "region" : "dialog", { name: en ? "Available groups" : "Groupes disponibles", exact: true });
    await expect(directory.getByText("Team Training", { exact: true })).toBeVisible();
    await expect(directory.getByText("Groupe actuel", { exact: true })).toHaveCount(0);
    await expect(directory.getByRole("button", { name: en ? "Request pending" : "Demande en attente", exact: true })).toBeDisabled();
    await expect(directory.getByRole("button", { name: en ? "Request declined" : "Demande refusée", exact: true })).toBeDisabled();
    const avatar = directory.getByRole("button", { name: en ? "Enlarge photo of Team Training" : "Agrandir la photo de Team Training", exact: true });
    await expect.poll(() => avatar.locator("img").evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("directory.png") });
    expect(await directory.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await avatar.click();
    const viewer = page.getByRole("dialog", { name: "Team Training", exact: true });
    const full = viewer.getByRole("img");
    await expect.poll(() => full.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    const ratio = await full.evaluate((node: HTMLImageElement) => { const box = node.getBoundingClientRect(); return Math.abs(box.width / box.height - node.naturalWidth / node.naturalHeight); });
    expect(ratio).toBeLessThan(0.02);
    expect(await full.evaluate(node => getComputedStyle(node).touchAction)).toMatch(/pinch-zoom|manipulation|auto/);
    if (role !== "USER") expect(await page.locator(".modal-overlay").last().evaluate(node => Number(getComputedStyle(node).zIndex)))
      .toBeGreaterThan(await page.locator(".modal-content").first().evaluate(node => Number(getComputedStyle(node).zIndex)));
    expect(sends).toBe(0);
    await page.screenshot({ path: test.info().outputPath("lightbox.png") });
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(directory).toBeVisible();
    await avatar.click();
    await viewer.getByRole("button", { name: en ? "Close" : "Fermer", exact: true }).click();
    await expect(viewer).toHaveCount(0);
    await avatar.click();
    if (test.info().project.use.hasTouch) await page.touchscreen.tap(2, 2);
    else await page.mouse.click(2, 2);
    await expect(viewer).toHaveCount(0);
    await avatar.click();
    // Click the dark margin surrounding the landscape image, within the viewer.
    const stage = full.locator("..");
    await stage.click({ position: { x: 20, y: 20 } });
    await expect(viewer).toHaveCount(0);
    const search = directory.getByRole("searchbox");
    await search.fill("ATELIER danse");
    await expect(directory.getByText("Team Training", { exact: true })).toHaveCount(0);
    await expect(directory.getByText("Atelier Danse", { exact: true })).toBeVisible();
    await search.fill("introuvable");
    await expect(directory.getByText(en ? "No groups match your search." : "Aucun groupe ne correspond à votre recherche.")).toBeVisible();
    await search.fill("");
    await directory.getByRole("button", { name: en ? "Request to join Team Training" : "Demander à rejoindre Team Training", exact: true }).click();
    await expect.poll(() => sends).toBe(1);
    await expect(directory.getByRole("button", { name: en ? "Request to join Team Training" : "Demander à rejoindre Team Training", exact: true })).toHaveCount(0);
    await expect(directory.getByRole("button", { name: en ? "Request pending" : "Demande en attente", exact: true })).toHaveCount(2);
    if (role !== "USER") {
      await directory.getByRole("button", { name: en ? "Close" : "Fermer", exact: true }).click();
      await expect(directory).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  });
}

test("directory fits a reduced visual viewport while searching", async ({ page }) => {
  await fixture(page, "COLLABORATOR", "dark");
  await page.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    Object.assign(window, { testGroupsViewport: viewport });
  });
  await page.route("**/api/v1/groups/directory", route => route.fulfill({ headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3023", "Access-Control-Allow-Credentials": "true" }, json: [] }));
  await page.goto("/app");
  await page.getByRole("button", { name: "Groupes disponibles", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Groupes disponibles", exact: true });
  await dialog.getByRole("searchbox").focus();
  await page.evaluate(() => {
    const viewport = (window as unknown as { testGroupsViewport: VisualViewport }).testGroupsViewport;
    Object.assign(viewport, { height: 350, offsetTop: 20 }); viewport.dispatchEvent(new Event("resize"));
  });
  await expect(dialog).toHaveAttribute("data-keyboard-open", "true");
  const rect = await dialog.boundingBox();
  expect(rect!.y).toBeGreaterThanOrEqual(20); expect(rect!.y + rect!.height).toBeLessThanOrEqual(370);
  await page.evaluate(() => {
    const viewport = (window as unknown as { testGroupsViewport: VisualViewport }).testGroupsViewport;
    Object.assign(viewport, { height: innerHeight, offsetTop: 0 }); viewport.dispatchEvent(new Event("resize"));
  });
  await expect(dialog).not.toHaveAttribute("data-keyboard-open", "true");
});
