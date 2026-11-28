-- Double-blind reviews: a participant cannot see the counterparty's unpublished review (RLS), so
-- revealing both reviews once the second one is submitted is done by this narrowly scoped
-- SECURITY DEFINER function. It acts only for a participant of a COMPLETED contract and only when
-- both parties have reviewed. Returns true if reviews were published by this call.
CREATE FUNCTION publish_contract_reviews_if_complete(p_contract_id uuid)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
  DECLARE
    v_contract contracts%ROWTYPE;
    v_count integer;
  BEGIN
    SELECT * INTO v_contract FROM contracts WHERE id = p_contract_id;
    IF NOT FOUND OR v_contract.status <> 'COMPLETED'
       OR app_user_id() IS NULL
       OR (v_contract.client_id <> app_user_id() AND v_contract.freelancer_id <> app_user_id()) THEN
      RETURN false;
    END IF;
    SELECT count(DISTINCT reviewer_id) INTO v_count FROM reviews
     WHERE contract_id = p_contract_id AND reviewer_id IN (v_contract.client_id, v_contract.freelancer_id);
    IF v_count < 2 THEN
      RETURN false;
    END IF;
    UPDATE reviews SET published_at = now() WHERE contract_id = p_contract_id AND published_at IS NULL;
    RETURN FOUND;
  END
  $$;
REVOKE ALL ON FUNCTION publish_contract_reviews_if_complete(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION publish_contract_reviews_if_complete(uuid) TO devlance_app;
