-- Public, aggregate-only statistics for profiles. Contracts are protected by row-level security,
-- so anonymous visitors cannot count them directly; this SECURITY DEFINER function exposes only
-- counts for one user and never returns row data.
CREATE FUNCTION public_user_stats(p_user_id uuid)
  RETURNS TABLE (completed_as_freelancer bigint, completed_as_client bigint, active_as_freelancer bigint)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT
      (SELECT count(*) FROM contracts WHERE freelancer_id = p_user_id AND status = 'COMPLETED'),
      (SELECT count(*) FROM contracts WHERE client_id = p_user_id AND status = 'COMPLETED'),
      (SELECT count(*) FROM contracts WHERE freelancer_id = p_user_id
          AND status IN ('ACTIVE', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED'))
  $$;
REVOKE ALL ON FUNCTION public_user_stats(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_user_stats(uuid) TO devlance_app;
