import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NotificationsPage } from "./notification-center";
import { useCommunity } from "@/stores/community";
import { useNotifications } from "@/stores/notifications";
import { usePreferences } from "@/stores/preferences";
import { notificationsService, type AppNotification } from "@/services/notifications.service";
import type { Poll, User } from "@/types";
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
const row: AppNotification = { id: "00000000-0000-4000-8000-000000000001", type: "POLL", pollType: "SESSION", entityId: "poll", senderName: "Nadia Team", title: "Nadia Team · G1", body: "Sondage de séance : Bac Sport", groupId: "g", groupName: "G1", createdAt: "2026-12-08T08:00:00Z", readAt: null, optionId: null, pinned: true, pinUntil: "2026-12-09T12:00:00Z" };
const poll: Poll = { id: "poll", groupId: "g", authorId: "coach", question: "Bac Sport", type: "SESSION", singleChoice: true, votes: [], options: [{ id: "slot", label: "Morning", startsAt: "2026-12-09T10:30:00Z", endsAt: row.pinUntil }] };
beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-09T08:00:00Z"));
  useCommunity.getState().clear(); usePreferences.setState({ language: "fr" });
  useCommunity.setState({ session: { userId: "student", mode: "real" }, users: [{ id: "student", role: "USER" } as User], groups: [{ id: "g", name: "G1", memberIds: ["student"], isGeneral: false, description: "", color: "#eee" }], polls: [poll] });
  useNotifications.getState().reset("student"); useNotifications.setState({ items: [{ ...row, id: "ordinary", type: "MESSAGE", pollType: undefined, createdAt: "2026-12-09T08:00:00Z" }, row], unreadCount: 2 });
  vi.spyOn(notificationsService, "list").mockImplementation(async () => ({ items: useNotifications.getState().items, unreadCount: useNotifications.getState().unreadCount, nextCursor: null }));
  vi.clearAllMocks();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });
it("shows session design and puts the older pin ahead of a newer message", () => {
  render(<NotificationsPage />);
  expect(document.querySelector("li")?.getAttribute("data-notification-id")).toBe(row.id);
  expect(screen.getByText("Épinglé")).toBeTruthy(); expect(screen.getByText("Nadia Team", { exact: true })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Voir le sondage" })).toBeTruthy();
});
it("retains the pin after reading and opening rather than consuming the session notification", async () => {
  const readAt = "2026-12-09T08:00:00Z";
  vi.spyOn(notificationsService, "open").mockResolvedValue({ href: "/app/groups/g?poll=poll", unreadCount: 1, retained: true, readAt });
  render(<NotificationsPage />); fireEvent.click(screen.getByRole("button", { name: "Voir le sondage" }));
  await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/app/groups/g?poll=poll"));
  expect(useNotifications.getState().items.find(item => item.id === row.id)?.readAt).toBe(readAt);
  expect(screen.getByText("Épinglé")).toBeTruthy(); expect(screen.getByText("Lu", { exact: true })).toBeTruthy();
});
it("unpins and repins live own votes without removing the card", () => {
  render(<NotificationsPage />);
  act(() => useCommunity.getState().receivePoll({ ...poll, votes: [{ userId: "student", optionIds: ["slot"] }] }));
  expect(screen.queryByText("Épinglé")).toBeNull(); expect(screen.getByRole("button", { name: "Voir le sondage" })).toBeTruthy();
  act(() => useCommunity.getState().receivePoll(poll)); expect(screen.getByText("Épinglé")).toBeTruthy();
});
it("unpins at the end even when the poll is not loaded", async () => {
  vi.useFakeTimers(); vi.restoreAllMocks(); vi.setSystemTime(new Date("2026-12-09T11:59:59Z"));
  useCommunity.setState({ polls: [] }); render(<NotificationsPage />);
  expect(screen.getByText("Épinglé")).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(1002));
  expect(screen.queryByText("Épinglé")).toBeNull(); expect(useNotifications.getState().items).toHaveLength(2);
});
it("translates the priority card and actions", () => {
  usePreferences.setState({ language: "en" }); render(<NotificationsPage />);
  expect(screen.getByText("Pinned")).toBeTruthy(); expect(screen.getByText("Session poll", { exact: true })).toBeTruthy();
  expect(screen.getByRole("button", { name: "View poll" })).toBeTruthy();
});
