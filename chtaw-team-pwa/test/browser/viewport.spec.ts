import { test, expect, type Page } from "@playwright/test";
import { fixture } from "./fixtures";

// Reproduce OS viewport transitions independently of the browser emulator's
// inability to open an Android/iOS software keyboard or suspend the OS.
async function mockViewport(page: Page, stale = false) {
  await page.addInitScript(({ stale }) => {
    const viewport = Object.assign(new EventTarget(), { height: stale ? 500 : innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    Object.assign(window, { testViewport: viewport });
  }, { stale });
}
async function viewportEvent(page: Page, height: number, offsetTop = 0, scale = 1) {
  await page.evaluate(({ height, offsetTop, scale }) => {
    const viewport = (window as unknown as { testViewport: VisualViewport }).testViewport;
    Object.assign(viewport, { height, offsetTop, scale });
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
  }, { height, offsetTop, scale });
}
async function expectFrame(page: Page, bottom?: number) {
  await expect.poll(async () => page.locator(".workspace").evaluate((node, expected) =>
    Math.abs(node.getBoundingClientRect().bottom - (expected ?? innerHeight)), bottom)).toBeLessThanOrEqual(1);
  const geometry = await page.evaluate(() => {
    const workspace = document.querySelector(".workspace")!;
    const nav = document.querySelector(workspace.classList.contains("student-workspace") ? ".rail" : ".admin-mobile-nav")!;
    const content = document.querySelector(".workspace-content")!;
    return { bottom: workspace.getBoundingClientRect().bottom, navBottom: nav.getBoundingClientRect().bottom,
      navTop: nav.getBoundingClientRect().top, contentBottom: content.getBoundingClientRect().bottom,
      mobile: innerWidth <= 640, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  expect(geometry.overflow).toBeLessThanOrEqual(1);
  if (geometry.mobile) {
    expect(Math.abs(geometry.navBottom - geometry.bottom)).toBeLessThanOrEqual(1);
    expect(geometry.contentBottom).toBeLessThanOrEqual(geometry.navTop + 1);
  }
}

for (const role of ["USER", "ADMIN", "COLLABORATOR"] as const) {
  test(`${role}: shared pages, PWA metadata and single safe-area reserve`, async ({ page }) => {
    await fixture(page, role, "dark");
    await page.route("**/api/v1/users/members?**", route => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      return route.fulfill({ headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3019", "Access-Control-Allow-Credentials": "true" },
        json: { items: [], total: 0, page: 1, pageSize: 6, counts: { ALL: 0, PENDING: 0, APPROVED: 0, REJECTED: 0 } } });
    });
    // Standalone signal only: this does not pretend to install a native iOS PWA.
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { configurable: true, value: true }));
    for (const route of [role === "ADMIN" ? "/admin/users" : role === "COLLABORATOR" ? "/collaborator" : "/app/attendance", "/app/profile", "/app/settings", "/app/notifications"]) {
      await page.goto(route);
      await expect(page.locator(".workspace-topbar")).toBeVisible();
      await expectFrame(page);
    }
    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).toContain("viewport-fit=cover");
    expect(viewport).toContain("interactive-widget=resizes-content");
    const manifest = await (await page.request.get("/manifest.webmanifest")).json();
    expect(manifest.display).toBe("standalone");
    if (await page.evaluate(() => innerWidth <= 640)) {
      await page.locator(".workspace").evaluate(node => (node as HTMLElement).style.setProperty("--workspace-bottom-inset", "34px"));
      const bar = page.locator(role === "USER" ? ".workspace > .rail" : ".admin-mobile-nav");
      expect((await bar.boundingBox())!.height).toBe(110);
      await expect(bar).toHaveCSS("padding-bottom", "40px");
      await expectFrame(page);
      await page.locator(".workspace").evaluate(node => (node as HTMLElement).style.removeProperty("--workspace-bottom-inset"));
    }
  });

  test(`${role}: refresh, stale viewport, resume, orientation and scrolling`, async ({ page }) => {
    await fixture(page, role, "dark");
    await mockViewport(page, true);
    await page.goto("/app/settings");
    await expect(page.locator(".workspace-topbar")).toBeVisible();
    await expectFrame(page);
    await page.reload();
    await expect(page.locator(".workspace-topbar")).toBeVisible();
    await expectFrame(page);
    for (const event of ["pageshow", "focus", "orientationchange"]) {
      await page.evaluate(event => window.dispatchEvent(new Event(event)), event);
      await expectFrame(page);
    }
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expectFrame(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await expectFrame(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectFrame(page);
    // Force real content overflow: it must scroll inside its allocated area.
    await page.locator(".workspace-content").evaluate(node => {
      const filler = document.createElement("div"); filler.style.height = "1800px"; node.append(filler); node.scrollTop = 300;
    });
    expect(await page.locator(".workspace-content").evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await expectFrame(page);
    await page.screenshot({ path: test.info().outputPath(`${role}-resumed.png`) });
  });

  test(`${role}: chat keyboard, dismiss, pinch zoom and draft preservation`, async ({ page }) => {
    await fixture(page, role, "light");
    await mockViewport(page);
    let sent = 0;
    await page.route("**/api/v1/groups/fixture-group/messages**", route => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3019", "Access-Control-Allow-Credentials": "true" };
      if (route.request().method() === "POST") {
        sent++;
        return route.fulfill({ headers, json: { id: "sent-message", groupId: "fixture-group", authorId: "fixture-account", kind: "text", text: route.request().postDataJSON().text, createdAt: "2026-12-04T10:00:00Z" } });
      }
      return route.fulfill({ headers, json: { items: [], nextCursor: null } });
    });
    await page.goto("/app/groups/fixture-group");
    const input = page.getByRole("textbox", { name: "Votre message" });
    await input.fill("Brouillon conservé");
    const height = await page.evaluate(() => innerHeight);
    await viewportEvent(page, height - 280, 20);
    await expectFrame(page, height - 260);
    const composer = page.locator(".composer");
    expect((await composer.boundingBox())!.y + (await composer.boundingBox())!.height).toBeLessThanOrEqual(height - 260);
    await expect(input).toHaveValue("Brouillon conservé");
    await expect(input).toBeFocused();
    // Keyboard dismissed while the textarea keeps focus.
    await viewportEvent(page, height);
    await expectFrame(page);
    await viewportEvent(page, height / 2, 0, 2);
    await expectFrame(page);
    await viewportEvent(page, height - 280);
    await input.blur();
    // Even if the final OS resize event is lost, the old keyboard height is gone.
    await expectFrame(page);
    await expect(input).toHaveValue("Brouillon conservé");
    expect(sent).toBe(0);
    await page.screenshot({ path: test.info().outputPath(`${role}-chat-restored.png`) });
    await input.press("Enter");
    await expect(input).toHaveValue("");
    expect(sent).toBe(1);
    await expect(page.locator(".message-body").getByText("Brouillon conservé", { exact: true })).toBeVisible();
  });
}
