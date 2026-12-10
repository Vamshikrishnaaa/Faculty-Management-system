-- ============================================================================
-- Faculty Management System - Sample Prototype Seed Data
-- Run this script AFTER schema.sql in your Supabase SQL Editor.
--
-- Sample Login Accounts:
--   1) Teacher ID: FAC101 | Password: Fac@101
--   2) Teacher ID: FAC102 | Password: Fac@102
--   3) Teacher ID: FAC103 | Password: Fac@103
-- ============================================================================

-- 1. Create sample authenticated users in auth.users & auth.identities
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
VALUES
  (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-1111-1111-111111111101',
    'authenticated',
    'authenticated',
    'fac101@faculty.college.edu',
    crypt('Fac@101', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"teacher_id":"FAC101","full_name":"Dr. Anita Sharma"}'::jsonb,
    now(),
    now(),
    '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-1111-1111-111111111102',
    'authenticated',
    'authenticated',
    'fac102@faculty.college.edu',
    crypt('Fac@102', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"teacher_id":"FAC102","full_name":"Prof. Rajesh Verma"}'::jsonb,
    now(),
    now(),
    '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-1111-1111-111111111103',
    'authenticated',
    'authenticated',
    'fac103@faculty.college.edu',
    crypt('Fac@103', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"teacher_id":"FAC103","full_name":"Ms. Priya Nair"}'::jsonb,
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
VALUES
  (
    gen_random_uuid(),
    '11111111-1111-1111-1111-111111111101',
    '11111111-1111-1111-1111-111111111101',
    '{"sub":"11111111-1111-1111-1111-111111111101","email":"fac101@faculty.college.edu"}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    gen_random_uuid(),
    '11111111-1111-1111-1111-111111111102',
    '11111111-1111-1111-1111-111111111102',
    '{"sub":"11111111-1111-1111-1111-111111111102","email":"fac102@faculty.college.edu"}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    gen_random_uuid(),
    '11111111-1111-1111-1111-111111111103',
    '11111111-1111-1111-1111-111111111103',
    '{"sub":"11111111-1111-1111-1111-111111111103","email":"fac103@faculty.college.edu"}'::jsonb,
    'email',
    now(),
    now(),
    now()
  )
ON CONFLICT DO NOTHING;

-- 2. Insert faculty profiles
INSERT INTO public.faculty (
  id, teacher_id, full_name, email, phone, department, designation,
  qualification, specialization, experience, profile_photo
)
VALUES
  (
    '11111111-1111-1111-1111-111111111101',
    'FAC101',
    'Dr. Anita Sharma',
    'anita.sharma@college.edu',
    '+91 98765 43210',
    'Computer Science',
    'Professor',
    'Ph.D. in Computer Science',
    'Database Systems & Cloud Computing',
    12,
    ''
  ),
  (
    '11111111-1111-1111-1111-111111111102',
    'FAC102',
    'Prof. Rajesh Verma',
    'rajesh.verma@college.edu',
    '+91 98111 22334',
    'Electronics & Communication',
    'Associate Professor',
    'M.Tech in VLSI Design',
    'Embedded Systems & IoT',
    9,
    ''
  ),
  (
    '11111111-1111-1111-1111-111111111103',
    'FAC103',
    'Ms. Priya Nair',
    'priya.nair@college.edu',
    '+91 98222 33445',
    'Mathematics',
    'Assistant Professor',
    'M.Sc. in Applied Mathematics',
    'Linear Algebra & Probability',
    5,
    ''
  )
ON CONFLICT (teacher_id) DO NOTHING;

-- 3. Insert sample subjects
INSERT INTO public.subjects (id, teacher_id, subject_name, subject_code, semester, department)
VALUES
  ('22222222-2222-2222-2222-222222222101', 'FAC101', 'Database Management Systems', 'CS401', 'Semester 4', 'Computer Science'),
  ('22222222-2222-2222-2222-222222222102', 'FAC101', 'Web Application Development', 'CS502', 'Semester 5', 'Computer Science'),
  ('22222222-2222-2222-2222-222222222103', 'FAC101', 'Cloud Computing Fundamentals', 'CS603', 'Semester 6', 'Computer Science'),

  ('22222222-2222-2222-2222-222222222201', 'FAC102', 'Digital Electronics', 'EC301', 'Semester 3', 'Electronics & Communication'),
  ('22222222-2222-2222-2222-222222222202', 'FAC102', 'Microcontrollers & IoT', 'EC504', 'Semester 5', 'Electronics & Communication'),

  ('22222222-2222-2222-2222-222222222301', 'FAC103', 'Engineering Mathematics II', 'MA201', 'Semester 2', 'Mathematics'),
  ('22222222-2222-2222-2222-222222222302', 'FAC103', 'Discrete Mathematics', 'MA302', 'Semester 3', 'Mathematics')
ON CONFLICT (id) DO NOTHING;

-- 4. Insert sample weekly schedules
INSERT INTO public.schedules (
  id, teacher_id, subject_id, subject_name, subject_code, day, start_time, end_time, classroom, semester
)
VALUES
  -- FAC101 (Dr. Anita Sharma)
  ('33333333-3333-3333-3333-333333333101', 'FAC101', '22222222-2222-2222-2222-222222222101', 'Database Management Systems', 'CS401', 'Monday',    '09:00', '10:00', 'Room 301', 'Semester 4'),
  ('33333333-3333-3333-3333-333333333102', 'FAC101', '22222222-2222-2222-2222-222222222102', 'Web Application Development', 'CS502', 'Monday',    '11:00', '12:30', 'Lab 2',    'Semester 5'),
  ('33333333-3333-3333-3333-333333333103', 'FAC101', '22222222-2222-2222-2222-222222222101', 'Database Management Systems', 'CS401', 'Wednesday', '10:00', '11:00', 'Room 301', 'Semester 4'),
  ('33333333-3333-3333-3333-333333333104', 'FAC101', '22222222-2222-2222-2222-222222222103', 'Cloud Computing Fundamentals',  'CS603', 'Thursday',  '14:00', '15:30', 'Room 405', 'Semester 6'),
  ('33333333-3333-3333-3333-333333333105', 'FAC101', '22222222-2222-2222-2222-222222222102', 'Web Application Development', 'CS502', 'Friday',    '09:30', '11:00', 'Lab 2',    'Semester 5'),

  -- FAC102 (Prof. Rajesh Verma)
  ('33333333-3333-3333-3333-333333333201', 'FAC102', '22222222-2222-2222-2222-222222222201', 'Digital Electronics',   'EC301', 'Tuesday',  '09:00', '10:30', 'Room 204', 'Semester 3'),
  ('33333333-3333-3333-3333-333333333202', 'FAC102', '22222222-2222-2222-2222-222222222202', 'Microcontrollers & IoT','EC504', 'Thursday', '10:00', '12:00', 'IoT Lab',  'Semester 5'),

  -- FAC103 (Ms. Priya Nair)
  ('33333333-3333-3333-3333-333333333301', 'FAC103', '22222222-2222-2222-2222-222222222301', 'Engineering Mathematics II', 'MA201', 'Monday',    '10:00', '11:00', 'Room 102', 'Semester 2'),
  ('33333333-3333-3333-3333-333333333302', 'FAC103', '22222222-2222-2222-2222-222222222302', 'Discrete Mathematics',       'MA302', 'Wednesday', '13:00', '14:30', 'Room 105', 'Semester 3')
ON CONFLICT (id) DO NOTHING;
