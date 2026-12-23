import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Shell } from "./shell";
import { ProfileScreen, SettingsScreen } from "./account-screen";
import { ChatScreen } from "./chat/chat-screen";
import { StudentAttendance } from "./student-attendance";
import { PreferenceEffects } from "./preference-effects";
import { InstallPWAButton } from "./pwa/InstallPWAButton";
import { attendanceService, type StudentAttendanceBatch } from "@/services/attendance.service";
import { useCommunity } from "@/stores/community";
import { usePreferences, readPreferences } from "@/stores/preferences";
import type { User } from "@/types";
vi.mock("./notifications/notification-settings", () => ({ NotificationSettings: () => null }));
const navigation = vi.hoisted(() => ({ path: "/app/attendance", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.path,
  useRouter: () => ({ replace: navigation.replace, push: vi.fn() }),
}));
const user: User = {
  id: "student",
  firstName: "Nadia",
  lastName: "Team",
  email: "nadia@test.invalid",
  role: "USER",
  status: "APPROVED",
  joinedAt: "2026-01-01T10:00:00Z",
  bio: "Ma présentation",
};
function response(): StudentAttendanceBatch {
  return { userId: user.id, stats: { present: 3, absent: 1 }, nextCursor: null, hasNextPage: false,
    items: [{ id: "absent", question: "Absence officielle", groupName: "Mon Groupe FR", optionId: "slot", startsAt: "2020-01-01T10:00:00Z", endsAt: "2020-01-01T11:30:00Z", sortDate: "2020-01-01T10:00:00Z", attendanceStatus: "ABSENT" }] };
}
beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
  usePreferences.setState({ language: "fr", theme: "light" });
  useCommunity.getState().clear();
  useCommunity.setState({
    ready: true,
    session: { userId: user.id, mode: "real" },
    users: [user],
    groups: [
      {
        id: "group",
        name: "Mon Groupe FR",
        description: "",
        color: "#aabbcc",
        isGeneral: false,
        memberIds: [user.id],
      },
    ],
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe("Espace étudiant simplifié", () => {
  it.each([320, 375, 390, 430, 768, 1440])(
    "conserve les quatre destinations principales et une section active à %s px",
    (width) => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
      const result = render(
        <Shell>
          <div>Contenu</div>
        </Shell>,
      );
      const nav = within(screen.getByRole("navigation", { name: "VOTRE ESPACE" }));
      expect(nav.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
        "/app",
        "/app/calendar",
        "/app/attendance",
        "/app/groups",
      ]);
      expect(nav.getByRole("link", { name: "Présences" }).getAttribute("aria-current")).toBe(
        "page",
      );
      expect(result.container.querySelector<HTMLElement>(".student-workspace")?.style.getPropertyValue("--keyboard-height")).toBe("");
    },
  );
  it("affiche les quatre indicateurs et les cartes sans filtres", async () => {
    vi.spyOn(attendanceService, "studentHistory").mockResolvedValue(response());
    render(<StudentAttendance />);
    expect(await screen.findByText("Absence officielle")).toBeTruthy();
    expect(screen.getByText("75%")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByLabelText("Date de début")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
  it("gère une erreur réseau puis réessaie", async () => {
    const mine = vi.spyOn(attendanceService, "studentHistory").mockRejectedValueOnce(Error("Connexion impossible")).mockResolvedValue(response());
    render(<StudentAttendance />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Absence officielle")).toBeTruthy();
    expect(mine).toHaveBeenCalledTimes(2);
  });
  it("refuse une réponse appartenant à un autre utilisateur", async () => {
    vi.spyOn(attendanceService, "studentHistory").mockResolvedValue({ ...response(), userId: "other" });
    render(<StudentAttendance />);
    await screen.findByRole("alert");
    expect(screen.queryByText("Absence officielle")).toBeNull();
  });
  it("traduit la page sans traduire les noms des séances", async () => {
    usePreferences.setState({ language: "en" });
    vi.spyOn(attendanceService, "studentHistory").mockResolvedValue(response());
    render(<StudentAttendance />);
    expect(await screen.findByText("Absence officielle")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "My attendance history" })).toBeTruthy();
  });
  it("préserve la consultation et la modification autorisée du profil", () => {
    render(<ProfileScreen />);
    expect(screen.getByText(user.email, { selector: "dd" })).toBeTruthy();
    expect(screen.getByText("Mon Groupe FR")).toBeTruthy();
    expect(screen.getByLabelText("Prénom")).toHaveProperty("value", "Nadia");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Mon historique de présence" }).getAttribute("href"),
    ).toBe("/app/attendance");
  });
  it("change le thème et la langue immédiatement et les restaure à la réouverture", async () => {
    const first = render(
      <>
        <PreferenceEffects />
        <SettingsScreen />
      </>,
    );
    fireEvent.change(screen.getByLabelText("Choisir le thème"), { target: { value: "dark" } });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("chtaw-theme")).toBe("dark");
    fireEvent.change(screen.getByLabelText("Choisir la langue"), { target: { value: "en" } });
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem("chtaw-language")).toBe("en");
    first.unmount();
    usePreferences.setState({ theme: "light", language: "fr" });
    render(
      <>
        <PreferenceEffects />
        <SettingsScreen />
      </>,
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy());
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(readPreferences()).toEqual({ theme: "dark", language: "en" });
  });
  it("suit le thème système sans remplacer la préférence enregistrée", () => {
    const system = new EventTarget() as EventTarget & { matches: boolean };
    system.matches = true;
    Object.defineProperty(window, "matchMedia", { configurable: true, value: () => system });
    render(
      <>
        <PreferenceEffects />
        <SettingsScreen />
      </>,
    );
    fireEvent.change(screen.getByLabelText("Choisir le thème"), { target: { value: "system" } });
    expect(document.documentElement.dataset.theme).toBe("dark");
    system.matches = false;
    act(() => {
      system.dispatchEvent(new Event("change"));
    });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("chtaw-theme")).toBe("system");
  });
  it("traduit les conversations mais conserve les noms et messages réels", () => {
    usePreferences.getState().setLanguage("en");
    useCommunity.setState({
      messages: [
        {
          id: "message",
          authorId: user.id,
          groupId: "group",
          kind: "text",
          text: "Message original en français",
          createdAt: "2026-01-01T10:00:00Z",
        },
      ],
    });
    vi.spyOn(useCommunity.getState(), "loadHistory").mockResolvedValue();
    render(<ChatScreen groupId="group" />);
    expect(screen.getByRole("textbox", { name: "Search groups" })).toBeTruthy();
    expect(
      screen.getByText("Message original en français", { selector: ".bubble p" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send message" })).toBeTruthy();
    expect(screen.getAllByText("Mon Groupe FR").length).toBeGreaterThan(0);
  });
  it("affiche le statut installé uniquement dans un mode standalone confirmé", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
    });
    render(<InstallPWAButton showStatus />);
    expect(await screen.findByText("Application déjà installée")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Installer l’application" })).toBeNull();
  });
  it("traduit la navigation administrateur selon la préférence anglaise", () => {
    usePreferences.getState().setLanguage("en");
    useCommunity.setState({ users: [{ ...user, role: "ADMIN" }] });
    render(
      <Shell>
        <div>Admin</div>
      </Shell>,
    );
    expect(screen.getAllByRole("link", { name: "Members" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Présences" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Attendance" })[0]!.getAttribute("href")).toBe(
      "/admin/attendance",
    );
  });
});

