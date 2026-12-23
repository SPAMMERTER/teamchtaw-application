import { Prisma } from "@prisma/client";

// Call only inside the session writer's transaction, after acquiring its Poll lock.
// The organizer is Poll.authorId (including the existing principal-admin policy).
export async function synchronizeSessionCalendar(tx: Prisma.TransactionClient, sessionId: string) {
  const session = await tx.poll.findUnique({
    where: { id: sessionId },
    include: { votes: { include: { user: { select: { role: true } }, options: { include: { option: true } } } } },
  });
  if (!session || session.type !== "SESSION" || session.archivedAt) {
    await tx.sessionCalendarEntry.deleteMany({ where: { sessionId } });
    return;
  }
  const status = session.status === "CANCELLED" ? "CANCELLED" : session.status === "CLOSED" ? "COMPLETED" : "UPCOMING";
  const entries: { userId: string; selectedSlotId: string | null }[] = [{ userId: session.authorId, selectedSlotId: null }];
  for (const vote of session.votes) {
    if (vote.user.role !== "USER" || vote.userId === session.authorId) continue;
    // Legacy multi-choice votes stay untouched. Pick a stable slot for the single calendar entry.
    const selected = [...vote.options].sort((a, b) => a.option.position - b.option.position || a.optionId.localeCompare(b.optionId))[0];
    if (selected) entries.push({ userId: vote.userId, selectedSlotId: selected.optionId });
  }
  await tx.sessionCalendarEntry.deleteMany({ where: { sessionId, userId: { notIn: entries.map(entry => entry.userId) } } });
  for (const entry of entries) await tx.sessionCalendarEntry.upsert({
    where: { userId_sessionId: { userId: entry.userId, sessionId } },
    create: { ...entry, sessionId, status },
    update: { selectedSlotId: entry.selectedSlotId, status },
  });
}
