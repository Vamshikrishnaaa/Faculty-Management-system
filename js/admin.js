// ============================================================================
// Admin Panel Logic
// Manages faculty directory, adding/removing teachers, password resets,
// and inspecting teacher subjects & schedules.
// ============================================================================

let allTeachers = [];
let allSubjects = [];
let allSchedules = [];
let inspectedTeacher = null;

/**
 * Verifies that the current Supabase session belongs to an administrator.
 * Redirects to admin-login.html if unauthenticated or not an admin.
 */
async function requireAdminAuth() {
  if (!isSupabaseConfigured() || !supabaseClient) {
    window.location.href = "admin-login.html";
    return null;
  }

  const { data: sessionData, error } = await supabaseClient.auth.getSession();
  if (error || !sessionData.session) {
    window.location.href = "admin-login.html";
    return null;
  }

  const user = sessionData.session.user;
  const isAdmin = user && user.app_metadata && user.app_metadata.role === "admin";
  if (!isAdmin) {
    await supabaseClient.auth.signOut();
    window.location.href = "admin-login.html";
    return null;
  }

  setupAdminNavigation(user);
  return user;
}

/**
 * Sets up the mobile sidebar drawer, sidebar user info, and admin logout.
 */
function setupAdminNavigation(user) {
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");
  const menuBtn = document.getElementById("menuToggleBtn");
  const logoutBtn = document.getElementById("adminLogoutBtn");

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
    logoutBtn.addEventListener("click", async function () {
      if (supabaseClient) {
        await supabaseClient.auth.signOut();
      }
      window.location.href = "admin-login.html";
    });
  }

  const nameEl = document.getElementById("adminSidebarName");
  const emailEl = document.getElementById("adminSidebarEmail");
  if (nameEl) {
    nameEl.textContent =
      (user.user_metadata && user.user_metadata.full_name) || "Administrator";
  }
  if (emailEl) {
    emailEl.textContent = user.email || "admin@college.edu";
  }
}

/**
 * Loads all faculty, subjects, and schedules from Supabase.
 */
async function loadAdminData() {
  const loadingEl = document.getElementById("teachersLoading");
  const emptyEl = document.getElementById("teachersEmpty");
  const tableWrapper = document.getElementById("teachersTableWrapper");

  if (loadingEl) loadingEl.style.display = "flex";
  if (emptyEl) emptyEl.style.display = "none";
  if (tableWrapper) tableWrapper.style.display = "none";

  const [facultyRes, subjectsRes, schedulesRes] = await Promise.all([
    supabaseClient.from("faculty").select("*").order("teacher_id", { ascending: true }),
    supabaseClient.from("subjects").select("*").order("subject_code", { ascending: true }),
    supabaseClient.from("schedules").select("*").order("start_time", { ascending: true }),
  ]);

  if (loadingEl) loadingEl.style.display = "none";

  if (facultyRes.error) {
    showAlert(
      "adminAlert",
      "Could not load faculty data: " + facultyRes.error.message + ". Make sure supabase/admin_setup.sql has been executed.",
      "error"
    );
    return;
  }

  allTeachers = facultyRes.data || [];
  allSubjects = subjectsRes.data || [];
  allSchedules = schedulesRes.data || [];

  updateSummaryStats();
  populateDepartmentFilter();
  renderTeachersTable();

  if (inspectedTeacher) {
    const refreshed = allTeachers.find((t) => t.id === inspectedTeacher.id);
    if (refreshed) {
      openTeacherInspector(refreshed);
    } else {
      closeTeacherInspector();
    }
  }
}

/**
 * Computes and displays top-level system stats.
 */
function updateSummaryStats() {
  const departments = new Set(
    allTeachers.map((t) => (t.department || "").trim()).filter(Boolean)
  );
  const totalHours = allSchedules.reduce(
    (sum, item) => sum + calculateHours(item.start_time, item.end_time),
    0
  );

  document.getElementById("statTotalTeachers").textContent = allTeachers.length;
  document.getElementById("statTotalDepartments").textContent = departments.size;
  document.getElementById("statTotalSubjects").textContent = allSubjects.length;
  document.getElementById("statTotalHours").textContent = formatHoursLabel(totalHours);
}

/**
 * Populates the department filter dropdown from loaded teachers.
 */
function populateDepartmentFilter() {
  const select = document.getElementById("departmentFilterSelect");
  if (!select) return;

  const currentVal = select.value;
  const departments = Array.from(
    new Set(allTeachers.map((t) => (t.department || "").trim()).filter(Boolean))
  ).sort();

  select.innerHTML = '<option value="">All Departments</option>';
  departments.forEach((dept) => {
    const opt = document.createElement("option");
    opt.value = dept;
    opt.textContent = dept;
    select.appendChild(opt);
  });

  if (departments.includes(currentVal)) {
    select.value = currentVal;
  }
}

