import { afterEach, expect, it, vi } from "vitest";
import { api } from "./api-client";
import { acquirePrivateImage, clearPrivateImages } from "./private-image-cache";
afterEach(() => { clearPrivateImages(); vi.restoreAllMocks(); });
it("coalesces requests while mounted and revokes a blob after the final consumer leaves", async () => {
  URL.createObjectURL = vi.fn(() => "blob:private-image"); URL.revokeObjectURL = vi.fn();
  const blob = vi.spyOn(api, "blob").mockResolvedValue(new Blob(["private"]));
  const first = acquirePrivateImage("/api/v1/uploads/image/thumbnail", "owner"), second = acquirePrivateImage("/api/v1/uploads/image/thumbnail", "owner");
  expect(await first.promise).toBe(await second.promise); expect(blob).toHaveBeenCalledTimes(1);
  first.release(); await Promise.resolve(); expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  second.release(); await Promise.resolve(); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:private-image");
});
it("isolates owners and aborts a former session before a late image can become visible", async () => {
  let complete!: (blob: Blob) => void;
  const requests = vi.spyOn(api, "blob").mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  const old = acquirePrivateImage("/api/v1/uploads/image", "owner");
  const rejection = expect(old.promise).rejects.toThrow("Aborted");
  const signal = requests.mock.calls[0]![2]!;
  api.clear(); expect(signal.aborted).toBe(true);
  complete(new Blob(["secret"])); await rejection;
  requests.mockResolvedValue(new Blob(["different session"]));
  URL.createObjectURL = vi.fn(() => "blob:new"); URL.revokeObjectURL = vi.fn();
  const next = acquirePrivateImage("/api/v1/uploads/image", "other-owner");
  expect(await next.promise).toBe("blob:new"); expect(requests).toHaveBeenCalledTimes(2); next.release();
});
