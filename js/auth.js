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
// Login Page Initialization (only runs when loginForm exists on the page)
// ============================================================================
document.addEventListener("DOMContentLoaded", async function () {
  const loginForm = document.getElementById("loginForm");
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

  // Toggle password visibility
  const togglePwdBtn = document.getElementById("togglePasswordBtn");
  const passwordInput = document.getElementById("password");
  if (togglePwdBtn && passwordInput) {
    togglePwdBtn.addEventListener("click", function () {
      const isHidden = passwordInput.type === "password";
      passwordInput.type = isHidden ? "text" : "password";
      togglePwdBtn.textContent = isHidden ? "Hide" : "Show";
    });
  }

  // Quick-fill buttons for sample prototype accounts
  const fillButtons = document.querySelectorAll(".fill-sample-btn");
  fillButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.getElementById("teacherId").value = btn.dataset.id;
      document.getElementById("password").value = btn.dataset.password;
      clearAlert("loginAlert");
    });
  });

  // Handle login submit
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

    // Client-side validation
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
          "Invalid Teacher ID or password. Please try again.",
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
});
