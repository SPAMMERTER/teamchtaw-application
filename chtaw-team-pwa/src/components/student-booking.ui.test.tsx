import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StudentHome } from "./student-home";
import { AvailableSessions } from "./available-sessions";
import { useCommunity } from "@/stores/community";
import { useNotifications } from "@/stores/notifications";
import { usePreferences } from "@/stores/preferences";
import type { Poll, User } from "@/types";
const user = { id: "student", role: "USER" } as User;
const poll: Poll = { id: "session", groupId: "general", authorId: "coach", question: "Bac Sport", type: "SESSION", status: "OPEN", singleChoice: true, votes: [], options: [{ id: "slot", label: "Morning", startsAt: "2026-12-09T09:00:00Z", endsAt: "2026-12-09T10:30:00Z", capacity: 20, voteCount: 15 }] };
beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-09T08:00:00Z"));
  useCommunity.getState().clear(); useNotifications.getState().reset(user.id); usePreferences.setState({ language: "fr" });
  useCommunity.setState({ session: { userId: user.id, mode: "real" }, users: [user], polls: [poll], groups: [
    { id: "general", name: "Team Chtaw", isGeneral: true, description: "", color: "#765432", memberIds: [user.id] },
    { id: "g1", name: "Groupe privé", isGeneral: false, description: "", color: "#765432", memberIds: [user.id] },
    { id: "g2", name: "Secret", isGeneral: false, description: "", color: "#765432", memberIds: ["other"] },
  ] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });
it("shows compact public/private home groups and keeps search and the booking destination", () => {
  render(<StudentHome />);
  expect(screen.getByRole("heading", { name: "Accueil" }).textContent).toBe("Accueil.");
  expect(screen.getByRole("link", { name: "Réservez votre séance" }).getAttribute("href")).toBe("/app/calendar");
  expect(screen.getByRole("region", { name: /GROUPE PUBLIC/ })).toBeTruthy();
  expect(screen.getByRole("region", { name: /GROUPES PRIVÉS/ })).toBeTruthy();
  expect(screen.queryByText("Ouvrir la conversation")).toBeNull(); expect(screen.queryByText("Secret")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "privé" } });
  expect(screen.getByRole("link", { name: /Groupe privé/ })).toBeTruthy();
  expect(screen.queryByRole("region", { name: /GROUPE PUBLIC/ })).toBeNull();
});
it("reuses the existing notification state for an unread message indicator", () => {
  useNotifications.setState({ items: [{ id: "notification", type: "MESSAGE", groupId: "g1", readAt: null } as never] });
  render(<StudentHome />);
  expect(screen.getByRole("status", { name: "Messages non lus" })).toBeTruthy();
});
it("shows exact capacity fill without a section counter or filters", () => {
  render(<AvailableSessions />);
  const progress = screen.getByRole("progressbar");
  expect(progress.getAttribute("aria-valuenow")).toBe("15"); expect(progress.getAttribute("aria-valuemax")).toBe("20");
  expect(progress.firstElementChild?.getAttribute("style")).toContain("75%");
  expect(screen.getByText(/5 places restantes/)).toBeTruthy();
  expect(screen.getByRole("article")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Filtres des séances" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Toutes|À voter|Réservées/ })).toBeNull();
  expect(screen.getByRole("heading", { name: "Séances disponibles" }).parentElement?.textContent).toBe("Séances disponibles");
});
it("updates counts and the selected slot from the existing realtime store", () => {
  render(<AvailableSessions />);
  act(() => useCommunity.getState().receivePoll({ ...poll, votes: [{ userId: user.id, optionIds: ["slot"] }], options: [{ ...poll.options[0], voteCount: 16 }] }));
  expect(screen.getByText("Votre créneau sélectionné")).toBeTruthy();
  expect(screen.getByRole("progressbar").firstElementChild?.getAttribute("style")).toContain("80%");
  expect(screen.getByRole("article")).toBeTruthy();
  expect(screen.getByText("Réservée").closest("a")?.getAttribute("data-state")).toBe("BOOKED");
  act(() => useCommunity.getState().removePoll(poll.id));
  expect(screen.queryByRole("article")).toBeNull();
});
it("automatically removes ended sessions without deleting store data", async () => {
  vi.useFakeTimers(); vi.restoreAllMocks(); vi.setSystemTime(new Date("2026-12-09T10:29:59Z"));
  render(<AvailableSessions />); expect(screen.getByRole("article")).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(1002));
  expect(screen.queryByRole("article")).toBeNull(); expect(useCommunity.getState().polls).toHaveLength(1);
});
it("renders an uncapped session with votes and no invented capacity bar", () => {
  useCommunity.setState({ polls: [{ ...poll, options: [{ ...poll.options[0], capacity: null }] }] });
  render(<AvailableSessions />); expect(screen.getByText("15 votes")).toBeTruthy(); expect(screen.queryByRole("progressbar")).toBeNull();
});
it("translates home, session headings and statuses into English", () => {
  usePreferences.setState({ language: "en" });
  render(<><StudentHome /><AvailableSessions /></>);
  expect(screen.getByRole("heading", { name: "Home" }).textContent).toBe("Home.");
  expect(screen.getByRole("heading", { name: "Available sessions" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Booked/ })).toBeNull(); expect(screen.getByText(/5 places left/)).toBeTruthy();
});

it("shows every accessible session together, with all its slots and no display limit", () => {
  useCommunity.setState({ polls: Array.from({ length: 8 }, (_, index) => ({ ...poll, id: "session-" + index, question: "Session " + index, votes: index === 0 ? [{ userId: user.id, optionIds: ["slot"] }] : [], options: [...poll.options, { ...poll.options[0], id: "second" }] })) });
  render(<AvailableSessions />);
  expect(screen.getAllByRole("article")).toHaveLength(8);
  expect(screen.getAllByRole("progressbar")).toHaveLength(16);
  expect(screen.getByText("Votre créneau sélectionné")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Afficher plus" })).toBeNull();
});
