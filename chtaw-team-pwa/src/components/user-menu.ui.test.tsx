import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { UserMenu } from "./user-menu";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import type { User } from "@/types";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("next/link", () => ({ default: ({ onClick, ...props }: React.ComponentProps<"a">) => <a {...props} onClick={event => { event.preventDefault(); onClick?.(event); }} /> }));
const user: User = { id: "student", firstName: "Nadia", lastName: "Team", email: "test@example.invalid", role: "USER", status: "APPROVED", bio: "", joinedAt: "2026-01-01T00:00:00Z" };
beforeEach(() => { usePreferences.setState({ language: "en" }); replace.mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function openMenu(actor = user) {
  render(<><UserMenu user={actor} /><button>Outside</button></>);
  const summary = screen.getByLabelText("Nadia's account menu");
  const menu = summary.closest("details")!;
  menu.open = true;
  summary.focus();
  return { menu, summary };
}

it.each(["My profile", "Settings", "Sign out"])("survives Safari's null focus transition before %s activation", async action => {
  const logout = vi.spyOn(useCommunity.getState(), "logout").mockResolvedValue();
  const { menu, summary } = openMenu();
  fireEvent.blur(summary, { relatedTarget: null });
  expect(menu.open).toBe(true);
  const item = screen.getByRole(action === "Sign out" ? "button" : "link", { name: action });
  fireEvent.click(item);
  expect(menu.open).toBe(false);
  if (action === "Sign out") {
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(logout).toHaveBeenCalledTimes(1);
  } else {
    expect(item.getAttribute("href")).toBe(action === "My profile" ? "/app/profile" : "/app/settings");
    expect(logout).not.toHaveBeenCalled();
  }
});
it("keeps internal focus and icon presses open until selection", () => {
  const { menu } = openMenu();
  const item = screen.getByRole("link", { name: "Settings" });
  fireEvent.pointerDown(item.querySelector("svg")!);
  item.focus();
  expect(menu.open).toBe(true);
});
it("closes on pointer activation outside the menu", () => {
  const { menu } = openMenu();
  fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
  expect(menu.open).toBe(false);
});
it("closes when keyboard focus moves outside the menu", () => {
  const { menu } = openMenu();
  screen.getByRole("button", { name: "Outside" }).focus();
  expect(menu.open).toBe(false);
});
it("closes on Escape and restores focus to the trigger", () => {
  const { menu, summary } = openMenu();
  const item = screen.getByRole("link", { name: "Settings" });
  item.focus();
  fireEvent.keyDown(item, { key: "Escape" });
  expect(menu.open).toBe(false);
  expect(document.activeElement).toBe(summary);
});
it("preserves the admin theme action and closes after a null blur", () => {
  const toggle = vi.spyOn(useCommunity.getState(), "toggleTheme").mockImplementation(() => {});
  const { menu, summary } = openMenu({ ...user, role: "ADMIN" });
  fireEvent.blur(summary, { relatedTarget: null });
  fireEvent.click(menu.querySelector("button:not([data-confirm-navigation])")!);
  expect(toggle).toHaveBeenCalledOnce();
  expect(menu.open).toBe(false);
});
