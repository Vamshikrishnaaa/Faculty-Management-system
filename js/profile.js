// ============================================================================
// My Profile Module (profile.js)
// Displays the logged-in teacher's profile and saves allowed edits to Supabase.
// Teacher ID is read-only both in the UI and protected by database triggers.
// ============================================================================

let currentTeacherProfile = null;

document.addEventListener("DOMContentLoaded", async function () {
  const teacher = await requireAuth();
  if (!teacher) return;

  currentTeacherProfile = teacher;
  populateProfileUI(teacher);

  // Live preview when Profile Photo URL changes
  document.getElementById("profilePhoto").addEventListener("input", function (e) {
    renderAvatar(
      document.getElementById("fullName").value || teacher.full_name,
      e.target.value.trim()
    );
  });

  // Reset form back to last saved database values
  document.getElementById("resetProfileBtn").addEventListener("click", function () {
    clearAlert("profileAlert");
    populateProfileUI(currentTeacherProfile);
  });

  // Save profile changes
  document.getElementById("profileForm").addEventListener("submit", handleProfileSave);
});

/**
 * Fills the profile banner and form inputs with the teacher's data.
 */
function populateProfileUI(teacher) {
  document.getElementById("bannerFullName").textContent = teacher.full_name;
  document.getElementById("bannerRole").textContent =
    teacher.designation + " • " + teacher.department;
  document.getElementById("bannerTeacherId").textContent =
    "Teacher ID: " + teacher.teacher_id;

  document.getElementById("teacherId").value = teacher.teacher_id;
  document.getElementById("fullName").value = teacher.full_name || "";
  document.getElementById("email").value = teacher.email || "";
  document.getElementById("phone").value = teacher.phone || "";
  document.getElementById("department").value = teacher.department || "";
  document.getElementById("designation").value = teacher.designation || "";
  document.getElementById("qualification").value = teacher.qualification || "";
  document.getElementById("specialization").value = teacher.specialization || "";
  document.getElementById("experience").value =
    teacher.experience !== undefined && teacher.experience !== null ? teacher.experience : 0;
  document.getElementById("profilePhoto").value = teacher.profile_photo || "";

  renderAvatar(teacher.full_name, teacher.profile_photo);
}

/**
 * Renders either the teacher's profile photo or their initials as fallback.
 */
function renderAvatar(fullName, photoUrl) {
  const wrapper = document.getElementById("profileAvatarWrapper");
  wrapper.innerHTML = "";

  if (photoUrl) {
    const img = document.createElement("img");
    img.src = photoUrl;
    img.alt = fullName + " profile photo";
    img.className = "profile-avatar";
    img.onerror = function () {
      renderInitialsAvatar(wrapper, fullName);
    };
    wrapper.appendChild(img);
  } else {
    renderInitialsAvatar(wrapper, fullName);
  }
}

function renderInitialsAvatar(wrapper, fullName) {
  const parts = (fullName || "F").trim().split(/\s+/);
  const initials =
    parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : parts[0].slice(0, 2).toUpperCase();

  wrapper.innerHTML = '<div class="profile-avatar">' + escapeHtml(initials) + "</div>";
}

/**
 * Validates and submits profile updates to Supabase.
 */
async function handleProfileSave(event) {
  event.preventDefault();
  clearAlert("profileAlert");

  const fullName = document.getElementById("fullName").value.trim();
  const email = document.getElementById("email").value.trim();
  const phone = document.getElementById("phone").value.trim();
  const department = document.getElementById("department").value.trim();
  const designation = document.getElementById("designation").value.trim();
  const qualification = document.getElementById("qualification").value.trim();
  const specialization = document.getElementById("specialization").value.trim();
  const experienceVal = document.getElementById("experience").value;
  const experience = parseInt(experienceVal, 10);
  const profilePhoto = document.getElementById("profilePhoto").value.trim();

  // Form validation
  if (!fullName || !department || !designation) {
    showAlert(
      "profileAlert",
      "Full Name, Department, and Designation are required.",
      "error"
    );
    return;
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAlert("profileAlert", "Please enter a valid email address.", "error");
    return;
  }

  if (isNaN(experience) || experience < 0 || experience > 60) {
    showAlert(
      "profileAlert",
      "Years of Experience must be a number between 0 and 60.",
      "error"
    );
    return;
  }

  if (profilePhoto && !/^https?:\/\/.+/i.test(profilePhoto)) {
    showAlert(
      "profileAlert",
      "Profile Photo URL must start with http:// or https:// (or leave it empty).",
      "error"
    );
    return;
  }

  const saveBtn = document.getElementById("saveProfileBtn");
  setButtonLoading(saveBtn, true, "Saving...", "Save Changes");

  try {
    const updates = {
      full_name: fullName,
      email: email,
      phone: phone,
      department: department,
      designation: designation,
      qualification: qualification,
      specialization: specialization,
      experience: experience,
      profile_photo: profilePhoto,
    };

    const { data, error } = await supabaseClient
      .from("faculty")
      .update(updates)
      .eq("id", currentTeacherProfile.id)
      .select()
      .single();

    if (error) throw error;

    currentTeacherProfile = data;
    populateProfileUI(data);
    document.getElementById("sidebarTeacherName").textContent = data.full_name;
    showAlert("profileAlert", "Profile updated successfully!", "success");
  } catch (err) {
    console.error("Profile update error:", err);
    showAlert(
      "profileAlert",
      getFriendlyDbError(err, "Could not update profile:"),
      "error"
    );
  } finally {
    setButtonLoading(saveBtn, false, "Saving...", "Save Changes");
  }
}
