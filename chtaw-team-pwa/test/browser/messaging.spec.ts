import { test, expect, type Page } from "@playwright/test";
import { fixture } from "./fixtures";
import type { Message } from "../../src/types";

const gap = (page: Page) => page.locator(".messages").evaluate(node => node.scrollHeight - node.clientHeight - node.scrollTop);
for (const role of ["USER", "ADMIN", "COLLABORATOR"] as const) for (const theme of ["light", "dark"]) {
  test(`${role}: links, 1000 messages, reading anchors and navigation in ${theme}`, async ({ page }, info) => {
    const en = theme === "dark";
    await fixture(page, role, theme, en ? "en" : "fr");
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { configurable: true, value: true }));
    const groups = ["fixture-group", "fixture-private"].map((id, i) => ({ id, name: i ? "Private conversation" : "Team conversation", description: "", color: "#aabbcc", isGeneral: i === 0, memberIds: ["fixture-account", "other"] }));
    const make = (i: number, groupId = groups[0].id, authorId = "other"): Message => ({ id: `${groupId}-m-${String(i).padStart(5, "0")}`, groupId, authorId,
      author: { id: authorId, firstName: "Team", lastName: "Fixture", role: "ADMIN", bio: "" }, kind: "text", text: `Message ${i} https://example.com/path?q=${i}&ref=team`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() });
    const data = new Map(groups.map((group, i) => [group.id, Array.from({ length: i ? 80 : 1000 }, (_, index) => make(index, group.id))]));
    data.get(groups[0].id)![997].text = 'Long URL https://example.com/?token=' + "abc%2F".repeat(150) + ' <script>alert(1)</script> javascript:alert(1)';
    data.get(groups[0].id)![999] = { ...make(999), kind: "photo", photoUrl: "/api/v1/uploads/00000000-0000-4000-8000-000000000001", text: "Historique https://instagram.com/team?igsh=abc&ref=chat www.youtube.com https://drive.google.com/?id=1" };
    const pages: string[] = [];
    await page.route("**/api/v1/groups", route => route.fulfill({ json: groups }));
    await page.route("**/api/v1/groups/**", async route => {
      const url = new URL(route.request().url()), parts = url.pathname.split("/"), id = parts[4];
      const rows = data.get(id)!;
      if (!url.pathname.endsWith("/messages")) return route.fulfill({ json: { ...groups.find(group => group.id === id), members: [{ id: "fixture-account", firstName: "Mohamed", lastName: "Rami", role, bio: "" }] } });
      if (route.request().method() === "POST") {
        const sent = { ...make(rows.length + 1, id, "fixture-account"), text: route.request().postDataJSON().text };
        rows.push(sent); return route.fulfill({ json: sent });
      }
      expect(url.searchParams.get("limit")).toBe("30"); pages.push(url.searchParams.get("cursor") ?? "latest");
      const before = url.searchParams.get("cursor"), end = before ? rows.findIndex(row => row.id === before) : rows.length;
      const items = rows.slice(Math.max(0, end - 30), end).reverse();
      return route.fulfill({ json: { items, nextCursor: end > 30 ? items[items.length - 1].id : null } });
    });
    await page.route("**/api/v1/uploads/**", async route => {
      await new Promise(resolve => setTimeout(resolve, 200));
      await route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC10AAAAASUVORK5CYII=", "base64") });
    });
    await page.goto("/app/groups/fixture-group");
    await expect(page.locator(".message-row")).toHaveCount(30); expect(pages).toHaveLength(1);
    await expect.poll(() => gap(page)).toBeLessThanOrEqual(2);
    await expect(page.locator(".photo-button img")).toBeVisible();
    await expect.poll(() => gap(page)).toBeLessThanOrEqual(2);
    const links = page.locator(".bubble a"); expect(await links.count()).toBeGreaterThan(3);
    await expect(links.first()).toHaveAttribute("target", "_blank");
    await expect(links.first()).toHaveAttribute("rel", "noopener noreferrer");
    expect(await page.locator(".bubble script, .bubble [onerror], .bubble a[href^='javascript:'], .bubble a[href^='data:']").count()).toBe(0);
    expect(await page.locator(".messages").evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    const anchor = await page.locator(".messages").evaluate(node => {
      node.scrollTop = 0;
      const message = node.querySelector<HTMLElement>("[data-message-id]")!;
      const result = { id: message.id, offset: message.getBoundingClientRect().top - node.getBoundingClientRect().top };
      node.dispatchEvent(new Event("scroll")); return result;
    });
    await expect(page.locator(".message-row")).toHaveCount(60);
    await expect.poll(() => page.locator("#" + anchor.id).evaluate(node => node.getBoundingClientRect().top - node.closest(".messages")!.getBoundingClientRect().top)).toBeCloseTo(anchor.offset, 0);
    await page.locator(".messages").evaluate(node => { node.scrollTop = 500; node.dispatchEvent(new Event("scroll")); });
    const position = await page.locator(".messages").evaluate(node => node.scrollTop);
    data.get(groups[0].id)!.push(make(1000));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const jump = page.getByRole("button", { name: en ? "1 new message" : "1 nouveau message" });
    await expect(jump).toBeVisible();
    expect(Math.abs(await page.locator(".messages").evaluate(node => node.scrollTop) - position)).toBeLessThanOrEqual(2);
    await jump.click(); await expect.poll(() => gap(page)).toBeLessThanOrEqual(2); await expect(jump).toHaveCount(0);
    const input = page.getByRole("textbox", { name: en ? "Your message" : "Votre message", exact: true });
    await input.fill("Envoyé https://example.net/?a=1&b=2");
    await page.getByRole("button", { name: en ? "Send message" : "Envoyer le message", exact: true }).click();
    await expect(page.locator(".message-row").last()).toContainText("Envoyé"); await expect.poll(() => gap(page)).toBeLessThanOrEqual(2);
    await input.focus(); const size = page.viewportSize()!; await page.setViewportSize({ width: size.width, height: 500 });
    await expect.poll(() => gap(page)).toBeLessThanOrEqual(2);
    expect(await page.locator(".composer").evaluate(node => node.getBoundingClientRect().bottom <= innerHeight + 1)).toBe(true);
    await page.setViewportSize(size);
    if (size.width <= 640) await page.getByRole("link", { name: en ? "Back to conversations" : "Retour aux conversations" }).click();
    await page.locator('a[href="/app/groups/fixture-private"]').first().click();
    await expect(page.locator(".chat-heading")).toContainText("Private conversation");
    await expect(page.locator(".message-row")).toHaveCount(30); await expect.poll(() => gap(page)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: info.outputPath("messaging.png") });
    expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
  });
}
