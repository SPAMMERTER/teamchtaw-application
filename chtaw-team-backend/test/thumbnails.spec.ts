import "reflect-metadata";
import sharp from "sharp";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { MediaCleanupService, thumbnailKey, ThumbnailsService } from "../src/uploads/thumbnails.module";
describe("Private persistent thumbnails", () => {
  it("generates once, coalesces simultaneous requests and retains original bytes", async () => {
    const key = randomUUID() + ".webp";
    const original = await sharp({ create: { width: 1500, height: 800, channels: 3, background: "#7139ca" } }).webp().toBuffer();
    const files = new Map<string, Buffer>([[key, original]]);
    const storage = { open: jest.fn(async (name: string) => { const bytes = files.get(name); if (!bytes) throw Error("missing"); return Readable.from([bytes]); }),
      put: jest.fn(async (name: string, bytes: Buffer) => { files.set(name, bytes); }), remove: jest.fn() };
    const service = new ThumbnailsService(storage);
    const output = await Promise.all(Array.from({ length: 20 }, () => service.get(key)));
    expect(storage.put).toHaveBeenCalledTimes(1);
    expect(new Set(output.map(bytes => bytes.toString("base64"))).size).toBe(1);
    const metadata = await sharp(output[0]).metadata(); expect(metadata.width).toBe(384); expect(metadata.height).toBe(205);
    expect(metadata.format).toBe("webp"); expect(files.get(key)).toBe(original);
    await new ThumbnailsService(storage).get(key); expect(storage.put).toHaveBeenCalledTimes(1);
  });
  it.each(["../secrets.webp", "/tmp/x.webp", "wrong", randomUUID() + ".thumb.webp"])("rejects invalid original key %s", key => {
    expect(() => thumbnailKey(key)).toThrow();
  });
  it("reports quota failure without replacing or returning the original", async () => {
    const key = randomUUID() + ".webp";
    const original = await sharp({ create: { width: 400, height: 300, channels: 3, background: "white" } }).webp().toBuffer();
    const service = new ThumbnailsService({ open: async name => { if (name !== key) throw Error("missing"); return Readable.from([original]); },
      put: async () => { throw Error("quota"); }, remove: jest.fn() });
    await expect(service.get(key)).rejects.toThrow("Miniature temporairement indisponible");
  });
  it.each([true, false])("cleans only an unreferenced media after pending generation, avatar=%s", async avatar => {
    const record = { id: "media", groupId: "group", storageKey: "key.webp", message: null, groupImage: avatar ? { id: "group" } : null };
    const tx = { media: { findUnique: jest.fn().mockResolvedValue(record), delete: jest.fn() } };
    const db = { media: { findUnique: jest.fn().mockResolvedValue(record) }, $transaction: async (action: (tx: unknown) => unknown) => action(tx) };
    const thumbnails = { settled: jest.fn() }, storage = { remove: jest.fn() };
    const service = new MediaCleanupService(db as never, { lockGroup: jest.fn() } as never, thumbnails as never, storage as never);
    await service.removeUnreferenced("media", "group");
    expect(thumbnails.settled).toHaveBeenCalledWith("key.webp");
    expect(tx.media.delete).toHaveBeenCalledTimes(avatar ? 0 : 1); expect(storage.remove).toHaveBeenCalledTimes(avatar ? 0 : 1);
  });
  it("preserves media still referenced by another message", async () => {
    const record = { id: "media", groupId: "group", storageKey: "key.webp", message: { id: "retained" }, groupImage: null };
    const tx = { media: { findUnique: jest.fn().mockResolvedValue(record), delete: jest.fn() } };
    const db = { media: { findUnique: jest.fn().mockResolvedValue(record) }, $transaction: async (action: (tx: unknown) => unknown) => action(tx) };
    const storage = { remove: jest.fn() };
    const service = new MediaCleanupService(db as never, { lockGroup: jest.fn() } as never, { settled: jest.fn() } as never, storage as never);
    await service.removeUnreferenced("media", "group");
    expect(tx.media.delete).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });
});
