-- The school is optional for every account role. Keep proposed schools reserved
-- for students, while allowing the deletion transaction to detach all roles.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_student_school_only";
ALTER TABLE "User" ADD CONSTRAINT "User_student_school_only"
  CHECK ("role" = 'USER' OR "establishmentSuggestionId" IS NULL);
