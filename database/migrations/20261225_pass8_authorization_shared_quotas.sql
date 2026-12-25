-- Pass 8: apply only after review. This migration does not alter existing data.
-- Apply before deploying backend code that calls reserve_ai_budget.
BEGIN;

-- The browser needs only its own profile. Deferred roommate browse pages receive
-- a server-constructed public summary, not direct access to profile rows.
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

-- Legacy usage RPC remains for compatibility, but only backend service role
-- may invoke it. RLS alone cannot protect a SECURITY DEFINER function.
CREATE OR REPLACE FUNCTION public.increment_api_usage(p_user_id uuid, p_feature text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service role required';
  END IF;
  IF p_user_id IS NULL OR p_feature NOT IN ('lease', 'lease_qa', 'scam', 'rights') THEN
    RAISE EXCEPTION 'invalid usage increment';
  END IF;
  INSERT INTO public.api_usage (user_id, feature, used_on, count)
  VALUES (p_user_id, p_feature, (now() AT TIME ZONE 'UTC')::date, 1)
  ON CONFLICT (user_id, feature, used_on)
  DO UPDATE SET count = public.api_usage.count + 1
  RETURNING count INTO new_count;
  RETURN new_count;
END;
$$;
REVOKE ALL ON FUNCTION public.increment_api_usage(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_api_usage(uuid,text) TO service_role;

-- Auth signup trigger runs under its owner and is not a client-callable RPC.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.ai_budget_reservations (
  used_on date NOT NULL,
  scope text NOT NULL CHECK (scope IN ('global', 'identity', 'feature')),
  subject text NOT NULL,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  PRIMARY KEY (used_on, scope, subject)
);
ALTER TABLE public.ai_budget_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_budget_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_budget_reservations TO service_role;

-- One transaction checks all three limits and reserves them together.
-- Only trusted backend code can provide identity and limit values.
CREATE OR REPLACE FUNCTION public.reserve_ai_budget(
  p_identity text, p_feature text, p_units integer,
  p_identity_limit integer, p_feature_limit integer, p_global_limit integer
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'UTC')::date;
  v_global integer;
  v_identity integer;
  v_feature integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service role required';
  END IF;
  IF p_identity IS NULL OR length(p_identity) < 16
     OR p_feature NOT IN ('lease', 'lease_qa', 'scam', 'rights')
     OR p_units < 1 OR p_units > 6 OR p_identity_limit < 1
     OR p_feature_limit < 1 OR p_global_limit < 1 THEN
    RAISE EXCEPTION 'invalid budget reservation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('rentpilot-ai-' || v_day::text, 0)
  );
  SELECT used INTO v_global FROM public.ai_budget_reservations
    WHERE used_on = v_day AND scope = 'global' AND subject = 'all';
  SELECT used INTO v_identity FROM public.ai_budget_reservations
    WHERE used_on = v_day AND scope = 'identity' AND subject = p_identity;
  SELECT used INTO v_feature FROM public.ai_budget_reservations
    WHERE used_on = v_day AND scope = 'feature' AND subject = p_identity || ':' || p_feature;
  IF coalesce(v_global, 0) + p_units > p_global_limit
     OR coalesce(v_identity, 0) + p_units > p_identity_limit
     OR coalesce(v_feature, 0) + p_units > p_feature_limit THEN
    RETURN false;
  END IF;
  INSERT INTO public.ai_budget_reservations (used_on, scope, subject, used) VALUES
    (v_day, 'global', 'all', p_units),
    (v_day, 'identity', p_identity, p_units),
    (v_day, 'feature', p_identity || ':' || p_feature, p_units)
  ON CONFLICT (used_on, scope, subject)
  DO UPDATE SET used = public.ai_budget_reservations.used + EXCLUDED.used;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_ai_budget(text,text,integer,integer,integer,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_budget(text,text,integer,integer,integer,integer)
  TO service_role;

COMMIT;
