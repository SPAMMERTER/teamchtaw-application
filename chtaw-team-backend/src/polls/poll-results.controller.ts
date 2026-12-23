import { Controller, ForbiddenException, Get, Header, Injectable, NotFoundException, Param, ParseUUIDPipe, Query } from "@nestjs/common";
import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { Prisma } from "@prisma/client";
import { AccessService, Actor } from "../common/access";
import { CurrentUser, Organizer } from "../auth/security";
import { PageDto } from "../common/query.dto";
import { PrismaService } from "../prisma/prisma.module";
export class PollResultsQuery extends PageDto {
  @IsOptional() @IsUUID() optionId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}
@Injectable()
export class PollResultsService {
  constructor(private db: PrismaService, private access: AccessService) {}
  read(actor: Actor, id: string, query: PollResultsQuery) {
    return this.db.$transaction(async tx => {
      await this.access.poll(tx, actor, id);
      const poll = await tx.poll.findUnique({ where: { id, archivedAt: null }, select: { id: true, authorId: true, question: true, type: true, singleChoice: true, options: { orderBy: { position: "asc" }, select: { id: true, label: true, startsAt: true, endsAt: true, capacity: true } } } });
      if (!poll) throw new NotFoundException("Sondage introuvable.");
      if (actor.role !== "ADMIN" && (actor.role !== "COLLABORATOR" || poll.authorId !== actor.id)) throw new ForbiddenException("Résultats nominatifs réservés au créateur et aux administrateurs.");
      if (query.optionId) {
        if (!poll.options.some(option => option.id === query.optionId)) throw new NotFoundException("Choix introuvable.");
        const where: Prisma.PollVoteOptionWhereInput = { pollId: id, optionId: query.optionId,
          vote: { user: { ...(query.search?.trim() ? { AND: query.search.trim().split(/\s+/).map(term => ({ OR: [{ firstName: { contains: term, mode: "insensitive" as const } }, { lastName: { contains: term, mode: "insensitive" as const } }] })) } : {}) } },
        };
        const [total, items] = await Promise.all([
          tx.pollVoteOption.count({ where }),
          tx.pollVoteOption.findMany({ where: { ...where, ...(query.cursor ? { voteId: { gt: query.cursor } } : {}) }, orderBy: { voteId: "asc" }, take: query.limit + 1,
            select: { voteId: true, vote: { select: { createdAt: true, user: { select: { id: true, firstName: true, lastName: true, profilePhotoId: true } } } } },
          }),
        ]);
        return { optionId: query.optionId, total, items: items.slice(0, query.limit).map(item => ({ id: item.voteId, user: item.vote.user, createdAt: item.vote.createdAt })), nextCursor: items.length > query.limit ? items[query.limit - 1]?.voteId : null };
      }
      const [counts, participantCount] = await Promise.all([
        tx.pollVoteOption.groupBy({ by: ["optionId"], where: { pollId: id }, _count: { _all: true } }),
        tx.pollVote.count({ where: { pollId: id, options: { some: {} } } }),
      ]);
      const byOption = new Map(counts.map(row => [row.optionId, row._count._all]));
      return { id: poll.id, question: poll.question, type: poll.type, singleChoice: poll.singleChoice, participantCount,
        responseCount: counts.reduce((sum, row) => sum + row._count._all, 0), totalOptions: poll.options.length,
        options: poll.options.map(option => ({ ...option, endsAt: option.endsAt ?? (option.startsAt ? new Date(option.startsAt.getTime() + 90 * 60000) : null), voteCount: byOption.get(option.id) ?? 0 })),
      };
    });
  }
}
@Organizer()
@Controller("polls")
export class PollResultsController {
  constructor(private results: PollResultsService) {}
  @Header("Cache-Control", "private, no-store")
  @Get(":id/results") read(@CurrentUser() actor: Actor, @Param("id", ParseUUIDPipe) id: string, @Query() query: PollResultsQuery) { return this.results.read(actor, id, query); }
}
