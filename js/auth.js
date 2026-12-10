// ============================================================================
// Authentication & Shared Helper Functions
// Used by login.html, index.html, and all authenticated portal pages.
// ============================================================================

const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Converts a Teacher ID (e.g. "FAC101") to its internal Supabase Auth email.
 * Contact email in the faculty profile can still be edited independently.
 */
function teacherIdToAuthEmail(teacherId) {
  return teacherId.trim().toLowerCase() + "@faculty.college.edu";
}

/**
 * Escapes HTML special characters to keep rendered text safe.
 */
function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Normalizes a phone number by trimming and stripping spaces/dashes/parentheses
 * for consistent duplicate comparison.
 */
function normalizePhone(phone) {
  return String(phone || "")
    .trim()
    .replace(/[\s()-]+/g, "");
}

/**
 * Converts Supabase / PostgreSQL duplicate and constraint errors into clear,
 * user-friendly messages while preserving custom validation messages.
 * @param {object} error
 * @param {string} [fallbackPrefix]
 * @returns {string}
 */
function getFriendlyDbError(error, fallbackPrefix) {
  const rawMessage = (error && error.message ? String(error.message) : "").trim();
  const code = error && error.code ? String(error.code) : "";
  const details = error && error.details ? String(error.details) : "";
  const combined = (rawMessage + " " + details).toLowerCase();

  if (code === "user_already_exists" || /user already registered/i.test(rawMessage)) {
    return "This Teacher ID is already registered. Please sign in or use a different Teacher ID.";
  }

  if (
    /already exists|already assigned|already registered|already scheduled|already in use|schedule conflict/i.test(
      rawMessage
    )
  ) {
    return rawMessage;
  }

  if (code === "23505" || /duplicate key|unique constraint/i.test(combined)) {
    if (combined.includes("teacher_id")) {
      return "Duplicate Teacher ID: this Teacher ID already exists.";
    }
    if (combined.includes("email")) {
      return "Duplicate email: this email address is already assigned to another teacher.";
    }
    if (combined.includes("phone")) {
      return "Duplicate phone number: this phone number is already assigned to another teacher.";
    }
    if (combined.includes("subject_code") || combined.includes("subjects")) {
      return "Duplicate subject: this subject code or subject already exists.";
    }
    if (combined.includes("schedules")) {
      return "Duplicate schedule: this class schedule already exists.";
    }
    return "Duplicate value: this record already exists.";
  }

  if (rawMessage) {
    return fallbackPrefix ? fallbackPrefix + " " + rawMessage : rawMessage;
  }

  return fallbackPrefix || "An unexpected error occurred.";
}

/**
 * Shows a status message in an alert container.
 * @param {string} elementId
 * @param {string} message
 * @param {"success"|"error"|"info"} type
 */
function showAlert(elementId, message, type = "info") {
  const box = document.getElementById(elementId);
  if (!box) return;
  box.textContent = message;
  box.className = "alert show alert-" + type;
}

/**
 * Hides an alert container.
 */
function clearAlert(elementId) {
  const box = document.getElementById(elementId);
  if (!box) return;
  box.textContent = "";
  box.className = "alert";
}

/**
 * Toggles a button's loading label and disabled state.
 */
function setButtonLoading(button, isLoading, loadingText, defaultText) {
  if (!button) return;
  button.disabled = isLoading;
  button.textContent = isLoading ? loadingText : defaultText;
}

/**
 * Converts "HH:MM" or "HH:MM:SS" into total minutes from midnight.
 */
function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const parts = timeStr.split(":");
  const hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  return hours * 60 + minutes;
}

/**
 * Calculates class duration in hours between startTime and endTime.
 */
function calculateHours(startTime, endTime) {
  const diffMinutes = timeToMinutes(endTime) - timeToMinutes(startTime);
  if (diffMinutes <= 0) return 0;
  return diffMinutes / 60;
}

/**
 * Formats a database time string ("14:30:00") into "02:30 PM".
 */
function formatTimeDisplay(timeStr) {
  if (!timeStr) return "";
  const parts = timeStr.split(":");
  let hour = parseInt(parts[0], 10);
  const minute = (parts[1] || "00").padStart(2, "0");
  const ampm = hour >= 12 ? "PM" : "AM";
  hour = hour % 12;
  if (hour === 0) hour = 12;
  return String(hour).padStart(2, "0") + ":" + minute + " " + ampm;
}

