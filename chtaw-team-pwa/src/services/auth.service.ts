import { isSignedOut } from "./session-control";
import { api, ApiError, type TokenResponse } from "./api-client";
import type { User, RegistrationInput } from "@/types";
import { firebaseAuth, firebaseEnabled, emailActionSettings } from "./firebase";
import { createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, signOut } from "firebase/auth";
export const authService = {
  async login(email: string, password: string, remember = true) {
    if (!firebaseEnabled) return api.login<TokenResponse & { user: User }>(email, password, remember);
    try {
      const credential = await signInWithEmailAndPassword(firebaseAuth(), email.trim().toLowerCase(), password);
      return await api.firebaseLogin<TokenResponse & { user: User }>(await credential.user.getIdToken(true), undefined, remember);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(401, "Connexion impossible. Vérifiez vos identifiants ou utilisez Mot de passe oublié.");
    }
  },
  async register(input: RegistrationInput, photo?: File) {
    if (!photo) throw new ApiError(400, "La photo de profil est obligatoire pour créer votre compte.");
    if (!firebaseEnabled) {
      const body = new FormData();
      for (const [key, value] of Object.entries(input)) if (value !== undefined) body.set(key, value);
      body.set("file", photo);
      return api.request<User>("/auth/register", { method: "POST", body }, false);
    }
    let credential;
    try { credential = await createUserWithEmailAndPassword(firebaseAuth(), input.email.trim().toLowerCase(), input.password); }
    catch {
      // Resume an interrupted registration only after proving the Firebase password.
      try { credential = await signInWithEmailAndPassword(firebaseAuth(), input.email.trim().toLowerCase(), input.password); }
      catch { throw new ApiError(400, "Inscription indisponible. Essayez de vous connecter ou contactez l’administrateur."); }
    }
    const result = await api.firebaseRegisterWithPhoto<TokenResponse & { user: User }>(await credential.user.getIdToken(true), input, photo);
    try { await sendEmailVerification(credential.user, emailActionSettings()); }
    catch { throw new ApiError(503, "Compte créé, mais l’e-mail n’a pas pu être envoyé. Connectez-vous pour demander un nouveau lien."); }
    return result.user;
  },
  me: () => api.request<User>("/auth/me"),
  async logout() {
    try { await api.logout(); }
    finally { if (firebaseEnabled) await signOut(firebaseAuth()); }
  },
  async restore() {
    if (isSignedOut()) {
      await api.revokeBrowserSession().catch(() => undefined);
      throw new ApiError(401, "Session fermée sur cet appareil.");
    }
    await api.refresh();
    return this.me();
  },
};
