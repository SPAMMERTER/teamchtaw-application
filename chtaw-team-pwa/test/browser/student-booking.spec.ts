import { test, expect, type Page } from "@playwright/test";
import { fixture } from "./fixtures";
import type { Poll, Message } from "../../src/types";
import { readFileSync } from "node:fs";

const now = new Date("2026-12-09T08:00:00Z");
async function bookingFixture(page: Page, theme: string, language = "fr") {
  await page.clock.install({ time: now });
  await fixture(page, "USER", theme, language);
  const groups = [
    { id: "general", name: "Team Chtaw", isGeneral: true },
    { id: "g1", name: "Bac Sport · G1", isGeneral: false },
    { id: "g2", name: "Confidentiel G2", isGeneral: false },
  ].map(group => ({ ...group, color: "#ddd1f3", description: "", image: "/api/v1/uploads/00000000-0000-4000-8000-000000000001", memberIds: group.id === "g2" ? ["other"] : ["fixture-account", "coach", "other"] }));
  const make = (id: string, question: string, groupId: string, startsAt = "2026-12-09T11:00:00Z"): Poll => ({
    id, groupId, question, type: "SESSION", status: "OPEN", singleChoice: true, authorId: "coach", votes: [],
    options: [{ id: id + "-slot", label: "Créneau matin", capacity: 20, voteCount: 15, startsAt, endsAt: new Date(Date.parse(startsAt) + 5400000).toISOString() }],
  });
  const training = make("training", "Bac Sport — préparation", "general");
  training.options.push({ ...training.options[0], id: "full-slot", label: "Créneau complet", startsAt: "2026-12-10T13:00:00Z", endsAt: "2026-12-10T14:30:00Z", voteCount: 20 });
  const booked = make("booked", "Préparation G1", "g1", "2026-12-09T13:00:00Z");
  booked.options[0].capacity = 12; booked.options[0].voteCount = 8; booked.votes = [{ userId: "fixture-account", optionIds: [booked.options[0].id] }];
  const shared = { ...make("shared", "Session partagée", "g2", "2026-12-10T09:00:00Z"), groupIds: ["g2", "g1"] };
  const past = make("past", "Historique réservé", "general", "2026-12-08T09:00:00Z"); past.votes = [{ userId: "fixture-account", optionIds: [past.options[0].id] }];
  const closed = { ...make("closed", "Séance fermée", "general", "2026-12-11T09:00:00Z"), status: "CLOSED" as const };
  const legacy = make("legacy", "Séance sans capacité", "g1", "2026-12-12T09:00:00Z"); legacy.options[0].capacity = null; legacy.options[0].voteCount = 4;
  const polls = [training, booked, shared, past, closed, legacy, make("secret", "Session interdite G2", "g2"), { ...make("ordinary", "Question ordinaire", "general"), type: "ORDINARY" as const }];
  let version = 0;
  const history: string[] = [];
  const calendars = () => polls.flatMap(poll => {
    const vote = poll.votes.find(vote => vote.userId === "fixture-account");
    const selected = poll.options.find(option => vote?.optionIds.includes(option.id));
    return selected ? [{ id: poll.id, userId: "fixture-account", sessionId: poll.id, selectedSlotId: selected.id, status: "UPCOMING", title: poll.question, description: "", organizer: { id: "coach", firstName: "Coach", lastName: "Team" }, groups: groups.filter(group => [poll.groupId, ...(poll.groupIds ?? [])].includes(group.id) && group.id !== "g2").map(group => ({ id: group.id, name: group.name })), slots: [{ ...selected }] }] : [];
  });
  const cors = { "Access-Control-Allow-Origin": new URL(test.info().project.use.baseURL!).origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Session-Transport", "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS" };
  await page.route("**/api/v1/uploads/**", route => route.fulfill({ headers: cors, contentType: "image/png", body: readFileSync("public/icons/app-v3-192.png") }));
  await page.route("**/api/v1/groups", route => route.fulfill({ headers: cors, json: groups }));
  await page.route("**/api/v1/polls?*", route => route.fulfill({ headers: cors, json: { items: polls, nextCursor: null } }));
  await page.route("**/api/v1/calendar/me?*", route => {
    const month = new URL(route.request().url()).searchParams.get("month");
    return route.fulfill({ headers: cors, json: { items: calendars().filter(entry => entry.slots[0].startsAt!.slice(0, 7) === month), nextCursor: null } });
  });
  await page.route("**/api/v1/polls/*/votes", async route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const id = new URL(route.request().url()).pathname.split("/")[4], poll = polls.find(poll => poll.id === id)!;
    const optionIds = route.request().postDataJSON().optionIds;
    poll.votes = optionIds.length ? [{ userId: "fixture-account", optionIds }] : [];
    version++;
    return route.fulfill({ headers: cors, json: poll });
  });
  await page.route("**/api/v1/groups/*", route => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ headers: cors, json: { ...groups.find(group => group.id === id), members: [] } });
  });
  await page.route("**/api/v1/groups/*/messages?*", route => {
    const url = new URL(route.request().url()), groupId = url.pathname.split("/")[4], cursor = url.searchParams.get("cursor");
    history.push(cursor ?? "latest");
    const rows: Message[] = Array.from({ length: 65 }, (_, i) => ({ id: `${groupId}-m-${i}`, groupId, authorId: "coach", kind: "text", text: `Historical message ${i}`, createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
    const poll = groupId === "g1" ? shared : training;
    rows[3] = { ...rows[3], kind: "poll", text: "", pollId: poll.id, poll };
    const end = cursor ? rows.findIndex(row => row.id === cursor) : rows.length;
    const items = rows.slice(Math.max(0, end - 30), end).reverse();
    return route.fulfill({ headers: cors, json: { items, nextCursor: end > 30 ? items.at(-1)!.id : null } });
  });
  return { polls, training, booked, shared, groups, history, get version() { return version; } };
}

for (const theme of ["light", "dark"]) for (const language of ["fr", "en"]) {
  test(`${theme} ${language}: compact home and grouped sessions without filters, unchanged calendar`, async ({ page }, info) => {
    await bookingFixture(page, theme, language);
    const en = language === "en";
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("/app");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en ? "Home." : "Accueil.");
    await expect(page.getByRole("link", { name: /Confidentiel G2/ })).toHaveCount(0);
    await expect(page.getByText("Ouvrir la conversation", { exact: true })).toHaveCount(0);
    await expect(page.locator('a[href="/app/groups/g1"] img')).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => page.locator('a[href="/app/groups/g1"] img').evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth === 192)).toBe(true);
    await expect(page.locator("[data-student-page-header]")).toHaveCSS("opacity", "1");
    await page.screenshot({ path: info.outputPath("home.png"), fullPage: true });
    const search = page.getByRole("searchbox"); await search.fill("G1");
    await expect(page.getByRole("link", { name: /Team Chtaw General group|Team Chtaw Groupe général/ })).toHaveCount(0);
    await search.fill("");
    await page.getByRole("link", { name: en ? "Book your session" : "Réservez votre séance", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/calendar$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en ? "Sessions." : "Séances.");
    const available = page.getByRole("region", { name: en ? "Available sessions" : "Séances disponibles", exact: true });
    await expect(available.locator("article")).toHaveCount(5);
    for (const title of ["Session interdite G2", "Question ordinaire", "Historique réservé"]) await expect(available.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
    await expect(available.locator('[data-session-id="shared"]')).toHaveCount(1);
    const fill = available.locator('[data-session-id="training"] [role="progressbar"]').first();
    await expect(fill).toHaveAttribute("aria-valuenow", "15"); await expect(fill).toHaveAttribute("aria-valuemax", "20");
    await expect(fill.locator("span")).toHaveAttribute("style", "width: 75%;");
    await expect(available.locator('[data-session-id="legacy"] [role="progressbar"]')).toHaveCount(0);
    await expect(available.getByText(en ? "Full" : "Complet", { exact: true })).toBeVisible();
    await expect(available.getByText(en ? "Closed" : "Fermé", { exact: true })).toBeVisible();
    await expect(page.locator("[data-student-page-header]")).toHaveCSS("opacity", "1");
    await page.screenshot({ path: info.outputPath("sessions.png"), fullPage: true });
    await expect(available.getByRole("group", { name: en ? "Session filters" : "Filtres des séances" })).toHaveCount(0);
    await expect(available.getByRole("button", { name: en ? /^(All|To vote|Booked)/ : /^(Toutes|À voter|Réservées)/ })).toHaveCount(0);
    await expect(available.getByText(en ? "Your selected slot" : "Votre créneau sélectionné")).toBeVisible();
    await expect(available.locator('a[data-state="BOOKED"]')).toHaveCSS("border-top-color", theme === "dark" ? "rgb(98, 182, 140)" : "rgb(75, 156, 113)");
    await available.locator('article:has(a[data-state="BOOKED"])').screenshot({ path: info.outputPath("reserved-session.png"), animations: "disabled" });
    await expect(available.locator('article > header')).toHaveCount(5);
    await expect(available.locator('article > header').first().locator('svg')).toHaveCount(3);
    expect(await available.getByRole("heading", { name: en ? "Available sessions" : "Séances disponibles", exact: true }).locator("..").innerText()).toBe(en ? "Available sessions" : "Séances disponibles");
    const calendar = page.getByRole("region", { name: en ? "My calendar" : "Mon calendrier", exact: true });
    await calendar.scrollIntoViewIfNeeded();
    await expect(page.locator('[data-day="2026-12-09"]')).toHaveAttribute("data-has-sessions", "true");
    await expect(page.locator('[data-day="2026-12-08"]')).toHaveAttribute("data-has-sessions", "true");
    await page.locator('[data-day="2026-12-08"]').click();
    await expect(page.getByRole("heading", { name: "Historique réservé", exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("personal-calendar.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test("old shared poll deep link loads older history, highlights the poll and uses the existing vote flow", async ({ page }) => {
  const state = await bookingFixture(page, "light");
  await page.goto("/app/calendar");
  await page.locator('[data-session-id="shared"] > div a').first().click();
  await expect(page).toHaveURL(/\/app\/groups\/g1\?poll=shared$/);
  const target = page.locator('[data-focused-message="true"]');
  await expect(target.getByRole("heading", { name: state.shared.question })).toBeVisible();
  expect(state.history.length).toBeGreaterThanOrEqual(3);
  const geometry = await target.evaluate(node => {
    const viewport = node.closest(".messages")!.getBoundingClientRect(), card = node.getBoundingClientRect();
    return { top: card.top, bottom: card.bottom, viewportTop: viewport.top, viewportBottom: viewport.bottom };
  });
  expect(geometry.bottom).toBeGreaterThan(geometry.viewportTop); expect(geometry.top).toBeLessThan(geometry.viewportBottom);
  await target.getByRole("button", { name: "Créneau matin", exact: true }).click();
  await target.getByRole("button", { name: "Confirmer le vote", exact: true }).click();
  await expect.poll(() => state.version).toBe(1);
  await page.goto("/app/calendar");
  await expect(page.locator('[data-session-id="shared"]').getByText("Votre créneau sélectionné")).toBeVisible();
  await expect(page.locator('[data-day="2026-12-10"]')).toHaveAttribute("data-has-sessions", "true");
});

test("a multi-slot session survives the first end and disappears automatically after the last end", async ({ page }) => {
  const state = await bookingFixture(page, "dark");
  await page.clock.pauseAt(now);
  state.training.options = [
    { ...state.training.options[0], startsAt: "2026-12-09T07:00:00Z", endsAt: "2026-12-09T08:00:02Z" },
    { ...state.training.options[1], startsAt: "2026-12-09T08:00:03Z", endsAt: "2026-12-09T08:00:05Z" },
  ];
  await page.goto("/app/calendar");
  const training = page.locator('[data-session-id="training"]');
  await expect(training).toBeVisible();
  // Keep the controlled date but let real event-loop turns run between the
  // closely spaced boundaries, as they do in an open application.
  await page.clock.resume();
  await expect(training.locator('a[data-state]')).toHaveCount(1);
  await expect(training.locator('a[data-state]')).toHaveAttribute("data-state", "CLOSED");
  await expect(training).toHaveCount(0);
  expect(state.polls.some(poll => poll.id === "training")).toBe(true);
});
