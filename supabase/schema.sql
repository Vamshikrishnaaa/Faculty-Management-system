-- ============================================================================
-- Faculty Management System - Supabase PostgreSQL Schema & RLS
-- Run this entire script in your Supabase SQL Editor first.
-- ============================================================================

-- Enable pgcrypto if not already enabled (needed for UUIDs / password hashing)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

-- Faculty table: linked 1-to-1 with auth.users via id = auth.users.id
CREATE TABLE IF NOT EXISTS public.faculty (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  teacher_id text UNIQUE NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL DEFAULT '',
  department text NOT NULL,
  designation text NOT NULL,
  qualification text NOT NULL DEFAULT '',
  specialization text NOT NULL DEFAULT '',
  experience integer NOT NULL DEFAULT 0 CHECK (experience >= 0),
  profile_photo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Subjects table: each subject belongs to a single teacher via teacher_id
CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id text NOT NULL REFERENCES public.faculty(teacher_id) ON UPDATE CASCADE ON DELETE CASCADE,
  subject_name text NOT NULL,
  subject_code text NOT NULL,
  semester text NOT NULL,
  department text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Schedules table: weekly classes created by a teacher
CREATE TABLE IF NOT EXISTS public.schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id text NOT NULL REFERENCES public.faculty(teacher_id) ON UPDATE CASCADE ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name text NOT NULL,
  subject_code text NOT NULL DEFAULT '',
  day text NOT NULL CHECK (day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
  start_time time NOT NULL,
  end_time time NOT NULL,
  classroom text NOT NULL,
  semester text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT schedules_valid_time_range CHECK (end_time > start_time)
);

-- Helpful indexes for fast filtering by teacher and day
CREATE INDEX IF NOT EXISTS idx_subjects_teacher_id ON public.subjects(teacher_id);
CREATE INDEX IF NOT EXISTS idx_schedules_teacher_day ON public.schedules(teacher_id, day);

-- ----------------------------------------------------------------------------
-- 2. Security Helper & Integrity Triggers
-- ----------------------------------------------------------------------------

-- Returns the immutable teacher_id belonging to the currently logged-in user
CREATE OR REPLACE FUNCTION public.get_my_teacher_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT teacher_id
  FROM public.faculty
  WHERE id = auth.uid()
  LIMIT 1;
$$;

-- Prevent any teacher from changing their own Teacher ID or primary UUID
CREATE OR REPLACE FUNCTION public.prevent_teacher_id_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Account ID cannot be changed.';
  END IF;
  IF NEW.teacher_id IS DISTINCT FROM OLD.teacher_id THEN
    RAISE EXCEPTION 'Teacher ID cannot be changed.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_teacher_id_change ON public.faculty;
CREATE TRIGGER trg_prevent_teacher_id_change
  BEFORE UPDATE ON public.faculty
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_teacher_id_change();

-- Prevent overlapping classes for the same teacher on the same day at the DB level
CREATE OR REPLACE FUNCTION public.check_schedule_overlap()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  conflicting_subject text;
  conflicting_start time;
  conflicting_end time;
BEGIN
  SELECT s.subject_name, s.start_time, s.end_time
  INTO conflicting_subject, conflicting_start, conflicting_end
  FROM public.schedules s
  WHERE s.teacher_id = NEW.teacher_id
    AND s.day = NEW.day
    AND s.id IS DISTINCT FROM NEW.id
    AND NEW.start_time < s.end_time
    AND NEW.end_time > s.start_time
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Schedule conflict on %: overlaps with % (% - %)',
      NEW.day, conflicting_subject, conflicting_start, conflicting_end;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_schedule_overlap ON public.schedules;
CREATE TRIGGER trg_check_schedule_overlap
  BEFORE INSERT OR UPDATE ON public.schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.check_schedule_overlap();

-- Prevent duplicate Teacher ID (case-insensitive), contact email, or non-empty phone
CREATE OR REPLACE FUNCTION public.check_faculty_duplicates()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_teacher_id text := UPPER(TRIM(COALESCE(NEW.teacher_id, '')));
  v_email text := LOWER(TRIM(COALESCE(NEW.email, '')));
  v_phone text := regexp_replace(TRIM(COALESCE(NEW.phone, '')), '[\s()-]+', '', 'g');
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.faculty f
    WHERE f.id IS DISTINCT FROM NEW.id
      AND UPPER(TRIM(f.teacher_id)) = v_teacher_id
  ) THEN
    RAISE EXCEPTION 'Teacher ID "%" already exists.', v_teacher_id
      USING ERRCODE = '23505';
  END IF;

  IF v_email <> '' AND EXISTS (
    SELECT 1
    FROM public.faculty f
    WHERE f.id IS DISTINCT FROM NEW.id
      AND LOWER(TRIM(f.email)) = v_email
  ) THEN
    RAISE EXCEPTION 'Contact email "%" is already assigned to another teacher.', TRIM(NEW.email)
      USING ERRCODE = '23505';
  END IF;

  IF v_phone <> '' AND EXISTS (
    SELECT 1
    FROM public.faculty f
    WHERE f.id IS DISTINCT FROM NEW.id
      AND regexp_replace(TRIM(COALESCE(f.phone, '')), '[\s()-]+', '', 'g') = v_phone
  ) THEN
    RAISE EXCEPTION 'Phone number "%" is already assigned to another teacher.', TRIM(NEW.phone)
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_faculty_duplicates ON public.faculty;
CREATE TRIGGER trg_check_faculty_duplicates
  BEFORE INSERT OR UPDATE ON public.faculty
  FOR EACH ROW
  EXECUTE FUNCTION public.check_faculty_duplicates();

