// ============================================================================
// My Schedule Module (schedule.js)
// Handles weekly schedule CRUD, subject auto-fill, weekly timetable rendering,
// and strict overlap / conflict detection for the logged-in teacher.
// ============================================================================

let scheduleTeacher = null;
let teacherSubjects = [];
let teacherSchedules = [];
let editingScheduleId = null;
let isSavingSchedule = false;

document.addEventListener("DOMContentLoaded", async function () {
  scheduleTeacher = await requireAuth();
  if (!scheduleTeacher) return;

  document.getElementById("subjectSelect").addEventListener("change", handleSubjectSelect);
  document.getElementById("scheduleForm").addEventListener("submit", handleScheduleSubmit);
  document.getElementById("cancelScheduleEditBtn").addEventListener("click", resetScheduleForm);

  await Promise.all([loadTeacherSubjects(), loadSchedules()]);
});

/**
 * Loads the teacher's saved subjects for the quick-pick dropdown.
 */
async function loadTeacherSubjects() {
  try {
    const { data, error } = await supabaseClient
      .from("subjects")
      .select("*")
      .eq("teacher_id", scheduleTeacher.teacher_id)
      .order("subject_name", { ascending: true });

    if (error) throw error;

    teacherSubjects = data || [];
    const select = document.getElementById("subjectSelect");
    select.innerHTML = '<option value="">-- Enter Manually or Pick Saved Subject --</option>';

    teacherSubjects.forEach(function (sub) {
      const option = document.createElement("option");
      option.value = sub.id;
      option.textContent = sub.subject_code + " - " + sub.subject_name + " (" + sub.semester + ")";
      select.appendChild(option);
    });
  } catch (err) {
    console.error("Load subjects dropdown error:", err);
  }
}

/**
 * Auto-fills Subject Name, Code, and Semester when choosing from My Subjects.
 */
function handleSubjectSelect(event) {
  const selectedId = event.target.value;
  if (!selectedId) return;

  const subject = teacherSubjects.find(function (item) {
    return item.id === selectedId;
  });
  if (!subject) return;

  document.getElementById("subjectName").value = subject.subject_name;
  document.getElementById("subjectCode").value = subject.subject_code;
  document.getElementById("semester").value = subject.semester;
}

/**
 * Loads all weekly schedules for the logged-in teacher.
 */
async function loadSchedules() {
  const loadingEl = document.getElementById("scheduleLoading");
  const gridEl = document.getElementById("timetableGrid");
  const countBadge = document.getElementById("scheduleCountBadge");

  loadingEl.style.display = "flex";
  gridEl.style.display = "none";

  try {
    const { data, error } = await supabaseClient
      .from("schedules")
      .select("*")
      .eq("teacher_id", scheduleTeacher.teacher_id)
      .order("start_time", { ascending: true });

    if (error) throw error;

    teacherSchedules = data || [];
    countBadge.textContent =
      teacherSchedules.length + (teacherSchedules.length === 1 ? " class" : " classes");

    renderWeeklyTimetable();
  } catch (err) {
    console.error("Load schedules error:", err);
    showAlert("scheduleAlert", "Failed to load schedules: " + err.message, "error");
    loadingEl.style.display = "none";
  }
}

/**
 * Renders Monday through Saturday columns in a clean weekly timetable layout.
 */
