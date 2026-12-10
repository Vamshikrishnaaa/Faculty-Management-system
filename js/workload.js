// ============================================================================
// My Workload Module (workload.js)
// Automatically computes weekly classes, total hours, subjects handled,
// daily teaching hours, and subject-wise workload from saved schedules.
// ============================================================================

document.addEventListener("DOMContentLoaded", async function () {
  const teacher = await requireAuth();
  if (!teacher) return;

  await loadWorkload(teacher.teacher_id);
});

/**
 * Loads schedules & subjects from Supabase and renders all workload metrics.
 */
async function loadWorkload(teacherId) {
  const dailyLoading = document.getElementById("dailyLoading");
  const dailyWrapper = document.getElementById("dailyTableWrapper");
  const subjectEmpty = document.getElementById("subjectWorkloadEmpty");
  const subjectWrapper = document.getElementById("subjectWorkloadWrapper");
  const summaryBox = document.getElementById("workloadSummaryBox");

  try {
    const [schedulesRes, subjectsRes] = await Promise.all([
      supabaseClient
        .from("schedules")
        .select("*")
        .eq("teacher_id", teacherId),
      supabaseClient
        .from("subjects")
        .select("id")
        .eq("teacher_id", teacherId),
    ]);

    if (schedulesRes.error) throw schedulesRes.error;
    if (subjectsRes.error) throw subjectsRes.error;

    const schedules = schedulesRes.data || [];
    const savedSubjectsCount = (subjectsRes.data || []).length;

    const metrics = computeWorkloadMetrics(schedules);

    // Update top summary cards
    document.getElementById("wlTotalClasses").textContent = metrics.totalClasses;
    document.getElementById("wlTotalHours").textContent =
      formatHoursLabel(metrics.totalHours);
    document.getElementById("wlSubjectsCount").textContent =
      metrics.subjectBreakdown.length;
    document.getElementById("wlSubjectsNote").textContent =
      savedSubjectsCount + " saved in My Subjects";

    // Render daily hours table
    renderDailyWorkload(metrics.dailyStats, metrics.maxDailyHours);
    dailyLoading.style.display = "none";
    dailyWrapper.style.display = "block";

    // Render weekly summary & subject-wise breakdown
    if (schedules.length === 0) {
      summaryBox.style.display = "none";
      subjectWrapper.style.display = "none";
      subjectEmpty.style.display = "block";
    } else {
      renderSubjectWorkload(metrics);
      summaryBox.style.display = "block";
      subjectWrapper.style.display = "block";
      subjectEmpty.style.display = "none";
    }
  } catch (err) {
    console.error("Workload load error:", err);
    showAlert("workloadAlert", "Failed to calculate workload: " + err.message, "error");
    dailyLoading.style.display = "none";
  }
}

/**
 * Pure calculation helper: computes total, daily, and per-subject workload.
 */
function computeWorkloadMetrics(schedules) {
  let totalHours = 0;

  // Initialize daily map Monday..Saturday
  const dailyMap = {};
  DAYS_OF_WEEK.forEach(function (day) {
    dailyMap[day] = { day: day, classes: 0, hours: 0 };
  });

  // Group by subject name + code + semester
  const subjectMap = {};

  schedules.forEach(function (cls) {
    const duration = calculateHours(cls.start_time, cls.end_time);
    totalHours += duration;

    if (dailyMap[cls.day]) {
      dailyMap[cls.day].classes += 1;
      dailyMap[cls.day].hours += duration;
    }

    const key =
      (cls.subject_code || "") +
      "|" +
      cls.subject_name.toLowerCase() +
      "|" +
      cls.semester;

    if (!subjectMap[key]) {
      subjectMap[key] = {
        subject_name: cls.subject_name,
        subject_code: cls.subject_code || "-",
        semester: cls.semester,
        classes: 0,
        hours: 0,
      };
    }
    subjectMap[key].classes += 1;
    subjectMap[key].hours += duration;
  });

  const dailyStats = DAYS_OF_WEEK.map(function (day) {
    return dailyMap[day];
  });

  let maxDailyHours = 0;
  let busiestDay = null;
  dailyStats.forEach(function (d) {
    if (d.hours > maxDailyHours) {
      maxDailyHours = d.hours;
      busiestDay = d;
    }
  });

  const subjectBreakdown = Object.values(subjectMap).sort(function (a, b) {
    return b.hours - a.hours;
  });

  return {
    totalClasses: schedules.length,
    totalHours: totalHours,
    dailyStats: dailyStats,
    maxDailyHours: maxDailyHours,
    busiestDay: busiestDay,
    subjectBreakdown: subjectBreakdown,
  };
}

/**
 * Populates the daily teaching hours table and visual distribution bars.
 */
function renderDailyWorkload(dailyStats, maxDailyHours) {
  const tbody = document.getElementById("dailyWorkloadBody");
  tbody.innerHTML = "";

  dailyStats.forEach(function (item) {
    const percent =
      maxDailyHours > 0 ? Math.round((item.hours / maxDailyHours) * 100) : 0;

    const row = document.createElement("tr");
    row.innerHTML =
      "<td><strong>" + escapeHtml(item.day) + "</strong></td>" +
      "<td>" + item.classes + "</td>" +
      "<td>" + escapeHtml(formatHoursLabel(item.hours)) + "</td>" +
      '<td><div class="bar-track"><div class="bar-fill" style="width: ' + percent + '%;"></div></div></td>';

    tbody.appendChild(row);
  });
}

/**
 * Populates the weekly workload summary text and subject breakdown table.
 */
function renderSubjectWorkload(metrics) {
  const avgPerDay = metrics.totalHours / 6;
  const busiestText = metrics.busiestDay
    ? metrics.busiestDay.day + " (" + formatHoursLabel(metrics.busiestDay.hours) + ")"
    : "N/A";

  document.getElementById("workloadSummaryText").innerHTML =
    "You have <strong>" +
    metrics.totalClasses +
    " scheduled classes</strong> totaling <strong>" +
    escapeHtml(formatHoursLabel(metrics.totalHours)) +
    "</strong> across <strong>" +
    metrics.subjectBreakdown.length +
    " subject(s)</strong> this week. Average load is <strong>" +
    escapeHtml(formatHoursLabel(avgPerDay)) +
    "</strong> per teaching day, with your busiest day on <strong>" +
    escapeHtml(busiestText) +
    "</strong>.";

  const tbody = document.getElementById("subjectWorkloadBody");
  tbody.innerHTML = "";

  metrics.subjectBreakdown.forEach(function (sub) {
    const row = document.createElement("tr");
    row.innerHTML =
      "<td><strong>" + escapeHtml(sub.subject_name) + "</strong></td>" +
      '<td><span class="badge badge-accent">' + escapeHtml(sub.subject_code) + "</span></td>" +
      "<td>" + escapeHtml(sub.semester) + "</td>" +
      "<td>" + sub.classes + "</td>" +
      "<td><strong>" + escapeHtml(formatHoursLabel(sub.hours)) + "</strong></td>";

    tbody.appendChild(row);
  });
}
