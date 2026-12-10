// ============================================================================
// My Subjects Module (subjects.js)
// Allows teachers to view, add, edit, and delete only their own subjects.
// ============================================================================

let currentTeacher = null;
let subjectsList = [];
let editingSubjectId = null;
let isSavingSubject = false;

function normalizeSubjectCode(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

function normalizeSubjectText(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function findDuplicateSubject(list, subjectCode, subjectName, semester, ignoreId) {
  const normCode = normalizeSubjectCode(subjectCode);
  const normName = normalizeSubjectText(subjectName);
  const normSem = normalizeSubjectText(semester);

  const duplicateCode = list.find(function (item) {
    if (ignoreId && item.id === ignoreId) return false;
    return normalizeSubjectCode(item.subject_code) === normCode;
  });

  if (duplicateCode) {
    return (
      'Duplicate subject code: "' +
      subjectCode +
      '" already exists (' +
      duplicateCode.subject_name +
      ")."
    );
  }

  const duplicateName = list.find(function (item) {
    if (ignoreId && item.id === ignoreId) return false;
    return (
      normalizeSubjectText(item.subject_name) === normName &&
      normalizeSubjectText(item.semester) === normSem
    );
  });

  if (duplicateName) {
    return (
      'Duplicate subject: "' +
      subjectName +
      '" is already added for ' +
      semester +
      "."
    );
  }

  return null;
}

document.addEventListener("DOMContentLoaded", async function () {
  currentTeacher = await requireAuth();
  if (!currentTeacher) return;

  // Prefill department with the teacher's department for convenience
  document.getElementById("department").value = currentTeacher.department || "";

  document.getElementById("subjectForm").addEventListener("submit", handleSubjectSubmit);
  document.getElementById("cancelEditBtn").addEventListener("click", resetSubjectForm);

  await loadSubjects();
});

/**
 * Fetches all subjects owned by the logged-in teacher from Supabase.
 */
async function loadSubjects() {
  const loadingEl = document.getElementById("subjectsLoading");
  const emptyEl = document.getElementById("subjectsEmpty");
  const tableWrapper = document.getElementById("subjectsTableWrapper");
  const countBadge = document.getElementById("subjectsCountBadge");

  loadingEl.style.display = "flex";
  tableWrapper.style.display = "none";
  emptyEl.style.display = "none";

  try {
    const { data, error } = await supabaseClient
      .from("subjects")
      .select("*")
      .eq("teacher_id", currentTeacher.teacher_id)
      .order("semester", { ascending: true })
      .order("subject_code", { ascending: true });

    if (error) throw error;

    subjectsList = data || [];
    countBadge.textContent =
      subjectsList.length + (subjectsList.length === 1 ? " subject" : " subjects");

    renderSubjectsTable();
  } catch (err) {
    console.error("Load subjects error:", err);
    showAlert("subjectsAlert", "Failed to load subjects: " + err.message, "error");
    loadingEl.style.display = "none";
  }
}

/**
 * Renders the subjects list into the HTML table.
 */
function renderSubjectsTable() {
  const loadingEl = document.getElementById("subjectsLoading");
  const emptyEl = document.getElementById("subjectsEmpty");
  const tableWrapper = document.getElementById("subjectsTableWrapper");
  const tableBody = document.getElementById("subjectsTableBody");

  loadingEl.style.display = "none";
  tableBody.innerHTML = "";

  if (subjectsList.length === 0) {
    emptyEl.style.display = "block";
    tableWrapper.style.display = "none";
    return;
  }

  subjectsList.forEach(function (sub) {
    const row = document.createElement("tr");
    row.innerHTML =
      '<td><span class="badge badge-accent">' + escapeHtml(sub.subject_code) + "</span></td>" +
      "<td><strong>" + escapeHtml(sub.subject_name) + "</strong></td>" +
      "<td>" + escapeHtml(sub.semester) + "</td>" +
      "<td>" + escapeHtml(sub.department) + "</td>" +
      '<td>' +
        '<div style="display:flex; gap:0.4rem;">' +
          '<button type="button" class="btn btn-secondary btn-sm edit-subject-btn" data-id="' + escapeHtml(sub.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-danger btn-sm delete-subject-btn" data-id="' + escapeHtml(sub.id) + '">Delete</button>' +
        "</div>" +
      "</td>";

    tableBody.appendChild(row);
  });

  // Wire up Edit and Delete buttons
  document.querySelectorAll(".edit-subject-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      startEditSubject(btn.dataset.id);
    });
  });

  document.querySelectorAll(".delete-subject-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      deleteSubject(btn.dataset.id);
    });
  });

  emptyEl.style.display = "none";
  tableWrapper.style.display = "block";
}

/**
 * Handles both creating a new subject and updating an existing one.
 */
