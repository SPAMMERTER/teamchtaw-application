import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ContactScreen } from "./contact-screen";
import { contactService } from "@/services/contact.service";
import { usePreferences } from "@/stores/preferences";
vi.mock("@/services/contact.service", () => ({ contactService: { list: vi.fn(), get: vi.fn(), update: vi.fn(), remove: vi.fn() } }));
const item = { id: "contact-1", name: "Ada", email: "ada@example.test", subject: "registration", message: "Help with my registration <script>unsafe</script>", status: "NEW" as const, createdAt: "2026-11-26T10:00:00Z", processedAt: null };
beforeEach(() => {
  vi.clearAllMocks(); usePreferences.setState({ language: "fr" });
  vi.mocked(contactService.list).mockResolvedValue([item]); vi.mocked(contactService.get).mockResolvedValue(item);
  vi.mocked(contactService.remove).mockResolvedValue({ deleted: true });
});
afterEach(cleanup);
describe("Administration contact inbox", () => {
  it("loads a summary, opens details, offers email reply and persists processed status", async () => {
    vi.mocked(contactService.update).mockResolvedValue({ ...item, status: "PROCESSED" });
    const { container } = render(<ContactScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Consulter la demande de Ada" }));
    expect(await screen.findByText(item.message)).toBeTruthy();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByRole("link", { name: "Répondre par e-mail" }).getAttribute("href")).toContain("mailto:ada%40example.test");
    fireEvent.click(screen.getByRole("button", { name: "Marquer comme traitée" }));
    await waitFor(() => expect(contactService.update).toHaveBeenCalledWith(item.id, "PROCESSED"));
    expect(await screen.findByRole("button", { name: "Rouvrir la demande" })).toBeTruthy();
  });
  it("shows a loading failure without inventing an empty inbox", async () => {
    vi.mocked(contactService.list).mockRejectedValue(new Error("unavailable"));
    render(<ContactScreen />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Aucune demande reçue.")).toBeNull();
  });
  it("translates the inbox into English", async () => {
    usePreferences.setState({ language: "en" });
    render(<ContactScreen />);
    expect(screen.getByRole("heading", { name: "Website requests" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "View the request from Ada" }));
    expect(await screen.findByRole("link", { name: "Reply by email" })).toBeTruthy();
  });
  it("requires confirmation before deleting a row, allows cancel and removes only that request", async () => {
    render(<ContactScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Supprimer la demande de Ada" }));
    expect(contactService.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(contactService.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Supprimer la demande de Ada" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer la suppression (1)" }));
    await waitFor(() => expect(contactService.remove).toHaveBeenCalledWith(item.id));
    expect(await screen.findByText("Aucune demande reçue.")).toBeTruthy();
  });
  it("keeps failed requests selected when a bulk deletion partially succeeds", async () => {
    const other = { ...item, id: "contact-2", name: "Grace", status: "PROCESSED" as const };
    vi.mocked(contactService.list).mockResolvedValue([item, other]);
    vi.mocked(contactService.remove).mockImplementation(async id => { if (id === other.id) throw Error("unavailable"); return { deleted: true }; });
    render(<ContactScreen />);
    await screen.findByRole("button", { name: "Consulter la demande de Ada" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner les demandes de cette page" }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer la sélection (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer la suppression (2)" }));
    await waitFor(() => expect(contactService.remove).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Consulter la demande de Ada" })).toBeNull();
    expect((screen.getByRole("checkbox", { name: "Sélectionner la demande de Grace" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("button", { name: "Supprimer la sélection (1)" })).toBeTruthy();
  });
  it("selects only the visible page and supports filtering without confusing empty and failed loading", async () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({ ...item, id: `contact-${index}`, name: `Visitor ${index}`, status: index === 6 ? "PROCESSED" as const : "NEW" as const }));
    vi.mocked(contactService.list).mockResolvedValue(rows);
    render(<ContactScreen />);
    await screen.findByRole("button", { name: "Consulter la demande de Visitor 6" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner les demandes de cette page" }));
    expect(screen.getByRole("button", { name: "Supprimer la sélection (6)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect((screen.getByRole("checkbox", { name: "Sélectionner la demande de Visitor 0" }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: /Traitées/ }));
    const table = screen.getByRole("table");
    expect(within(table).getByText("Visitor 6")).toBeTruthy();
    expect(within(table).queryByText("Visitor 0")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "absent" } });
    expect(screen.getByText("Aucune demande ne correspond aux filtres.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Réinitialiser" }));
    expect(screen.queryByText("Aucune demande ne correspond aux filtres.")).toBeNull();
  });
});
