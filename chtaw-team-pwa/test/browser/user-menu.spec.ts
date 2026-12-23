import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { fixture } from "./fixtures";

for (const focused of [false, true]) for (const action of ["My profile", "Settings", "Sign out"]) {
  test(`${action} ${focused ? "focused trigger" : "native activation"}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await fixture(page, "USER", "light", "en");
    if (info.project.metadata.standalone) await page.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
      const original = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const result = original(query);
        if (query === "(display-mode: standalone)") Object.defineProperty(result, "matches", { value: true });
        return result;
      };
    });
    const headers = { "Access-Control-Allow-Origin": new URL(info.project.use.baseURL!).origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Authorization,Content-Type,X-Session-Transport", "Access-Control-Allow-Methods": "POST,OPTIONS" };
    await page.route("**/socket.io/**", route => route.fulfill({ status: 400, headers, json: { code: 0 } }));
    let logoutCount = 0;
    await page.route("**/api/v1/auth/logout-browser", route => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      logoutCount++;
      return route.fulfill({ status: 204, headers });
    });
    await page.goto("/app");
    const menu = page.locator(".user-menu"), trigger = menu.locator("summary");
    await expect(trigger).toBeVisible();
    // Record browser-native ordering and hit targets, without altering events.
    await page.evaluate(() => {
      const events: unknown[] = [];
      Object.assign(window, { menuTrace: events });
      for (const type of ["pointerdown", "pointerup", "focusout", "click"]) document.addEventListener(type, event => {
        const target = event.target as Element;
        if (target.closest(".user-menu")) events.push({ type, target: target.closest("a,button,summary")?.tagName, text: target.closest("a,button")?.textContent, relatedTarget: (event as FocusEvent).relatedTarget instanceof Element ? ((event as FocusEvent).relatedTarget as Element).tagName : null, open: document.querySelector(".user-menu")?.hasAttribute("open") });
      }, true);
    });
    const activate = async (target: ReturnType<typeof page.locator>) => info.project.use.hasTouch ? target.tap() : target.click();
    let actionTrace: unknown[] | undefined;
    try {
      await activate(trigger);
      await expect(menu).toHaveAttribute("open", "");
      if (focused) await trigger.focus();
      const item = menu.getByRole(action === "Sign out" ? "button" : "link", { name: action, exact: true });
      // Hit testing identifies invisible overlays or stacking problems.
      expect(await item.evaluate(element => {
        const box = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      })).toBe(true);
      await activate(item);
      await expect(page).toHaveURL(action === "My profile" ? /\/app\/profile$/ : action === "Settings" ? /\/app\/settings$/ : /\/login$/);
      await expect(page.locator(".user-menu[open]")).toHaveCount(0);
      actionTrace = await page.evaluate(() => (window as unknown as { menuTrace?: unknown[] }).menuTrace);
      if (action === "Sign out") {
        await expect.poll(() => logoutCount).toBeGreaterThanOrEqual(1);
        const clicks = actionTrace as { type: string; text?: string }[];
        expect(clicks.filter(event => event.type === "click" && event.text === "Sign out")).toHaveLength(1);
        expect(await page.evaluate(() => localStorage.getItem("chtaw-signed-out"))).toBe("1");
        const beforeReload = logoutCount;
        await page.goto("/app");
        await expect(page).toHaveURL(/\/login$/);
        // Login/restore deliberately retry browser revocation; those requests
        // are distinct from the single native click and logout action.
        expect(logoutCount).toBeGreaterThan(beforeReload);
      }
      expect(errors).toEqual([]);
    } finally {
      const trace = JSON.stringify(actionTrace ?? await page.evaluate(() => (window as unknown as { menuTrace?: unknown[] }).menuTrace ?? []), null, 2);
      await mkdir(info.outputDir, { recursive: true });
      await writeFile(info.outputPath("events.json"), trace);
      await info.attach("native-menu-events", { contentType: "application/json", path: info.outputPath("events.json") });
    }
  });
}

test("outside dismissal, Escape, keyboard focus and notification menu", async ({ page }, info) => {
  await fixture(page, "USER", "light", "en");
  await page.route("**/socket.io/**", route => route.fulfill({ status: 400, headers: { "Access-Control-Allow-Origin": new URL(info.project.use.baseURL!).origin, "Access-Control-Allow-Credentials": "true" }, json: { code: 0 } }));
  await page.goto("/app");
  const menu = page.locator(".user-menu"), trigger = menu.locator("summary");
  const activate = async (target: ReturnType<typeof page.locator>) => info.project.use.hasTouch ? target.tap() : target.click();
  await activate(trigger);
  await activate(page.getByRole("heading", { name: "Conversations." }));
  await expect(menu).not.toHaveAttribute("open", "");
  await activate(trigger);
  await page.keyboard.press("Escape");
  await expect(menu).not.toHaveAttribute("open", "");
  await expect(trigger).toBeFocused();
  await activate(trigger);
  const bell = page.getByRole("button", { name: "Notifications", exact: true });
  await bell.focus();
  await expect(menu).not.toHaveAttribute("open", "");
  await activate(bell);
  await expect(page.getByRole("dialog", { name: "Notifications", exact: true })).toBeVisible();
});
