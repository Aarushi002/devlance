-- Security, integrity and search objects that Prisma's schema language cannot express.
-- See docs/database-schema.md §3 and docs/security/access-control-matrix.md §4.
--
-- Roles (created outside migrations, see infrastructure/sql/roles.sql):
--   devlance_migrator  owner of all objects; runs migrations, seed and the admin CLI only.
--   devlance_app       the API. Not an owner and NOBYPASSRLS, so row-level security applies.
--   devlance_worker    background jobs. Not an owner and NOBYPASSRLS; explicit worker policies.

-- =============================================================================================
-- 1. CHECK constraints (business invariants)
-- =============================================================================================
ALTER TABLE "jobs"
  ADD CONSTRAINT jobs_budget_non_negative CHECK (
    coalesce(budget_min_minor, 0) >= 0 AND coalesce(budget_max_minor, 0) >= 0 AND
    coalesce(hourly_rate_min_minor, 0) >= 0 AND coalesce(hourly_rate_max_minor, 0) >= 0),
  ADD CONSTRAINT jobs_budget_ordered CHECK (
    budget_min_minor IS NULL OR budget_max_minor IS NULL OR budget_min_minor <= budget_max_minor),
  ADD CONSTRAINT jobs_rate_ordered CHECK (
    hourly_rate_min_minor IS NULL OR hourly_rate_max_minor IS NULL OR hourly_rate_min_minor <= hourly_rate_max_minor),
  ADD CONSTRAINT jobs_proposal_count_non_negative CHECK (proposal_count >= 0),
  ADD CONSTRAINT jobs_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT jobs_published_has_date CHECK (status = 'DRAFT' OR status = 'CANCELLED' OR published_at IS NOT NULL);

ALTER TABLE "proposals"
  ADD CONSTRAINT proposals_amounts_non_negative CHECK (
    coalesce(amount_minor, 0) >= 0 AND coalesce(hourly_rate_minor, 0) >= 0),
  ADD CONSTRAINT proposals_delivery_days_range CHECK (delivery_days BETWEEN 1 AND 365);

ALTER TABLE "proposal_milestones"
  ADD CONSTRAINT proposal_milestones_amount_non_negative CHECK (amount_minor >= 0);

ALTER TABLE "contracts"
  ADD CONSTRAINT contracts_parties_differ CHECK (client_id <> freelancer_id),
  ADD CONSTRAINT contracts_amounts_non_negative CHECK (
    coalesce(amount_minor, 0) >= 0 AND coalesce(hourly_rate_minor, 0) >= 0);

ALTER TABLE "milestones"
  ADD CONSTRAINT milestones_amount_non_negative CHECK (amount_minor >= 0);

ALTER TABLE "reviews"
  ADD CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5),
  ADD CONSTRAINT reviews_not_self CHECK (reviewer_id <> reviewee_id);

ALTER TABLE "conversations"
  ADD CONSTRAINT conversations_ordered_pair CHECK (user_low_id < user_high_id);

ALTER TABLE "user_blocks"
  ADD CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id);

ALTER TABLE "job_invitations"
  ADD CONSTRAINT job_invitations_not_self CHECK (client_id <> freelancer_id);

ALTER TABLE "freelancer_profiles"
  ADD CONSTRAINT freelancer_rate_non_negative CHECK (coalesce(hourly_rate_minor, 0) >= 0);

ALTER TABLE "files"
  ADD CONSTRAINT files_size_positive CHECK (size_bytes > 0);

ALTER TABLE "users"
  ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));

-- =============================================================================================
-- 2. Full-text search (generated columns + GIN indexes)
-- =============================================================================================
ALTER TABLE "jobs" DROP COLUMN "search_vector";
ALTER TABLE "jobs" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(description, '')), 'C')
) STORED;
CREATE INDEX jobs_search_vector_idx ON "jobs" USING GIN ("search_vector");

ALTER TABLE "freelancer_profiles" DROP COLUMN "search_vector";
ALTER TABLE "freelancer_profiles" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(headline, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(bio, '')), 'C')
) STORED;
CREATE INDEX freelancer_profiles_search_vector_idx ON "freelancer_profiles" USING GIN ("search_vector");

