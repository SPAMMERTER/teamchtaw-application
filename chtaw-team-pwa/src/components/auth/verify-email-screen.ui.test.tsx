import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VerifyEmailScreen } from "./verify-email-screen";
import { usePreferences } from "@/stores/preferences";
import { translate } from "@/lib/i18n";

const mocks = vi.hoisted(() => ({
  check: vi.fn(), resend: vi.fn(), replace: vi.fn(), restore: vi.fn(), logout: vi.fn(), unsubscribe: vi.fn(),
  identity: { uid: "firebase-student", email: "nadia@example.test" } as { uid: string; email: string } | null,
  account: { id: "student", emailVerified: true, role: "USER", status: "PENDING" },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@/services/firebase", () => ({ firebaseEnabled: true }));
vi.mock("@/services/email-verification.service", async original => ({
  ...await original<typeof import("@/services/email-verification.service")>(),
  emailVerificationService: { check: mocks.check, resend: mocks.resend,
    observe: (next: (user: typeof mocks.identity) => void) => { next(mocks.identity); return mocks.unsubscribe; } },
}));
vi.mock("@/stores/community", () => ({ useCommunity: { getState: () => ({ restore: mocks.restore, logout: mocks.logout, users: [mocks.account], session: { userId: "student" } }) } }));

beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear();
  mocks.identity = { uid: "firebase-student", email: "nadia@example.test" };
  mocks.account = { id: "student", emailVerified: true, role: "USER", status: "PENDING" };
  mocks.check.mockResolvedValue(mocks.account); mocks.resend.mockResolvedValue(undefined); mocks.restore.mockResolvedValue(undefined);
  mocks.logout.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.useRealTimers(); usePreferences.setState({ language: "fr" }); });

describe.each(["fr", "en"] as const)("verification UI in %s", language => {
  const t = (key: string) => translate(key, language);
  beforeEach(() => usePreferences.setState({ language }));
  it("uses the active email without credential fields and keeps only the login return", () => {
    render(<VerifyEmailScreen />);
    expect(screen.getByRole("heading", { name: t("Vérifiez votre e-mail") })).toBeTruthy();
    expect(screen.getByText("nadia@example.test")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
  it("checks confirmation and proceeds to existing administrator approval", async () => {
    render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("button", { name: t("J'ai confirmé mon adresse") }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/pending-approval"));
    expect(mocks.check).toHaveBeenCalledWith("firebase-student");
    expect(mocks.restore).toHaveBeenCalledOnce();
  });
  it("does not advance or restore an unconfirmed email", async () => {
    mocks.check.mockResolvedValueOnce(null);
    render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("button", { name: t("J'ai confirmé mon adresse") }));
    await screen.findByText(t("Votre adresse n'est pas encore confirmée. Ouvrez le lien reçu, puis réessayez."));
    expect(mocks.replace).not.toHaveBeenCalled(); expect(mocks.restore).not.toHaveBeenCalled();
  });
  it("offers reconnection for a missing in-memory session without displaying passwords", () => {
    mocks.identity = null; render(<VerifyEmailScreen />);
    expect(screen.getByRole("link", { name: t("Se reconnecter") }).getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: t("Renvoyer l'e-mail") })).toBeNull();
    expect(document.querySelector("input")).toBeNull();
  });
  it("closes the surviving application session before returning to sign in", async () => {
    mocks.identity = null; render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("link", { name: t("Se reconnecter") }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"));
    expect(mocks.logout).toHaveBeenCalledOnce();
  });
  it("shows a safe session-expiration state when reloading the user is rejected", async () => {
    mocks.check.mockRejectedValueOnce({ code: "auth/user-token-expired" });
    render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("button", { name: t("J'ai confirmé mon adresse") }));
    await screen.findByRole("link", { name: t("Se reconnecter") });
    expect(screen.queryByText(/Firebase|user-token-expired/)).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it("prevents simultaneous requests and keeps a 60-second resend countdown across remounts", async () => {
    vi.useFakeTimers();
    const view = render(<VerifyEmailScreen />);
    await act(async () => {
      const resend = screen.getByRole("button", { name: t("Renvoyer l'e-mail") });
      fireEvent.click(resend); fireEvent.click(resend);
    });
    expect(mocks.resend).toHaveBeenCalledExactlyOnceWith("firebase-student", language);
    expect(screen.getByText(t("E-mail envoyé. Pensez à vérifier vos indésirables."))).toBeTruthy();
    expect(screen.getByRole("button", { name: language === "fr" ? "Nouvel envoi dans 60 s" : "Resend in 60s" }).hasAttribute("disabled")).toBe(true);
    view.unmount(); render(<VerifyEmailScreen />);
    await act(async () => vi.advanceTimersByTime(59000));
    expect(screen.getByRole("button", { name: language === "fr" ? "Nouvel envoi dans 1 s" : "Resend in 1s" }).hasAttribute("disabled")).toBe(true);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("button", { name: t("Renvoyer l'e-mail") }).hasAttribute("disabled")).toBe(false);
  });
  it("handles throttling discreetly and does not allow an immediate second send", async () => {
    mocks.resend.mockRejectedValueOnce({ code: "auth/too-many-requests" });
    render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("button", { name: t("Renvoyer l'e-mail") }));
    await screen.findByText(t("Trop de demandes. Patientez avant de réessayer."));
    expect(screen.queryByText(/too-many-requests|Firebase/)).toBeNull();
    expect(screen.getByRole("button", { name: /60/ }).hasAttribute("disabled")).toBe(true);
  });
  it("allows retry after a network failure without leaking the underlying error", async () => {
    mocks.resend.mockRejectedValueOnce({ code: "auth/network-request-failed", message: "Firebase diagnostic" });
    render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("button", { name: t("Renvoyer l'e-mail") }));
    await screen.findByText(t("Vérifiez votre connexion internet, puis réessayez."));
    expect(screen.getByRole("button", { name: t("Renvoyer l'e-mail") }).hasAttribute("disabled")).toBe(false);
    expect(screen.queryByText(/Firebase diagnostic/)).toBeNull();
  });
  it("does not navigate when the authoritative account state is unavailable", async () => {
    mocks.account.emailVerified = false;
    render(<VerifyEmailScreen />);
    fireEvent.click(screen.getByRole("button", { name: t("J'ai confirmé mon adresse") }));
    await screen.findByText(t("Impossible de terminer la demande. Veuillez réessayer."));
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
