import { test, expect, type Page } from "@playwright/test";

async function fixture(page: Page, language = "fr") {
  let verified = false;
  let signedIn = false;
  let resent = 0;
  let tokenRefreshes = 0;
  const email = "nadia.benali@example.test";
  const uid = "verification-fixture";
  const token = () => {
    const now = Math.floor(Date.now() / 1000);
    return [Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url"),
      Buffer.from(JSON.stringify({ sub: uid, user_id: uid, aud: "demo-chtaw-collaborator", iss: "https://securetoken.google.com/demo-chtaw-collaborator", email, email_verified: verified, iat: now, exp: now + 3600, auth_time: now, firebase: { sign_in_provider: "password" } })).toString("base64url"), "fixture-signature"].join(".");
  };
  const account = () => ({ id: "fixture-student", firstName: "Nadia", lastName: "Benali", email, role: "USER", status: "PENDING", emailVerified: verified, joinedAt: "2026-12-04T10:00:00Z", bio: "" });
  await page.addInitScript(language => {
    localStorage.setItem("chtaw-language", language);
    delete Object.getPrototypeOf(navigator).serviceWorker;
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
  }, language);
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (["127.0.0.1", "localhost"].includes(url.hostname)) return route.fallback();
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3021", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST,GET,OPTIONS" };
    if (!["identitytoolkit.googleapis.com", "securetoken.googleapis.com"].includes(url.hostname)) return route.abort();
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    let body;
    if (url.hostname === "securetoken.googleapis.com") {
      tokenRefreshes++;
      body = { access_token: token(), id_token: token(), expires_in: "3600", refresh_token: "fixture-refresh-token", user_id: uid, project_id: "demo-chtaw-collaborator", token_type: "Bearer" };
    } else if (url.pathname.includes("accounts:lookup")) body = { users: [{ localId: uid, email, emailVerified: verified, passwordHash: "fixture", providerUserInfo: [{ providerId: "password", email, federatedId: email, rawId: email }], createdAt: "1796378400000", lastLoginAt: "1796378400000" }] };
    else if (url.pathname.includes("accounts:sendOobCode")) { resent++; body = { email }; }
    else if (/accounts:(signInWithPassword|signUp)/.test(url.pathname)) body = { localId: uid, email, idToken: token(), refreshToken: "fixture-refresh-token", expiresIn: "3600", registered: true };
    else throw Error("Unexpected fixture auth endpoint: " + url.pathname);
    return route.fulfill({ headers, json: body });
  });
  await page.route("**/api/v1/**", async route => {
    const headers = { "Access-Control-Allow-Origin": "http://127.0.0.1:3021", "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Authorization,Content-Type,X-Session-Transport", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    let body;
    if (path === "/auth/firebase") {
      signedIn = true;
      const claims = JSON.parse(Buffer.from(route.request().postDataJSON().idToken.split(".")[1], "base64url").toString());
      expect(claims.email_verified).toBe(verified);
      body = { accessToken: "fixture-app-token", expiresIn: 900, userId: account().id, sessionId: "fixture-session", user: account() };
    } else if (path === "/auth/refresh") {
      if (!signedIn) return route.fulfill({ status: 401, headers, json: { message: "Session expired" } });
      body = { accessToken: "fixture-app-token", expiresIn: 900, userId: account().id, sessionId: "fixture-session" };
    }
    else if (path === "/auth/me") body = account();
    else if (path === "/establishments") body = [];
    else if (path === "/auth/logout-browser") return route.fulfill({ status: 204, headers });
    else throw Error("Unexpected fixture app endpoint: " + path);
    return route.fulfill({ headers, json: body });
  });
  await page.routeWebSocket("**/socket.io/**", socket => socket.close());
  return { confirm: () => { verified = true; }, sent: () => resent, refreshes: () => tokenRefreshes };
}
async function login(page: Page, en = false) {
  await page.goto("/login");
  await page.getByLabel(en ? "Email address" : "Adresse email", { exact: true }).fill("nadia.benali@example.test");
  await page.getByLabel(en ? "Password" : "Mot de passe", { exact: true }).fill("Fixture-password-2026!");
  await page.getByRole("button", { name: en ? "Sign in" : "Se connecter", exact: true }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByText("nadia.benali@example.test", { exact: true })).toBeVisible();
}
for (const language of ["fr", "en"]) {
  test(`verification journey and visual layout ${language}`, async ({ page }) => {
    const en = language === "en";
    const scenario = await fixture(page, language);
    await login(page, en);
    const initial = await page.locator("main").evaluate(node => ({ width: node.scrollWidth, viewport: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth, background: getComputedStyle(node).backgroundColor }));
    expect(initial.overflow).toBe(false);
    expect(initial.background).toBe("rgb(16, 7, 31)");
    await expect(page.locator("input")).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath(`verify-${language}.png`), fullPage: true });
    const check = page.getByRole("button", { name: en ? "I've confirmed my email" : "J'ai confirmé mon adresse", exact: true });
    await check.click();
    await expect(page.getByText(en ? "Your email isn't confirmed yet. Open the link we sent, then try again." : "Votre adresse n'est pas encore confirmée. Ouvrez le lien reçu, puis réessayez.")).toBeVisible();
    await expect(page).toHaveURL(/\/verify-email$/);
    await page.getByRole("button", { name: en ? "Resend email" : "Renvoyer l'e-mail", exact: true }).click();
    await expect(page.getByText(en ? "Email sent. Remember to check your spam folder." : "E-mail envoyé. Pensez à vérifier vos indésirables.")).toBeVisible();
    await expect(page.getByRole("button", { name: /60/ })).toBeDisabled();
    expect(scenario.sent()).toBe(1);
    await page.screenshot({ path: test.info().outputPath(`resent-${language}.png`), fullPage: true });
    scenario.confirm();
    await check.click();
    await expect(page).toHaveURL(/\/pending-approval$/);
    expect(scenario.refreshes()).toBeGreaterThan(0);
  });
}
test("expired session, reduced motion and small landscape viewport", async ({ page }) => {
  await fixture(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/verify-email");
  await expect(page.getByRole("link", { name: "Se reconnecter", exact: true })).toBeVisible();
  expect(await page.locator("main").evaluate(node => node.getAnimations({ subtree: true }).filter(animation => animation.playState === "running").length)).toBe(0);
  await page.screenshot({ path: test.info().outputPath("expired.png"), fullPage: true });
  await page.setViewportSize({ width: 667, height: 375 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.getByRole("link", { name: "Retour à la connexion", exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("link", { name: "Retour à la connexion", exact: true })).toBeInViewport();
  await page.getByRole("link", { name: "Se reconnecter", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});
test("new registration reaches the redesigned verification screen", async ({ page }) => {
  const scenario = await fixture(page);
  await page.goto("/register");
  await page.getByLabel("Prénom", { exact: true }).fill("Nadia");
  await page.getByLabel("Nom", { exact: true }).fill("Benali");
  await page.getByRole("button", { name: "Suivant", exact: true }).click();
  await page.getByLabel("Lycée", { exact: true }).selectOption("OTHER");
  await page.getByLabel("Nom de votre lycée", { exact: true }).fill("Lycée de test");
  await page.getByRole("button", { name: "Suivant", exact: true }).click();
  await page.getByLabel("Adresse email", { exact: true }).fill("nadia.benali@example.test");
  await page.getByLabel("Numéro de téléphone", { exact: true }).fill("20123456");
  await page.getByLabel("Mot de passe", { exact: true }).fill("Fixture-password-2026!");
  await page.getByLabel("Confirmer le mot de passe", { exact: true }).fill("Fixture-password-2026!");
  await page.getByRole("button", { name: "Créer mon compte", exact: true }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByText("nadia.benali@example.test", { exact: true })).toBeVisible();
  expect(scenario.sent()).toBe(1);
  const stored = await page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(" "));
  expect(stored).not.toContain("Fixture-password-2026!");
});
test("refresh with a surviving app session can reconnect without a redirect loop", async ({ page }) => {
  await fixture(page);
  await login(page);
  await page.reload();
  await page.getByRole("link", { name: "Se reconnecter", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Se connecter", exact: true })).toBeVisible();
  await login(page);
});
