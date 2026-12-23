import { test, expect, type Page } from "@playwright/test";
import { fixture } from "./fixtures";
import type { AppNotification } from "../../src/services/notifications.service";

const now = new Date("2026-12-09T08:00:00Z");
const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
async function priorityFixture(page: Page, theme: string, language: string) {
  await page.clock.install({ time: now });
  await fixture(page, "USER", theme, language);
  const en = language === "en";
  const make = (index: number, createdAt: string, session = true): AppNotification => ({
    id: id(index), groupId: "fixture-group", groupName: "Team Chtaw · Bac Sport", type: session ? "POLL" : "MESSAGE",
    pollType: session ? "SESSION" : undefined, entityId: session ? `poll-${index}` : `message-${index}`, optionId: null,
    senderName: index === 1 ? "Nadia Chtaw" : "Sami Team", title: "Nadia Chtaw · Team Chtaw",
    body: session ? (en ? "Session poll: Book your training slot for Saturday." : "Sondage de séance : réservez votre créneau d’entraînement du samedi.") : (en ? "Welcome to the team! See you at the next session." : "Bienvenue dans la team ! On se retrouve à la prochaine séance."),
    createdAt, readAt: null, pinned: session, pinUntil: session ? "2026-12-12T12:00:00Z" : null,
  });
  const session = make(1, "2026-12-08T15:30:00Z"), second = { ...make(2, "2026-12-07T12:00:00Z"), readAt: "2026-12-07T14:00:00Z" };
  const ordinary = make(3, "2026-12-09T07:50:00Z", false);
  const ordinaryPoll = { ...make(4, "2026-12-09T07:55:00Z"), pollType: "ORDINARY" as const, pinned: false, body: en ? "Poll: Which day works best?" : "Sondage : quel jour vous convient ?" };
  let rows = [ordinaryPoll, ordinary, session, second];
  const removed: string[] = [], opened: string[] = [], read: string[] = [];
  const headers = { "Access-Control-Allow-Origin": new URL(test.info().project.use.baseURL!).origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Authorization,Content-Type,X-Session-Transport", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS" };
  await page.route("**/api/v1/notifications?*", route => route.fulfill({ headers, json: { items: rows, unreadCount: rows.filter(row => !row.readAt).length, nextCursor: null } }));
  await page.route("**/api/v1/notifications/*", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const target = new URL(route.request().url()).pathname.split("/").at(-1)!;
    if (route.request().method() !== "DELETE") return route.fallback();
    removed.push(target); rows = rows.filter(row => row.id !== target);
    return route.fulfill({ headers, json: { unreadCount: rows.filter(row => !row.readAt).length } });
  });
  await page.route("**/api/v1/notifications/*/*", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const parts = new URL(route.request().url()).pathname.split("/"), key = parts[4], action = parts[5];
    const item = rows.find(row => row.id === key)!;
    if (action === "read") read.push(key); else if (action === "open") opened.push(key); else return route.fallback();
    rows = rows.map(row => row.id === key ? { ...row, readAt: now.toISOString() } : row);
    return route.fulfill({ headers, json: { unreadCount: rows.filter(row => !row.readAt).length, ...(action === "open" ? { href: `/app/groups/fixture-group?poll=${item.entityId}`, retained: true, readAt: now.toISOString() } : {}) } });
  });
  await page.route("**/api/v1/groups/fixture-group/messages?*", route => route.fulfill({ headers, json: { items: [{ id: "old-poll-message", groupId: "fixture-group", authorId: "coach", kind: "poll", pollId: session.entityId, text: "", createdAt: "2026-12-08T15:30:00Z", poll: { id: session.entityId, groupId: "fixture-group", authorId: "coach", question: "Réservez votre séance", type: "SESSION", status: "OPEN", singleChoice: true, votes: [], options: [{ id: "slot", label: "Samedi matin", startsAt: "2026-12-12T10:30:00Z", endsAt: "2026-12-12T12:00:00Z", capacity: 20, voteCount: 15 }] } }], nextCursor: null } }));
  return { session, second, removed, opened, read, get rows() { return rows; }, set rows(value: AppNotification[]) { rows = value; } };
}

for (const theme of ["light", "dark"]) for (const language of ["fr", "en"]) {
  test(`${theme} ${language}: priority design, reading, safe deletion and direct poll navigation`, async ({ page }, info) => {
    const state = await priorityFixture(page, theme, language), en = language === "en";
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("/app/notifications");
    const rows = page.locator(".notification-list > li"), first = page.locator(`[data-notification-id="${state.session.id}"]`);
    await expect(rows).toHaveCount(4); await expect(rows.first()).toHaveAttribute("data-notification-id", state.session.id);
    await expect(rows.nth(1)).toHaveAttribute("data-notification-id", state.second.id);
    await expect(first.getByText(en ? "Pinned" : "Épinglé", { exact: true })).toBeVisible();
    await expect(first.getByRole("button", { name: en ? "View poll" : "Voir le sondage" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("notifications.png"), fullPage: true });
    await first.getByRole("button", { name: en ? "Mark as read" : "Marquer comme lue", exact: true }).click();
    await expect(first.getByText(en ? "Read" : "Lu", { exact: true })).toBeVisible();
    await expect(first).toHaveAttribute("data-pinned", "true"); expect(state.read).toEqual([state.session.id]);
    const second = page.locator(`[data-notification-id="${state.second.id}"]`);
    await second.getByRole("button", { name: en ? "Delete this notification" : "Supprimer cette notification" }).click();
    await expect(second).toHaveCount(0); expect(state.removed).toEqual([state.second.id]);
    await first.getByRole("button", { name: en ? "View poll" : "Voir le sondage" }).click();
    await expect(page).toHaveURL(/\/app\/groups\/fixture-group\?poll=poll-1$/);
    await expect(page.locator('[data-focused-message="true"]').getByRole("heading", { name: "Réservez votre séance", exact: true })).toBeVisible();
    expect(state.opened).toEqual([state.session.id]); expect(state.rows.some(row => row.id === state.session.id)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
test("time expiry unpins locally and retains the ordinary history", async ({ page }) => {
  const state = await priorityFixture(page, "dark", "fr"); await page.clock.pauseAt(now);
  state.rows = state.rows.map(row => row.pollType === "SESSION" ? { ...row, pinUntil: "2026-12-09T08:00:02Z" } : row);
  await page.goto("/app/notifications");
  await expect(page.locator('[data-pinned="true"]')).toHaveCount(2);
  await page.clock.fastForward(2100);
  await expect(page.locator('[data-pinned="true"]')).toHaveCount(0);
  await expect(page.locator(".notification-list > li")).toHaveCount(4);
});
