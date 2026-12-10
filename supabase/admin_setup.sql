-- ============================================================================
-- Faculty Management System - Admin Panel SQL Setup
-- Run this script in your Supabase SQL Editor AFTER schema.sql.
-- It adds admin role checks, additive admin RLS policies, and secure RPCs
-- without disturbing any existing teacher tables, triggers, or policies.
-- ============================================================================

-- 1. Helper: check whether the current authenticated user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- 2. Additive Admin RLS Policies (existing teacher policies remain untouched)

-- Faculty: admin can view, insert, update, and delete all teachers
DROP POLICY IF EXISTS "faculty_admin_all" ON public.faculty;
CREATE POLICY "faculty_admin_all"
  ON public.faculty
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Subjects: admin can view and manage all subjects across teachers
DROP POLICY IF EXISTS "subjects_admin_all" ON public.subjects;
CREATE POLICY "subjects_admin_all"
  ON public.subjects
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Schedules: admin can view and manage all schedules across teachers
DROP POLICY IF EXISTS "schedules_admin_all" ON public.schedules;
CREATE POLICY "schedules_admin_all"
  ON public.schedules
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3. Admin RPC: Create a new teacher (auth.users + auth.identities + public.faculty)
--    Runs with SECURITY DEFINER so the admin stays logged in and does not need
--    a service_role key in frontend JavaScript.
CREATE OR REPLACE FUNCTION public.admin_create_teacher(
  p_teacher_id text,
  p_full_name text,
  p_contact_email text,
  p_department text,
  p_designation text,
  p_password text,
  p_phone text DEFAULT '',
  p_experience integer DEFAULT 0
)
RETURNS public.faculty
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_teacher_id text := UPPER(TRIM(COALESCE(p_teacher_id, '')));
  v_full_name text := TRIM(COALESCE(p_full_name, ''));
  v_contact_email text := TRIM(COALESCE(p_contact_email, ''));
  v_department text := TRIM(COALESCE(p_department, ''));
  v_designation text := TRIM(COALESCE(p_designation, ''));
  v_phone text := TRIM(COALESCE(p_phone, ''));
  v_experience integer := GREATEST(COALESCE(p_experience, 0), 0);
  v_auth_email text;
  v_user_id uuid := gen_random_uuid();
  v_faculty public.faculty;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: administrator privileges required.';
  END IF;

  IF v_teacher_id = '' OR v_full_name = '' OR v_contact_email = '' OR v_department = '' OR v_designation = '' THEN
    RAISE EXCEPTION 'Teacher ID, Full Name, Contact Email, Department, and Designation are required.';
  END IF;

  IF p_password IS NULL OR char_length(p_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.faculty WHERE UPPER(TRIM(teacher_id)) = v_teacher_id) THEN
    RAISE EXCEPTION 'Teacher ID % already exists.', v_teacher_id
      USING ERRCODE = '23505';
  END IF;

  v_auth_email := LOWER(v_teacher_id) || '@faculty.college.edu';

  IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_auth_email) THEN
    RAISE EXCEPTION 'An auth account for % already exists.', v_teacher_id
      USING ERRCODE = '23505';
  END IF;

  IF EXISTS (SELECT 1 FROM public.faculty WHERE LOWER(TRIM(email)) = LOWER(v_contact_email)) THEN
    RAISE EXCEPTION 'Contact email % is already assigned to another teacher.', v_contact_email
      USING ERRCODE = '23505';
  END IF;

  IF v_phone <> '' AND EXISTS (
    SELECT 1
    FROM public.faculty
    WHERE regexp_replace(TRIM(COALESCE(phone, '')), '[\s()-]+', '', 'g') =
          regexp_replace(v_phone, '[\s()-]+', '', 'g')
  ) THEN
    RAISE EXCEPTION 'Phone number % is already assigned to another teacher.', v_phone
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_auth_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('teacher_id', v_teacher_id, 'full_name', v_full_name),
    now(),
    now(),
    '', '', '', ''
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  )
  VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_auth_email),
    'email',
    now(),
    now(),
    now()
  );

  INSERT INTO public.faculty (
    id,
    teacher_id,
    full_name,
    email,
    phone,
    department,
    designation,
    experience
  )
  VALUES (
    v_user_id,
    v_teacher_id,
    v_full_name,
    v_contact_email,
    v_phone,
    v_department,
    v_designation,
    v_experience
  )
  RETURNING * INTO v_faculty;

  RETURN v_faculty;
END;
$$;

-- 4. Admin RPC: Remove a teacher (deletes from auth.users and cascades to faculty, subjects, schedules)
CREATE OR REPLACE FUNCTION public.admin_delete_teacher(p_faculty_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: administrator privileges required.';
  END IF;

  IF p_faculty_id IS NULL THEN
    RAISE EXCEPTION 'Faculty ID is required.';
  END IF;

  IF p_faculty_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot delete your own active admin account.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.faculty WHERE id = p_faculty_id) THEN
    RAISE EXCEPTION 'Teacher record not found.';
  END IF;

  DELETE FROM auth.users WHERE id = p_faculty_id;
END;
$$;

-- 5. Admin RPC: Reset a teacher's login password
CREATE OR REPLACE FUNCTION public.admin_reset_teacher_password(
  p_faculty_id uuid,
  p_new_password text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: administrator privileges required.';
  END IF;

  IF p_new_password IS NULL OR char_length(p_new_password) < 6 THEN
    RAISE EXCEPTION 'New password must be at least 6 characters.';
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(p_new_password, gen_salt('bf')),
      updated_at = now()
  WHERE id = p_faculty_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auth account not found for this teacher.';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_teacher(text, text, text, text, text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_teacher(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_teacher_password(uuid, text) TO authenticated;

-- 6. Default Admin Account (Email: admin@college.edu | Password: Admin@123)
--    Change the password after first login or customize before running.
INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  email_change,
  email_change_token_new,
  recovery_token
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000001',
  'authenticated',
  'authenticated',
  'admin@college.edu',
  crypt('Admin@123', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
  '{"full_name":"System Administrator"}'::jsonb,
  now(),
  now(),
  '', '', '', ''
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (
  id,
  user_id,
  provider_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
)
VALUES (
  gen_random_uuid(),
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  '{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@college.edu"}'::jsonb,
  'email',
  now(),
  now(),
  now()
)
ON CONFLICT DO NOTHING;
