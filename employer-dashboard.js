import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function formatDate(value) {
  if (!value) return "Not recorded";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleDateString("en-KE");
}

function renderSubmissions(submissions) {
  const counts = {
    total: submissions.length,
    pending: submissions.filter((item) => item.status === "pending").length,
    published: submissions.filter((item) => item.status === "published").length,
    rejected: submissions.filter((item) => item.status === "rejected").length
  };
  document.getElementById("employerStats").innerHTML = `
    <article class="stat-card active-stat"><span>Total submissions</span><strong>${counts.total}</strong></article>
    <article class="stat-card"><span>Pending review</span><strong>${counts.pending}</strong></article>
    <article class="stat-card"><span>Published</span><strong>${counts.published}</strong></article>
    <article class="stat-card"><span>Rejected</span><strong>${counts.rejected}</strong></article>
  `;
  document.getElementById("employerList").innerHTML = submissions.length
    ? submissions.map((item) => `
      <article class="application-row">
        <div class="application-info"><strong>${escapeHtml(item.opportunityTitle)}</strong><span>${escapeHtml(item.organizationName)} · ${escapeHtml(item.category)}</span></div>
        <span class="application-status">${escapeHtml(item.status)}</span>
        <span class="application-date">${escapeHtml(item.deadline || formatDate(item.createdAt))}</span>
        ${item.opportunityId
          ? `<a class="remove-application" href="index.html?view=opportunity&id=${encodeURIComponent(item.opportunityId)}" aria-label="View published listing">View</a>`
          : ""}
      </article>
    `).join("")
    : '<div class="application-empty">No submissions yet. Your submissions will appear here after they are saved to Firebase.</div>';
}

async function start() {
  const status = document.getElementById("employerStatus");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      status.textContent = "Firebase is not configured. Employer records cannot be loaded.";
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    if (session.role !== "employer") {
      status.textContent = "This account does not have the employer role. Contact an administrator for access.";
      return;
    }

    const { db, firestoreSdk } = session.services;
    const query = firestoreSdk.query(
      firestoreSdk.collection(db, "employerSubmissions"),
      firestoreSdk.where("employerId", "==", session.user.uid)
    );
    const snapshot = await firestoreSdk.getDocs(query);
    const submissions = snapshot.docs
      .map((document) => ({ id: document.id, ...document.data() }))
      .sort((a, b) => {
        const first = a.createdAt?.toMillis?.() || 0;
        const second = b.createdAt?.toMillis?.() || 0;
        return second - first;
      });
    status.textContent = "Connected to Firebase. Only submissions owned by this employer account are shown.";
    renderSubmissions(submissions);
  } catch (error) {
    console.error("Could not load employer submissions:", error);
    status.textContent = firebaseErrorMessage(error);
  }
}

start();