-- =============================================================================================
-- 3. Privileges (least privilege per role)
-- =============================================================================================
GRANT USAGE ON SCHEMA public TO devlance_app, devlance_worker;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO devlance_app, devlance_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO devlance_app, devlance_worker;

-- Prisma's migration bookkeeping is for the migrator only.
-- (The table does not exist in Prisma's shadow database, hence the guard.)
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public._prisma_migrations FROM devlance_app, devlance_worker';
  END IF;
END $$;

-- Append-only logs: the API may only insert and read. Retention deletion is done by the worker.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_logs", "security_events" FROM devlance_app;
REVOKE UPDATE, TRUNCATE ON TABLE "audit_logs", "security_events" FROM devlance_worker;

-- Staff roles are changed only through permission-checked admin endpoints; the worker never needs them.
REVOKE INSERT, UPDATE, DELETE ON TABLE "staff_roles", "staff_role_permissions", "user_staff_roles" FROM devlance_worker;

-- Future tables created by the migrator get the same default grants; append-only tables must
-- explicitly revoke in their own migration.
ALTER DEFAULT PRIVILEGES FOR ROLE devlance_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO devlance_app, devlance_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE devlance_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO devlance_app, devlance_worker;

-- Job queue schema (pg-boss). Created here so the runtime roles never need CREATE privileges;
-- its tables are installed/upgraded by `npm run db:queue` using migrator credentials.
CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION devlance_migrator;
GRANT USAGE ON SCHEMA pgboss TO devlance_app, devlance_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE devlance_migrator IN SCHEMA pgboss
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO devlance_app, devlance_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE devlance_migrator IN SCHEMA pgboss
  GRANT USAGE, SELECT ON SEQUENCES TO devlance_app, devlance_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE devlance_migrator IN SCHEMA pgboss
  GRANT EXECUTE ON FUNCTIONS TO devlance_app, devlance_worker;

-- =============================================================================================
-- 4. Row-level security (defence in depth; services also authorize explicitly)
-- =============================================================================================
-- The request's user id is set per transaction with set_config('app.user_id', $1, true).
-- When it is not set, app_user_id() is NULL and every devlance_app policy below matches nothing.
CREATE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

GRANT EXECUTE ON FUNCTION app_user_id() TO devlance_app, devlance_worker;

-- Conversations ---------------------------------------------------------------------------------
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;
CREATE POLICY conversations_app ON "conversations" TO devlance_app
  USING (user_low_id = app_user_id() OR user_high_id = app_user_id())
  WITH CHECK (user_low_id = app_user_id() OR user_high_id = app_user_id());
CREATE POLICY conversations_worker ON "conversations" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "conversation_participants" ENABLE ROW LEVEL SECURITY;
CREATE POLICY conversation_participants_app ON "conversation_participants" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "conversations" c WHERE c.id = conversation_id
                 AND (c.user_low_id = app_user_id() OR c.user_high_id = app_user_id())))
  WITH CHECK (EXISTS (SELECT 1 FROM "conversations" c WHERE c.id = conversation_id
                 AND (c.user_low_id = app_user_id() OR c.user_high_id = app_user_id())));
CREATE POLICY conversation_participants_worker ON "conversation_participants" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
CREATE POLICY messages_app_read ON "messages" FOR SELECT TO devlance_app
  USING (EXISTS (SELECT 1 FROM "conversations" c WHERE c.id = conversation_id
                 AND (c.user_low_id = app_user_id() OR c.user_high_id = app_user_id())));
CREATE POLICY messages_app_insert ON "messages" FOR INSERT TO devlance_app
  WITH CHECK (sender_id = app_user_id() AND EXISTS (SELECT 1 FROM "conversations" c WHERE c.id = conversation_id
                 AND (c.user_low_id = app_user_id() OR c.user_high_id = app_user_id())));
CREATE POLICY messages_app_update ON "messages" FOR UPDATE TO devlance_app
  USING (sender_id = app_user_id()) WITH CHECK (sender_id = app_user_id());
