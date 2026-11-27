import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

let services = null;
let user = null;
let applications = [];
let activeStatus = "All";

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
      <article class="application-row">
        <div class="application-info"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.organization)}</span></div>
        <select class="application-status-select" data-update-status="${escapeHtml(item.id)}" aria-label="Update status for ${escapeHtml(item.name)}">
          ${["Applied", "Interview", "Offer", "Rejected"].map((status) =>
            `<option value="${status}"${item.status === status ? " selected" : ""}>${status}</option>`
          ).join("")}
        </select>
        <span class="application-date">${formatDate(item.date)}</span>
        <button class="remove-application" type="button" data-remove="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">×</button>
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
      date: data.applicationDate || ""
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

document.querySelectorAll("[data-status]").forEach((button) => {
  button.addEventListener("click", () => {
    activeStatus = button.dataset.status;
    document.querySelectorAll("[data-status]").forEach((tab) => tab.classList.remove("active"));
    button.classList.add("active");
    renderApplications();
  });
});

document.getElementById("applicationSearch").addEventListener("input", renderApplications);

const modal = document.getElementById("applicationModal");
function openApplicationModal() {
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  document.getElementById("applicationDate").value = today;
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
  const name = document.getElementById("applicationName").value.trim();
  const organization = document.getElementById("applicationOrganization").value.trim();
  const status = document.getElementById("applicationStatus").value;
  const date = document.getElementById("applicationDate").value;
  const feedback = document.getElementById("applicationFeedback");

  if (!name || !organization || !date) {
    feedback.textContent = "Please complete the required fields.";
    return;
  }

  const submitButton = event.currentTarget.querySelector('button[type="submit"]');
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
        createdAt: services.firestoreSdk.serverTimestamp()
      }
    );
    event.currentTarget.reset();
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
    await loadApplications();
    statusNotice.textContent = "Applications are saved privately to your Firebase account.";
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