it("garde les indicateurs et l’historique vide sans inventer un taux", async () => {
  vi.spyOn(attendanceService, "studentHistory").mockResolvedValue({ ...response(), items: [], stats: { present: 0, absent: 0 } });
  render(<StudentAttendance />);
  expect(await screen.findByText("Aucune séance dans votre historique")).toBeTruthy();
  expect(screen.getByText("—")).toBeTruthy();
});
it("conserve les cartes et les KPI en chargeant la page suivante", async () => {
  const first = response();
  const mine = vi.spyOn(attendanceService, "studentHistory").mockResolvedValueOnce({ ...first, hasNextPage: true, nextCursor: "next" }).mockResolvedValue({ ...first, stats: undefined, items: [{ ...first.items[0]!, id: "older", question: "Séance ancienne" }] });
  render(<StudentAttendance />); await screen.findByText("Absence officielle");
  fireEvent.click(screen.getByRole("button", { name: "Charger plus" }));
  await screen.findByText("Séance ancienne");
  expect(screen.getByText("Absence officielle")).toBeTruthy();
  expect(screen.getByText("75%")).toBeTruthy();
  expect(mine).toHaveBeenLastCalledWith({ cursor: "next", includeStats: false }, expect.any(AbortSignal));
});
it("affiche les trois statuts dans des cartes", async () => {
  const data = response(), base = data.items[0]!;
  vi.spyOn(attendanceService, "studentHistory").mockResolvedValue({ ...data, items: [base, { ...base, id: "present", question: "Séance suivie", attendanceStatus: "PRESENT" }, { ...base, id: "pending", question: "À confirmer", attendanceStatus: "PENDING" }] });
  render(<StudentAttendance />); await screen.findByText("Séance suivie");
  const list = within(screen.getByRole("list", { name: "Historique de mes présences" }));
  expect(list.getByText("Présent")).toBeTruthy(); expect(list.getByText("Absent")).toBeTruthy(); expect(list.getByText("En attente de pointage")).toBeTruthy();
});
it("présente les instructions Safari sans annoncer d’installation", () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone) Safari/605");
  render(<InstallPWAButton showStatus />);
  fireEvent.click(screen.getByRole("button", { name: "Installer l’application" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Safari");
  expect(screen.queryByText("Application déjà installée")).toBeNull();
});
it("ne mémorise pas une hauteur réduite du viewport sans clavier actif", () => {
  const viewport = Object.assign(new EventTarget(), { height: 600, offsetTop: 0 });
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
  const result = render(
    <Shell>
      <div>Conversation</div>
    </Shell>,
  );
  viewport.height = 340;
  viewport.offsetTop = 20;
  act(() => {
    viewport.dispatchEvent(new Event("resize"));
  });
  const workspace = result.container.querySelector<HTMLElement>(".student-workspace")!;
  expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
  expect(workspace.style.getPropertyValue("--viewport-top")).toBe("");
});
