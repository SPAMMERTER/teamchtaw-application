import { onAuthStateChanged, sendEmailVerification, type User as FirebaseUser } from "firebase/auth";
import { firebaseAuth, emailActionSettings } from "./firebase";
import { api, type TokenResponse } from "./api-client";
import type { User } from "@/types";

export function verificationErrorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? String(error.code) : "";
}
export function verificationSessionExpired(error: unknown) {
  return ["auth/user-token-expired", "auth/invalid-user-token", "auth/requires-recent-login", "auth/user-disabled", "auth/user-not-found", "verification/session-expired"].includes(verificationErrorCode(error));
}
function identity(uid: string): FirebaseUser {
  const user = firebaseAuth().currentUser;
  if (!user || user.uid !== uid) throw { code: "verification/session-expired" };
  return user;
}
export const emailVerificationService = {
  observe(next: (user: { uid: string; email: string | null } | null) => void, failed: () => void) {
    return onAuthStateChanged(firebaseAuth(), next, failed);
  },
  async check(uid: string): Promise<User | null> {
    const user = identity(uid);
    await user.reload();
    identity(uid);
    if (!user.emailVerified) return null;
    const token = await user.getIdToken(true);
    identity(uid);
    // Preserve the existing browser-session choice; never extend it implicitly.
    const remember = document.cookie.split(";").some(part => part.trim() === "chtaw-session-mode=persistent");
    const result = await api.firebaseLogin<TokenResponse & { user: User }>(token, undefined, remember);
    identity(uid);
    // Only the server's account state may advance the approval workflow.
    if (!result.user.emailVerified) throw Error("Verification has not been synchronized.");
    return result.user;
  },
  async resend(uid: string, language: "fr" | "en") {
    const auth = firebaseAuth();
    const user = identity(uid);
    auth.languageCode = language;
    await sendEmailVerification(user, emailActionSettings());
    identity(uid);
  },
};
