import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { StudentCalendar } from "./student-calendar";
import { StudentGroups } from "./student-groups";
import { isNavigationActive } from "./app-navigation";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import { groupsService } from "@/services/groups.service";
import { calendarService } from "@/services/calendar.service";
import type { Poll, User } from "@/types";

const user: User = { id: "student", role: "USER", status: "APPROVED", firstName: "Nadia", lastName: "Team", email: "test@example.invalid", bio: "", joinedAt: "2026-01-01T00:00:00Z" };
const group = { id: "group", name: "Mathématiques", memberIds: [user.id], isGeneral: false, color: "#b68bec", description: "" };
const poll: Poll = { id: "session", groupId: group.id, authorId: "admin", question: "Révisions algèbre", type: "SESSION", status: "OPEN", singleChoice: true, votes: [], options: [{ id: "slot", label: "Matin", startsAt: "2099-01-14T09:00:00Z", endsAt: "2099-01-14T10:30:00Z", capacity: 10, validatedAt: "2026-01-01T00:00:00Z" }] };
beforeEach(() => {
  usePreferences.setState({ language: "fr" });
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2099-01-14T08:00:00Z"));
  useCommunity.getState().clear();
  useCommunity.setState({ session: { userId: user.id, mode: "real" }, users: [user], groups: [group], polls: [poll] });
  vi.spyOn(calendarService, "month").mockResolvedValue([{ id: "entry", userId: user.id, sessionId: poll.id, selectedSlotId: "slot", status: "UPCOMING", title: poll.question, description: "", organizer: { id: "admin", firstName: "Admin", lastName: "Team" }, groups: [{ id: group.id, name: group.name }], slots: [{ id: "slot", label: "Matin", startsAt: "2099-01-14T09:00:00Z", endsAt: "2099-01-14T10:30:00Z" }] }]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("keeps exactly one student destination active including conversation details", () => {
  for (const path of ["/app", "/app/calendar", "/app/attendance", "/app/groups", "/app/groups/group", "/app/sessions/session"]) {
    expect(["/app", "/app/calendar", "/app/attendance", "/app/groups"].filter(href => isNavigationActive(path, href))).toHaveLength(1);
  }
  expect(isNavigationActive("/app/groups/group", "/app")).toBe(true);
});
it("shows persisted selected slots without exposing unrelated sessions or administrative actions", async () => {
  useCommunity.setState({ polls: [poll, { ...poll, id: "secret", groupId: "private", question: "Confidential session" }, { ...poll, id: "archived", archivedAt: "2026-01-01", question: "Archived session" }] });
  render(<StudentCalendar />);
  expect(screen.queryByText("Confidential session")).toBeNull();
  expect(screen.queryByText("Archived session")).toBeNull();
  await waitFor(() => expect(screen.getAllByRole("heading", { name: "Révisions algèbre" })).toHaveLength(2));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByText("Organisateur : Admin Team")).toBeTruthy();
  expect(calendarService.month).toHaveBeenCalledWith("2099-01", expect.any(AbortSignal));
});
it("navigates the monthly calendar in both directions and back to today", () => {
  render(<StudentCalendar />);
  const calendar = within(screen.getByRole("region", { name: "Mon calendrier" }));
  const original = calendar.getByRole("heading").textContent;
  fireEvent.click(calendar.getByRole("button", { name: "Période suivante" }));
  expect(calendar.getByRole("heading").textContent).not.toBe(original);
  fireEvent.click(calendar.getByRole("button", { name: "Période précédente" }));
  expect(calendar.getByRole("heading").textContent).toBe(original);
});
it("renders the directory directly, sends join requests and preserves private content", async () => {
  vi.spyOn(groupsService, "directory").mockResolvedValue([{ id: "available", name: "Sciences", isGeneral: false, isMember: false, requestStatus: null }]);
  const join = vi.spyOn(groupsService, "requestJoin").mockResolvedValue({ id: "request", status: "PENDING" });
  render(<StudentGroups />);
  expect(screen.getByRole("link", { name: "Ouvrir la conversation" }).getAttribute("href")).toBe("/app/groups/group");
  fireEvent.click(await screen.findByRole("button", { name: "Demander à rejoindre Sciences" }));
  expect(join).toHaveBeenCalledWith("available");
  expect(await screen.findByText("Demande en attente")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getAllByRole("link")).toHaveLength(1);
});
it.each(["ADMIN", "COLLABORATOR"] as const)("leaves %s interfaces outside the new sections", role => {
  useCommunity.setState({ users: [{ ...user, role }] });
  const view = render(<><StudentCalendar /><StudentGroups /></>);
  expect(view.container.textContent).toBe("");
});
it("distinguishes calendar loading, failure and an empty result", async () => {
  vi.mocked(calendarService.month).mockRejectedValueOnce(Error("unavailable")).mockResolvedValue([]);
  render(<StudentCalendar />);
  expect(screen.getByRole("status").textContent).toBe("Chargement…");
  expect(screen.queryByText("Aucune séance ce jour-là.")).toBeNull();
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  expect(await screen.findByText("Aucune séance ce jour-là.")).toBeTruthy();
});
it("allows retrying a failed directory without requesting private group content", async () => {
  const directory = vi.spyOn(groupsService, "directory").mockRejectedValueOnce(Error("Une erreur est survenue.")).mockResolvedValue([]);
  render(<StudentGroups />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  expect(await screen.findByText("Aucun autre groupe disponible.")).toBeTruthy();
  expect(directory).toHaveBeenCalledTimes(2);
});
