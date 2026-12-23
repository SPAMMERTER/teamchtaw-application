import React from "react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AvailableGroups } from "./available-groups";
import { groupsService } from "@/services/groups.service";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import type { User } from "@/types";
import { api, ApiError } from "@/services/api-client";
import { translate } from "@/lib/i18n";
const actor: User = { id: "user", firstName: "Team", lastName: "Member", email: "member@test.invalid", role: "USER", status: "APPROVED", joinedAt: "2026-01-01T00:00:00Z", bio: "" };
beforeEach(() => {
  usePreferences.setState({ language: "fr" }); useCommunity.getState().clear();
  useCommunity.setState({ session: { userId: actor.id, mode: "real" }, users: [actor] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); usePreferences.setState({ language: "fr" }); });

it.each(["USER", "COLLABORATOR"] as const)("keeps the sidebar compact and searches available names only inside the dialog for %s", async (role) => {
  useCommunity.setState({ users: [{ ...actor, role }] });
  const list = vi.spyOn(groupsService, "directory").mockResolvedValue([
    { id: "one", name: "Atelier Danse", isGeneral: false, isMember: false, requestStatus: null },
    { id: "two", name: "Club Musique", isGeneral: false, isMember: false, requestStatus: "PENDING" },
    { id: "member", name: "Groupe actuel", isGeneral: false, isMember: true, requestStatus: null },
  ]);
  render(<AvailableGroups />);
  expect(list).not.toHaveBeenCalled();
  expect(screen.queryByText("Atelier Danse")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Groupes disponibles" }));
  const dialog = within(screen.getByRole("dialog", { name: "Groupes disponibles" }));
  expect(await dialog.findByText("Atelier Danse")).toBeTruthy();
  expect(dialog.queryByText("Groupe actuel")).toBeNull();
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "CLUB musique" } });
  expect(dialog.queryByText("Atelier Danse")).toBeNull();
  expect(dialog.getByText("Club Musique")).toBeTruthy();
  expect(dialog.getByText("Demande en attente")).toBeTruthy();
  expect(dialog.queryByRole("link")).toBeNull();
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "absent" } });
  expect(dialog.getByText("Aucun groupe ne correspond à votre recherche.")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Fermer" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("Club Musique")).toBeNull();
});

it.each(["fr", "en"] as const)("loads the real protected image, uses initials and isolates the lightbox from joining (%s)", async language => {
  usePreferences.setState({ language });
  const t = (key: string, values?: Record<string, string>) => translate(key, language, values);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn(() => "blob:group-profile-fixture");
    static revokeObjectURL = vi.fn();
  });
  const image = "/api/v1/groups/directory/00000000-0000-4000-8000-000000000001/image/00000000-0000-4000-8000-000000000002";
  const blob = vi.spyOn(api, "blob").mockResolvedValue(new Blob(["fixture"], { type: "image/webp" }));
  const join = vi.spyOn(groupsService, "requestJoin");
  const content = vi.spyOn(groupsService, "get");
  vi.spyOn(groupsService, "directory").mockResolvedValue([
    { id: "photo", name: "Atelier Danse", image, isGeneral: false, isMember: false, requestStatus: null },
    { id: "initials", name: "Club Musique", isGeneral: false, isMember: false, requestStatus: "REJECTED" },
  ]);
  render(<AvailableGroups />);
  fireEvent.click(screen.getByRole("button", { name: t("Groupes disponibles") }));
  const photo = await screen.findByRole("button", { name: t("Agrandir la photo de {group}", { group: "Atelier Danse" }) });
  await waitFor(() => expect(photo.querySelector("img")?.getAttribute("src")).toBe("blob:group-profile-fixture"));
  expect(blob).toHaveBeenCalledWith(image.slice("/api/v1".length), undefined, expect.any(AbortSignal));
  expect(screen.getByText("CM")).toBeTruthy();
  expect(screen.getByRole("button", { name: t("Demande refusée") }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(photo);
  const viewer = within(screen.getByRole("dialog", { name: "Atelier Danse" }));
  expect(await viewer.findByRole("img", { name: t("Photo du groupe {group}", { group: "Atelier Danse" }) })).toBeTruthy();
  expect(join).not.toHaveBeenCalled(); expect(content).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Atelier Danse" })).toBeNull());
  expect(screen.getByRole("dialog", { name: t("Groupes disponibles") })).toBeTruthy();
});

it("refreshes the authoritative request status after a server conflict", async () => {
  const group = { id: "one", name: "Atelier Danse", isGeneral: false, isMember: false, requestStatus: null } as const;
  vi.spyOn(groupsService, "directory").mockResolvedValueOnce([group]).mockResolvedValue([{ ...group, requestStatus: "REJECTED" }]);
  const join = vi.spyOn(groupsService, "requestJoin").mockRejectedValue(new ApiError(409, "Une seule demande par groupe est autorisée, même après un refus."));
  render(<AvailableGroups />);
  fireEvent.click(screen.getByRole("button", { name: "Groupes disponibles" }));
  fireEvent.click(await screen.findByRole("button", { name: "Demander à rejoindre Atelier Danse" }));
  expect((await screen.findByRole("button", { name: "Demande refusée" })).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByRole("button", { name: "Demander à rejoindre Atelier Danse" })).toBeNull();
  expect(join).toHaveBeenCalledOnce();
});
