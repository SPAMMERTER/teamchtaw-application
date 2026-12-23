-- Portable schema migration for a fresh local database. Existing owner
-- accounts require an explicit, separate data migration.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $check_owner$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE role = 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'Migrate existing owner accounts separately before removing the role';
  END IF;
END;
$check_owner$;

DROP TRIGGER IF EXISTS "User_protect_super_owner" ON "User";
DROP FUNCTION protect_super_owner();
DROP FUNCTION IF EXISTS public.clear_super_audit(uuid, uuid, text, text, uuid);
DROP TABLE "SuperAuditLog";
DROP FUNCTION super_audit_append_only();
DROP TABLE "SystemMetric";
DROP TABLE "SuperSetting";
DROP INDEX "User_single_super_owner";
ALTER TABLE "User" DROP CONSTRAINT "User_owner_role";
ALTER TABLE "User" DROP COLUMN "superOwner";
ALTER TABLE "RefreshSession" DROP COLUMN "superReauthenticatedAt";

DROP INDEX "User_role_joinedAt_id_idx";
ALTER TABLE "User" DROP CONSTRAINT "User_invited_admin_role_check";
ALTER TABLE "User" DROP CONSTRAINT "User_student_school_only";
ALTER TABLE "User" ALTER COLUMN role DROP DEFAULT;
ALTER TYPE "Role" RENAME TO "Role_old";
CREATE TYPE "Role" AS ENUM ('ADMIN', 'USER', 'COLLABORATOR');
ALTER TABLE "User" ALTER COLUMN role TYPE "Role" USING role::text::"Role";
ALTER TABLE "User" ALTER COLUMN role SET DEFAULT 'USER';
ALTER TABLE "User" ADD CONSTRAINT "User_invited_admin_role_check" CHECK (
  ("isInvitedAdmin" AND role = 'ADMIN' AND "principalAdminId" IS NOT NULL AND "principalAdminId" <> id)
  OR (NOT "isInvitedAdmin" AND "principalAdminId" IS NULL)
);
ALTER TABLE "User" ADD CONSTRAINT "User_student_school_only" CHECK (
  role = 'USER' OR "establishmentSuggestionId" IS NULL
);
CREATE INDEX "User_role_joinedAt_id_idx" ON "User" (role, "joinedAt", id);
DROP TYPE "Role_old";

COMMIT;
