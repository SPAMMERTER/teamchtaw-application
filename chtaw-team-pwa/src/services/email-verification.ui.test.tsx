import { beforeEach, describe, expect, it, vi } from "vitest";
import { emailVerificationService } from "./email-verification.service";
const mocks = vi.hoisted(() => ({ reload: vi.fn(), token: vi.fn(), login: vi.fn(), send: vi.fn(),
  user: { uid: "firebase-student", emailVerified: false }, auth: { languageCode: "fr" } }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: vi.fn(), sendEmailVerification: mocks.send }));
vi.mock("./firebase", () => ({ firebaseAuth: () => Object.assign(mocks.auth, { currentUser: { ...mocks.user, reload: mocks.reload, getIdToken: mocks.token } }), emailActionSettings: () => ({ url: "https://example.test/login" }) }));
vi.mock("./api-client", () => ({ api: { firebaseLogin: mocks.login } }));
beforeEach(() => {
  vi.clearAllMocks(); mocks.user.emailVerified = false;
  mocks.reload.mockResolvedValue(undefined); mocks.token.mockResolvedValue("fresh-id-token");
  mocks.login.mockResolvedValue({ user: { id: "backend-student", emailVerified: true, status: "PENDING" } });
  document.cookie = "chtaw-session-mode=; Max-Age=0; Path=/";
});
describe("email verification authentication boundary", () => {
  it("reloads the Firebase identity and refuses to exchange an unverified token", async () => {
    expect(await emailVerificationService.check("firebase-student")).toBeNull();
    expect(mocks.reload).toHaveBeenCalledOnce(); expect(mocks.token).not.toHaveBeenCalled(); expect(mocks.login).not.toHaveBeenCalled();
  });
  it("refreshes the token and preserves the server's pending approval status", async () => {
    mocks.user.emailVerified = true;
    const user = await emailVerificationService.check("firebase-student");
    expect(mocks.token).toHaveBeenCalledWith(true);
    expect(mocks.login).toHaveBeenCalledWith("fresh-id-token", undefined, false);
    expect(user?.status).toBe("PENDING");
  });
  it("preserves an explicitly persistent browser session", async () => {
    document.cookie = "chtaw-session-mode=persistent; Path=/";
    mocks.user.emailVerified = true; await emailVerificationService.check("firebase-student");
    expect(mocks.login).toHaveBeenCalledWith("fresh-id-token", undefined, true);
  });
  it("refuses a different active identity", async () => {
    await expect(emailVerificationService.check("other-user")).rejects.toEqual({ code: "verification/session-expired" });
    expect(mocks.login).not.toHaveBeenCalled();
  });
  it("does not trust a server account that is still unverified", async () => {
    mocks.user.emailVerified = true; mocks.login.mockResolvedValueOnce({ user: { emailVerified: false } });
    await expect(emailVerificationService.check("firebase-student")).rejects.toThrow();
  });
  it("uses the selected language for the verification email", async () => {
    await emailVerificationService.resend("firebase-student", "en");
    expect(mocks.auth.languageCode).toBe("en"); expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ uid: "firebase-student" }), { url: "https://example.test/login" });
  });
});
