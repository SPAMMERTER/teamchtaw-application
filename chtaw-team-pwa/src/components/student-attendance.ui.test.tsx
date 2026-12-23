import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StudentAttendance } from "./student-attendance";
import { attendanceService, type StudentAttendanceBatch, type StudentAttendanceCard } from "@/services/attendance.service";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import type { Poll } from "@/types";

const row = (i: number): StudentAttendanceCard => ({ id: String(i), question: `Training ${i}`, groupName: "Shared · Primary", optionId: `slot-${i}`, startsAt: new Date(Date.UTC(2020, 0, 100 - i)).toISOString(), endsAt: new Date(Date.UTC(2020, 0, 100 - i, 1, 30)).toISOString(), sortDate: new Date(Date.UTC(2020, 0, 100 - i)).toISOString(), attendanceStatus: "PENDING" });
const page = (items = [row(0)], more = false): StudentAttendanceBatch => ({ userId: "student", items, nextCursor: more ? "next" : null, hasNextPage: more, stats: { present: 50, absent: 10 } });
beforeEach(() => {
  useCommunity.getState().clear(); usePreferences.setState({ language: "fr" });
  useCommunity.setState({ session: { userId: "student", mode: "real" }, users: [{ id: "student", role: "USER", status: "APPROVED", firstName: "Student", lastName: "Team", email: "student@example.invalid", joinedAt: "2020-01-01", bio: "" }], connection: "online" });
  useCommunity.setState({ groups: [{ id: "g", name: "Primary", memberIds: ["student"], description: "", color: "#aabbcc", isGeneral: false }] });
  vi.spyOn(attendanceService, "studentHistory").mockResolvedValue(page());
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("keeps loaded rows and deduplicates overlapping pages without replacing global KPI", async () => {
  vi.mocked(attendanceService.studentHistory).mockResolvedValueOnce(page(Array.from({ length: 10 }, (_, i) => row(i)), true))
    .mockResolvedValueOnce({ ...page(Array.from({ length: 10 }, (_, i) => row(i + 9))), stats: undefined });
  render(<StudentAttendance />); await screen.findByText("Training 0");
  fireEvent.click(screen.getByRole("button", { name: "Charger plus" }));
  await screen.findByText("Training 18"); expect(screen.getAllByRole("listitem")).toHaveLength(19);
  expect(screen.getAllByText("Training 9")).toHaveLength(1); expect(screen.getByText("60")).toBeTruthy();
  expect(screen.getByText("83%")).toBeTruthy(); expect(screen.getByText("Fin de l’historique")).toBeTruthy();
  expect(attendanceService.studentHistory).toHaveBeenLastCalledWith({ cursor: "next", includeStats: false }, expect.any(AbortSignal));
});
it("uses IntersectionObserver, serializes requests, and stops at the end", async () => {
  let callback!: IntersectionObserverCallback;
  vi.stubGlobal("IntersectionObserver", class { constructor(cb: IntersectionObserverCallback) { callback = cb; } observe() {} disconnect() {} });
  let resolve!: (result: StudentAttendanceBatch) => void;
  vi.mocked(attendanceService.studentHistory).mockResolvedValueOnce(page([row(0)], true)).mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<StudentAttendance />); await screen.findByText("Training 0");
  await waitFor(() => expect(callback).toBeTypeOf("function"));
  act(() => { callback([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver); callback([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver); });
  expect(attendanceService.studentHistory).toHaveBeenCalledTimes(2);
  await act(async () => resolve({ ...page([row(1)]), stats: undefined }));
  expect(screen.queryByRole("button", { name: "Charger plus" })).toBeNull();
});
it("retains history and retries a failed following page", async () => {
  vi.mocked(attendanceService.studentHistory).mockResolvedValueOnce(page([row(0)], true)).mockRejectedValueOnce(Error("Network failure")).mockResolvedValueOnce({ ...page([row(1)]), stats: undefined });
  render(<StudentAttendance />); await screen.findByText("Training 0");
  fireEvent.click(screen.getByRole("button", { name: "Charger plus" })); await screen.findByRole("alert");
  expect(screen.getByText("Training 0")).toBeTruthy(); fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  await screen.findByText("Training 1"); expect(screen.getByText("Training 0")).toBeTruthy();
});
it("refreshes only the changed session and KPI on the existing realtime poll store", async () => {
  vi.mocked(attendanceService.studentHistory).mockImplementation(async filters => filters?.ids ? page([{ ...row(0), attendanceStatus: "PRESENT" }]) : page([row(0), row(1)]));
  render(<StudentAttendance />); await screen.findByText("Training 0");
  const poll = { id: "0", groupId: "g", authorId: "organizer", question: "Training 0", options: [], votes: [], singleChoice: true } satisfies Poll;
  act(() => useCommunity.getState().receivePoll(poll));
  await screen.findByText("Présent");
  expect(attendanceService.studentHistory).toHaveBeenLastCalledWith({ ids: ["0"], includeStats: true }, expect.any(AbortSignal));
  expect(screen.getByText("Training 1")).toBeTruthy(); expect(screen.getAllByRole("listitem")).toHaveLength(2);
});
it("revalidates loaded cards after a reconnect without discarding the list", async () => {
  render(<StudentAttendance />); await screen.findByText("Training 0");
  vi.mocked(attendanceService.studentHistory).mockResolvedValue(page([{ ...row(0), attendanceStatus: "ABSENT" }]));
  act(() => useCommunity.setState({ connection: "offline" })); act(() => useCommunity.setState({ connection: "online" }));
  await screen.findByText("Absent");
  expect(attendanceService.studentHistory).toHaveBeenCalledWith({ ids: ["0"], includeStats: false }, expect.any(AbortSignal));
});
it("removes a card whose vote was withdrawn on another device", async () => {
  render(<StudentAttendance />); await screen.findByText("Training 0");
  vi.mocked(attendanceService.studentHistory).mockResolvedValue(page([]));
  act(() => useCommunity.getState().receivePoll({ id: "0", groupId: "g", authorId: "organizer", question: "Training 0", options: [], votes: [], singleChoice: true }));
  await screen.findByText("Aucune séance dans votre historique"); expect(screen.queryByText("Training 0")).toBeNull();
});
