import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { usePreferences } from "@/stores/preferences";
import { WelcomeScreen } from "./welcome-screen";

const mocks = vi.hoisted(() => ({ replace: vi.fn(), user: null as null | { id: string; role: string; status: string; emailVerified: boolean } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@/stores/community", () => ({ useCommunity: () => ({ users: mocks.user ? [mocks.user] : [], session: mocks.user ? { userId: mocks.user.id } : null }) }));

afterEach(() => {
  cleanup();
  usePreferences.setState({ language: "fr" });
  localStorage.clear();
  mocks.user = null;
  vi.clearAllMocks();
});

describe("PWA welcome", () => {
  it("offers both auth destinations and persists the language for the next page", () => {
    render(<WelcomeScreen />);
    expect(screen.getByRole("link", { name: "Se connecter" }).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "Créer un compte" }).getAttribute("href")).toBe("/register");
    expect(mocks.replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href")).toBe("/register");
    expect(localStorage.getItem("chtaw-language")).toBe("en");
    expect(usePreferences.getState().language).toBe("en");

    fireEvent.click(screen.getByRole("button", { name: "Français" }));
    expect(screen.getByRole("link", { name: "Se connecter" })).toBeTruthy();
    expect(localStorage.getItem("chtaw-language")).toBe("fr");
  });

  it.each([
    ["USER", "APPROVED", "/app"],
    ["ADMIN", "APPROVED", "/admin"],
    ["USER", "PENDING", "/pending-approval"],
  ])("restores the destination for an existing %s %s session", (role, status, destination) => {
    mocks.user = { id: "local-only", role, status, emailVerified: true };
    render(<WelcomeScreen />);
    expect(mocks.replace).toHaveBeenCalledWith(destination);
  });
});