-- Prevent duplicate subjects (by code, or by name + semester) for the same teacher
CREATE OR REPLACE FUNCTION public.check_subject_duplicates()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_code text := regexp_replace(UPPER(TRIM(COALESCE(NEW.subject_code, ''))), '\s+', '', 'g');
  v_name text := regexp_replace(LOWER(TRIM(COALESCE(NEW.subject_name, ''))), '\s+', ' ', 'g');
  v_semester text := regexp_replace(LOWER(TRIM(COALESCE(NEW.semester, ''))), '\s+', ' ', 'g');
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.subjects s
    WHERE s.teacher_id = NEW.teacher_id
      AND s.id IS DISTINCT FROM NEW.id
      AND regexp_replace(UPPER(TRIM(s.subject_code)), '\s+', '', 'g') = v_code
  ) THEN
    RAISE EXCEPTION 'Subject code "%" already exists for this teacher.', UPPER(TRIM(NEW.subject_code))
      USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.subjects s
    WHERE s.teacher_id = NEW.teacher_id
      AND s.id IS DISTINCT FROM NEW.id
      AND regexp_replace(LOWER(TRIM(s.subject_name)), '\s+', ' ', 'g') = v_name
      AND regexp_replace(LOWER(TRIM(s.semester)), '\s+', ' ', 'g') = v_semester
  ) THEN
    RAISE EXCEPTION 'Subject "%" already exists for %.', TRIM(NEW.subject_name), TRIM(NEW.semester)
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_subject_duplicates ON public.subjects;
CREATE TRIGGER trg_check_subject_duplicates
  BEFORE INSERT OR UPDATE ON public.subjects
  FOR EACH ROW
  EXECUTE FUNCTION public.check_subject_duplicates();

-- ----------------------------------------------------------------------------
-- 3. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------

ALTER TABLE public.faculty ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;

-- Faculty policies: teachers can view, create (on sign-up), and update only their own profile row
DROP POLICY IF EXISTS "faculty_select_own" ON public.faculty;
CREATE POLICY "faculty_select_own"
  ON public.faculty
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "faculty_insert_own" ON public.faculty;
CREATE POLICY "faculty_insert_own"
  ON public.faculty
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "faculty_update_own" ON public.faculty;
CREATE POLICY "faculty_update_own"
  ON public.faculty
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Automatically create a faculty profile row when a teacher registers via signUp()
CREATE OR REPLACE FUNCTION public.handle_new_faculty_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  IF (meta ->> 'self_registered') = 'true' AND (meta ->> 'teacher_id') IS NOT NULL THEN
    INSERT INTO public.faculty (
      id,
      teacher_id,
      full_name,
      email,
      department,
      designation
    )
    VALUES (
      NEW.id,
      UPPER(TRIM(meta ->> 'teacher_id')),
      COALESCE(NULLIF(TRIM(meta ->> 'full_name'), ''), 'Faculty Member'),
      COALESCE(NULLIF(TRIM(meta ->> 'contact_email'), ''), NEW.email),
      COALESCE(NULLIF(TRIM(meta ->> 'department'), ''), 'General'),
      COALESCE(NULLIF(TRIM(meta ->> 'designation'), ''), 'Lecturer')
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_faculty ON auth.users;
CREATE TRIGGER on_auth_user_created_faculty
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_faculty_user();

-- Subjects policies: teachers can CRUD only their own subjects
DROP POLICY IF EXISTS "subjects_select_own" ON public.subjects;
CREATE POLICY "subjects_select_own"
  ON public.subjects
  FOR SELECT
  TO authenticated
  USING (teacher_id = public.get_my_teacher_id());

DROP POLICY IF EXISTS "subjects_insert_own" ON public.subjects;
CREATE POLICY "subjects_insert_own"
  ON public.subjects
  FOR INSERT
  TO authenticated
  WITH CHECK (teacher_id = public.get_my_teacher_id());

DROP POLICY IF EXISTS "subjects_update_own" ON public.subjects;
CREATE POLICY "subjects_update_own"
  ON public.subjects
  FOR UPDATE
  TO authenticated
  USING (teacher_id = public.get_my_teacher_id())
  WITH CHECK (teacher_id = public.get_my_teacher_id());

DROP POLICY IF EXISTS "subjects_delete_own" ON public.subjects;
CREATE POLICY "subjects_delete_own"
  ON public.subjects
  FOR DELETE
  TO authenticated
  USING (teacher_id = public.get_my_teacher_id());

-- Schedules policies: teachers can CRUD only their own schedules
DROP POLICY IF EXISTS "schedules_select_own" ON public.schedules;
CREATE POLICY "schedules_select_own"
  ON public.schedules
  FOR SELECT
  TO authenticated
  USING (teacher_id = public.get_my_teacher_id());

DROP POLICY IF EXISTS "schedules_insert_own" ON public.schedules;
CREATE POLICY "schedules_insert_own"
  ON public.schedules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    teacher_id = public.get_my_teacher_id()
    AND (
      subject_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.subjects sub
        WHERE sub.id = subject_id
          AND sub.teacher_id = public.get_my_teacher_id()
      )
    )
  );

DROP POLICY IF EXISTS "schedules_update_own" ON public.schedules;
CREATE POLICY "schedules_update_own"
  ON public.schedules
  FOR UPDATE
  TO authenticated
  USING (teacher_id = public.get_my_teacher_id())
  WITH CHECK (
    teacher_id = public.get_my_teacher_id()
    AND (
      subject_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.subjects sub
        WHERE sub.id = subject_id
          AND sub.teacher_id = public.get_my_teacher_id()
      )
    )
  );

DROP POLICY IF EXISTS "schedules_delete_own" ON public.schedules;
CREATE POLICY "schedules_delete_own"
  ON public.schedules
  FOR DELETE
  TO authenticated
  USING (teacher_id = public.get_my_teacher_id());