function renderWeeklyTimetable() {
  const loadingEl = document.getElementById("scheduleLoading");
  const gridEl = document.getElementById("timetableGrid");

  loadingEl.style.display = "none";
  gridEl.innerHTML = "";

  DAYS_OF_WEEK.forEach(function (dayName) {
    const dayColumn = document.createElement("div");
    dayColumn.className = "day-column";

    const header = document.createElement("div");
    header.className = "day-column-header";
    header.textContent = dayName;
    dayColumn.appendChild(header);

    const body = document.createElement("div");
    body.className = "day-column-body";

    const dayClasses = teacherSchedules
      .filter(function (item) {
        return item.day === dayName;
      })
      .sort(function (a, b) {
        return timeToMinutes(a.start_time) - timeToMinutes(b.start_time);
      });

    if (dayClasses.length === 0) {
      const emptyDay = document.createElement("p");
      emptyDay.style.fontSize = "0.82rem";
      emptyDay.style.color = "var(--muted-text)";
      emptyDay.style.textAlign = "center";
      emptyDay.style.marginTop = "1rem";
      emptyDay.textContent = "No classes";
      body.appendChild(emptyDay);
    } else {
      dayClasses.forEach(function (cls) {
        const slot = document.createElement("div");
        slot.className = "schedule-slot";
        slot.innerHTML =
          '<div class="schedule-slot-time">' +
            escapeHtml(formatTimeDisplay(cls.start_time)) + " - " + escapeHtml(formatTimeDisplay(cls.end_time)) +
          "</div>" +
          '<div class="schedule-slot-title">' + escapeHtml(cls.subject_name) + "</div>" +
          '<div class="schedule-slot-meta">' +
            (cls.subject_code ? escapeHtml(cls.subject_code) + " &middot; " : "") +
            escapeHtml(cls.classroom) + "<br>" +
            escapeHtml(cls.semester) +
          "</div>" +
          '<div class="schedule-slot-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm edit-schedule-btn" data-id="' + escapeHtml(cls.id) + '">Edit</button>' +
            '<button type="button" class="btn btn-danger btn-sm delete-schedule-btn" data-id="' + escapeHtml(cls.id) + '">Delete</button>' +
          "</div>";

        body.appendChild(slot);
      });
    }

    dayColumn.appendChild(body);
    gridEl.appendChild(dayColumn);
  });

  // Wire up Edit and Delete buttons inside timetable slots
  document.querySelectorAll(".edit-schedule-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      startEditSchedule(btn.dataset.id);
    });
  });

  document.querySelectorAll(".delete-schedule-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      deleteSchedule(btn.dataset.id);
    });
  });

  gridEl.style.display = "grid";
}

/**
 * Checks if a proposed schedule overlaps any existing class on the same day.
 * Back-to-back classes (e.g., 09:00-10:00 and 10:00-11:00) do NOT conflict.
 * @returns {object|null} The conflicting schedule item, or null if free.
 */
function findScheduleConflict(day, startTime, endTime, ignoreId, scheduleList) {
  const list = scheduleList || teacherSchedules;
  const newStart = timeToMinutes(startTime);
  const newEnd = timeToMinutes(endTime);

  for (let i = 0; i < list.length; i++) {
    const existing = list[i];
    if (ignoreId && existing.id === ignoreId) continue;
    if (existing.day !== day) continue;

    const existingStart = timeToMinutes(existing.start_time);
    const existingEnd = timeToMinutes(existing.end_time);

    if (newStart < existingEnd && newEnd > existingStart) {
      return existing;
    }
  }
  return null;
}

function formatScheduleConflictMessage(conflict, day, startTime, endTime, subjectCode) {
  const isExactSameSlot =
    timeToMinutes(conflict.start_time) === timeToMinutes(startTime) &&
    timeToMinutes(conflict.end_time) === timeToMinutes(endTime) &&
    (conflict.subject_code || "").trim().toUpperCase() === subjectCode;

  const prefix = isExactSameSlot ? "Duplicate schedule on " : "Schedule conflict on ";
  return (
    prefix +
    day +
    ": overlaps with " +
    conflict.subject_name +
    " (" +
    formatTimeDisplay(conflict.start_time) +
    " - " +
    formatTimeDisplay(conflict.end_time) +
    ")."
  );
}

/**
 * Validates and saves (add or update) a schedule entry in Supabase.
 */
