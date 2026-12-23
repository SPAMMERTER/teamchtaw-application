-- Additive: existing metadata, originals and message pagination remain intact.
CREATE INDEX "Message_groupId_kind_createdAt_id_idx" ON "Message"("groupId", "kind", "createdAt", "id");
-- Original UUID.webp keys remain unchanged; derivative keys need 47 characters.
ALTER TABLE "StoredMedia" ALTER COLUMN "key" TYPE VARCHAR(64);
ALTER TABLE "StoredMedia" DROP CONSTRAINT "StoredMedia_key_check";
ALTER TABLE "StoredMedia" ADD CONSTRAINT "StoredMedia_key_check"
  CHECK ("key" ~ '^[0-9a-f-]{36}(\.thumb)?\.webp$');
