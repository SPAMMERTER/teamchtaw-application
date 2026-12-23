import { test, expect } from "@playwright/test";
for (const lang of ["fr", "en"]) test(`installation guide ${lang}`, async ({ page }, info) => {
  // Worker registration is deliberately blocked in this isolated rendering test.
  await page.addInitScript(() => { delete Object.getPrototypeOf(navigator).serviceWorker; });
  await page.route("https://api.example.invalid/**", route => route.fulfill({ json: {} }));
  await page.goto(`/install?lang=${lang}`);
  await expect(page.getByRole("link", { name: lang === "fr" ? "Retour au site vitrine" : "Back to the website", exact: true })).toHaveAttribute("href", `https://teamchtaw.com/?lang=${lang}`);
  await expect(page.getByRole("link", { name: "Team Chtaw", exact: true })).toHaveAttribute("href", `https://teamchtaw.com/?lang=${lang}`);
  const ios = info.project.name === "iphone";
  await expect(page.getByRole("tab", { name: ios ? "iPhone / iPad" : info.project.name === "android" ? "Android" : lang === "fr" ? "Ordinateur" : "Desktop" })).toHaveAttribute("aria-selected", "true");
  for (const device of [lang === "fr" ? "Ordinateur" : "Desktop", "Android", "iPhone / iPad"]) {
    await page.getByRole("tab", { name: device, exact: true }).click();
    await expect(page.getByRole("tabpanel")).toHaveCount(1);
    const install = page.getByRole("button", { name: lang === "fr" ? "Installer Team Chtaw" : "Install Team Chtaw", exact: true });
    if (ios || device === "iPhone / iPad") await expect(install).toHaveCount(0);
    else await expect(install).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.getByRole("tabpanel").scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`${device.replaceAll("/", "-")}.png`), fullPage: true });
  }
});

for (const lang of ["fr", "en"]) test(`installation detected ${lang}`, async ({ page }) => {
  await page.addInitScript(() => {
    delete Object.getPrototypeOf(navigator).serviceWorker;
    Object.defineProperty(navigator, "getInstalledRelatedApps", { configurable: true, value: async () => [{ platform: "webapp", id: location.origin + "/" }] });
  });
  await page.goto(`/install?lang=${lang}`);
  await expect(page.getByText(lang === "fr" ? "Application déjà installée" : "App already installed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: lang === "fr" ? "Installer Team Chtaw" : "Install Team Chtaw", exact: true })).toHaveCount(0);
});