async function handleScheduleSubmit(event) {
  event.preventDefault();
  if (isSavingSchedule) return;
  clearAlert("scheduleAlert");

  const subjectSelectValue = document.getElementById("subjectSelect").value || null;
  const subjectName = document.getElementById("subjectName").value.trim();
  const subjectCode = document.getElementById("subjectCode").value.trim().toUpperCase();
  const day = document.getElementById("dayOfWeek").value;
  const startTime = document.getElementById("startTime").value;
  const endTime = document.getElementById("endTime").value;
  const classroom = document.getElementById("classroom").value.trim();
  const semester = document.getElementById("semester").value;

  // Basic field validation
  if (!subjectName || !subjectCode || !day || !startTime || !endTime || !classroom || !semester) {
    showAlert("scheduleAlert", "Please fill in all required schedule fields.", "error");
    return;
  }

  // Time range validation
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    showAlert("scheduleAlert", "End Time must be later than Start Time.", "error");
    return;
  }

  // Overlap & duplicate slot detection for the same teacher
  const conflict = findScheduleConflict(day, startTime, endTime, editingScheduleId);
  if (conflict) {
    showAlert(
      "scheduleAlert",
      formatScheduleConflictMessage(conflict, day, startTime, endTime, subjectCode),
      "error"
    );
    return;
  }

  const saveBtn = document.getElementById("saveScheduleBtn");
  const defaultText = editingScheduleId ? "Update Schedule" : "Add Schedule";
  isSavingSchedule = true;
  setButtonLoading(saveBtn, true, "Saving...", defaultText);

  try {
    const { data: liveSchedules, error: liveFetchError } = await supabaseClient
      .from("schedules")
      .select("id, day, start_time, end_time, subject_name, subject_code")
      .eq("teacher_id", scheduleTeacher.teacher_id)
      .eq("day", day);

    if (liveFetchError) throw liveFetchError;

    const liveConflict = findScheduleConflict(
      day,
      startTime,
      endTime,
      editingScheduleId,
      liveSchedules || []
    );
    if (liveConflict) {
      showAlert(
        "scheduleAlert",
        formatScheduleConflictMessage(liveConflict, day, startTime, endTime, subjectCode),
        "error"
      );
      return;
    }

    const payload = {
      teacher_id: scheduleTeacher.teacher_id,
      subject_id: subjectSelectValue,
      subject_name: subjectName,
      subject_code: subjectCode,
      day: day,
      start_time: startTime,
      end_time: endTime,
      classroom: classroom,
      semester: semester,
    };

    if (editingScheduleId) {
      const { error } = await supabaseClient
        .from("schedules")
        .update(payload)
        .eq("id", editingScheduleId)
        .eq("teacher_id", scheduleTeacher.teacher_id);

      if (error) throw error;

      showAlert("scheduleAlert", "Schedule updated successfully!", "success");
    } else {
      const { error } = await supabaseClient
        .from("schedules")
        .insert(payload);

      if (error) throw error;

      showAlert("scheduleAlert", "Class added to your schedule!", "success");
    }

    resetScheduleForm();
    await loadSchedules();
  } catch (err) {
    console.error("Save schedule error:", err);
    showAlert("scheduleAlert", getFriendlyDbError(err, "Could not save schedule:"), "error");
  } finally {
    isSavingSchedule = false;
    setButtonLoading(
      saveBtn,
      false,
      "Saving...",
      editingScheduleId ? "Update Schedule" : "Add Schedule"
    );
  }
}

/**
 * Loads an existing schedule into the form for editing.
 */
function startEditSchedule(scheduleId) {
  const item = teacherSchedules.find(function (s) {
    return s.id === scheduleId;
  });
  if (!item) return;

  editingScheduleId = item.id;
  document.getElementById("subjectSelect").value = item.subject_id || "";
  document.getElementById("subjectName").value = item.subject_name;
  document.getElementById("subjectCode").value = item.subject_code || "";
  document.getElementById("dayOfWeek").value = item.day;
  document.getElementById("startTime").value = item.start_time.slice(0, 5);
  document.getElementById("endTime").value = item.end_time.slice(0, 5);
  document.getElementById("classroom").value = item.classroom;
  document.getElementById("semester").value = item.semester;

  document.getElementById("scheduleFormTitle").textContent = "Edit Scheduled Class";
  document.getElementById("saveScheduleBtn").textContent = "Update Schedule";
  document.getElementById("cancelScheduleEditBtn").style.display = "inline-flex";
  clearAlert("scheduleAlert");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/**
 * Resets the schedule form back to Add mode.
 */
function resetScheduleForm() {
  editingScheduleId = null;
  document.getElementById("scheduleForm").reset();
  document.getElementById("scheduleFormTitle").textContent = "Add Class to Schedule";
  document.getElementById("saveScheduleBtn").textContent = "Add Schedule";
  document.getElementById("cancelScheduleEditBtn").style.display = "none";
}

/**
 * Deletes a schedule entry after confirmation.
 */
async function deleteSchedule(scheduleId) {
  const item = teacherSchedules.find(function (s) {
    return s.id === scheduleId;
  });
  if (!item) return;

  const confirmed = window.confirm(
    'Delete "' + item.subject_name + '" on ' + item.day + " (" + formatTimeDisplay(item.start_time) + ")?"
  );
  if (!confirmed) return;

  clearAlert("scheduleAlert");

  try {
    const { error } = await supabaseClient
      .from("schedules")
      .delete()
      .eq("id", scheduleId)
      .eq("teacher_id", scheduleTeacher.teacher_id);

    if (error) throw error;

    if (editingScheduleId === scheduleId) {
      resetScheduleForm();
    }

    showAlert("scheduleAlert", "Schedule deleted successfully.", "success");
    await loadSchedules();
  } catch (err) {
    console.error("Delete schedule error:", err);
    showAlert("scheduleAlert", "Could not delete schedule: " + err.message, "error");
  }
}
