import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService, Actor } from "../common/access";
import { PrismaService } from "../prisma/prisma.module";
import { StudentAttendanceQueryDto } from "./student-attendance.dto";

export function decodeAttendanceCursor(cursor?: string) {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { date: string; id: string };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.id) ||
        new Date(value.date).toISOString() !== value.date) throw Error();
    return { date: new Date(value.date), id: value.id };
  } catch { throw new BadRequestException("Curseur de présence invalide."); }
}

// Read-only projection of finalAttendance/mandatoryFinal. No attendance or absence
// state is written here. Candidate lookups reuse PollVote(userId,pollId),
// SessionParticipant(userId,included), and selection/mark composite indexes.
function base(userId: string, ids?: string[]) {
  return Prisma.sql`WITH concerned AS (
    SELECT "pollId" FROM "PollVote" WHERE "userId" = ${userId}::uuid
    UNION SELECT "pollId" FROM "SessionParticipant" WHERE "userId" = ${userId}::uuid
  ), base AS (
    SELECT p.id, p.question, p."groupId", p.status, p."mandatoryAttendance", p."createdAt", p."archivedAt",
      v.id AS "voteId", person."userId" AS "participantId",
      CASE WHEN p."mandatoryAttendance" AND person."userId" IS NOT NULL THEN
        CASE WHEN NOT person.included THEN 'NON_CONCERNE'
          WHEN EXISTS (SELECT 1 FROM "SessionMark" m WHERE m."pollId" = p.id AND m."userId" = ${userId}::uuid AND m.attendance = 'PRESENT') THEN 'PRESENT'
          WHEN person."absenceConfirmedAt" IS NOT NULL THEN 'ABSENT' ELSE 'EN_ATTENTE' END
        ELSE CASE WHEN ballot.present THEN 'PRESENT' WHEN ballot.count > 0 AND ballot.absent THEN 'ABSENT' ELSE 'EN_ATTENTE' END
      END AS final,
      EXISTS (SELECT 1 FROM "GroupMember" gm WHERE gm."userId" = ${userId}::uuid AND
        (gm."groupId" = p."groupId" OR EXISTS (SELECT 1 FROM "PollGroup" pg WHERE pg."pollId" = p.id AND pg."groupId" = gm."groupId"))) AS member
    FROM concerned c JOIN "Poll" p ON p.id = c."pollId"
    LEFT JOIN "PollVote" v ON v."pollId" = p.id AND v."userId" = ${userId}::uuid
    LEFT JOIN "SessionParticipant" person ON person."pollId" = p.id AND person."userId" = ${userId}::uuid
    CROSS JOIN LATERAL (SELECT count(*) AS count, bool_or(s.attendance = 'PRESENT') AS present,
      bool_and(s.attendance = 'ABSENT') AS absent FROM "PollVoteOption" s WHERE s."voteId" = v.id) ballot
    WHERE p.type = 'SESSION' AND p.status <> 'CANCELLED'
      ${ids ? Prisma.sql`AND p.id IN (${Prisma.join(ids.map(id => Prisma.sql`${id}::uuid`))})` : Prisma.empty}
  )`;
}

// Active self-history exposes all configured slots; archived history preserves
// only slots confirmed at archival. This matches the existing history reader.
const visibleSlot = Prisma.sql`(p."archivedAt" IS NULL OR o."validatedAt" IS NOT NULL OR o."startsAt" <= p."archivedAt")`;
type Row = {
  id: string; question: string; groupName: string; orderDate: Date;
  optionId: string; startsAt: Date | null; endsAt: Date | null;
  attendanceStatus: "PRESENT" | "ABSENT" | "PENDING";
};

@Injectable()
export class StudentAttendanceService {
  constructor(private db: PrismaService, private access: AccessService) {}

