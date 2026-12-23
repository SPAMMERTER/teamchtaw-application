import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AdminCalendar } from "./admin-calendar";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import { calendarService, type SessionCalendarEntry } from "@/services/calendar.service";
import type { User } from "@/types";
const admin: User = { id: "admin", firstName: "Admin", lastName: "Team", email: "admin@test.invalid", role: "ADMIN", status: "APPROVED", joinedAt: "2026-01-01T00:00:00Z", bio: "" };
const entry = (status: SessionCalendarEntry["status"] = "UPCOMING"): SessionCalendarEntry => ({ id: "entry", userId: admin.id, sessionId: "session", selectedSlotId: null, status, title: "Training", description: "Session details", organizer: { id: admin.id, firstName: "Admin", lastName: "Team" }, groups: [{ id: "group", name: "G1" }], slots: [{ id: "slot", label: "Morning", startsAt: "2026-11-04T09:00:00Z", endsAt: "2026-11-04T10:30:00Z" }] });
beforeEach(() => {
  useCommunity.getState().clear();
  usePreferences.setState({ language: "fr" });
  useCommunity.setState({ session: { userId: admin.id, mode: "real" }, users: [admin] });
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-04T12:00:00Z"));
  vi.spyOn(calendarService, "all").mockResolvedValue([entry()]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("derives a past badge from actual ends without changing the persisted business status", async () => {
  render(<AdminCalendar />);
  await screen.findAllByRole("heading", { name: "Training" });
  expect(screen.getByText("Passée")).toBeTruthy();
  expect(screen.queryByText("À venir")).toBeNull();
  expect(screen.queryByText("Achevée")).toBeNull();
  expect(screen.getAllByText("Organisateur : Admin Team").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Durée : 90 min").length).toBeGreaterThan(0);
});
it("refetches persisted calendar entries after a realtime poll update", async () => {
  render(<AdminCalendar />); await screen.findAllByRole("heading", { name: "Training" });
  vi.mocked(calendarService.all).mockResolvedValue([entry("COMPLETED")]);
  act(() => useCommunity.setState({ polls: [...useCommunity.getState().polls] }));
  await screen.findAllByText("Achevée");
  expect(screen.queryByText("À venir")).toBeNull();
});
it("supports month, week and day views, navigation, details, and creation", async () => {
  render(<AdminCalendar />); await screen.findAllByRole("heading", { name: "Training" });
  const region = within(screen.getByRole("region", { name: "Mon calendrier" }));
  fireEvent.change(screen.getByLabelText("Vue"), { target: { value: "week" } });
  expect(region.getAllByRole("button").filter(button => button.hasAttribute("aria-pressed"))).toHaveLength(7);
  fireEvent.change(screen.getByLabelText("Vue"), { target: { value: "day" } });
  expect(region.getAllByRole("button").filter(button => button.hasAttribute("aria-pressed"))).toHaveLength(1);
  fireEvent.click(screen.getAllByRole("button", { name: "Détails et créneaux" })[0]!);
  expect(within(screen.getByRole("dialog")).getByText("Session details")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
  expect(screen.getByRole("link", { name: "Créer un sondage de séance" }).getAttribute("href")).toBe("/admin/polls?create=session");
});
it("retains completed entries and supports a deep-linked historical week", async () => {
  vi.mocked(calendarService.all).mockResolvedValue([entry("COMPLETED")]);
  render(<AdminCalendar initialWeek="2026-11-04" />);
  await screen.findAllByText("Achevée");
  expect((screen.getByLabelText("Vue") as HTMLSelectElement).value).toBe("week");
  fireEvent.click(screen.getByRole("button", { name: "Période précédente" }));
  expect(within(screen.getByRole("region", { name: "Mon calendrier" })).getByRole("heading").textContent).toContain("octobre");
  expect(screen.queryByRole("heading", { name: "Training" })).toBeNull();
  expect(screen.getByText("Aucune séance pour cette journée")).toBeTruthy();
});
it("uses translated statuses and collaborator destinations", async () => {
  usePreferences.setState({ language: "en" });
  useCommunity.setState({ users: [{ ...admin, role: "COLLABORATOR" }] });
  vi.mocked(calendarService.all).mockResolvedValue([entry("CANCELLED")]);
  render(<AdminCalendar />); await screen.findByText("Cancelled");
  expect(screen.getByRole("link", { name: "Create a session poll" }).getAttribute("href")).toBe("/collaborator/polls?create=session");
});
it("reports failures and retries rather than showing a false empty calendar", async () => {
  vi.mocked(calendarService.all).mockRejectedValueOnce(Error("unavailable"));
  render(<AdminCalendar />); await screen.findByRole("alert");
  expect(screen.queryByText("Aucune séance pour cette journée")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  await screen.findAllByRole("heading", { name: "Training" });
});
it("discards requests belonging to a previous signed-in identity", async () => {
  let resolve!: (entries: SessionCalendarEntry[]) => void;
  vi.mocked(calendarService.all).mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<AdminCalendar />);
  act(() => useCommunity.setState({ session: { userId: "other", mode: "real" }, users: [{ ...admin, id: "other" }] }));
  await waitFor(() => expect(calendarService.all).toHaveBeenCalledTimes(2));
  await act(async () => resolve([{ ...entry(), title: "Private old calendar" }]));
  expect(screen.queryByText("Private old calendar")).toBeNull();
});

it("selects dates without leaving the month and limits the inline list to that day", async () => {
  render(<AdminCalendar />);
  await screen.findByRole("heading", { name: "Training" });
  const region = screen.getByRole("region", { name: "Mon calendrier" });
  const days = () => region.querySelectorAll("[data-day]");
  expect(days()).toHaveLength(42);
  fireEvent.click(region.querySelector('[data-day="2026-11-05"]')!);
  expect(days()).toHaveLength(42);
  expect(region.querySelector('[data-day="2026-11-05"]')?.getAttribute("aria-pressed")).toBe("true");
  const details = screen.getByRole("heading", { name: /5 novembre 2026/ }).parentElement!;
  expect(within(details).queryByRole("heading", { name: "Training" })).toBeNull();
  fireEvent.click(region.querySelector('[data-day="2026-11-04"]')!);
  expect(within(details).getByRole("heading", { name: "Training" })).toBeTruthy();
});

it("projects only slots from the selected day in all views and removes auxiliary lists", async()=>{
 const first=entry();first.slots.push({id:"tomorrow",label:"Future slot",startsAt:"2026-11-05T09:00:00Z",endsAt:"2026-11-05T10:30:00Z"});
 vi.mocked(calendarService.all).mockResolvedValue([first,first,{...entry(),id:"second",sessionId:"second",title:"Second training"}]);
 render(<AdminCalendar/>);await screen.findByRole("heading",{name:"Training"});
 expect(screen.getAllByRole("article")).toHaveLength(2);
 expect(screen.queryByText("Future slot")).toBeNull();
 expect(document.querySelector('[data-day="2026-11-04"] [aria-label="2 séances"]')).toBeTruthy();
 for(const mode of ["week","day","month"]){
  fireEvent.change(screen.getByLabelText("Vue"),{target:{value:mode}});
  fireEvent.click(document.querySelector('[data-day="2026-11-05"]')!);
  expect(screen.getAllByRole("article")).toHaveLength(1);expect(screen.getByText("Future slot")).toBeTruthy();expect(screen.queryByText("Morning")).toBeNull();
 }
 expect(screen.queryByRole("heading",{name:"Séances à venir"})).toBeNull();
 expect(screen.queryByRole("heading",{name:"Séances achevées"})).toBeNull();
 fireEvent.change(screen.getByLabelText("Groupe"),{target:{value:"group"}});
 fireEvent.click(screen.getByRole("button",{name:"Actualiser"}));
 await waitFor(()=>expect(calendarService.all).toHaveBeenCalledTimes(2));
 await waitFor(()=>expect(screen.getByRole("button",{name:"Actualiser"}).hasAttribute("disabled")).toBe(false));
 expect((screen.getByLabelText("Groupe") as HTMLSelectElement).value).toBe("group");
 expect(document.querySelector('[data-day="2026-11-05"]')?.getAttribute("aria-pressed")).toBe("true");
 fireEvent.click(screen.getByRole("button",{name:"Aujourd’hui"}));
 expect(document.querySelector('[data-day="2026-11-04"]')?.getAttribute("aria-pressed")).toBe("true");
});
it("recomputes temporal boundaries automatically without a manual refresh",async()=>{
 let now=Date.parse("2026-11-04T08:59:59Z");vi.spyOn(Date,"now").mockImplementation(()=>now);
 render(<AdminCalendar/>);await screen.findByText("À venir");
 now=Date.parse("2026-11-04T09:00:00Z");fireEvent.focus(window);expect(screen.getByText("En cours")).toBeTruthy();
 now=Date.parse("2026-11-04T10:30:00Z");fireEvent.focus(window);expect(screen.getByText("Passée")).toBeTruthy();
});
