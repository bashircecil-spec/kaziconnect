import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

let services = null;
let user = null;
let applications = [];
let activeStatus = "All";

const careerCenterLink = document.createElement("a");
careerCenterLink.className = "dashboard-nav";
careerCenterLink.href = "index.html?view=career-center";
careerCenterLink.textContent = "Career centre";
document.querySelector(".dashboard-sidebar")?.append(careerCenterLink);

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function formatDate(value) {
  if (!value) return "Date not set";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? "Date not set"
    : date.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
}

function todayAsIsoDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function suggestedNextStep(status) {
  const nextSteps = {
    Applied: "Check the application status after a week and prepare for a screening call.",
    Interview: "Review the role, prepare examples and note any questions for the interviewer.",
    Offer: "Review the written terms and ask questions before accepting.",
    Rejected: "Record any feedback and carry useful lessons into your next application."
  };
  return nextSteps[status] || nextSteps.Applied;
}

function followUpLabel(value) {
  if (!value) return "Add a date to keep your next follow-up visible here.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00`))) {
    return "Review this follow-up date";
  }
  const today = todayAsIsoDate();
  if (value < today) return "Follow-up overdue";
  if (value === today) return "Follow up today";
  const days = Math.round((Date.parse(`${value}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86400000);
  return days <= 7 ? `Follow up in ${days} day${days === 1 ? "" : "s"}` : `Follow up on ${formatDate(value)}`;
}

function renderApplicationJourney(status) {
  if (status === "Rejected") {
    return '<p class="journey-closed">Application closed · use any feedback to plan your next application.</p>';
  }
  const stages = ["Applied", "Interview", "Offer"];
  const activeIndex = Math.max(0, stages.indexOf(status));
  return `<ol class="application-journey" aria-label="Application journey">${stages.map((stage, index) =>
    `<li class="${index < activeIndex ? "complete" : ""}${index === activeIndex ? " current" : ""}"><span>${index + 1}</span>${stage}</li>`
  ).join("")}</ol>`;
}

function renderStats() {
  const counts = {
    All: applications.length,
    Applied: applications.filter((item) => item.status === "Applied").length,
    Interview: applications.filter((item) => item.status === "Interview").length,
    Offer: applications.filter((item) => item.status === "Offer").length
  };
  document.getElementById("applicationStats").innerHTML = `
    <article class="stat-card active-stat"><span>Total applications</span><strong>${counts.All}</strong></article>
    <article class="stat-card"><span>Applied</span><strong>${counts.Applied}</strong></article>
    <article class="stat-card"><span>Interview stage</span><strong>${counts.Interview}</strong></article>
    <article class="stat-card"><span>Offers</span><strong>${counts.Offer}</strong></article>
  `;
}

function renderApplications() {
  const query = document.getElementById("applicationSearch").value.trim().toLowerCase();
  const filtered = applications.filter((item) => {
    const matchesStatus = activeStatus === "All" || item.status === activeStatus;
    const matchesQuery = !query || `${item.name} ${item.organization}`.toLowerCase().includes(query);
    return matchesStatus && matchesQuery;
  });

  document.getElementById("applicationList").innerHTML = filtered.length
    ? filtered.map((item) => `
      <article class="application-row tracked-application">
        <div class="tracked-application-main">
          <div class="application-info"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.organization)} · Applied ${formatDate(item.date)}</span></div>
          <select class="application-status-select" data-update-status="${escapeHtml(item.id)}" aria-label="Update status for ${escapeHtml(item.name)}">
            ${["Applied", "Interview", "Offer", "Rejected"].map((status) =>
              `<option value="${status}"${item.status === status ? " selected" : ""}>${status}</option>`
            ).join("")}
          </select>
          <button class="remove-application" type="button" data-remove="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">×</button>
        </div>
        <div class="application-follow-through">
          ${renderApplicationJourney(item.status)}
          <p><strong>Suggested next step:</strong> ${escapeHtml(suggestedNextStep(item.status))}</p>
          <label>Follow-up date
            <input type="date" value="${escapeHtml(item.followUpDate)}" data-update-followup="${escapeHtml(item.id)}" aria-label="Follow-up date for ${escapeHtml(item.name)}">
          </label>
          <span class="follow-up-status">${escapeHtml(followUpLabel(item.followUpDate))}</span>
        </div>
      </article>
    `).join("")
    : '<div class="application-empty">No applications match this view.</div>';

  document.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      const application = applications.find((item) => item.id === button.dataset.remove);
      if (!application || !window.confirm(`Remove "${application.name}" from your applications?`)) return;
      removeApplication(button.dataset.remove).catch((error) => {
        console.error("Could not remove application:", error);
        document.getElementById("applicationStatusNotice").textContent = firebaseErrorMessage(error);
      });
    });
  });

  document.querySelectorAll("[data-update-status]").forEach((select) => {
    select.addEventListener("change", () => {
      updateApplicationStatus(select.dataset.updateStatus, select.value, select).catch((error) => {
        console.error("Could not update application status:", error);
        document.getElementById("applicationStatusNotice").textContent = firebaseErrorMessage(error);
      });
    });
  });

  document.querySelectorAll("[data-update-followup]").forEach((input) => {
    input.addEventListener("change", () => {
      updateApplicationFollowUp(input.dataset.updateFollowup, input.value, input).catch((error) => {
        console.error("Could not save application follow-up date:", error);
        document.getElementById("applicationStatusNotice").textContent = firebaseErrorMessage(error);
      });
    });
  });
}

async function loadApplications() {
  const query = services.firestoreSdk.query(
    services.firestoreSdk.collection(services.db, "applications"),
    services.firestoreSdk.where("userId", "==", user.uid)
  );
  const snapshot = await services.firestoreSdk.getDocs(query);
  applications = snapshot.docs.map((document) => {
    const data = document.data();
    return {
      id: document.id,
      name: data.opportunityName || "Untitled opportunity",
      organization: data.organization || "Organization not specified",
      status: data.status || "Applied",
      date: data.applicationDate || "",
      followUpDate: data.followUpDate || ""
    };
  });
  renderStats();
  renderApplications();
}

async function removeApplication(id) {
  await services.firestoreSdk.deleteDoc(
    services.firestoreSdk.doc(services.db, "applications", id)
  );
  applications = applications.filter((item) => item.id !== id);
  renderStats();
  renderApplications();
  document.getElementById("applicationStatusNotice").textContent = "Application removed.";
}

async function updateApplicationStatus(id, status, select) {
  const application = applications.find((item) => item.id === id);
  if (!application) throw new Error("Application no longer appears in this list. Reload the page and try again.");
  if (application.status === status) return;
  const previousStatus = application.status;
  select.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "applications", id),
      { status, updatedAt: services.firestoreSdk.serverTimestamp() }
    );
    application.status = status;
    renderStats();
    renderApplications();
    document.getElementById("applicationStatusNotice").textContent =
      `Status updated to ${status} for ${application.name}.`;
  } catch (error) {
    select.value = previousStatus;
    throw error;
  } finally {
    if (select.isConnected) select.disabled = false;
  }
}

async function updateApplicationFollowUp(id, followUpDate, input) {
  const application = applications.find((item) => item.id === id);
  if (!application) throw new Error("Application no longer appears in this list. Reload the page and try again.");
  const previousDate = application.followUpDate;
  input.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "applications", id),
      { followUpDate, updatedAt: services.firestoreSdk.serverTimestamp() }
    );
    application.followUpDate = followUpDate;
    renderApplications();
    document.getElementById("applicationStatusNotice").textContent =
      followUpDate ? `Follow-up date saved for ${application.name}.` : `Follow-up date cleared for ${application.name}.`;
  } catch (error) {
    input.value = previousDate;
    throw error;
  } finally {
    if (input.isConnected) input.disabled = false;
  }
}

document.querySelectorAll("[data-status]").forEach((button) => {
  button.addEventListener("click", () => {
    activeStatus = button.dataset.status;
    document.querySelectorAll("[data-status]").forEach((tab) => tab.classList.remove("active"));
    button.classList.add("active");
    renderApplications();
  });
});

document.getElementById("applicationSearch").addEventListener("input", renderApplications);

document.getElementById("exportApplications").addEventListener("click", () => {
  if (!applications.length) {
    document.getElementById("applicationStatusNotice").textContent = "There are no applications to export.";
    return;
  }
  const rows = [
    ["Opportunity", "Organization", "Status", "Application date"],
    ...applications.map((item) => [item.name, item.organization, item.status, item.date])
  ];
  const csv = rows.map((row) =>
    row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")
  ).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "kaziconnect-applications.csv";
  link.click();
  URL.revokeObjectURL(url);
  document.getElementById("applicationStatusNotice").textContent =
    "Application history exported as CSV.";
});

const modal = document.getElementById("applicationModal");
function openApplicationModal() {
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  document.getElementById("applicationDate").value = today;
  document.getElementById("applicationFollowUpDate").value = "";
  modal.hidden = false;
  document.getElementById("applicationName").focus();
}

document.getElementById("openApplicationModal").addEventListener("click", openApplicationModal);
document.getElementById("closeApplicationModal").addEventListener("click", () => { modal.hidden = true; });
modal.addEventListener("click", (event) => {
  if (event.target === modal) modal.hidden = true;
});

document.getElementById("applicationForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const applicationForm = event.currentTarget;
  const name = document.getElementById("applicationName").value.trim();
  const organization = document.getElementById("applicationOrganization").value.trim();
  const status = document.getElementById("applicationStatus").value;
  const date = document.getElementById("applicationDate").value;
  const followUpDate = document.getElementById("applicationFollowUpDate").value;
  const feedback = document.getElementById("applicationFeedback");

  if (!name || !organization || !date) {
    feedback.textContent = "Please complete the required fields.";
    return;
  }

  const submitButton = applicationForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    await services.firestoreSdk.addDoc(
      services.firestoreSdk.collection(services.db, "applications"),
      {
        userId: user.uid,
        opportunityId: "manual-entry",
        opportunityName: name,
        organization,
        status,
        applicationDate: date,
        followUpDate,
        createdAt: services.firestoreSdk.serverTimestamp()
      }
    );
    applicationForm.reset();
    feedback.textContent = "Application saved to your Firebase account.";
    await loadApplications();
    document.getElementById("applicationStatusNotice").textContent = "Application saved to your Firebase account.";
    setTimeout(() => { modal.hidden = true; }, 700);
  } catch (error) {
    console.error("Could not save application:", error);
    feedback.textContent = firebaseErrorMessage(error);
  } finally {
    submitButton.disabled = false;
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") modal.hidden = true;
});

function activateDashboardTab(tabName, updateUrl) {
  const tab = document.querySelector(`[data-dashboard-tab="${CSS.escape(tabName)}"]`);
  const panel = document.querySelector(`[data-dashboard-panel="${CSS.escape(tabName)}"]`);
  if (!tab || !panel || tab.hidden) return false;
  document.querySelectorAll("[data-dashboard-tab]").forEach((item) => {
    const active = item === tab;
    item.classList.toggle("active", active);
    item.setAttribute("aria-selected", String(active));
    item.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll("[data-dashboard-panel]").forEach((item) => {
    item.hidden = item !== panel;
  });
  if (updateUrl) window.history.replaceState({}, "", `${window.location.pathname}${window.location.search}#${tabName}`);
  return true;
}

