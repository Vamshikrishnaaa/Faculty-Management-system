# Faculty Management System – Faculty Self-Service Portal

A simple, responsive self-service portal for college faculty members built with **HTML5**, **CSS3**, **Vanilla JavaScript**, and **Supabase** (PostgreSQL + Authentication + Row Level Security).

There is **no admin role or admin panel**. Each teacher logs in with their unique **Teacher ID** and password/PIN to manage their own profile, subjects, weekly schedule, and teaching workload.

---

## Project Structure

```
Faculty-Management-System/
├── index.html          # Session check & redirect
├── login.html          # Teacher ID + password/PIN login
├── dashboard.html      # Personalized overview & upcoming classes
├── profile.html        # View & edit personal details (Teacher ID locked)
├── subjects.html       # Add, edit, delete own subjects
├── schedule.html       # Weekly timetable & overlap prevention
├── workload.html       # Auto-calculated daily & weekly hours
├── css/
│   └── style.css       # Custom warm palette & responsive layout
├── js/
│   ├── supabase.js     # Supabase URL & Public Anon Key config
│   ├── auth.js         # Auth, route guard, and shared helper functions
│   ├── dashboard.js    # Live dashboard metrics & upcoming classes
│   ├── profile.js      # Faculty profile update logic
│   ├── subjects.js     # Subjects CRUD
│   ├── schedule.js     # Schedule CRUD + conflict detection
│   └── workload.js     # Workload & daily hours calculations
└── supabase/
    ├── schema.sql      # Tables, triggers, and Row Level Security policies
    └── seed.sql        # 3 sample faculty accounts + subjects + schedules
```

---

## Setup Instructions

### Step 1: Create a Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and create a free project.
2. Open your project dashboard and go to **SQL Editor**.

### Step 2: Run Database Schema & RLS
1. Open `supabase/schema.sql` from this project, copy its full contents, and paste it into the Supabase **SQL Editor**.
2. Click **Run**. This creates:
   - `faculty`, `subjects`, and `schedules` tables with foreign keys.
   - `get_my_teacher_id()` helper and Row Level Security (RLS) policies so each teacher can only access their own records.
   - Triggers preventing `teacher_id` modification, preventing overlapping schedules, and auto-creating a `faculty` profile row when a teacher registers via the **Create Account** tab.
3. **Important for Self-Registration**: In Supabase Dashboard go to **Authentication -> Providers -> Email** and turn **OFF** *"Confirm email"* so newly created Teacher IDs can sign in immediately without needing email inbox verification.

### Step 3: Insert Sample Teacher Accounts
1. Open `supabase/seed.sql`, copy its contents, and paste it into the Supabase **SQL Editor**.
2. Click **Run**. This creates 3 sample faculty accounts:

| Teacher ID | Password  | Name                | Department                  |
|------------|-----------|---------------------|-----------------------------|
| `FAC101`   | `Fac@101` | Dr. Anita Sharma    | Computer Science            |
| `FAC102`   | `Fac@102` | Prof. Rajesh Verma  | Electronics & Communication |
| `FAC103`   | `Fac@103` | Ms. Priya Nair      | Mathematics                 |

*(Note: Internally, Teacher IDs map to `<teacher_id_lowercase>@faculty.college.edu` in Supabase Auth so faculty can still freely edit their display contact email in My Profile.)*

### Step 4: Connect Frontend to Supabase
1. In your Supabase Dashboard, go to **Project Settings -> API**.
2. Copy your **Project URL** and **anon public** key (never use the `service_role` key).
3. Open `js/supabase.js` and replace the placeholders:
   ```js
   const SUPABASE_URL = "https://your-project-id.supabase.co";
   const SUPABASE_ANON_KEY = "your-public-anon-key";
   ```

### Step 5: Run Locally
Serve the `Faculty-Management-System` folder using any static web server (do not open `file://` directly, as browser storage/redirects work best over `http://localhost`):

- **Using Python (built-in):**
  ```powershell
  cd Faculty-Management-System
  python -m http.server 8000
  ```
  Then open `http://localhost:8000/login.html` in your browser.

- **Using VS Code Live Server:**
  Right-click `login.html` -> **Open with Live Server**.
