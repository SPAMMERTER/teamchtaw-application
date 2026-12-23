import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";
for (const width of [320, 360, 375, 390, 430, 768, 1440]) for (const theme of ["light", "dark"]) {
  test(`admin persisted calendar at ${width}px in ${theme}`, async ({ page }, info) => {
    test.skip(["android", "iphone", "tablet"].includes(info.project.name), "Additional viewport matrix runs in the desktop engine; native mobile engines have the shared role suite.");
    const en = theme === "dark";
    await page.setViewportSize({ width, height: 1000 });
    await page.clock.setFixedTime(new Date("2026-11-06T12:00:00Z"));
    await fixture(page, "ADMIN", theme, en ? "en" : "fr");
    await page.route("**/api/v1/calendar/me?*", route => route.fulfill({ json: { items: [{
      id: "entry", userId: "fixture-account", sessionId: "session", selectedSlotId: null, status: "COMPLETED", title: "Completed session", description: "Historical details", organizer: { id: "fixture-account", firstName: "Mohamed", lastName: "Rami" }, groups: [{ id: "fixture-group", name: "Shared group" }], slots: [{ id: "slot", label: "Morning", startsAt: "2026-10-04T09:00:00Z", endsAt: "2026-10-04T10:30:00Z" }],
    }], nextCursor: null } }));
    await page.goto("/admin/calendar?week=2026-10-04");
    const event = page.locator("article").filter({ has: page.getByRole("heading", { name: "Completed session", exact: true }) });
    await expect(event).toHaveCount(1);
    await expect(event).toHaveAttribute("data-state", "PAST");
    await expect(event).toContainText(en ? "Past" : "Passée");
    const view = page.getByRole("combobox", { name: en ? "View" : "Vue", exact: true });
    await expect(view).toHaveValue("week");
    await view.selectOption("month");
    await expect(page.locator('button[aria-pressed]')).toHaveCount(35);
    expect(await page.locator(".workspace-content").evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await event.getByRole("button").click();
    await expect(page.getByRole("dialog")).toContainText("Historical details");
    await page.getByRole("button", { name: en ? "Close" : "Fermer", exact: true }).click();
    await page.reload();
    await expect(event).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("calendar.png"), fullPage: true });
    await expect(page.getByRole("link", { name: en ? "Create a session poll" : "Créer un sondage de séance", exact: true })).toHaveAttribute("href", "/admin/polls?create=session");
  });
}
