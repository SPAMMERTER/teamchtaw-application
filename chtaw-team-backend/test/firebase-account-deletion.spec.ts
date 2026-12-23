import "reflect-metadata";
import { FirebaseAccountDeletionService } from "../src/users/firebase-account-deletion.service";
import { UserBansService } from "../src/users/user-bans.service";
import type { Actor } from "../src/common/access";
import { Logger } from "@nestjs/common";
import { FirebaseDeletionPermissionError } from "../src/auth/firebase.service";

function queue() {
  const db = { firebaseAccountDeletion: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findMany: jest.fn().mockResolvedValue([{ firebaseUid: "linked-uid" }]), findUnique: jest.fn().mockResolvedValue({ completedAt: null }) }, user: { count: jest.fn().mockResolvedValue(0) } };
  const firebase = { enabled: true, deleteAccount: jest.fn().mockResolvedValue(undefined) };
  const service = new FirebaseAccountDeletionService(db as never, firebase as never);
  return { db, firebase, service };
}
it("deletes the linked identity and keeps a completed tombstone to prevent re-enrollment", async () => {
  const { db, firebase, service } = queue();
  await service.process("linked-uid");
  expect(firebase.deleteAccount).toHaveBeenCalledWith("linked-uid");
  expect(db.firebaseAccountDeletion.updateMany).toHaveBeenLastCalledWith({ where: { firebaseUid: "linked-uid", completedAt: null }, data: { completedAt: expect.any(Date) } });
});
it("retains a leased durable job after Firebase failure and can finish it on a later pass", async () => {
  const { db, firebase, service } = queue();
  firebase.deleteAccount.mockRejectedValueOnce(Error("Provider unavailable"));
  await expect(service.process("linked-uid")).resolves.toBe(false);
  expect(db.firebaseAccountDeletion.updateMany).toHaveBeenCalledTimes(1);
  expect(db.firebaseAccountDeletion.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { attempts: { increment: 1 }, nextAttemptAt: expect.any(Date) } }));
  await service.drain();
  expect(firebase.deleteAccount).toHaveBeenCalledTimes(2);
  expect(db.firebaseAccountDeletion.updateMany).toHaveBeenCalledTimes(3);
});
it("does not delete an identity attached to an active account", async () => {
  const { db, firebase, service } = queue();
  db.user.count.mockResolvedValue(1);
  await service.process("linked-uid");
  expect(firebase.deleteAccount).not.toHaveBeenCalled();
});
it("reports missing deletion permission without logging provider details and retains the retry", async () => {
  const { db, firebase, service } = queue();
  const log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  try {
    firebase.deleteAccount.mockRejectedValueOnce(new FirebaseDeletionPermissionError());
    await service.process("linked-uid");
    expect(log).toHaveBeenCalledWith("Firebase account deletion blocked: grant firebaseauth.users.delete to the backend service account. Durable retry retained.");
    expect(db.firebaseAccountDeletion.updateMany).toHaveBeenCalledTimes(1);
    await service.drain();
    expect(firebase.deleteAccount).toHaveBeenCalledTimes(2);
    expect(db.firebaseAccountDeletion.updateMany).toHaveBeenLastCalledWith({ where: { firebaseUid: "linked-uid", completedAt: null }, data: { completedAt: expect.any(Date) } });
  } finally { log.mockRestore(); }
});
it("does not duplicate a job leased by another instance", async () => {
  const { db, firebase, service } = queue();
  db.firebaseAccountDeletion.updateMany.mockResolvedValue({ count: 0 });
  await service.process("linked-uid");
  expect(firebase.deleteAccount).not.toHaveBeenCalled();
});
it("keeps the job when recording completion fails; a later idempotent deletion can retry", async () => {
  const { db, firebase, service } = queue();
  db.firebaseAccountDeletion.updateMany.mockResolvedValueOnce({ count: 1 }).mockRejectedValueOnce(Error("Database unavailable"));
  await expect(service.process("linked-uid")).resolves.toBe(false);
  await service.process("linked-uid");
  expect(firebase.deleteAccount).toHaveBeenCalledTimes(2);
});

