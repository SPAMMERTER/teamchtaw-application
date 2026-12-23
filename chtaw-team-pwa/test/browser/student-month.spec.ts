import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";

for (const theme of ["light", "dark"]) {
  const en = theme === "dark";
  test(`compact student month ${theme}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-05T09:30:00Z"));
    await fixture(page, "USER", theme, en ? "en" : "fr");
    const requests: string[] = [];
    const entry = (id: string, day: string, status = "UPCOMING") => ({ id, sessionId: id, userId: "fixture-account", selectedSlotId: id + "slot", status, title: id, description: "", organizer: { id: "coach", firstName: "Coach", lastName: "Test" }, groups: [{ id: "one", name: "Group one" }, { id: "two", name: "Group two" }], slots: [{ id: id + "slot", label: "Selected slot", startsAt: `${day}T09:00:00Z`, endsAt: `${day}T10:30:00Z` }] });
    await page.route("**/api/v1/calendar/me?*", route => {
      const month = new URL(route.request().url()).searchParams.get("month")!; requests.push(month);
      return route.fulfill({ json: { items: month === "2026-12" ? [entry("Training", "2026-12-05"), entry("Training", "2026-12-05"), entry("Finished", "2026-12-05", "COMPLETED"), entry("Tomorrow", "2026-12-06")] : [], nextCursor: null } });
    });
    await page.goto("/app/calendar");
    await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(2);
    await expect(page.locator('[data-day="2026-12-05"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-day="2026-12-05"]')).toContainText("2");
    await expect(page.getByRole("heading", { name: en ? "Sessions on December 5, 2026" : "Séances du 5 décembre 2026" })).toBeVisible();
    await expect(page.getByText(en ? "In progress" : "En cours", { exact: true })).toBeVisible();
    await expect(page.getByText(en ? "Completed" : "Achevée", { exact: true })).toBeVisible();
    await expect(page.getByRole("combobox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: en ? "Refresh" : "Actualiser", exact: true })).toHaveCount(0);
    const before = requests.length;
    await page.locator('[data-day="2026-12-06"]').click();
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Tomorrow", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(page.url()).toContain("/app/calendar");
    expect(requests.length).toBe(before);
    await page.getByRole("button", { name: en ? "Next period" : "Période suivante" }).click();
    await expect(page.getByText(en ? "No sessions on this day." : "Aucune séance ce jour-là.")).toBeVisible();
    expect(requests.at(-1)).toBe("2027-01");
    const after = requests.length;
    await page.getByRole("button", { name: en ? "Previous period" : "Période précédente" }).click();
    await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
    expect(requests.length).toBe(after);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('[data-day="2026-12-05"]').evaluate(node => node.getBoundingClientRect().height)).toBeLessThanOrEqual(54);
    await page.screenshot({ path: test.info().outputPath("student-month.png"), fullPage: true });
  });

  for (const role of ["USER", "ADMIN", "COLLABORATOR"] as const) test(`${role} editable field fonts and focus ${theme}`, async ({ page, browserName }) => {
    await fixture(page, role, theme, en ? "en" : "fr");
    await page.route("**/api/v1/groups/directory", route => route.fulfill({ json: [] }));
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { configurable: true, value: true }));
    await page.goto(role === "USER" ? "/app/groups" : role === "ADMIN" ? "/admin/calendar" : "/collaborator");
    await expect(page.locator(".workspace")).toBeVisible();
    // Exercise all editable native types in a modal, including a deliberately
    // smaller component style. The global iOS floor must beat that style.
    await page.evaluate(() => {
      const dialog = document.createElement("dialog"); dialog.id = "font-probe";
      dialog.style.cssText = "width: min(90vw, 320px); max-width: 90vw; padding: 12px;";
      for (const type of ["text", "search", "email", "password", "tel", "url", "number", "date", "datetime-local", "time"]) {
        const field = document.createElement("input"); field.type = type; field.style.fontSize = "13px"; field.setAttribute("aria-label", "Probe " + type); dialog.append(field);
      }
      const area = document.createElement("textarea"); area.style.fontSize = "12px"; dialog.append(area);
      const select = document.createElement("select"); select.style.fontSize = "13px"; select.innerHTML = "<option>Option</option>"; dialog.append(select);
      const editable = document.createElement("div"); editable.contentEditable = "true"; editable.style.fontSize = "11px"; editable.textContent = "Message"; dialog.append(editable);
      document.body.append(dialog); dialog.showModal();
    });
    const ios = browserName === "webkit" && test.info().project.name === "iphone";
    const sizes = await page.locator('#font-probe input, #font-probe textarea, #font-probe select, #font-probe [contenteditable]').evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
    expect(sizes.every(size => ios ? size >= 16 : size < 16), JSON.stringify(sizes)).toBe(true);
    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(?:,|$)/i);
    const scale = await page.evaluate(() => visualViewport?.scale ?? 1);
    await page.locator('#font-probe input[type="search"]').focus();
    expect(await page.evaluate(() => visualViewport?.scale ?? 1)).toBe(scale);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.evaluate(() => document.querySelector("#font-probe")!.remove());
    if (role === "USER") {
      const search = page.locator('input[type="search"]').first();
      await expect(search).toBeVisible();
      const actual = await search.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
      expect(ios ? actual >= 16 : actual === 13).toBe(true);
      await search.focus();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  });
}