/**
 * Formats decimal hours cleanly (e.g. 4.5 -> "4.5 hrs").
 */
function formatHoursLabel(hours) {
  const rounded = Math.round(hours * 100) / 100;
  return rounded + (rounded === 1 ? " hr" : " hrs");
}

/**
 * Sets up the mobile sidebar drawer and logout button click handler.
 */
function setupPortalNavigation(teacher) {
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");
  const menuBtn = document.getElementById("menuToggleBtn");
  const logoutBtn = document.getElementById("logoutBtn");

  if (menuBtn && sidebar && overlay) {
    menuBtn.addEventListener("click", function () {
      sidebar.classList.toggle("open");
      overlay.classList.toggle("open");
    });

    overlay.addEventListener("click", function () {
      sidebar.classList.remove("open");
      overlay.classList.remove("open");
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", logoutUser);
  }

  // Show logged-in teacher name and Teacher ID in sidebar footer
  const sidebarNameEl = document.getElementById("sidebarTeacherName");
  const sidebarIdEl = document.getElementById("sidebarTeacherId");
  if (sidebarNameEl && teacher) {
    sidebarNameEl.textContent = teacher.full_name;
  }
  if (sidebarIdEl && teacher) {
    sidebarIdEl.textContent = "ID: " + teacher.teacher_id;
  }
}

/**
 * Protects internal portal pages.
 * Verifies the Supabase Auth session and loads ONLY the current teacher's profile.
 * Redirects to login.html if unauthenticated.
 * @returns {Promise<object|null>} The logged-in faculty record.
 */
async function requireAuth() {
  if (!isSupabaseConfigured() || !supabaseClient) {
    window.location.href = "login.html";
    return null;
  }

  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.href = "login.html";
    return null;
  }

  const userId = sessionData.session.user.id;

  const { data: teacher, error: profileError } = await supabaseClient
    .from("faculty")
    .select("*")
    .eq("id", userId)
    .single();

  if (profileError || !teacher) {
    await supabaseClient.auth.signOut();
    window.location.href = "login.html";
    return null;
  }

  setupPortalNavigation(teacher);
  return teacher;
}

/**
 * Signs out the current teacher and redirects to the login page.
 */
async function logoutUser() {
  if (supabaseClient) {
    await supabaseClient.auth.signOut();
  }
  window.location.href = "login.html";
}

// ============================================================================
// Login & Registration Page Initialization (only runs on login.html)
// ============================================================================
document.addEventListener("DOMContentLoaded", async function () {
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  if (!loginForm) return;

  // Warn immediately if Supabase URL/Key have not been pasted into js/supabase.js
  if (!isSupabaseConfigured() || !supabaseClient) {
    showAlert(
      "loginAlert",
      "Supabase is not configured yet. Open js/supabase.js and add your SUPABASE_URL and SUPABASE_ANON_KEY.",
      "error"
    );
  } else {
    // If already signed in, go straight to the dashboard
    const { data } = await supabaseClient.auth.getSession();
    if (data && data.session) {
      window.location.href = "dashboard.html";
      return;
    }
  }

  // Tab switching between Login and Create Account
  const tabLoginBtn = document.getElementById("tabLoginBtn");
  const tabRegisterBtn = document.getElementById("tabRegisterBtn");
  const sampleBox = document.getElementById("sampleAccountsBox");
  const authSubtitle = document.getElementById("authSubtitle");

  function switchAuthTab(mode) {
    clearAlert("loginAlert");
    const isLogin = mode === "login";
    loginForm.style.display = isLogin ? "block" : "none";
    if (registerForm) registerForm.style.display = isLogin ? "none" : "block";
    if (sampleBox) sampleBox.style.display = isLogin ? "block" : "none";

    if (tabLoginBtn) {
      tabLoginBtn.classList.toggle("active", isLogin);
      tabLoginBtn.setAttribute("aria-selected", String(isLogin));
    }
    if (tabRegisterBtn) {
      tabRegisterBtn.classList.toggle("active", !isLogin);
      tabRegisterBtn.setAttribute("aria-selected", String(!isLogin));
    }
    if (authSubtitle) {
      authSubtitle.textContent = isLogin
        ? "Sign in with your unique Teacher ID and password"
        : "Register a new faculty self-service account";
    }
  }

  if (tabLoginBtn && tabRegisterBtn) {
    tabLoginBtn.addEventListener("click", function () {
      switchAuthTab("login");
    });
    tabRegisterBtn.addEventListener("click", function () {
      switchAuthTab("register");
    });
  }

  // Toggle password visibility (Login & Register)
  function wirePasswordToggle(buttonId, inputId) {
    const btn = document.getElementById(buttonId);
    const input = document.getElementById(inputId);
    if (btn && input) {
      btn.addEventListener("click", function () {
        const isHidden = input.type === "password";
        input.type = isHidden ? "text" : "password";
        btn.textContent = isHidden ? "Hide" : "Show";
      });
    }
  }
  wirePasswordToggle("togglePasswordBtn", "password");
  wirePasswordToggle("toggleRegPasswordBtn", "regPassword");

  // Quick-fill buttons for sample prototype accounts
  const fillButtons = document.querySelectorAll(".fill-sample-btn");
  fillButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      switchAuthTab("login");
      document.getElementById("teacherId").value = btn.dataset.id;
      document.getElementById("password").value = btn.dataset.password;
      clearAlert("loginAlert");
    });
  });

  // Handle Login submit
  loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    clearAlert("loginAlert");

    if (!isSupabaseConfigured() || !supabaseClient) {
      showAlert(
        "loginAlert",
        "Please configure SUPABASE_URL and SUPABASE_ANON_KEY in js/supabase.js first.",
        "error"
      );
      return;
    }

    const teacherId = document.getElementById("teacherId").value.trim().toUpperCase();
    const password = document.getElementById("password").value;
    const submitBtn = document.getElementById("loginSubmitBtn");

    if (!teacherId) {
      showAlert("loginAlert", "Please enter your Teacher ID.", "error");
      return;
    }

    if (!password || password.length < 6) {
      showAlert(
        "loginAlert",
        "Please enter your password or PIN (minimum 6 characters).",
        "error"
      );
      return;
    }

    setButtonLoading(submitBtn, true, "Signing in...", "Login to Portal");

    try {
      const authEmail = teacherIdToAuthEmail(teacherId);
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: authEmail,
        password: password,
      });

      if (error || !data.session) {
        showAlert(
          "loginAlert",
          "Invalid Teacher ID or password. Please try again or switch to Create Account.",
          "error"
        );
        setButtonLoading(submitBtn, false, "Signing in...", "Login to Portal");
        return;
      }

      // Verify a matching faculty profile belongs to this authenticated user
      const { data: facultyRow, error: facultyError } = await supabaseClient
        .from("faculty")
        .select("teacher_id")
        .eq("id", data.session.user.id)
        .single();

      if (facultyError || !facultyRow || facultyRow.teacher_id !== teacherId) {
        await supabaseClient.auth.signOut();
        showAlert(
          "loginAlert",
          "Faculty profile verification failed for this Teacher ID.",
          "error"
        );
        setButtonLoading(submitBtn, false, "Signing in...", "Login to Portal");
        return;
      }

      window.location.href = "dashboard.html";
    } catch (err) {
      console.error("Login error:", err);
      showAlert(
        "loginAlert",
        "Unable to connect to Supabase. Please check your network and project keys.",
        "error"
      );
      setButtonLoading(submitBtn, false, "Signing in...", "Login to Portal");
    }
  });

  // Handle Create Account submit
  if (registerForm) {
    registerForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearAlert("loginAlert");

      if (!isSupabaseConfigured() || !supabaseClient) {
        showAlert(
          "loginAlert",
          "Please configure SUPABASE_URL and SUPABASE_ANON_KEY in js/supabase.js first.",
          "error"
        );
        return;
      }

      const teacherId = document.getElementById("regTeacherId").value.trim().toUpperCase();
      const fullName = document.getElementById("regFullName").value.trim();
      const contactEmail = document.getElementById("regEmail").value.trim();
      const department = document.getElementById("regDepartment").value.trim();
      const designation = document.getElementById("regDesignation").value.trim();
      const password = document.getElementById("regPassword").value;
      const submitBtn = document.getElementById("registerSubmitBtn");

      if (!/^[A-Z0-9_-]{3,20}$/.test(teacherId)) {
        showAlert(
          "loginAlert",
          "Teacher ID must be 3-20 characters using only letters, numbers, - or _ (e.g. FAC1111).",
          "error"
        );
        return;
      }

      if (!fullName || !department || !designation) {
        showAlert(
          "loginAlert",
          "Full Name, Department, and Designation are required.",
          "error"
        );
        return;
      }

      if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
        showAlert("loginAlert", "Please enter a valid contact email address.", "error");
        return;
      }

      if (!password || password.length < 6) {
        showAlert(
          "loginAlert",
          "Password / PIN must be at least 6 characters long.",
          "error"
        );
        return;
      }

      setButtonLoading(
        submitBtn,
        true,
        "Creating account...",
        "Create Faculty Account"
      );

      try {
        const authEmail = teacherIdToAuthEmail(teacherId);
        const { data, error } = await supabaseClient.auth.signUp({
          email: authEmail,
          password: password,
          options: {
            data: {
              self_registered: "true",
              teacher_id: teacherId,
              full_name: fullName,
              contact_email: contactEmail,
              department: department,
              designation: designation,
            },
          },
        });

        if (error) {
          const msg = error.message || "Unknown error";
          if (/rate limit/i.test(msg)) {
            showAlert(
              "loginAlert",
              "Supabase email rate limit exceeded (built-in mailer allows 2 emails/hour). Turn OFF 'Confirm email' under Supabase Dashboard -> Authentication -> Providers -> Email and click Save, or create your account via Supabase SQL Editor (see supabase/seed.sql).",
              "error"
            );
          } else if (
            error.code === "user_already_exists" ||
            /user already registered|already exists/i.test(msg)
          ) {
            showAlert(
              "loginAlert",
              'Teacher ID "' +
                teacherId +
                '" is already registered. Please sign in or use a different Teacher ID.',
              "error"
            );
          } else if (/database error saving new user/i.test(msg)) {
            showAlert(
              "loginAlert",
              'Could not create account: Teacher ID "' +
                teacherId +
                '" or contact email "' +
                contactEmail +
                '" may already be registered.',
              "error"
            );
          } else {
            showAlert("loginAlert", getFriendlyDbError(error, "Could not create account:"), "error");
          }
          setButtonLoading(submitBtn, false, "Creating account...", "Create Faculty Account");
          return;
        }

        // When Confirm Email is enabled, Supabase returns an empty identities array for existing users
        if (
          !data.session &&
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          showAlert(
            "loginAlert",
            'Teacher ID "' +
              teacherId +
              '" is already registered. Please sign in or use a different Teacher ID.',
            "error"
          );
          setButtonLoading(submitBtn, false, "Creating account...", "Create Faculty Account");
          return;
        }

        // If Supabase "Confirm email" is enabled, session will be null
        if (!data.session) {
          showAlert(
            "loginAlert",
            "Account created, but email confirmation is enabled in Supabase. Go to Supabase Dashboard -> Authentication -> Providers -> Email and turn OFF 'Confirm email' (and confirm or delete the pending user under Authentication -> Users).",
            "info"
          );
          setButtonLoading(submitBtn, false, "Creating account...", "Create Faculty Account");
          return;
        }

        // Verify trigger created the faculty row; if not, insert directly (requires faculty_insert_own policy)
        const { data: existingProfile } = await supabaseClient
          .from("faculty")
          .select("id")
          .eq("id", data.session.user.id)
          .maybeSingle();

        if (!existingProfile) {
          const { error: insertError } = await supabaseClient
            .from("faculty")
            .insert({
              id: data.session.user.id,
              teacher_id: teacherId,
              full_name: fullName,
              email: contactEmail,
              department: department,
              designation: designation,
            });

          if (insertError) {
            await supabaseClient.auth.signOut();
            showAlert(
              "loginAlert",
              getFriendlyDbError(
                insertError,
                "Auth user created, but profile insert failed:"
              ),
              "error"
            );
            setButtonLoading(submitBtn, false, "Creating account...", "Create Faculty Account");
            return;
          }
        }

        window.location.href = "dashboard.html";
      } catch (err) {
        console.error("Registration error:", err);
        showAlert(
          "loginAlert",
          "Unable to create account. Please check your connection and Supabase settings.",
          "error"
        );
        setButtonLoading(submitBtn, false, "Creating account...", "Create Faculty Account");
      }
    });
  }
});
