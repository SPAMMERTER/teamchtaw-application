BEGIN;
CREATE TYPE "SessionCalendarStatus" AS ENUM ('UPCOMING', 'COMPLETED', 'CANCELLED');
CREATE TABLE "SessionCalendarEntry" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "selectedSlotId" UUID,
  "status" "SessionCalendarStatus" NOT NULL DEFAULT 'UPCOMING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SessionCalendarEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SessionCalendarEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SessionCalendarEntry_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Poll"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SessionCalendarEntry_selectedSlotId_sessionId_fkey" FOREIGN KEY ("selectedSlotId", "sessionId") REFERENCES "PollOption"("id", "pollId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SessionCalendarEntry_userId_sessionId_key" ON "SessionCalendarEntry"("userId", "sessionId");
CREATE INDEX "SessionCalendarEntry_sessionId_idx" ON "SessionCalendarEntry"("sessionId");

-- Keep publication/vote writers out until the snapshot has been backfilled.
LOCK TABLE "Poll", "PollVote", "PollVoteOption" IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO "SessionCalendarEntry" ("id", "userId", "sessionId", "status", "updatedAt")
SELECT gen_random_uuid(), "authorId", "id",
  (CASE "status" WHEN 'CLOSED' THEN 'COMPLETED' WHEN 'CANCELLED' THEN 'CANCELLED' ELSE 'UPCOMING' END)::"SessionCalendarStatus", CURRENT_TIMESTAMP
FROM "Poll" WHERE "type" = 'SESSION' AND "archivedAt" IS NULL
ON CONFLICT ("userId", "sessionId") DO NOTHING;

-- Legacy multi-choice selections are preserved; choose the first slot deterministically.
INSERT INTO "SessionCalendarEntry" ("id", "userId", "sessionId", "selectedSlotId", "status", "updatedAt")
SELECT DISTINCT ON (v."userId", p."id") gen_random_uuid(), v."userId", p."id", o."id",
  (CASE p."status" WHEN 'CLOSED' THEN 'COMPLETED' WHEN 'CANCELLED' THEN 'CANCELLED' ELSE 'UPCOMING' END)::"SessionCalendarStatus", CURRENT_TIMESTAMP
FROM "Poll" p JOIN "PollVote" v ON v."pollId" = p."id"
JOIN "User" u ON u."id" = v."userId" AND u."role" = 'USER'
JOIN "PollVoteOption" s ON s."voteId" = v."id" AND s."pollId" = p."id"
JOIN "PollOption" o ON o."id" = s."optionId" AND o."pollId" = p."id"
WHERE p."type" = 'SESSION' AND p."archivedAt" IS NULL
ORDER BY v."userId", p."id", o."position", o."id"
ON CONFLICT ("userId", "sessionId") DO NOTHING;
COMMIT;
