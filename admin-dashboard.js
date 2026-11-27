import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

let services = null;
let adminUser = null;

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function formatDate(value) {
  if (!value) return "Date not recorded";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Date not recorded" : date.toLocaleDateString("en-KE");
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function normalizedCategory(value) {
  if (value === "Internships and attachments") return "Internships";
  if (value === "Graduate programs") return "Jobs";
  if (value === "Remote work") return "Remote";
  if (value === "Scholarships and education funding") return "Scholarships";
  if (value === "Free courses and certifications" || value === "Youth programs") return "Training";
  return value;
}

function initials(value) {
  return value.split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

async function loadAdminData() {
  const { db, firestoreSdk } = services;
  const [submissionSnapshot, reportSnapshot, opportunitySnapshot] = await Promise.all([
    firestoreSdk.getDocs(firestoreSdk.collection(db, "employerSubmissions")),
    firestoreSdk.getDocs(firestoreSdk.collection(db, "reports")),
    firestoreSdk.getDocs(firestoreSdk.collection(db, "opportunities"))
  ]);
  const submissions = submissionSnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  const reports = reportSnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  const opportunities = opportunitySnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  const pendingSubmissions = submissions.filter((item) => item.status === "pending");
  const pendingReports = reports.filter((item) => item.status === "pending");
  const publishedOpportunities = opportunities.filter((item) => item.listingStatus === "active");

  document.getElementById("adminStats").innerHTML = `
    <article class="stat-card active-stat"><span>Pending submissions</span><strong>${pendingSubmissions.length}</strong></article>
    <article class="stat-card"><span>Published opportunities</span><strong>${publishedOpportunities.length}</strong></article>
    <article class="stat-card"><span>Reports awaiting review</span><strong>${pendingReports.length}</strong></article>
    <article class="stat-card"><span>Reviewed submissions</span><strong>${submissions.length - pendingSubmissions.length}</strong></article>
  `;

  document.getElementById("submissionCount").textContent =
    `${submissions.length} submission${submissions.length === 1 ? "" : "s"}`;
  document.getElementById("submissionList").innerHTML = submissions.length
    ? submissions.map((item) => `
      <article class="application-row">
        <div class="application-info"><strong>${escapeHtml(item.opportunityTitle)}</strong><span>${escapeHtml(item.organizationName)} · ${escapeHtml(item.category)}</span></div>
        <span class="application-status">${escapeHtml(item.status || "pending")}</span>
        <span class="application-date">${formatDate(item.createdAt)}</span>
        ${item.status === "pending"
          ? `<button class="button button-primary" type="button" data-publish="${escapeHtml(item.id)}">Review &amp; publish</button>
             <button class="remove-application" type="button" data-reject="${escapeHtml(item.id)}" aria-label="Reject ${escapeHtml(item.opportunityTitle)}">×</button>`
          : `<span class="application-date">${item.opportunityId ? "Listing: " + escapeHtml(item.opportunityId) : ""}</span>`}
      </article>
    `).join("")
    : '<div class="application-empty">No employer submissions have been recorded.</div>';

  document.getElementById("reportQueue").innerHTML = reports.length
    ? reports.map((item) => `
      <article class="application-row">
        <div class="application-info"><strong>${escapeHtml(item.opportunityTitle || item.opportunity || "Opportunity report")}</strong><span>${escapeHtml(item.reason)}${item.details ? ` · ${escapeHtml(item.details)}` : ""}</span></div>
        <span class="application-status ${item.status === "pending" ? "rejected" : ""}">${escapeHtml(item.status || "pending")}</span>
        <span class="application-date">${formatDate(item.createdAt || item.reportedAt)}</span>
        ${item.status === "pending"
          ? `<button class="remove-application" type="button" data-review-report="${escapeHtml(item.id)}" aria-label="Mark report reviewed">Mark reviewed</button>`
          : ""}
      </article>
    `).join("")
    : '<div class="application-empty">No safety reports have been recorded.</div>';

  document.querySelectorAll("[data-publish]").forEach((button) => {
    button.addEventListener("click", () => publishSubmission(button.dataset.publish, button));
  });
  document.querySelectorAll("[data-reject]").forEach((button) => {
    button.addEventListener("click", () => rejectSubmission(button.dataset.reject, button));
  });
  document.querySelectorAll("[data-review-report]").forEach((button) => {
    button.addEventListener("click", () => markReportReviewed(button.dataset.reviewReport, button));
  });
}

async function publishSubmission(id, button) {
  if (!window.confirm("You confirm the employer, source URL, eligibility and deadline were reviewed. Publish this opportunity now?")) return;
  button.disabled = true;
  try {
    const { db, firestoreSdk } = services;
    const submissionRef = firestoreSdk.doc(db, "employerSubmissions", id);
    await firestoreSdk.runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(submissionRef);
      if (!snapshot.exists() || snapshot.data().status !== "pending") {
        throw new Error("This submission is no longer pending review.");
      }

      const submission = snapshot.data();
      const title = String(submission.opportunityTitle || "").trim();
      const organization = String(submission.organizationName || "").trim();
      const sourceUrl = new URL(submission.sourceUrl);
      if (!title || !organization || !["http:", "https:"].includes(sourceUrl.protocol)) {
        throw new Error("The submission is missing a title, organization, or valid source URL.");
      }
      const idForOpportunity = slugify(title);
      if (!idForOpportunity) throw new Error("The opportunity title cannot be used as a listing ID.");

      const opportunityRef = firestoreSdk.doc(db, "opportunities", idForOpportunity);
      if ((await transaction.get(opportunityRef)).exists()) {
        throw new Error("A listing with this title already exists. Review it in Firestore before publishing.");
      }

      const category = normalizedCategory(submission.category || "Other opportunity");
      const description = String(submission.description || "").trim();
      transaction.set(opportunityRef, {
        title,
        organization,
        category,
        location: submission.location || "Kenya",
        type: submission.opportunityType || category,
        deadline: submission.deadline
          ? `Closes ${new Date(`${submission.deadline}T00:00:00`).toLocaleDateString("en-KE")}`
          : "Registration open",
        deadlineDate: submission.deadline || "",
        initials: initials(organization),
        accent: category === "Scholarships" ? "gold" : category === "Remote" ? "purple" : "green",
        source: "Employer submission reviewed by KaziConnect",
        description,
        requirements: String(submission.requirements || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        applyUrl: sourceUrl.href,
        featured: false,
        experience: "Entry",
        keywords: `${title} ${organization} ${description}`,
        listingStatus: "active",
        verificationStatus: "admin-reviewed",
        publishedAt: firestoreSdk.serverTimestamp(),
        createdAt: firestoreSdk.serverTimestamp()
      });
      transaction.update(submissionRef, {
        status: "published",
        opportunityId: idForOpportunity,
        reviewedBy: adminUser.uid,
        reviewedAt: firestoreSdk.serverTimestamp()
      });
    });
    await loadAdminData();
  } catch (error) {
    console.error("Could not publish employer submission:", error);
    button.disabled = false;
    window.alert(firebaseErrorMessage(error));
  }
}

async function rejectSubmission(id, button) {
  if (!window.confirm("Reject this submission? It will remain in the review history and will not be published.")) return;
  button.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "employerSubmissions", id),
      {
        status: "rejected",
        reviewedBy: adminUser.uid,
        reviewedAt: services.firestoreSdk.serverTimestamp()
      }
    );
    await loadAdminData();
  } catch (error) {
    console.error("Could not reject employer submission:", error);
    button.disabled = false;
    window.alert(firebaseErrorMessage(error));
  }
}

async function markReportReviewed(id, button) {
  button.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "reports", id),
      { status: "reviewed", reviewedBy: adminUser.uid, reviewedAt: services.firestoreSdk.serverTimestamp() }
    );
    await loadAdminData();
  } catch (error) {
    console.error("Could not update report status:", error);
    button.disabled = false;
    window.alert(firebaseErrorMessage(error));
  }
}

async function start() {
  const status = document.getElementById("adminStatus");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      status.textContent = "Firebase is not configured. Admin data cannot be loaded.";
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    if (session.role !== "admin") {
      status.textContent = "This account does not have the administrator role.";
      return;
    }
    services = session.services;
    adminUser = session.user;
    status.textContent = "Connected to Firebase as an administrator.";
    await loadAdminData();
  } catch (error) {
    console.error("Could not load Firebase admin data:", error);
    status.textContent = firebaseErrorMessage(error);
  }
}

document.getElementById("refreshAdmin").addEventListener("click", () => {
  loadAdminData().catch((error) => {
    console.error("Could not refresh admin data:", error);
    document.getElementById("adminStatus").textContent = firebaseErrorMessage(error);
  });
});

start();