/**
 * Renders the filtered teachers table.
 */
function renderTeachersTable() {
  const tbody = document.getElementById("teachersTableBody");
  const emptyEl = document.getElementById("teachersEmpty");
  const tableWrapper = document.getElementById("teachersTableWrapper");
  const searchVal = (document.getElementById("teacherSearchInput")?.value || "")
    .trim()
    .toLowerCase();
  const deptVal = document.getElementById("departmentFilterSelect")?.value || "";

  const filtered = allTeachers.filter((t) => {
    const matchesDept = !deptVal || t.department === deptVal;
    const matchesSearch =
      !searchVal ||
      (t.teacher_id || "").toLowerCase().includes(searchVal) ||
      (t.full_name || "").toLowerCase().includes(searchVal) ||
      (t.email || "").toLowerCase().includes(searchVal);
    return matchesDept && matchesSearch;
  });

  if (!filtered.length) {
    if (tableWrapper) tableWrapper.style.display = "none";
    if (emptyEl) emptyEl.style.display = "block";
    return;
  }

  if (emptyEl) emptyEl.style.display = "none";
  if (tableWrapper) tableWrapper.style.display = "block";

  tbody.innerHTML = filtered
    .map((teacher) => {
      const subjectCount = allSubjects.filter(
        (s) => s.teacher_id === teacher.teacher_id
      ).length;
      const weeklyHours = allSchedules
        .filter((sc) => sc.teacher_id === teacher.teacher_id)
        .reduce((sum, sc) => sum + calculateHours(sc.start_time, sc.end_time), 0);

      return `
        <tr>
          <td><span class="badge">${escapeHtml(teacher.teacher_id)}</span></td>
          <td><strong>${escapeHtml(teacher.full_name)}</strong></td>
          <td>${escapeHtml(teacher.department)}</td>
          <td>${escapeHtml(teacher.designation)}</td>
          <td>${escapeHtml(teacher.email)}</td>
          <td>${subjectCount}</td>
          <td>${escapeHtml(formatHoursLabel(weeklyHours))}</td>
          <td>
            <div style="display: flex; gap: 0.4rem; flex-wrap: wrap;">
              <button type="button" class="btn btn-secondary btn-sm inspect-teacher-btn" data-id="${escapeHtml(teacher.id)}">
                Inspect
              </button>
              <button type="button" class="btn btn-danger btn-sm remove-teacher-btn" data-id="${escapeHtml(teacher.id)}" data-name="${escapeHtml(teacher.full_name)}" data-tid="${escapeHtml(teacher.teacher_id)}">
                Remove
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

/**
 * Opens the inspector panel for a specific teacher.
 */
function openTeacherInspector(teacher) {
  inspectedTeacher = teacher;
  const section = document.getElementById("teacherInspectorSection");
  if (!section) return;

  document.getElementById("inspectorTitle").textContent =
    teacher.full_name + " (" + teacher.teacher_id + ")";
  document.getElementById("inspectorSubtitle").textContent =
    teacher.email + " • " + teacher.department + " • " + teacher.designation;

  document.getElementById("editFacultyUuid").value = teacher.id;
  document.getElementById("editFullName").value = teacher.full_name || "";
  document.getElementById("editDepartment").value = teacher.department || "";
  document.getElementById("editDesignation").value = teacher.designation || "";
  document.getElementById("editPhone").value = teacher.phone || "";

  const teacherSubjects = allSubjects.filter(
    (s) => s.teacher_id === teacher.teacher_id
  );
  const subjectsBody = document.getElementById("inspectorSubjectsBody");
  subjectsBody.innerHTML = teacherSubjects.length
    ? teacherSubjects
        .map(
          (s) => `
          <tr>
            <td><span class="badge">${escapeHtml(s.subject_code)}</span></td>
            <td>${escapeHtml(s.subject_name)}</td>
            <td>${escapeHtml(s.semester)}</td>
            <td>${escapeHtml(s.department)}</td>
          </tr>`
        )
        .join("")
    : '<tr><td colspan="4" style="text-align:center;color:var(--muted-text);">No subjects assigned yet.</td></tr>';

  const dayOrder = Object.fromEntries(DAYS_OF_WEEK.map((d, idx) => [d, idx]));
  const teacherSchedules = allSchedules
    .filter((sc) => sc.teacher_id === teacher.teacher_id)
    .sort((a, b) => (dayOrder[a.day] ?? 99) - (dayOrder[b.day] ?? 99));

  const schedulesBody = document.getElementById("inspectorSchedulesBody");
  schedulesBody.innerHTML = teacherSchedules.length
    ? teacherSchedules
        .map(
          (sc) => `
          <tr>
            <td><strong>${escapeHtml(sc.day)}</strong></td>
            <td>${escapeHtml(formatTimeDisplay(sc.start_time))} - ${escapeHtml(formatTimeDisplay(sc.end_time))}</td>
            <td>${escapeHtml(sc.subject_name)} ${sc.subject_code ? "(" + escapeHtml(sc.subject_code) + ")" : ""}</td>
            <td>${escapeHtml(sc.classroom)}</td>
            <td>${escapeHtml(sc.semester)}</td>
          </tr>`
        )
        .join("")
    : '<tr><td colspan="5" style="text-align:center;color:var(--muted-text);">No classes scheduled yet.</td></tr>';

  section.style.display = "block";
  section.scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeTeacherInspector() {
  inspectedTeacher = null;
  const section = document.getElementById("teacherInspectorSection");
  if (section) section.style.display = "none";
}

/**
 * Handles creating a new teacher via the admin_create_teacher RPC.
 */
async function handleAddTeacher(event) {
  event.preventDefault();
  clearAlert("adminAlert");

  const teacherId = document.getElementById("newTeacherId").value.trim().toUpperCase();
  const fullName = document.getElementById("newFullName").value.trim();
  const contactEmail = document.getElementById("newEmail").value.trim();
  const department = document.getElementById("newDepartment").value.trim();
  const designation = document.getElementById("newDesignation").value.trim();
  const phone = document.getElementById("newPhone").value.trim();
  const experience = parseInt(document.getElementById("newExperience").value, 10) || 0;
  const password = document.getElementById("newPassword").value;
  const btn = document.getElementById("addTeacherBtn");

  if (!teacherId || !fullName || !contactEmail || !department || !designation) {
    showAlert("adminAlert", "Please fill in all required teacher fields.", "error");
    return;
  }

  if (!password || password.length < 6) {
    showAlert("adminAlert", "Initial password must be at least 6 characters.", "error");
    return;
  }

  if (/\s/.test(teacherId)) {
    showAlert("adminAlert", "Teacher ID cannot contain spaces.", "error");
    return;
  }

  const duplicateTeacherId = allTeachers.find(
    (t) => (t.teacher_id || "").trim().toUpperCase() === teacherId
  );
  if (duplicateTeacherId) {
    showAlert(
      "adminAlert",
      `Teacher ID "${teacherId}" already exists (${duplicateTeacherId.full_name}). Please use a unique Teacher ID.`,
      "error"
    );
    return;
  }

  const duplicateEmail = allTeachers.find(
    (t) => (t.email || "").trim().toLowerCase() === contactEmail.toLowerCase()
  );
  if (duplicateEmail) {
    showAlert(
      "adminAlert",
      `Contact email "${contactEmail}" is already assigned to ${duplicateEmail.full_name} (${duplicateEmail.teacher_id}).`,
      "error"
    );
    return;
  }

  const normalizedPhone = normalizePhone(phone);
  if (normalizedPhone) {
    const duplicatePhone = allTeachers.find(
      (t) => normalizePhone(t.phone || "") === normalizedPhone
    );
    if (duplicatePhone) {
      showAlert(
        "adminAlert",
        `Phone number "${phone}" is already assigned to ${duplicatePhone.full_name} (${duplicatePhone.teacher_id}).`,
        "error"
      );
      return;
    }
  }

  setButtonLoading(btn, true, "Adding Teacher...", "Add Teacher");

  try {
    const { error } = await supabaseClient.rpc("admin_create_teacher", {
      p_teacher_id: teacherId,
      p_full_name: fullName,
      p_contact_email: contactEmail,
      p_department: department,
      p_designation: designation,
      p_password: password,
      p_phone: phone,
      p_experience: experience,
    });

    if (error) {
      showAlert("adminAlert", getFriendlyDbError(error, "Failed to create teacher:"), "error");
      return;
    }

    document.getElementById("addTeacherForm").reset();
    showAlert(
      "adminAlert",
      `Teacher ${fullName} (${teacherId}) added successfully. They can now sign in with ID "${teacherId}".`,
      "success"
    );
    await loadAdminData();
  } finally {
    setButtonLoading(btn, false, "Adding Teacher...", "Add Teacher");
  }
}

/**
 * Handles removing a teacher via the admin_delete_teacher RPC.
 */
async function handleRemoveTeacher(facultyId, fullName, teacherId) {
  clearAlert("adminAlert");
  const confirmed = window.confirm(
    `Remove ${fullName} (${teacherId})?\n\nThis permanently deletes their login account, profile, subjects, and weekly schedules.`
  );
  if (!confirmed) return;

  const { error } = await supabaseClient.rpc("admin_delete_teacher", {
    p_faculty_id: facultyId,
  });

  if (error) {
    showAlert("adminAlert", error.message || "Failed to remove teacher.", "error");
    return;
  }

  showAlert("adminAlert", `Removed teacher ${fullName} (${teacherId}).`, "success");
  await loadAdminData();
}

/**
 * Handles updating a teacher's profile details from the inspector.
 */
async function handleEditTeacher(event) {
  event.preventDefault();
  clearAlert("adminAlert");

  const facultyId = document.getElementById("editFacultyUuid").value;
  const fullName = document.getElementById("editFullName").value.trim();
  const department = document.getElementById("editDepartment").value.trim();
  const designation = document.getElementById("editDesignation").value.trim();
  const phone = document.getElementById("editPhone").value.trim();
  const btn = document.getElementById("saveTeacherEditBtn");

  if (!facultyId || !fullName || !department || !designation) {
    showAlert("adminAlert", "Full Name, Department, and Designation are required.", "error");
    return;
  }

  const normalizedPhone = normalizePhone(phone);
  if (normalizedPhone) {
    const duplicatePhone = allTeachers.find(
      (t) => t.id !== facultyId && normalizePhone(t.phone || "") === normalizedPhone
    );
    if (duplicatePhone) {
      showAlert(
        "adminAlert",
        `Phone number "${phone}" is already assigned to ${duplicatePhone.full_name} (${duplicatePhone.teacher_id}).`,
        "error"
      );
      return;
    }
  }

  setButtonLoading(btn, true, "Saving...", "Save Changes");

  try {
    const { error } = await supabaseClient
      .from("faculty")
      .update({
        full_name: fullName,
        department: department,
        designation: designation,
        phone: phone,
      })
      .eq("id", facultyId);

    if (error) {
      showAlert("adminAlert", getFriendlyDbError(error, "Failed to update teacher:"), "error");
      return;
    }

    showAlert("adminAlert", "Teacher details updated.", "success");
    await loadAdminData();
  } finally {
    setButtonLoading(btn, false, "Saving...", "Save Changes");
  }
}

/**
 * Handles resetting a teacher's password via admin_reset_teacher_password RPC.
 */
async function handleResetTeacherPassword() {
  if (!inspectedTeacher) return;
  clearAlert("adminAlert");

  const newPassword = window.prompt(
    `Enter a new password (min 6 characters) for ${inspectedTeacher.full_name} (${inspectedTeacher.teacher_id}):`
  );
  if (newPassword === null) return;

  if (newPassword.length < 6) {
    showAlert("adminAlert", "Password must be at least 6 characters.", "error");
    return;
  }

  const { error } = await supabaseClient.rpc("admin_reset_teacher_password", {
    p_faculty_id: inspectedTeacher.id,
    p_new_password: newPassword,
  });

  if (error) {
    showAlert("adminAlert", error.message || "Failed to reset password.", "error");
    return;
  }

  showAlert(
    "adminAlert",
    `Password updated for ${inspectedTeacher.full_name} (${inspectedTeacher.teacher_id}).`,
    "success"
  );
}

// ============================================================================
// Page Initialization
// ============================================================================
document.addEventListener("DOMContentLoaded", async function () {
  const adminUser = await requireAdminAuth();
  if (!adminUser) return;

  await loadAdminData();

  document.getElementById("refreshAdminBtn")?.addEventListener("click", loadAdminData);
  document.getElementById("addTeacherForm")?.addEventListener("submit", handleAddTeacher);
  document.getElementById("editTeacherForm")?.addEventListener("submit", handleEditTeacher);
  document.getElementById("closeInspectorBtn")?.addEventListener("click", closeTeacherInspector);
  document
    .getElementById("resetTeacherPasswordBtn")
    ?.addEventListener("click", handleResetTeacherPassword);

  document.getElementById("teacherSearchInput")?.addEventListener("input", renderTeachersTable);
  document.getElementById("departmentFilterSelect")?.addEventListener("change", renderTeachersTable);

  document.getElementById("teachersTableBody")?.addEventListener("click", function (event) {
    const inspectBtn = event.target.closest(".inspect-teacher-btn");
    if (inspectBtn) {
      const teacher = allTeachers.find((t) => t.id === inspectBtn.dataset.id);
      if (teacher) openTeacherInspector(teacher);
      return;
    }

    const removeBtn = event.target.closest(".remove-teacher-btn");
    if (removeBtn) {
      handleRemoveTeacher(
        removeBtn.dataset.id,
        removeBtn.dataset.name,
        removeBtn.dataset.tid
      );
    }
  });
});