document.querySelectorAll("[data-dashboard-tab]").forEach((tab) => {
  tab.addEventListener("click", () => activateDashboardTab(tab.dataset.dashboardTab, true));
  tab.addEventListener("keydown", (event) => {
    const tabs = [...document.querySelectorAll("[data-dashboard-tab]:not([hidden])")];
    const currentIndex = tabs.indexOf(tab);
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    activateDashboardTab(nextTab.dataset.dashboardTab, true);
    nextTab.focus();
  });
});
activateDashboardTab(window.location.hash.slice(1) || "applications", false);

async function start() {
  const statusNotice = document.getElementById("applicationStatusNotice");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      statusNotice.textContent = "Firebase is not configured. Personal application data is unavailable.";
      document.getElementById("openApplicationModal").disabled = true;
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    services = session.services;
    user = session.user;
    const analyticsTab = document.querySelector('[data-dashboard-tab="analytics"]');
    if (analyticsTab) analyticsTab.hidden = session.role !== "admin";
    const requestedTab = window.location.hash.slice(1) || "applications";
    const analyticsAccessDenied = requestedTab === "analytics" && session.role !== "admin";
    if (!activateDashboardTab(requestedTab, false)) {
      activateDashboardTab("applications", false);
    }
    await loadApplications();
    statusNotice.textContent = analyticsAccessDenied
      ? "Platform analytics are restricted to administrator accounts."
      : "Applications are saved privately to your Firebase account.";
    const params = new URLSearchParams(window.location.search);
    const name = params.get("name");
    const organization = params.get("organization");
    if (name || organization) {
      document.getElementById("applicationName").value = name || "";
      document.getElementById("applicationOrganization").value = organization || "";
      openApplicationModal();
      window.history.replaceState({}, "", window.location.pathname);
    }
  } catch (error) {
    console.error("Could not load personal applications:", error);
    statusNotice.textContent = firebaseErrorMessage(error);
    document.getElementById("openApplicationModal").disabled = true;
  }
}

start();
