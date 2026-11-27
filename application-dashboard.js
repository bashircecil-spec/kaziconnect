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
        <span class="application-status ${escapeHtml(item.status.toLowerCase())}">${escapeHtml(item.status)}</span>
        <span class="application-date">${formatDate(item.date)}</span>
        <button class="remove-application" type="button" data-remove="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">×</button>
      </article>
    `).join("")
    : '<div class="application-empty">No applications match this view.</div>';

  document.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      removeApplication(button.dataset.remove).catch((error) => {
        console.error("Could not remove application:", error);
        document.getElementById("applicationFeedback").textContent = firebaseErrorMessage(error);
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
document.getElementById("openApplicationModal").addEventListener("click", () => {
  modal.hidden = false;
  document.getElementById("applicationName").focus();
});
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
  const status = document.getElementById("applicationStatus");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      status.textContent = "Firebase is not configured. Personal application data is unavailable.";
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
    status.textContent = "Applications are saved privately to your Firebase account.";
  } catch (error) {
    console.error("Could not load personal applications:", error);
    status.textContent = firebaseErrorMessage(error);
    document.getElementById("openApplicationModal").disabled = true;
  }
}

start();
