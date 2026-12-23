import { Injectable, Logger, Module, ServiceUnavailableException } from "@nestjs/common";
import sharp from "sharp";
import { MediaStorage, Storage, StorageModule } from "./storage.module";
import { PrismaService } from "../prisma/prisma.module";
import { AccessService } from "../common/access";

export function thumbnailKey(key: string) {
  if (!/^[a-f0-9-]{36}\.webp$/.test(key)) throw Error("Invalid original key");
  return key.replace(/\.webp$/, ".thumb.webp");
}

@Injectable()
export class ThumbnailsService {
  private readonly logger = new Logger(ThumbnailsService.name);
  private flights = new Map<string, Promise<Buffer>>();
  private active = 0;
  private waiting: (() => void)[] = [];
  constructor(@Storage() private storage: MediaStorage) {}

  async get(key: string, source?: Buffer): Promise<Buffer> {
    const thumb = thumbnailKey(key);
    const running = this.flights.get(key);
    if (running) return running;
    if (this.flights.size >= 64) throw new ServiceUnavailableException("Miniature temporairement indisponible.");
    const job = this.generate(key, thumb, source).finally(() => this.flights.delete(key));
    this.flights.set(key, job);
    return job;
  }
  private async read(key: string) {
    const chunks: Buffer[] = [];
    let bytes = 0;
    const stream = await this.storage.open(key);
    try {
      for await (const chunk of stream) {
        const buffer = Buffer.from(chunk as Uint8Array);
        bytes += buffer.length;
        if (bytes > 10485760) throw Error("Image too large");
        chunks.push(buffer);
      }
      return Buffer.concat(chunks);
    } finally { stream.destroy(); }
  }
  private async generate(key: string, thumb: string, source?: Buffer) {
    try { return await this.read(thumb); } catch { /* Legacy images are generated on demand. */ }
    if (this.active >= 2) await new Promise<void>(resolve => this.waiting.push(resolve));
    else this.active++;
    try {
      // A different worker may have completed the persistent thumbnail while queued.
      try { return await this.read(thumb); } catch { /* No derivative yet. */ }
      const input = source ?? await this.read(key);
      const bytes = await sharp(input, { limitInputPixels: 25000000, animated: false }).rotate()
        .resize({ width: 384, height: 384, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 72, effort: 3 }).toBuffer();
      try { await this.storage.put(thumb, bytes); }
      catch {
        // Concurrent processes may race on the unique key; never rewrite an original.
        try { return await this.read(thumb); }
        catch { throw new ServiceUnavailableException("Miniature temporairement indisponible."); }
      }
      return bytes;
    } finally {
      const next = this.waiting.shift();
      if (next) next(); else this.active--;
    }
  }
  warm(key: string) {
    // Queued jobs retain keys, not large original buffers.
    void this.get(key).catch(() => this.logger.warn("Thumbnail deferred; original retained."));
  }
  async settled(key: string) { await this.flights.get(key)?.catch(() => {}); }
}
@Injectable()
export class MediaCleanupService {
  private readonly logger = new Logger(MediaCleanupService.name);
  constructor(private db: PrismaService, private access: AccessService, private thumbnails: ThumbnailsService, @Storage() private storage: MediaStorage) {}
  retire(mediaId: string, groupId: string) {
    void this.removeUnreferenced(mediaId, groupId).catch(() => this.logger.warn("Unreferenced media cleanup deferred; inventory will retain the candidate."));
  }
  async removeUnreferenced(mediaId: string, groupId: string) {
    const media = await this.db.media.findUnique({ where: { id: mediaId } });
    if (!media || media.groupId !== groupId) return;
    await this.thumbnails.settled(media.storageKey);
    const removed = await this.db.$transaction(async tx => {
      await this.access.lockGroup(tx, groupId);
      const current = await tx.media.findUnique({ where: { id: mediaId }, include: { message: { select: { id: true } }, groupImage: { select: { id: true } } } });
      if (!current || current.message || current.groupImage) return false;
      await tx.media.delete({ where: { id: mediaId } });
      return true;
    });
    if (removed) await this.storage.remove(media.storageKey);
  }
}
@Module({ imports: [StorageModule], providers: [ThumbnailsService, MediaCleanupService], exports: [ThumbnailsService, MediaCleanupService] })
export class ThumbnailsModule {}