CREATE POLICY messages_worker ON "messages" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "message_attachments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY message_attachments_app ON "message_attachments" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "messages" m WHERE m.id = message_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "messages" m WHERE m.id = message_id AND m.sender_id = app_user_id()));
CREATE POLICY message_attachments_worker ON "message_attachments" TO devlance_worker USING (true) WITH CHECK (true);

-- Proposals -------------------------------------------------------------------------------------
ALTER TABLE "proposals" ENABLE ROW LEVEL SECURITY;
CREATE POLICY proposals_app_read ON "proposals" FOR SELECT TO devlance_app
  USING (freelancer_id = app_user_id()
         OR EXISTS (SELECT 1 FROM "jobs" j WHERE j.id = job_id AND j.client_id = app_user_id()));
CREATE POLICY proposals_app_insert ON "proposals" FOR INSERT TO devlance_app
  WITH CHECK (freelancer_id = app_user_id());
CREATE POLICY proposals_app_update ON "proposals" FOR UPDATE TO devlance_app
  USING (freelancer_id = app_user_id()
         OR EXISTS (SELECT 1 FROM "jobs" j WHERE j.id = job_id AND j.client_id = app_user_id()))
  WITH CHECK (freelancer_id = app_user_id()
         OR EXISTS (SELECT 1 FROM "jobs" j WHERE j.id = job_id AND j.client_id = app_user_id()));
CREATE POLICY proposals_worker ON "proposals" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "proposal_milestones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY proposal_milestones_app ON "proposal_milestones" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "proposals" p WHERE p.id = proposal_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "proposals" p WHERE p.id = proposal_id AND p.freelancer_id = app_user_id()));
CREATE POLICY proposal_milestones_worker ON "proposal_milestones" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "proposal_attachments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY proposal_attachments_app ON "proposal_attachments" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "proposals" p WHERE p.id = proposal_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "proposals" p WHERE p.id = proposal_id AND p.freelancer_id = app_user_id()));
CREATE POLICY proposal_attachments_worker ON "proposal_attachments" TO devlance_worker USING (true) WITH CHECK (true);

-- Contracts -------------------------------------------------------------------------------------
ALTER TABLE "contracts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY contracts_app ON "contracts" TO devlance_app
  USING (client_id = app_user_id() OR freelancer_id = app_user_id())
  WITH CHECK (client_id = app_user_id() OR freelancer_id = app_user_id());
CREATE POLICY contracts_worker ON "contracts" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "milestones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY milestones_app ON "milestones" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id));
CREATE POLICY milestones_worker ON "milestones" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "deliverables" ENABLE ROW LEVEL SECURITY;
CREATE POLICY deliverables_app ON "deliverables" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id));
CREATE POLICY deliverables_worker ON "deliverables" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "deliverable_files" ENABLE ROW LEVEL SECURITY;
CREATE POLICY deliverable_files_app ON "deliverable_files" TO devlance_app
  USING (EXISTS (SELECT 1 FROM "deliverables" d WHERE d.id = deliverable_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "deliverables" d WHERE d.id = deliverable_id AND d.submitted_by_id = app_user_id()));
CREATE POLICY deliverable_files_worker ON "deliverable_files" TO devlance_worker USING (true) WITH CHECK (true);

ALTER TABLE "contract_events" ENABLE ROW LEVEL SECURITY;
CREATE POLICY contract_events_app_read ON "contract_events" FOR SELECT TO devlance_app
  USING (EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id));
CREATE POLICY contract_events_app_insert ON "contract_events" FOR INSERT TO devlance_app
  WITH CHECK (EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id));
CREATE POLICY contract_events_worker ON "contract_events" TO devlance_worker USING (true) WITH CHECK (true);

-- Notifications ---------------------------------------------------------------------------------
-- Anyone may create a notification for a counterparty (it carries no private data of the
-- recipient); only the recipient can read, update or delete it.
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_app_read ON "notifications" FOR SELECT TO devlance_app
  USING (user_id = app_user_id());
CREATE POLICY notifications_app_insert ON "notifications" FOR INSERT TO devlance_app
  WITH CHECK (app_user_id() IS NOT NULL);
CREATE POLICY notifications_app_update ON "notifications" FOR UPDATE TO devlance_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY notifications_app_delete ON "notifications" FOR DELETE TO devlance_app
  USING (user_id = app_user_id());
