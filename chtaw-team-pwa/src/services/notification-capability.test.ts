import { afterEach, expect, it, vi } from "vitest";
import { clearDeviceBinding } from "./notifications.service";

afterEach(() => vi.unstubAllGlobals());

it.each([undefined, {}])("clears local push ownership when notification enumeration is unavailable: %j", async registration => {
  const postMessage = vi.fn();
  vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage }, getRegistration: async () => registration } });
  await expect(clearDeviceBinding()).resolves.toBeUndefined();
  expect(postMessage).toHaveBeenCalledWith({ type: "UNBIND_PUSH" });
});

it("still closes displayed notifications in supported browsers", async () => {
  const close = vi.fn();
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ getNotifications: async () => [{ close }] }) } });
  await clearDeviceBinding();
  expect(close).toHaveBeenCalledOnce();
});
