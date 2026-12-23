import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Query, Res, StreamableFile } from "@nestjs/common";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { Prisma } from "@prisma/client";
import type { Response } from "express";
import { Throttle } from "@nestjs/throttler";
import { PrismaService } from "../prisma/prisma.module";
import { AccessService, Actor } from "../common/access";
import { CurrentUser } from "../auth/security";
import { ThumbnailsModule, ThumbnailsService } from "./thumbnails.module";

export class MediaPageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(48) limit = 24;
  @IsOptional() @IsString() @MaxLength(300) cursor?: string;
}
const mediaSelect = {
  id: true, createdAt: true, author: { select: { id: true, firstName: true, lastName: true } },
  media: { select: { id: true, width: true, height: true, size: true } },
} satisfies Prisma.MessageSelect;
type Row = Prisma.MessageGetPayload<{ select: typeof mediaSelect }>;
function present(row: Row) {
  return { id: row.id, createdAt: row.createdAt, sender: row.author,
    mediaId: row.media!.id, width: row.media!.width, height: row.media!.height,
    thumbnailUrl: `/api/v1/uploads/${row.media!.id}/thumbnail`, originalUrl: `/api/v1/uploads/${row.media!.id}` };
}
function decode(cursor: string, groupId: string) {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!Array.isArray(value) || value.length !== 3 || value[0] !== groupId ||
      typeof value[1] !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value[1]) ||
      !Number.isFinite(Date.parse(value[1])) || typeof value[2] !== "string" || !/^[a-f0-9-]{36}$/i.test(value[2])) throw Error();
    return { createdAt: new Date(value[1]), id: value[2] };
  } catch { throw new BadRequestException("Curseur média invalide."); }
}
@Injectable()
export class MediaGalleryService {
  constructor(private db: PrismaService, private access: AccessService, private thumbnails: ThumbnailsService) {}
  private where(groupId: string): Prisma.MessageWhereInput {
    return { groupId, kind: "photo", media: { is: { groupId } } };
  }
  summary(actor: Actor, groupId: string) {
    return this.db.$transaction(async tx => {
      await this.access.group(tx, actor, groupId);
      const where = this.where(groupId);
      const total = await tx.message.count({ where });
      const rows = await tx.message.findMany({ where, select: mediaSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3 });
      return { total, items: rows.map(present) };
    });
  }
  page(actor: Actor, groupId: string, query: MediaPageDto) {
    return this.db.$transaction(async tx => {
      await this.access.group(tx, actor, groupId);
      const boundary = query.cursor ? decode(query.cursor, groupId) : null;
      const limit = query.limit ?? 24;
      if (!Number.isInteger(limit) || limit < 1 || limit > 48) throw new BadRequestException("Limite média invalide.");
      // Tuple comparison becomes an index range, including deep pages with timestamp ties.
      const ids = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT m.id FROM "Message" m JOIN "Media" media ON media.id=m."mediaId" AND media."groupId"=m."groupId"
        WHERE m."groupId"=${groupId}::uuid AND m.kind='photo' AND m."moderatedAt" IS NULL
        ${boundary ? Prisma.sql`AND (m."createdAt",m.id)<(${boundary.createdAt},${boundary.id}::uuid)` : Prisma.empty}
        ORDER BY m."createdAt" DESC,m.id DESC LIMIT ${limit + 1}`);
      const rows = ids.length ? await tx.message.findMany({ where: { id: { in: ids.map(row => row.id) } },
        select: mediaSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }) : [];
      const items = rows.slice(0, limit), last = items.at(-1), hasMore = rows.length > limit;
      return { items: items.map(present), hasMore, nextCursor: hasMore && last
        ? Buffer.from(JSON.stringify([groupId, last.createdAt.toISOString(), last.id])).toString("base64url") : null };
    });
  }
  private async accessible(actor: Actor, id: string) {
    return this.db.$transaction(async tx => {
      const media = await tx.media.findUnique({ where: { id }, include: { message: { select: { groupId: true, kind: true } }, groupImage: { select: { id: true } } } });
      if (!media) throw new NotFoundException("Image indisponible.");
      await this.access.group(tx, actor, media.groupId);
      if (!(media.message?.kind === "photo" && media.message.groupId === media.groupId) && !media.groupImage)
        throw new NotFoundException("Image indisponible.");
      return media;
    });
  }
  async thumbnail(actor: Actor, id: string) {
    const media = await this.accessible(actor, id);
    const bytes = await this.thumbnails.get(media.storageKey);
    // Generation may wait in a queue: recheck revocation/deletion before returning bytes.
    await this.accessible(actor, id);
    return bytes;
  }
}
@Controller()
export class MediaGalleryController {
  constructor(private gallery: MediaGalleryService) {}
  @Get("groups/:groupId/media/summary") summary(@CurrentUser() actor: Actor, @Param("groupId", ParseUUIDPipe) id: string, @Res({ passthrough: true }) response: Response) {
    response.set("Cache-Control", "private, no-store"); return this.gallery.summary(actor, id);
  }
  @Get("groups/:groupId/media") page(@CurrentUser() actor: Actor, @Param("groupId", ParseUUIDPipe) id: string, @Query() query: MediaPageDto, @Res({ passthrough: true }) response: Response) {
    response.set("Cache-Control", "private, no-store"); return this.gallery.page(actor, id, query);
  }
  @Throttle({ default: { limit: 600, ttl: 60000 } })
  @Get("uploads/:id/thumbnail") async thumbnail(@CurrentUser() actor: Actor, @Param("id", ParseUUIDPipe) id: string, @Res({ passthrough: true }) response: Response) {
    const bytes = await this.gallery.thumbnail(actor, id);
    response.set({ "Content-Type": "image/webp", "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    return new StreamableFile(bytes);
  }
}
@Module({ imports: [ThumbnailsModule], controllers: [MediaGalleryController], providers: [MediaGalleryService], exports: [MediaGalleryService] })
export class MediaGalleryModule {}
