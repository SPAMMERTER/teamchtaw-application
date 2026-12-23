import { test, expect } from "@playwright/test";

for (const route of ["login", "register"]) for (const language of ["fr", "en"]) for (const theme of ["light", "dark"]) {
  test(`${route} ${language} ${theme}: anonymous logo and registration steps`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(({ theme, language }) => {
      localStorage.setItem("chtaw-theme", theme);
      localStorage.setItem("chtaw-language", language);
      delete Object.getPrototypeOf(navigator).serviceWorker;
    }, { theme, language });
    await page.routeWebSocket("**/socket.io/**", socket => socket.close());
    await page.route("**/socket.io/**", request => request.fulfill({ status: 204 }));
    await page.route("**/api/v1/**", request => {
      const headers = { "Access-Control-Allow-Origin": new URL(test.info().project.use.baseURL!).origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Session-Transport", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
      if (request.request().method() === "OPTIONS") return request.fulfill({ status: 204, headers });
      if (request.request().url().endsWith("/establishments")) return request.fulfill({ headers, json: [{ id: "logo-preview-school", name: "Local preview school" }] });
      return request.fulfill({ status: 401, headers, json: { message: "Anonymous local fixture" } });
    });
    await page.goto(`/${route}`);
    const logo = page.locator('.auth-layout [role="img"][aria-label="Team Chtaw"]:visible');
    await expect(logo).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const purple = logo.locator('img[src$="chtaw-team-purple-clean.png"]');
    const white = logo.locator('img[src$="chtaw-team-white.png"]');
    const check = async () => {
      for (const image of [purple, white]) {
        await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
        await expect(image).toHaveCSS("object-fit", "contain");
      }
      await expect(purple).toHaveCSS("opacity", theme === "light" ? "1" : "0");
      await expect(white).toHaveCSS("opacity", theme === "dark" ? "1" : "0");
      await expect(logo).toHaveCSS("background-image", "none");
      await expect(logo).toHaveCSS("box-shadow", "none");
      await expect(logo).toHaveCSS("border-radius", "0px");
      const box = await logo.boundingBox();
      const width = info.project.name === "desktop" ? 205 : 145;
      expect(box!.width).toBe(width);
      expect(box!.height).toBeCloseTo(width / 2, 1);
      await expect(page.locator("[data-auth-background]")).toHaveCount(1);
      await expect(page.locator("[data-auth-background] img")).toHaveAttribute("src", "/images/auth-motion-poster.webp");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    };
    await check();
    await page.screenshot({ path: info.outputPath(`${route}-step-1.png`), fullPage: true });
    if (route === "register") {
      await page.locator('input[name="firstName"]').fill("Nadia");
      await page.locator('input[name="lastName"]').fill("Preview");
      const next = page.getByRole("button", { name: language === "fr" ? "Suivant" : "Next", exact: true });
      await next.click();
      await expect(page.locator('[data-registration-step="2"]')).toBeVisible();
      await check();
      await page.screenshot({ path: info.outputPath("register-step-2.png"), fullPage: true });
      await page.locator('select').selectOption("logo-preview-school");
      await next.click();
      await expect(page.locator('[data-registration-step="3"]')).toBeVisible();
      await check();
      await page.screenshot({ path: info.outputPath("register-step-3.png"), fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}

test("anonymous system theme responds dynamically without a reload", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("chtaw-theme", "system");
    delete Object.getPrototypeOf(navigator).serviceWorker;
  });
  await page.route("**/api/v1/**", route => route.fulfill({ status: 401, json: {} }));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/login");
  const logo = page.locator('.auth-layout [role="img"][aria-label="Team Chtaw"]:visible');
  await expect(logo.locator('img[src$="chtaw-team-purple-clean.png"]')).toHaveCSS("opacity", "1");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(logo.locator('img[src$="chtaw-team-white.png"]')).toHaveCSS("opacity", "1");
});