CREATE POLICY notifications_worker ON "notifications" TO devlance_worker USING (true) WITH CHECK (true);

-- Reviews (double-blind: unpublished reviews are visible only to their author) ------------------
ALTER TABLE "reviews" ENABLE ROW LEVEL SECURITY;
CREATE POLICY reviews_app_read ON "reviews" FOR SELECT TO devlance_app
  USING (published_at IS NOT NULL OR reviewer_id = app_user_id());
CREATE POLICY reviews_app_insert ON "reviews" FOR INSERT TO devlance_app
  WITH CHECK (reviewer_id = app_user_id()
              AND EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id AND c.status = 'COMPLETED'));
-- Updates by the API are limited to moderation of published reviews (permission-checked in code)
-- and the reveal step when the second party submits.
CREATE POLICY reviews_app_update ON "reviews" FOR UPDATE TO devlance_app
  USING (published_at IS NOT NULL OR EXISTS (SELECT 1 FROM "contracts" c WHERE c.id = contract_id))
  WITH CHECK (true);
CREATE POLICY reviews_worker ON "reviews" TO devlance_worker USING (true) WITH CHECK (true);

-- =============================================================================================
-- 5. Narrow SECURITY DEFINER helpers for system actions that cross user boundaries
-- =============================================================================================
-- When a freelancer accepts a contract, the other open proposals on that job are rejected.
-- The freelancer cannot see those rows, so this single, narrowly scoped function performs it.
CREATE FUNCTION system_reject_other_open_proposals(p_job_id uuid, p_accepted_proposal_id uuid)
  RETURNS SETOF uuid
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    UPDATE proposals
       SET status = 'REJECTED', status_changed_at = now(), updated_at = now()
     WHERE job_id = p_job_id
       AND id <> p_accepted_proposal_id
       AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED')
       -- Only callable by a party to the live contract on this job.
       AND EXISTS (SELECT 1 FROM contracts c
                    WHERE c.job_id = p_job_id AND c.proposal_id = p_accepted_proposal_id
                      AND c.status <> 'CANCELLED'
                      AND (c.client_id = app_user_id() OR c.freelancer_id = app_user_id()))
    RETURNING freelancer_id
  $$;
REVOKE ALL ON FUNCTION system_reject_other_open_proposals(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION system_reject_other_open_proposals(uuid, uuid) TO devlance_app;

-- Aggregate platform metrics for the admin dashboard: counts only, never row data.
CREATE FUNCTION admin_platform_metrics() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT jsonb_build_object(
      'activeContracts', (SELECT count(*) FROM contracts WHERE status IN ('ACTIVE', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED')),
      'pendingContracts', (SELECT count(*) FROM contracts WHERE status = 'PENDING_ACCEPTANCE'),
      'completedContracts', (SELECT count(*) FROM contracts WHERE status = 'COMPLETED'),
      'proposalsLast30Days', (SELECT count(*) FROM proposals WHERE created_at > now() - interval '30 days'),
      'messagesLast30Days', (SELECT count(*) FROM messages WHERE created_at > now() - interval '30 days')
    )
  $$;
REVOKE ALL ON FUNCTION admin_platform_metrics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_platform_metrics() TO devlance_app;

-- =============================================================================================
-- 6. Built-in super administrator role (assigned only through the provisioning CLI)
-- =============================================================================================
INSERT INTO staff_roles (id, name, description, is_system, updated_at)
VALUES (gen_random_uuid(), 'Super administrator',
        'Full administrative access including staff management. Assigned only via the provisioning CLI or by another super administrator.',
        true, now());

INSERT INTO staff_role_permissions (role_id, permission)
SELECT r.id, p.permission
  FROM staff_roles r
 CROSS JOIN (VALUES ('users.read'), ('users.suspend'), ('jobs.moderate'), ('reviews.moderate'),
                    ('reports.read'), ('reports.manage'), ('taxonomy.manage'), ('audit.read'),
                    ('security.read'), ('settings.manage'), ('metrics.read'), ('admins.manage')) AS p(permission)
 WHERE r.name = 'Super administrator';