  list(actor: Actor, query: StudentAttendanceQueryDto) {
    const cursor = decodeAttendanceCursor(query.cursor);
    if (cursor && query.ids) throw new BadRequestException("Pagination et actualisation ciblée incompatibles.");
    return this.db.$transaction(async tx => {
      const user = await this.access.actor(tx, actor);
      if (user.role !== "USER") throw new ForbiddenException("Historique réservé à l’étudiant connecté.");
      const now = new Date();
      const rows = await tx.$queryRaw<Row[]>(Prisma.sql`${base(user.id, query.ids)}
        SELECT p.id, p.question, names."groupName", slot.id AS "optionId", slot."startsAt", slot."endsAt",
          COALESCE(slot."startsAt", p."createdAt") AS "orderDate",
          CASE WHEN p.final IN ('PRESENT','ABSENT') THEN p.final ELSE 'PENDING' END AS "attendanceStatus"
        FROM base p
        JOIN LATERAL (
          SELECT o.id, o."startsAt", o."endsAt" FROM "PollVoteOption" s
          JOIN "PollOption" o ON o.id = s."optionId" AND o."pollId" = s."pollId"
          WHERE s."voteId" = p."voteId" AND ${visibleSlot}
          ORDER BY o."startsAt" ASC NULLS LAST, o.id ASC LIMIT 1
        ) slot ON TRUE
        CROSS JOIN LATERAL (SELECT string_agg(g.name, ' · ' ORDER BY g.name, g.id) AS "groupName" FROM "Group" g
          WHERE g.id = p."groupId" OR EXISTS (SELECT 1 FROM "PollGroup" pg WHERE pg."pollId" = p.id AND pg."groupId" = g.id)) names
        WHERE p.final <> 'NON_CONCERNE' AND (p.member OR slot."startsAt" <= ${now})
          ${cursor ? Prisma.sql`AND (COALESCE(slot."startsAt", p."createdAt"), p.id) < (${cursor.date}, ${cursor.id}::uuid)` : Prisma.empty}
        ORDER BY "orderDate" DESC, p.id DESC LIMIT 11`);
      const page = rows.slice(0, 10);
      const last = page[page.length - 1];
      const stats = query.includeStats === "true" ? await this.stats(tx, user.id, now) : undefined;
      return {
        userId: user.id,
        items: page.map(({ orderDate, ...row }) => ({ ...row, sortDate: orderDate.toISOString() })),
        nextCursor: rows.length > 10 && last ? Buffer.from(JSON.stringify({ date: last.orderDate.toISOString(), id: last.id })).toString("base64url") : null,
        hasNextPage: rows.length > 10,
        ...(stats ? { stats } : {}),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  private async stats(tx: Prisma.TransactionClient, userId: string, now: Date) {
    // Preserve the four KPI's existing global population, including confirmed
    // mandatory attendance without a vote. Pagination affects only the cards.
    const [stats] = await tx.$queryRaw<{ present: number; absent: number }[]>(Prisma.sql`${base(userId)}
      SELECT count(*) FILTER (WHERE p.final = 'PRESENT')::int AS present,
        count(*) FILTER (WHERE p.final = 'ABSENT')::int AS absent
      FROM base p
      CROSS JOIN LATERAL (
        SELECT array_agg(o.id) AS ids FROM "PollOption" o WHERE o."pollId" = p.id AND
          CASE WHEN p."mandatoryAttendance" AND p."participantId" IS NOT NULL THEN
            ${visibleSlot} AND (EXISTS (SELECT 1 FROM "PollVoteOption" s WHERE s."voteId" = p."voteId" AND s."optionId" = o.id)
              OR EXISTS (SELECT 1 FROM "SessionMark" m WHERE m."pollId" = p.id AND m."userId" = ${userId}::uuid AND m."optionId" = o.id))
          ELSE EXISTS (SELECT 1 FROM "PollVoteOption" s WHERE s."voteId" = p."voteId" AND s."optionId" = o.id) END
      ) chosen
      CROSS JOIN LATERAL (
        SELECT min(o."startsAt") AS start, count(*) AS count, count(*) FILTER (WHERE o."startsAt" IS NULL) AS missing,
          count(*) FILTER (WHERE o.id = ANY(chosen.ids)) AS selections
        FROM "PollOption" o WHERE o."pollId" = p.id AND ${visibleSlot} AND (chosen.ids IS NULL OR o.id = ANY(chosen.ids))
      ) schedule
      WHERE p.final IN ('PRESENT','ABSENT')
        AND (p.member OR schedule.start <= ${now})
        AND NOT (schedule.count > 0 AND schedule.missing = 0 AND schedule.start > ${now})`);
    return stats ?? { present: 0, absent: 0 };
  }
}
