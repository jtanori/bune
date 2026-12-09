-- migration-phase: contract
-- allow-destructive: audit immutability is a blocking contract change and requires approved retention and rollback procedures
-- Existing application versions may assume unrestricted audit mutation; deploy
-- only after verifying role grants, retention authority and rollback readiness.
CREATE FUNCTION public.guard_admin_audit_row() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  -- Cluster superusers are already able to disable triggers or alter any row.
  -- This exception permits isolated test cleanup and emergency administration;
  -- it must not be assigned to the production runtime role.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  -- The existing actor FK uses ON DELETE SET NULL. Permit only that nested FK
  -- action, retaining every other audit field; ordinary updates remain blocked.
  IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
      AND OLD.actor_user_id IS NOT NULL AND NEW.actor_user_id IS NULL
      AND (to_jsonb(OLD) - 'actor_user_id') = (to_jsonb(NEW) - 'actor_user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit history is append-only' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER admin_audit_log_guard_row BEFORE UPDATE OR DELETE ON public.admin_audit_log
FOR EACH ROW EXECUTE FUNCTION public.guard_admin_audit_row();
--> statement-breakpoint
CREATE FUNCTION public.guard_admin_audit_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper) THEN
    RETURN NULL;
  END IF;
  RAISE EXCEPTION 'audit history is append-only' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER admin_audit_log_guard_truncate BEFORE TRUNCATE ON public.admin_audit_log
FOR EACH STATEMENT EXECUTE FUNCTION public.guard_admin_audit_truncate();
