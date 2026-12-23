import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { fixture } from "./fixtures";
import type { SharedMedia } from "../../src/services/media.service";

const jpeg = readFileSync(new URL("../../../src/assets/slide-training.jpg", import.meta.url));
function item(index: number): SharedMedia {
  const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
  return { id, mediaId: id, createdAt: new Date(Date.UTC(2026, 11, 5, 12, 0, -index * 3600)).toISOString(), width: 1280, height: 720,
    sender: { id: "fixture-account", firstName: "Nadia", lastName: "Team" }, thumbnailUrl: `/api/v1/uploads/${id}/thumbnail`, originalUrl: `/api/v1/uploads/${id}` };
}
async function visibleThumbnailsReady(gallery: import("@playwright/test").Locator) {
  await expect.poll(() => gallery.locator("[data-media-id]").evaluateAll(nodes => {
    const visible = nodes.filter(node => {
      const rect = node.getBoundingClientRect(), parent = node.closest("[data-media-scroll]")!.getBoundingClientRect();
      return Math.min(rect.bottom, parent.bottom) - Math.max(rect.top, parent.top) > 10;
    });
    return visible.length > 0 && visible.every(node => { const image = node.querySelector("img"); return image?.complete && image.naturalWidth > 0; });
  })).toBe(true);
}
async function setup(page: import("@playwright/test").Page, theme = "light", language = "fr", total = 10000) {
  const thumbnail = await sharp(jpeg).resize({ width: 384, height: 384, fit: "inside" }).webp({ quality: 72 }).toBuffer();
  await fixture(page, "USER", theme, language);
  let count = total, pages = 0, summaries = 0, originals = 0, thumbs = 0, bytes = 0, fail = false, slow = false;
  const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3031", "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Allow-Methods": "GET,OPTIONS" };
  await page.route("**/api/v1/groups/fixture-group/messages**", route => route.fulfill({ headers, json: { items: [], nextCursor: null } }));
  await page.route("**/socket.io/**", route => route.fulfill({ status: 204, headers }));
  await page.route("**/api/v1/groups/fixture-group/media**", async route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (slow) await new Promise(resolve => setTimeout(resolve, 600));
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/summary")) {
      summaries++;
      const body = { total: count, items: Array.from({ length: Math.min(3, count) }, (_, index) => item(index)) };
      bytes += Buffer.byteLength(JSON.stringify(body));
      return route.fulfill({ headers, json: body });
    }
    pages++;
    if (fail) { fail = false; return route.fulfill({ headers, status: 503, json: { message: "Fixture unavailable" } }); }
    expect(url.searchParams.get("limit")).toBe("24");
    const offset = Number(url.searchParams.get("cursor") ?? 0), end = Math.min(offset + 24, count);
    const body = { items: Array.from({ length: Math.max(0, end - offset) }, (_, index) => item(index + offset)), hasMore: end < count, nextCursor: end < count ? String(end) : null };
    bytes += Buffer.byteLength(JSON.stringify(body));
    return route.fulfill({ headers, json: body });
  });
  await page.route("**/api/v1/uploads/**", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    const thumb = new URL(route.request().url()).pathname.endsWith("/thumbnail");
    if (thumb) thumbs++; else originals++;
    const body = thumb ? thumbnail : jpeg; bytes += body.length;
    return route.fulfill({ headers, contentType: thumb ? "image/webp" : "image/jpeg", body });
  });
  return { metrics: () => ({ total: count, pages, summaries, originals, thumbs, bytes }), count: (value: number) => { count = value; }, fail: () => { fail = true; }, slow: () => { slow = true; } };
}
for (const theme of ["light", "dark"]) for (const language of ["fr", "en"]) {
  test(`${language} ${theme}: independent preview, paged grid and original-only-on-open`, async ({ page }, info) => {
    const state = await setup(page, theme, language), en = language === "en";
    if (info.project.metadata.standalone) await page.addInitScript(() => { Object.defineProperty(navigator, "standalone", { value: true }); });
    await page.goto("/app/groups/fixture-group", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: en ? "View members" : "Voir les membres", exact: true }).click();
    const compact = page.getByRole("region", { name: en ? "Shared moments" : "Moments partagés" });
    await expect(compact.getByText(/10.?000 photos/)).toBeVisible();
    await expect(compact.locator("img")).toHaveCount(3);
    expect(state.metrics().originals).toBe(0); expect(state.metrics().pages).toBe(0);
    await page.screenshot({ path: info.outputPath("preview.png"), animations: "disabled" });
    await compact.getByRole("button", { name: /9997|9.997/ }).click();
    const gallery = page.getByRole("dialog", { name: en ? "Shared media" : "Médias partagés", exact: true });
    await expect(gallery.locator("[data-media-id]").first()).toBeVisible();
    await visibleThumbnailsReady(gallery);
    await page.screenshot({ path: info.outputPath("gallery-top.png"), animations: "disabled" });
    expect(state.metrics().pages).toBeGreaterThan(0);
    for (let index = 0; index < 4; index++) {
      const before = Number(await gallery.locator("[data-loaded-media]").getAttribute("data-loaded-media"));
      await gallery.locator("[data-media-scroll]").evaluate(node => { node.scrollTop = node.scrollHeight; });
      await expect.poll(async () => Number(await gallery.locator("[data-loaded-media]").getAttribute("data-loaded-media"))).toBeGreaterThan(before);
    }
    const mountedGridTiles = await gallery.locator("[data-media-id]").count();
    const loadedMetadata = Number(await gallery.locator("[data-loaded-media]").getAttribute("data-loaded-media"));
    const memory = await page.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null);
    expect(mountedGridTiles).toBeLessThan(100);
    expect(state.metrics().originals).toBe(0);
    expect(await gallery.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await visibleThumbnailsReady(gallery);
    await page.screenshot({ path: info.outputPath("gallery.png"), animations: "disabled" });
    const scroller = gallery.locator("[data-media-scroll]"), position = await scroller.evaluate(node => node.scrollTop);
    const visibleIndex = await gallery.locator("[data-media-id]").evaluateAll(nodes => nodes.findIndex(node => {
      const rect = node.getBoundingClientRect(), parent = node.closest("[data-media-scroll]")!.getBoundingClientRect();
      return rect.top >= parent.top && rect.bottom <= parent.bottom;
    }));
    await gallery.locator("[data-media-id]").nth(visibleIndex).click();
    const viewer = page.getByRole("dialog", { name: en ? "Full-size shared photo" : "Photo partagée en grand format", exact: true });
    await expect.poll(() => viewer.locator("img").evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    expect(await viewer.locator("img").evaluate(node => getComputedStyle(node).objectFit)).toBe("contain");
    expect(state.metrics().originals).toBe(1);
    expect(await viewer.locator("img").evaluate((image: HTMLImageElement) => {
      const rect = image.getBoundingClientRect(); return Math.abs(rect.width / rect.height - image.naturalWidth / image.naturalHeight);
    })).toBeLessThan(.02);
    await page.screenshot({ path: info.outputPath("viewer-fit.png"), animations: "disabled" });
    await viewer.getByRole("button", { name: en ? "Next photo" : "Photo suivante" }).click();
    await expect.poll(() => state.metrics().originals).toBe(2);
    if (info.project.use.hasTouch) {
      const stage = viewer.locator("img").locator("..").locator("..");
      await stage.dispatchEvent("pointerdown", { clientX: 250, clientY: 200, isPrimary: true, pointerType: "touch" });
      await stage.dispatchEvent("pointerup", { clientX: 100, clientY: 200, isPrimary: true, pointerType: "touch" });
    } else await page.keyboard.press("ArrowRight");
    await expect.poll(() => state.metrics().originals).toBe(3);
    await viewer.getByRole("button", { name: en ? "Zoom in" : "Zoomer" }).click();
    await expect(viewer.getByRole("button", { name: en ? "Reset zoom" : "Réinitialiser le zoom" })).toBeVisible();
    // Chromium canonicalizes "pan-x pan-y pinch-zoom" to "manipulation".
    const zoomTouchAction = await viewer.locator("img").locator("..").locator("..").evaluate(node => getComputedStyle(node).touchAction);
    expect(zoomTouchAction === "manipulation" || zoomTouchAction.includes("pan-x")).toBe(true);
    await page.screenshot({ path: info.outputPath("viewer.png"), animations: "disabled" });
    await viewer.getByRole("button", { name: en ? "Close" : "Fermer", exact: true }).click();
    expect(await scroller.evaluate(node => node.scrollTop)).toBe(position);
    await gallery.getByRole("button", { name: en ? "Back" : "Retour", exact: true }).click();
    await expect(compact).toBeVisible();
    const measurementPath = info.outputPath("measurements.json");
    writeFileSync(measurementPath, JSON.stringify({ ...state.metrics(), loadedMetadata, mountedGridTiles, usedJSHeapSize: memory }));
    await info.attach("measurements.json", { contentType: "application/json", path: measurementPath });
  });
}
test("0/1/2/3/4/100/1000/10000 photos: compact counts never depend on loaded messages", async ({ page }) => {
  const state = await setup(page);
  for (const total of [0, 1, 2, 3, 4, 100, 1000, 10000]) {
    state.count(total); await page.goto("/app/groups/fixture-group");
    await page.getByRole("button", { name: "Voir les membres", exact: true }).click();
    const compact = page.getByRole("region", { name: "Moments partagés" });
    await expect(compact.locator("img")).toHaveCount(Math.min(total, 3));
    if (!total) await expect(compact.getByText("Aucune photo partagée")).toBeVisible();
    expect(state.metrics().pages).toBe(0); expect(state.metrics().originals).toBe(0);
  }
});
test("slow network, failed page retry and closing while a request is pending", async ({ page }) => {
  const state = await setup(page, "dark", "en", 100);
  await page.goto("/app/groups/fixture-group");
  await page.getByRole("button", { name: "View members", exact: true }).click();
  state.fail(); state.slow();
  await page.getByRole("button", { name: "View all", exact: true }).click();
  const gallery = page.getByRole("dialog", { name: "Shared media", exact: true });
  await expect(gallery.getByRole("status", { name: "Loading more photos..." })).toBeVisible();
  await expect(gallery.getByRole("alert")).toBeVisible();
  await gallery.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(gallery.locator("[data-media-id]").first()).toBeVisible();
  await gallery.getByRole("button", { name: "Back", exact: true }).click();
  await expect(gallery).toHaveCount(0);
});
