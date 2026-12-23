import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.module";
import { AccessService, Actor, administrationOwner } from "../common/access";
import { DomainEvents } from "../common/events";
import { groupInclude, presentGroup } from "../common/presenters";
import { Storage, MediaStorage } from "../uploads/storage.module";
import { reconcileAbsences } from "../polls/attendance.reconcile";
import { FirebaseAccountDeletionService } from "./firebase-account-deletion.service";

@Injectable()
export class UserBansService {
  private logger = new Logger(UserBansService.name);
  constructor(
    private db: PrismaService,
    private access: AccessService,
    private events: DomainEvents,
    @Storage() private storage: MediaStorage,
    private firebaseDeletion: FirebaseAccountDeletionService,
  ) {}

  async remove(actor: Actor, userId: string) {
    const result = await this.db.$transaction(async (tx) => {
      await this.access.actor(tx, actor, true, true);
      // Use the same group-before-user lock order as membership and approval writers.
      await tx.$queryRaw`SELECT id FROM "Group" WHERE id IN (
        SELECT "groupId" FROM "GroupMember" WHERE "userId" = ${userId}::uuid
        UNION SELECT "groupId" FROM "Media" WHERE "uploaderId" = ${userId}::uuid
        UNION SELECT "groupId" FROM "Poll" WHERE "authorId" = ${userId}::uuid
      ) ORDER BY id FOR UPDATE`;
      // Lock the removed account and students affected by its authored sessions in stable order.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id IN (
        SELECT ${userId}::uuid
        UNION SELECT s."userId" FROM "SessionParticipant" s JOIN "Poll" p ON p.id=s."pollId" WHERE p."authorId"=${userId}::uuid
        UNION SELECT v."userId" FROM "PollVote" v JOIN "Poll" p ON p.id=v."pollId" WHERE p."authorId"=${userId}::uuid
      ) ORDER BY id FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException("Compte introuvable.");
      if (user.id === actor.id || (user.role === "ADMIN" && !user.isInvitedAdmin))
        throw new ForbiddenException("Un compte administrateur ne peut pas être supprimé.");
      if (user.status !== "APPROVED" && user.role !== "COLLABORATOR" && !user.isInvitedAdmin)
        throw new ConflictException("Seul un membre approuvé peut être banni.");
      // Commit the identity cleanup intent with the business deletion/revocation.
      // Never resolve an identity by email; only the account's established UID is eligible.
      if (user.firebaseUid) await tx.firebaseAccountDeletion.upsert({
        where: { firebaseUid: user.firebaseUid }, create: { firebaseUid: user.firebaseUid }, update: {},
      });
      // Transfer any legacy agent-authored shared records to the principal. Current
      // writers already attribute shared content to the principal.
      if (user.isInvitedAdmin) {
        const ownerId = user.principalAdminId && user.principalAdminId !== userId
          ? user.principalAdminId : administrationOwner(actor);
        if (ownerId === userId) throw new ForbiddenException("Administrateur principal protégé.");
        const sessions = await tx.refreshSession.findMany({ where: { userId }, select: { id: true } });
        await tx.message.updateMany({ where: { authorId: userId }, data: { authorId: ownerId } });
        await tx.media.updateMany({ where: { uploaderId: userId }, data: { uploaderId: ownerId } });
        await tx.poll.updateMany({ where: { authorId: userId }, data: { authorId: ownerId } });
        await tx.attendanceEdit.updateMany({ where: { actorId: userId }, data: { actorId: ownerId } });
        await tx.sessionAttendanceEdit.updateMany({ where: { actorId: userId }, data: { actorId: ownerId } });
        await tx.admissionDecision.updateMany({ where: { actorId: userId }, data: { actorId: ownerId } });
        await tx.organizerAbsenceAlert.deleteMany({ where: { OR: [{ userId }, { organizerId: userId }] } });
        await tx.organizerAbsenceState.deleteMany({ where: { OR: [{ userId }, { organizerId: userId }] } });
        await tx.sessionAttendanceEdit.deleteMany({ where: { userId } });
        await tx.sessionMark.deleteMany({ where: { userId } });
        await tx.sessionParticipant.deleteMany({ where: { userId } });
        await tx.attendanceEdit.deleteMany({ where: { selection: { vote: { userId } } } });
        await tx.pollVote.deleteMany({ where: { userId } });
        await tx.admissionDecision.deleteMany({ where: { userId } });
        await tx.$executeRaw`UPDATE "NotificationEvent" SET "recipientIds" = array_remove("recipientIds", ${userId}::uuid)
          WHERE ${userId}::uuid = ANY("recipientIds")`;
        if (user.profilePhotoId) await tx.profilePhotoCleanup.upsert({ where: { storageKey: `${user.profilePhotoId}.webp` }, create: { storageKey: `${user.profilePhotoId}.webp` }, update: {} });
        const memberships = await tx.groupMember.findMany({ where: { userId }, select: { groupId: true } });
        if (user.principalAdminId === userId) await tx.user.update({ where: { id: userId }, data: { principalAdminId: null } });
        await tx.user.delete({ where: { id: userId } });
        const groups = await tx.group.findMany({ where: { id: { in: memberships.map((membership) => membership.groupId) } }, include: groupInclude });
        return { sessions, media: [], groups: groups.map(presentGroup), firebaseUid: user.firebaseUid };
      }
      const affectedStudents = await tx.user.findMany({
        where: { id: { not: userId }, role: "USER", OR: [
          { sessionParticipants: { some: { poll: { authorId: userId } } } },
          { votes: { some: { poll: { authorId: userId } } } },
        ] },
        select: { id: true },
      });

      // A media item can be attached to another member's message. Keep that
      // member's post and attachment by assigning the upload to its author.
      const sharedMedia = await tx.media.findMany({ where: { uploaderId: userId, message: { authorId: { not: userId } } },
        select: { id: true, message: { select: { authorId: true } } } });
      for (const item of sharedMedia) if (item.message)
        await tx.media.update({ where: { id: item.id }, data: { uploaderId: item.message.authorId } });

      const memberships = await tx.groupMember.findMany({ where: { userId }, select: { groupId: true } });
      const sessions = await tx.refreshSession.findMany({ where: { userId }, select: { id: true } });
      const media = await tx.media.findMany({ where: { uploaderId: userId }, select: { storageKey: true } });
      const ownPoll = { authorId: userId };
      const ownParticipation = { OR: [{ userId }, { poll: ownPoll }] };
      const messages = await tx.message.findMany({
        where: { OR: [{ authorId: userId }, { media: { uploaderId: userId } }, { poll: ownPoll }] },
        select: { id: true },
      });
      const polls = await tx.poll.findMany({ where: ownPoll, select: { id: true } });
      await tx.organizerAbsenceAlert.deleteMany({ where: { OR: [{ userId }, { organizerId: userId }] } });
      await tx.organizerAbsenceState.deleteMany({ where: { OR: [{ userId }, { organizerId: userId }] } });
      // Remove dependent rows in FK order. The transaction rolls back every change on failure.
      await tx.sessionAttendanceEdit.deleteMany({ where: {
        OR: [{ actorId: userId }, { userId }, { participant: { poll: ownPoll } }],
      } });
      await tx.sessionMark.deleteMany({ where: { OR: [{ userId }, { participant: { poll: ownPoll } }] } });
      await tx.sessionParticipant.deleteMany({ where: ownParticipation });
      await tx.attendanceEdit.deleteMany({
        where: { OR: [{ actorId: userId }, { selection: { vote: { OR: [{ userId }, { poll: ownPoll }] } } }] },
      });
      await tx.pollVote.deleteMany({ where: { OR: [{ userId }, { poll: ownPoll }] } });
      await tx.notification.deleteMany({ where: {
        OR: [{ userId }, { entityId: { in: [...messages, ...polls].map((item) => item.id) } }],
      } });
      await tx.message.deleteMany({ where: { id: { in: messages.map((message) => message.id) } } });
      await tx.poll.deleteMany({ where: ownPoll });
      await tx.media.deleteMany({ where: { uploaderId: userId } });
      await tx.admissionDecision.deleteMany({ where: { OR: [{ userId }, { actorId: userId }] } });
      await tx.$executeRaw`UPDATE "NotificationEvent" SET "recipientIds" = array_remove("recipientIds", ${userId}::uuid)
        WHERE ${userId}::uuid = ANY("recipientIds")`;
      // Cascades also remove every group membership, session and personal notification.
      if (user.profilePhotoId) await tx.profilePhotoCleanup.upsert({ where: { storageKey: `${user.profilePhotoId}.webp` }, create: { storageKey: `${user.profilePhotoId}.webp` }, update: {} });
      await tx.user.delete({ where: { id: userId } });
      await reconcileAbsences(tx, affectedStudents.map((student) => student.id), "Séances supprimées");
      const groups = await tx.group.findMany({
        where: { id: { in: memberships.map((membership) => membership.groupId) } }, include: groupInclude,
      });
      return { sessions, media, groups: groups.map(presentGroup), firebaseUid: user.firebaseUid };
    }, { timeout: 15000 });

    // A queued retry survives a Firebase failure, but the API must not report
    // success while that identity can still block a new invitation.
    const identityDeleted = result.firebaseUid ? await this.firebaseDeletion.process(result.firebaseUid) : true;
    for (const session of result.sessions)
      await this.events.publish({ name: "session:revoked", sessionId: session.id, payload: {} });
    for (const group of result.groups)
      await this.events.publish({ name: "group:updated", groupId: group.id, payload: group });
    await this.events.publish({ name: "user:deleted", userId, payload: { userId } });
    await Promise.all(result.media.map(({ storageKey }) => this.storage.remove(storageKey)
      .catch(() => this.logger.warn("Failed to clean deleted account media"))));
    if (!identityDeleted) throw new ServiceUnavailableException("Données supprimées, mais suppression Firebase en attente. Réessayez après le traitement automatique ; la réinvitation reste bloquée.");
  }
}
