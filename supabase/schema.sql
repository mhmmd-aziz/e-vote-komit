-- E-Vote Komit Database Schema (Supabase Postgres)
-- Saved for reproducibility and documentation.

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO anon, authenticated;

-- 1. Admin users
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read own admin record"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = (SELECT auth.uid())
  );
$$;

GRANT EXECUTE ON FUNCTION private.is_admin() TO anon, authenticated;

-- 2. Elections
CREATE TABLE IF NOT EXISTS public.elections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'Pemilihan Umum Organisasi',
  subtitle text NOT NULL DEFAULT 'Pilih kandidat terbaik secara jujur, adil, anonim, dan transparan.',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('upcoming', 'open', 'closed')),
  show_live_results_publicly boolean NOT NULL DEFAULT true,
  require_ip_lock boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.elections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can view elections"
  ON public.elections
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Admins can insert elections"
  ON public.elections
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update elections"
  ON public.elections
  FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete elections"
  ON public.elections
  FOR DELETE
  TO authenticated
  USING (private.is_admin());

-- 3. Candidates
CREATE TABLE IF NOT EXISTS public.candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  candidate_number integer NOT NULL,
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  vision text NOT NULL DEFAULT '',
  mission text NOT NULL DEFAULT '',
  program_unggulan text NOT NULL DEFAULT '',
  photo_url text,
  photo_path text,
  pdf_url text,
  pdf_path text,
  pdf_filename text,
  vote_count integer NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidates_election_number_unique UNIQUE (election_id, candidate_number)
);

CREATE INDEX IF NOT EXISTS idx_candidates_election_number
  ON public.candidates (election_id, candidate_number);

ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can view candidates"
  ON public.candidates
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Admins can insert candidates"
  ON public.candidates
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update candidates"
  ON public.candidates
  FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete candidates"
  ON public.candidates
  FOR DELETE
  TO authenticated
  USING (private.is_admin());

-- 4. Anonymous Votes (no IP, no voter PII)
CREATE TABLE IF NOT EXISTS public.votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_votes_election_candidate
  ON public.votes (election_id, candidate_id);
CREATE INDEX IF NOT EXISTS idx_votes_candidate_id
  ON public.votes (candidate_id);

ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view anonymous votes"
  ON public.votes
  FOR SELECT
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "Admins can delete votes on reset"
  ON public.votes
  FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE OR REPLACE FUNCTION private.sync_candidate_vote_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.candidates
    SET vote_count = vote_count + 1,
        updated_at = now()
    WHERE id = NEW.candidate_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.candidates
    SET vote_count = GREATEST(vote_count - 1, 0),
        updated_at = now()
    WHERE id = OLD.candidate_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_candidate_vote_count ON public.votes;
CREATE TRIGGER trg_sync_candidate_vote_count
  AFTER INSERT OR DELETE ON public.votes
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_candidate_vote_count();

-- 5. IP Locks (decoupled from candidate choice)
CREATE TABLE IF NOT EXISTS public.ip_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  ip_address text NOT NULL,
  user_agent_hint text,
  status text NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'released')),
  is_active boolean NOT NULL DEFAULT true,
  voted_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  released_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  release_note text
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ip_locks_active_unique
  ON public.ip_locks (election_id, ip_address)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_ip_locks_election_voted_at
  ON public.ip_locks (election_id, voted_at DESC);

CREATE INDEX IF NOT EXISTS idx_ip_locks_released_by
  ON public.ip_locks (released_by);

ALTER TABLE public.ip_locks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage ip locks"
  ON public.ip_locks
  FOR ALL
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

-- Atomic vote RPC (server-only via service_role)
CREATE OR REPLACE FUNCTION public.cast_anonymous_vote(
  p_election_id uuid,
  p_candidate_id uuid,
  p_ip_address text,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_election RECORD;
  v_candidate_exists boolean;
BEGIN
  SELECT id, status, require_ip_lock
  INTO v_election
  FROM public.elections
  WHERE id = p_election_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ELECTION_NOT_FOUND';
  END IF;

  IF v_election.status <> 'open' THEN
    RAISE EXCEPTION 'ELECTION_NOT_OPEN';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.candidates
    WHERE id = p_candidate_id AND election_id = p_election_id
  ) INTO v_candidate_exists;

  IF NOT v_candidate_exists THEN
    RAISE EXCEPTION 'CANDIDATE_NOT_FOUND';
  END IF;

  IF v_election.require_ip_lock THEN
    BEGIN
      INSERT INTO public.ip_locks (
        election_id,
        ip_address,
        user_agent_hint,
        status,
        is_active
      )
      VALUES (
        p_election_id,
        p_ip_address,
        left(COALESCE(p_user_agent, ''), 160),
        'locked',
        true
      );
    EXCEPTION
      WHEN unique_violation THEN
        RAISE EXCEPTION 'ALREADY_VOTED_FROM_IP';
    END;
  END IF;

  INSERT INTO public.votes (election_id, candidate_id)
  VALUES (p_election_id, p_candidate_id);

  RETURN jsonb_build_object(
    'success', true,
    'election_id', p_election_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cast_anonymous_vote(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cast_anonymous_vote(uuid, uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.reset_election_data(p_election_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.votes WHERE election_id = p_election_id;
  DELETE FROM public.ip_locks WHERE election_id = p_election_id;
  UPDATE public.candidates
  SET vote_count = 0,
      updated_at = now()
  WHERE election_id = p_election_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_election_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_election_data(uuid) TO service_role;

-- Storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('candidate-photos', 'candidate-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('candidate-pdfs', 'candidate-pdfs', true, 15728640, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read candidate assets"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id IN ('candidate-photos', 'candidate-pdfs'));

CREATE POLICY "Admins can upload candidate assets"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('candidate-photos', 'candidate-pdfs')
    AND private.is_admin()
  );

CREATE POLICY "Admins can update candidate assets"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('candidate-photos', 'candidate-pdfs')
    AND private.is_admin()
  )
  WITH CHECK (
    bucket_id IN ('candidate-photos', 'candidate-pdfs')
    AND private.is_admin()
  );

CREATE POLICY "Admins can delete candidate assets"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('candidate-photos', 'candidate-pdfs')
    AND private.is_admin()
  );

ALTER TABLE public.candidates REPLICA IDENTITY FULL;
ALTER TABLE public.elections REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.candidates;
ALTER PUBLICATION supabase_realtime ADD TABLE public.elections;
