import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StudentCalendar } from "./student-calendar";
import { calendarService, type SessionCalendarEntry } from "@/services/calendar.service";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import type { User } from "@/types";
const user = { id: "student", role: "USER", status: "APPROVED", firstName: "Student", lastName: "Test" } as User;
const entry = (id: string, startsAt = "2026-12-05T09:00:00Z", status: SessionCalendarEntry["status"] = "UPCOMING"): SessionCalendarEntry => ({
  id, sessionId: id, userId: user.id, selectedSlotId: id + "slot", status, title: id, description: "", organizer: { id: "coach", firstName: "Coach", lastName: "Test" }, groups: [{ id: "one", name: "Group one" }, { id: "two", name: "Group two" }], slots: [{ id: id + "slot", label: "Slot", startsAt, endsAt: new Date(Date.parse(startsAt) + 5400000).toISOString() }],
});
beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-05T09:30:00Z"));
  usePreferences.setState({ language: "fr" });
  useCommunity.getState().clear();
  useCommunity.setState({ session: { userId: user.id, mode: "real" }, users: [user], polls: [] });
  vi.spyOn(calendarService, "month").mockResolvedValue([entry("Morning"), entry("Morning"), entry("Completed", "2026-12-05T06:00:00Z", "COMPLETED"), entry("Tomorrow", "2026-12-06T09:00:00Z")]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const day = (value: string) => document.querySelector<HTMLButtonElement>(`[data-day="${value}"]`)!;
it("counts distinct voted sessions, keeps seven weekday labels and shows only the selected date inline", async () => {
  render(<StudentCalendar />);
  await screen.findByRole("heading", { name: "Morning" });
  expect(day("2026-12-05").querySelector('[aria-label="2 séances"]')).toBeTruthy();
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(screen.getByText("En cours")).toBeTruthy();
  expect(screen.getByText("Achevée")).toBeTruthy();
  expect(day("2026-12-05").getAttribute("aria-current")).toBe("date");
  expect(day("2026-12-05").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("heading", { name: "Séances du 5 décembre 2026" })).toBeTruthy();
  fireEvent.click(day("2026-12-06"));
  expect(screen.getByRole("heading", { name: "Tomorrow" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Morning" })).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(calendarService.month).toHaveBeenCalledTimes(1);
  fireEvent.click(day("2026-12-07"));
  expect(screen.getByText("Aucune séance ce jour-là.")).toBeTruthy();
});
it("loads only changed months and reuses cached months", async () => {
  render(<StudentCalendar />); await screen.findByText("Morning");
  fireEvent.click(screen.getByRole("button", { name: "Période suivante" }));
  await waitFor(() => expect(calendarService.month).toHaveBeenCalledTimes(2));
  expect(vi.mocked(calendarService.month).mock.calls[1][0]).toBe("2027-01");
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Période précédente" }));
  await screen.findByText("Morning");
  expect(calendarService.month).toHaveBeenCalledTimes(2);
});
it("invalidates all cached months after Socket.IO store updates and removes withdrawn or deleted sessions", async () => {
  render(<StudentCalendar />); await screen.findByText("Morning");
  vi.mocked(calendarService.month).mockResolvedValue([entry("Moved", "2026-12-06T09:00:00Z")]);
  act(() => useCommunity.setState({ polls: [...useCommunity.getState().polls] }));
  await waitFor(() => expect(calendarService.month).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByText("Morning")).toBeNull());
  expect(day("2026-12-05").querySelector('[aria-label="2 séances"]')).toBeNull();
  fireEvent.click(day("2026-12-06"));
  expect(await screen.findByText("Moved")).toBeTruthy();
  vi.mocked(calendarService.month).mockResolvedValue([]);
  act(() => useCommunity.setState({ connection: "offline" }));
  act(() => useCommunity.setState({ connection: "online" }));
  await waitFor(() => expect(screen.queryByText("Moved")).toBeNull());
});
it("selects Tunis today at the UTC month boundary and supports English titles", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-30T23:30:00Z"));
  usePreferences.setState({ language: "en" });
  render(<StudentCalendar />);
  expect(day("2026-12-01").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("heading", { name: "Sessions on December 1, 2026" })).toBeTruthy();
  await screen.findByText("No sessions on this day.");
  expect(calendarService.month).toHaveBeenCalledWith("2026-12", expect.any(AbortSignal));
});
