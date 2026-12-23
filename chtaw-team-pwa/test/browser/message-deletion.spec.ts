import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";
import type { Message } from "../../src/types";

for (const role of ["USER", "COLLABORATOR", "ADMIN"] as const) for (const theme of ["light", "dark"]) {
  test(`${role} ${theme}: own deletion in group and private conversations`, async ({ page }, info) => {
    const en = theme === "dark";
    await fixture(page, role, theme, en ? "en" : "fr");
    const groups = ["fixture-group", "fixture-private"].map((id, index) => ({
      id, name: index ? "Private conversation" : "Team conversation", description: "", color: "#aabbcc",
      isGeneral: index === 0, memberIds: ["fixture-account", "other"],
    }));
    const data = new Map(groups.map(group => [group.id, [
      { id: group.id + "-other", groupId: group.id, authorId: "other", kind: "text", text: "Earlier other message", createdAt: "2026-01-01T12:00:00Z" },
      { id: group.id + "-own", groupId: group.id, authorId: "fixture-account", kind: "text", text: "Own latest message", createdAt: "2026-01-01T12:01:00Z" },
    ] as Message[]]));
    const deleted: string[] = [];
    await page.route("**/api/v1/groups", route => route.fulfill({ json: groups }));
    await page.route("**/api/v1/groups/**", async route => {
      const path = new URL(route.request().url()).pathname, id = path.split("/")[4];
      if (route.request().method() === "DELETE") {
        const messageId = path.split("/").at(-1)!;
        const own = data.get(id)!.find(row => row.id === messageId)!;
        expect(role === "ADMIN" || own.authorId === "fixture-account").toBe(true);
        deleted.push(messageId);
        data.set(id, data.get(id)!.filter(row => row.id !== messageId));
        return route.fulfill({ json: { messageId } });
      }
      if (path.endsWith("/messages")) return route.fulfill({ json: { items: [...data.get(id)!].reverse(), nextCursor: null } });
      return route.fulfill({ json: { ...groups.find(group => group.id === id), members: [] } });
    });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const group of groups) {
      await page.goto(`/app/groups/${group.id}`);
      const own = page.locator(`[data-message-id="${group.id}-own"]`);
      const other = page.locator(`[data-message-id="${group.id}-other"]`);
      const actionName = en ? "Message actions" : "Actions du message";
      await expect(own).toBeVisible();
      if (role !== "ADMIN") {
        await expect(other.getByRole("button", { name: actionName })).toHaveCount(0);
        await other.locator(".bubble").dispatchEvent("contextmenu");
        await expect(page.getByRole("menu")).toHaveCount(0);
      } else {
        await other.getByRole("button", { name: actionName }).click();
        await expect(page.getByRole("menuitem", { name: en ? "Delete message" : "Supprimer le message", exact: true })).toBeVisible();
        await page.keyboard.press("Escape");
      }
      const menu = async () => {
        if (info.project.name === "desktop") await own.locator(".bubble").dispatchEvent("contextmenu");
        else await own.getByRole("button", { name: actionName }).click();
        await page.getByRole("menuitem", { name: en ? "Delete message" : "Supprimer le message", exact: true }).click();
      };
      await menu();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: en ? "Cancel" : "Annuler", exact: true }).click();
      await expect(own).toBeVisible();
      expect(deleted).not.toContain(group.id + "-own");
      await menu();
      await dialog.screenshot({ path: info.outputPath(`${group.id}-confirmation.png`) });
      await dialog.getByRole("button", { name: en ? "Delete" : "Supprimer", exact: true }).click();
      await expect(own).toHaveCount(0);
      await expect(other).toBeVisible();
      expect(deleted.filter(id => id === group.id + "-own")).toHaveLength(1);
      await expect(page.locator(`.group-item[href="/app/groups/${group.id}"] .group-preview p`)).toHaveText("Earlier other message");
      await page.screenshot({ path: info.outputPath(`${group.id}-deleted.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}
