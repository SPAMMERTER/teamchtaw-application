import { Prisma } from "@prisma/client";
import type { Actor } from "../common/access";

// Derive priority for this recipient before pagination; nothing is persisted.
// The joins use the actual poll type and a valid ballot, never notification text.
export function notificationFeed(actor: Actor, now = new Date()) {
  return Prisma.sql`
    SELECT n.id, n."createdAt", n."readAt", dates."pinUntil",
      COALESCE(p.type = 'SESSION' AND dates."pinUntil" > ${now}
        AND NOT EXISTS (
          SELECT 1 FROM "PollVote" v JOIN "PollVoteOption" choice ON choice."voteId" = v.id
          JOIN "PollOption" option ON option.id = choice."optionId" AND option."pollId" = p.id
          WHERE v."pollId" = p.id AND v."userId" = ${actor.id}::uuid
        ), false) AS pinned
    FROM "Notification" n
    LEFT JOIN "Poll" p ON n.type = 'POLL' AND p.id = n."entityId"
      AND (p."groupId" = n."groupId" OR (p.type = 'SESSION' AND EXISTS (
        SELECT 1 FROM "PollGroup" audience WHERE audience."pollId" = p.id AND audience."groupId" = n."groupId"
      )))
    LEFT JOIN LATERAL (
      SELECT MAX(CASE WHEN option."endsAt" > option."startsAt" THEN option."endsAt"
        ELSE option."startsAt" + INTERVAL '90 minutes' END) AS "pinUntil"
      FROM "PollOption" option WHERE option."pollId" = p.id AND option."startsAt" IS NOT NULL
    ) dates ON true
    WHERE n."userId" = ${actor.id}::uuid
      AND (${actor.role === "ADMIN"} OR EXISTS (
        SELECT 1 FROM "GroupMember" member WHERE member."groupId" = n."groupId" AND member."userId" = ${actor.id}::uuid
      ))
      AND (${actor.role === "USER"} OR n.type IN ('MESSAGE', 'MENTION', 'POLL', 'ABSENCE_ALERT'))
      AND (n.type <> 'POLL' OR (p.id IS NOT NULL AND p."archivedAt" IS NULL AND (p.type <> 'SESSION' OR p.status <> 'CANCELLED')))
  `;
}

export async function notificationUnread(tx: Prisma.TransactionClient, actor: Actor) {
  const [row] = await tx.$queryRaw<{ count: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count FROM (${notificationFeed(actor)}) feed WHERE "readAt" IS NULL
  `);
  return row?.count ?? 0;
}

export async function dismissSessionNotifications(tx: Prisma.TransactionClient, sessionId: string) {
  const recipients = await tx.notification.findMany({ where: { entityId: sessionId }, distinct: ["userId"], select: { userId: true } });
  await tx.notification.deleteMany({ where: { entityId: sessionId } });
  // The existing INSERT/UPDATE trigger does not cover DELETE.
  for (const recipient of recipients) await tx.$queryRaw`SELECT pg_notify('chtaw_notifications', ${recipient.userId})::text AS notified`;
}
