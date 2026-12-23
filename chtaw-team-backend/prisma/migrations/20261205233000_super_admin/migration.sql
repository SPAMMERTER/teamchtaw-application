ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';
ALTER TABLE "User" ADD COLUMN "superOwner" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "suspendedUntil" TIMESTAMP(3), ADD COLUMN "suspensionReason" VARCHAR(500);
CREATE UNIQUE INDEX "User_single_super_owner" ON "User" ("superOwner") WHERE "superOwner"=true;
ALTER TABLE "RefreshSession" ADD COLUMN "superReauthenticatedAt" TIMESTAMP(3);
CREATE TABLE "SuperAuditLog" ("id" UUID PRIMARY KEY, "actorId" UUID, "action" VARCHAR(80) NOT NULL, "resource" VARCHAR(160) NOT NULL, "outcome" VARCHAR(16) NOT NULL, "reason" VARCHAR(500), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "SuperAuditLog_createdAt_id_idx" ON "SuperAuditLog" ("createdAt","id");
CREATE INDEX "SuperAuditLog_actorId_createdAt_idx" ON "SuperAuditLog" ("actorId","createdAt");
CREATE FUNCTION super_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Security audit records are append-only'; END; $$;
CREATE TRIGGER "SuperAuditLog_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "SuperAuditLog" FOR EACH STATEMENT EXECUTE FUNCTION super_audit_append_only();
CREATE TABLE "SystemMetric" ("id" UUID PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "values" JSONB NOT NULL);
CREATE INDEX "SystemMetric_createdAt_idx" ON "SystemMetric" ("createdAt");
CREATE TABLE "ModerationReport" ("id" UUID PRIMARY KEY, "reporterId" UUID NOT NULL, "messageId" UUID NOT NULL, "reason" VARCHAR(500) NOT NULL, "status" VARCHAR(16) NOT NULL DEFAULT 'OPEN', "resolvedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "ModerationReport_status_createdAt_id_idx" ON "ModerationReport" ("status","createdAt","id");

CREATE TABLE "SuperSetting" ("key" VARCHAR(80) PRIMARY KEY, "value" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL);
ALTER TABLE "Message" ADD COLUMN "moderatedAt" TIMESTAMP(3);

ALTER TABLE "User" ADD CONSTRAINT "User_owner_role" CHECK (NOT "superOwner" OR role::text='SUPER_ADMIN');
CREATE FUNCTION protect_super_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."superOwner" THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Owner account is protected'; END IF;
  IF NOT NEW."superOwner" OR NEW.role<>OLD.role OR NEW.email<>OLD.email OR NEW."firebaseUid" IS DISTINCT FROM OLD."firebaseUid" OR NEW."disabledAt" IS NOT NULL OR NEW.status::text='REJECTED' THEN
   RAISE EXCEPTION 'Owner identity and privileges are protected';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "User_protect_super_owner" BEFORE UPDATE OR DELETE ON "User" FOR EACH ROW EXECUTE FUNCTION protect_super_owner();

CREATE INDEX "User_role_joinedAt_id_idx" ON "User" (role,"joinedAt",id);
CREATE INDEX "User_suspendedUntil_idx" ON "User" ("suspendedUntil") WHERE "suspendedUntil" IS NOT NULL;

ALTER TABLE "Group" ADD COLUMN "createdById" UUID REFERENCES "User"(id) ON DELETE SET NULL;
CREATE INDEX "Group_createdById_idx" ON "Group" ("createdById");

ALTER TABLE "User" ADD COLUMN "lastActivityAt" TIMESTAMP(3);
