// ============================================================================
// Dashboard Module (dashboard.js)
// Loads live faculty summary, subject count, schedule count, weekly hours,
// and upcoming classes for ONLY the logged-in teacher.
// ============================================================================

document.addEventListener("DOMContentLoaded", async function () {
  const teacher = await requireAuth();
  if (!teacher) return;

  // Populate welcome header & identity summary
  document.getElementById("welcomeHeading").textContent =
    "Welcome, " + teacher.full_name;
  document.getElementById("facultySubtitle").textContent =
    teacher.designation + " • " + teacher.department;
  document.getElementById("dashTeacherId").textContent = teacher.teacher_id;
  document.getElementById("dashDepartment").textContent = teacher.department;
  document.getElementById("dashDesignation").textContent = teacher.designation;

  await loadDashboardData(teacher.teacher_id);
});

/**
 * Fetches subjects and schedules from Supabase and computes live stats.
 */
async function loadDashboardData(teacherId) {
  const loadingEl = document.getElementById("upcomingLoading");
  const emptyEl = document.getElementById("upcomingEmpty");
  const tableWrapper = document.getElementById("upcomingTableWrapper");

  try {
    // Run both queries in parallel for fast loading
    const [subjectsRes, schedulesRes] = await Promise.all([
      supabaseClient
        .from("subjects")
        .select("id")
        .eq("teacher_id", teacherId),
      supabaseClient
        .from("schedules")
        .select("*")
        .eq("teacher_id", teacherId),
    ]);

    if (subjectsRes.error) throw subjectsRes.error;
    if (schedulesRes.error) throw schedulesRes.error;

    const subjects = subjectsRes.data || [];
    const schedules = schedulesRes.data || [];

    // Calculate live statistics
    let totalWeeklyHours = 0;
    schedules.forEach(function (item) {
      totalWeeklyHours += calculateHours(item.start_time, item.end_time);
    });

    document.getElementById("statSubjects").textContent = subjects.length;
    document.getElementById("statClasses").textContent = schedules.length;
    document.getElementById("statHours").textContent =
      formatHoursLabel(totalWeeklyHours);

    // Render upcoming classes ordered from current day & time
    renderUpcomingClasses(schedules);
  } catch (err) {
    console.error("Dashboard load error:", err);
    showAlert(
      "dashboardAlert",
      "Failed to load dashboard statistics: " + err.message,
      "error"
    );
    loadingEl.style.display = "none";
    emptyEl.style.display = "none";
    tableWrapper.style.display = "none";
  }
}

/**
 * Orders classes starting from the current day of the week and current time,
 * wrapping around to next week, and displays up to 6 upcoming classes.
 */
function renderUpcomingClasses(schedules) {
  const loadingEl = document.getElementById("upcomingLoading");
  const emptyEl = document.getElementById("upcomingEmpty");
  const tableWrapper = document.getElementById("upcomingTableWrapper");
  const tableBody = document.getElementById("upcomingTableBody");

  loadingEl.style.display = "none";

  if (!schedules || schedules.length === 0) {
    emptyEl.style.display = "block";
    tableWrapper.style.display = "none";
    return;
  }

  const now = new Date();
  // Convert JS getDay() (0=Sun..6=Sat) to index in DAYS_OF_WEEK (0=Mon..5=Sat)
  const jsDay = now.getDay();
  const todayIndex = jsDay === 0 ? 6 : jsDay - 1; // Sunday treated as 6 (after Saturday)
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const sorted = schedules.slice().sort(function (a, b) {
    return getUpcomingSortScore(a, todayIndex, nowMinutes) -
           getUpcomingSortScore(b, todayIndex, nowMinutes);
  });

  const upcomingList = sorted.slice(0, 6);
  tableBody.innerHTML = "";

  upcomingList.forEach(function (cls) {
    const row = document.createElement("tr");
    const isToday = DAYS_OF_WEEK.indexOf(cls.day) === todayIndex;
    const dayBadge = isToday
      ? '<span class="badge badge-accent">' + escapeHtml(cls.day) + " (Today)</span>"
      : '<span class="badge">' + escapeHtml(cls.day) + "</span>";

    row.innerHTML =
      "<td>" + dayBadge + "</td>" +
      "<td>" + escapeHtml(formatTimeDisplay(cls.start_time)) + " - " + escapeHtml(formatTimeDisplay(cls.end_time)) + "</td>" +
      "<td><strong>" + escapeHtml(cls.subject_name) + "</strong></td>" +
      "<td>" + escapeHtml(cls.subject_code || "-") + "</td>" +
      "<td>" + escapeHtml(cls.classroom) + "</td>" +
      "<td>" + escapeHtml(cls.semester) + "</td>";

    tableBody.appendChild(row);
  });

  emptyEl.style.display = "none";
  tableWrapper.style.display = "block";
}

/**
 * Computes minutes until the next occurrence of a weekly class.
 */
function getUpcomingSortScore(scheduleItem, todayIndex, nowMinutes) {
  const itemDayIndex = DAYS_OF_WEEK.indexOf(scheduleItem.day);
  const startMins = timeToMinutes(scheduleItem.start_time);

  let dayDiff = itemDayIndex - todayIndex;
  if (dayDiff < 0 || (dayDiff === 0 && startMins < nowMinutes)) {
    dayDiff += 7;
  }
  return dayDiff * 1440 + startMins;
}