function deletion(role: "USER" | "COLLABORATOR" | "ADMIN", firebaseUid: string | null = "linked-uid") {
  const table = () => ({ findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn(), updateMany: jest.fn() });
  const target = { id: "target", role, status: "APPROVED", isInvitedAdmin: role === "ADMIN", firebaseUid };
  const tx = { $queryRaw: jest.fn(), $executeRaw: jest.fn(), user: { findUnique: jest.fn().mockResolvedValue(target), findMany: jest.fn().mockResolvedValue([]), delete: jest.fn(), update: jest.fn() },
    firebaseAccountDeletion: { upsert: jest.fn() }, refreshSession: table(), accountLink: table(), pushSubscription: table(), groupMember: table(), group: table(), media: { ...table(), update: jest.fn() }, message: table(), poll: table(), organizerAbsenceAlert: table(), organizerAbsenceState: table(), sessionAttendanceEdit: table(), sessionMark: table(), sessionParticipant: table(), attendanceEdit: table(), pollVote: table(), notification: table(), admissionDecision: table(), profilePhotoCleanup: { upsert: jest.fn() } };
  const state = { committed: false, rollback: false };
  const db = { $transaction: jest.fn(async (work: (value: typeof tx) => Promise<unknown>) => { const result = await work(tx); if (state.rollback) throw Error("Commit failed"); state.committed = true; return result; }) };
  const cleanup = { process: jest.fn(async () => { expect(state.committed).toBe(true); return true; }) };
  const service = new UserBansService(db as never, { actor: jest.fn() } as never, { publish: jest.fn() } as never, {} as never, cleanup as never);
  return { tx, service, cleanup, state };
}
const actor = { id: "principal", role: "ADMIN" } as Actor;
it.each(["USER", "COLLABORATOR", "ADMIN"] as const)("queues and processes Firebase deletion after committing removal of %s", async role => {
  const { tx, service, cleanup } = deletion(role);
  await service.remove(actor, "target");
  expect(tx.firebaseAccountDeletion.upsert).toHaveBeenCalledWith({ where: { firebaseUid: "linked-uid" }, create: { firebaseUid: "linked-uid" }, update: {} });
  expect(cleanup.process).toHaveBeenCalledWith("linked-uid");
  expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: "target" } });
});
it("never calls Firebase if the database transaction rolls back", async () => {
  const { service, cleanup, state } = deletion("USER");
  state.rollback = true;
  await expect(service.remove(actor, "target")).rejects.toThrow("Commit failed");
  expect(cleanup.process).not.toHaveBeenCalled();
});
it("does not infer a Firebase account from an unlinked user's email", async () => {
  const { tx, service, cleanup } = deletion("USER", null);
  await service.remove(actor, "target");
  expect(tx.firebaseAccountDeletion.upsert).not.toHaveBeenCalled();
  expect(cleanup.process).not.toHaveBeenCalled();
});
it("reports partial Firebase failure and retains the durable retry", async () => {
  const { tx, service, cleanup } = deletion("ADMIN");
  cleanup.process.mockResolvedValueOnce(false);
  await expect(service.remove(actor, "target")).rejects.toThrow("suppression Firebase en attente");
  expect(tx.user.delete).toHaveBeenCalled();
  expect(tx.firebaseAccountDeletion.upsert).toHaveBeenCalled();
});
it("preserves another member's post and attachment when removing a student", async () => {
  const { tx, service } = deletion("USER");
  tx.media.findMany.mockResolvedValueOnce([{ id: "shared-media", message: { authorId: "other-member" } }]).mockResolvedValueOnce([]);
  await service.remove(actor, "target");
  expect(tx.media.update).toHaveBeenCalledWith({ where: { id: "shared-media" }, data: { uploaderId: "other-member" } });
  expect(tx.message.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [] } } });
});
it("treats an already absent Firebase identity as a completed deletion", async () => {
  const { firebase, service } = queue();
  firebase.deleteAccount.mockResolvedValueOnce(undefined);
  await expect(service.process("linked-uid")).resolves.toBe(true);
});