async function handleSubjectSubmit(event) {
  event.preventDefault();
  if (isSavingSubject) return;
  clearAlert("subjectsAlert");

  const subjectName = document.getElementById("subjectName").value.trim().replace(/\s+/g, " ");
  const subjectCode = document.getElementById("subjectCode").value.trim().toUpperCase();
  const semester = document.getElementById("semester").value.trim();
  const department = document.getElementById("department").value.trim();

  if (!subjectName || !subjectCode || !semester || !department) {
    showAlert("subjectsAlert", "Please fill in all required subject fields.", "error");
    return;
  }

  const localDupError = findDuplicateSubject(
    subjectsList,
    subjectCode,
    subjectName,
    semester,
    editingSubjectId
  );
  if (localDupError) {
    showAlert("subjectsAlert", localDupError, "error");
    return;
  }

  const saveBtn = document.getElementById("saveSubjectBtn");
  const defaultLabel = editingSubjectId ? "Update Subject" : "Add Subject";
  isSavingSubject = true;
  setButtonLoading(saveBtn, true, "Saving...", defaultLabel);

  try {
    // Re-verify against live Supabase records to prevent duplicates from stale state or concurrent tabs
    const { data: liveSubjects, error: fetchError } = await supabaseClient
      .from("subjects")
      .select("id, subject_code, subject_name, semester")
      .eq("teacher_id", currentTeacher.teacher_id);

    if (fetchError) throw fetchError;

    const liveDupError = findDuplicateSubject(
      liveSubjects || [],
      subjectCode,
      subjectName,
      semester,
      editingSubjectId
    );
    if (liveDupError) {
      showAlert("subjectsAlert", liveDupError, "error");
      return;
    }

    if (editingSubjectId) {
      const { error } = await supabaseClient
        .from("subjects")
        .update({
          subject_name: subjectName,
          subject_code: subjectCode,
          semester: semester,
          department: department,
        })
        .eq("id", editingSubjectId)
        .eq("teacher_id", currentTeacher.teacher_id);

      if (error) throw error;

      showAlert("subjectsAlert", "Subject updated successfully!", "success");
    } else {
      const { error } = await supabaseClient
        .from("subjects")
        .insert({
          teacher_id: currentTeacher.teacher_id,
          subject_name: subjectName,
          subject_code: subjectCode,
          semester: semester,
          department: department,
        });

      if (error) throw error;

      showAlert("subjectsAlert", "Subject added successfully!", "success");
    }

    resetSubjectForm();
    await loadSubjects();
  } catch (err) {
    console.error("Save subject error:", err);
    showAlert("subjectsAlert", getFriendlyDbError(err, "Could not save subject:"), "error");
  } finally {
    isSavingSubject = false;
    setButtonLoading(
      saveBtn,
      false,
      "Saving...",
      editingSubjectId ? "Update Subject" : "Add Subject"
    );
  }
}

/**
 * Loads a selected subject into the form for editing.
 */
function startEditSubject(subjectId) {
  const subject = subjectsList.find(function (item) {
    return item.id === subjectId;
  });
  if (!subject) return;

  editingSubjectId = subject.id;
  document.getElementById("subjectName").value = subject.subject_name;
  document.getElementById("subjectCode").value = subject.subject_code;
  document.getElementById("semester").value = subject.semester;
  document.getElementById("department").value = subject.department;

  document.getElementById("subjectFormTitle").textContent = "Edit Subject";
  document.getElementById("saveSubjectBtn").textContent = "Update Subject";
  document.getElementById("cancelEditBtn").style.display = "inline-flex";
  clearAlert("subjectsAlert");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/**
 * Resets the subject form back to Add mode.
 */
function resetSubjectForm() {
  editingSubjectId = null;
  document.getElementById("subjectForm").reset();
  document.getElementById("department").value = currentTeacher.department || "";
  document.getElementById("subjectFormTitle").textContent = "Add New Subject";
  document.getElementById("saveSubjectBtn").textContent = "Add Subject";
  document.getElementById("cancelEditBtn").style.display = "none";
}

/**
 * Deletes a subject after confirmation.
 */
async function deleteSubject(subjectId) {
  const subject = subjectsList.find(function (item) {
    return item.id === subjectId;
  });
  if (!subject) return;

  const confirmed = window.confirm(
    'Are you sure you want to delete "' + subject.subject_name + '" (' + subject.subject_code + ")?"
  );
  if (!confirmed) return;

  clearAlert("subjectsAlert");

  try {
    const { error } = await supabaseClient
      .from("subjects")
      .delete()
      .eq("id", subjectId)
      .eq("teacher_id", currentTeacher.teacher_id);

    if (error) throw error;

    if (editingSubjectId === subjectId) {
      resetSubjectForm();
    }

    showAlert("subjectsAlert", "Subject deleted successfully.", "success");
    await loadSubjects();
  } catch (err) {
    console.error("Delete subject error:", err);
    showAlert("subjectsAlert", "Could not delete subject: " + err.message, "error");
  }
}
