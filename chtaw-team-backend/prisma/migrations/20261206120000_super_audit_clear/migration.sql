BEGIN;
-- Keep ordinary UPDATE, DELETE and TRUNCATE forbidden. Only the narrowly
-- scoped SECURITY DEFINER operation below can authorize a DELETE statement.
CREATE OR REPLACE FUNCTION public.super_audit_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF TG_OP = 'DELETE'
    AND current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public."SuperAuditLog"'::regclass)
    AND current_setting('chtaw.audit_clear', true) = 'authorized' THEN
   RETURN NULL;
 END IF;
 RAISE EXCEPTION 'Security audit records are append-only';
END;
$$;

CREATE FUNCTION public.clear_super_audit(p_actor uuid, p_session uuid, p_reason text, p_confirmation text, p_event uuid)
RETURNS TABLE ("deletedCount" bigint, "clearedAt" timestamp(3))
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
 v_now timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
 v_deleted bigint;
BEGIN
 IF p_confirmation IS DISTINCT FROM 'VIDER' OR p_reason IS NULL
    OR char_length(btrim(p_reason)) < 5 OR char_length(p_reason) > 500 OR p_event IS NULL THEN
   RAISE EXCEPTION 'Explicit audit-clear confirmation and reason required' USING ERRCODE = '22023';
 END IF;
 -- Recheck the actual role and live, recently reauthenticated session inside
 -- the privileged operation; neither a supplied role nor a flag is trusted.
 PERFORM 1 FROM public."RefreshSession" s JOIN public."User" u ON u.id = s."userId"
 WHERE s.id = p_session AND u.id = p_actor AND u.role = 'SUPER_ADMIN'
   AND u.status = 'APPROVED' AND u."disabledAt" IS NULL AND u."emailVerified"
   AND s."revokedAt" IS NULL AND s."expiresAt" > v_now
   AND s."superReauthenticatedAt" BETWEEN v_now - interval '5 minutes' AND v_now + interval '30 seconds'
 FOR UPDATE OF s, u;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'Recently reauthenticated supervisor required' USING ERRCODE = '42501';
 END IF;
 IF NOT pg_try_advisory_xact_lock(194845117, 1) THEN
   RAISE EXCEPTION 'Audit cleanup already running' USING ERRCODE = '55P03';
 END IF;
 PERFORM set_config('chtaw.audit_clear', 'authorized', true);
 DELETE FROM public."SuperAuditLog";
 GET DIAGNOSTICS v_deleted = ROW_COUNT;
 PERFORM set_config('chtaw.audit_clear', 'off', true);
 -- Deletion and its replacement evidence commit together or roll back together.
 INSERT INTO public."SuperAuditLog" (id, "actorId", action, resource, outcome, reason, "createdAt")
 VALUES (p_event, p_actor, 'AUDIT_CLEARED', 'audit-log', 'SUCCESS',
         left('Deleted records: ' || v_deleted || '. Reason: ' || btrim(p_reason), 500), v_now);
 RETURN QUERY SELECT v_deleted, v_now;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_super_audit(uuid, uuid, text, text, uuid) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chtaw_app') THEN
   GRANT EXECUTE ON FUNCTION public.clear_super_audit(uuid, uuid, text, text, uuid) TO chtaw_app;
 END IF;
END; $$;

COMMIT;
