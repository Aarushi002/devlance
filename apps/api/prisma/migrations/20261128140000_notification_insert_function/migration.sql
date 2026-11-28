-- Notifications are created for OTHER users (the counterparty), who own the row. PostgreSQL
-- checks INSERT ... ON CONFLICT rows against the SELECT policy, which the sender rightly fails,
-- so de-duplicated inserts go through this narrow SECURITY DEFINER function instead. It requires
-- a request user context and returns true when a new notification was created.
CREATE FUNCTION create_notification(
  p_id uuid, p_user_id uuid, p_type "NotificationType", p_title varchar, p_body varchar,
  p_link varchar, p_data jsonb, p_dedupe_key varchar, p_created_at timestamptz)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
  BEGIN
    IF app_user_id() IS NULL THEN
      RAISE EXCEPTION 'create_notification requires a user context' USING ERRCODE = '42501';
    END IF;
    IF p_link IS NOT NULL AND left(p_link, 1) <> '/' THEN
      RAISE EXCEPTION 'notification links must be in-app paths' USING ERRCODE = '22023';
    END IF;
    INSERT INTO notifications (id, user_id, type, title, body, link, data, dedupe_key, created_at)
    VALUES (p_id, p_user_id, p_type, p_title, coalesce(p_body, ''), p_link, coalesce(p_data, '{}'::jsonb), p_dedupe_key, p_created_at)
    ON CONFLICT (user_id, dedupe_key) DO NOTHING;
    RETURN FOUND;
  END
  $$;
REVOKE ALL ON FUNCTION create_notification(uuid, uuid, "NotificationType", varchar, varchar, varchar, jsonb, varchar, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_notification(uuid, uuid, "NotificationType", varchar, varchar, varchar, jsonb, varchar, timestamptz) TO devlance_app;

-- Direct inserts by the API are no longer needed.
DROP POLICY notifications_app_insert ON notifications;
