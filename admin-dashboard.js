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

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

async function loadAdminData() {
  const { db, firestoreSdk } = services;
  const [submissionSnapshot, reportSnapshot, opportunitySnapshot, candidateSnapshot] = await Promise.all([
    firestoreSdk.getDocs(firestoreSdk.collection(db, "employerSubmissions")),
    firestoreSdk.getDocs(firestoreSdk.collection(db, "reports")),
    firestoreSdk.getDocs(firestoreSdk.collection(db, "opportunities")),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(db, "opportunityCandidates"),
      firestoreSdk.where("candidateStatus", "==", "review"),
      firestoreSdk.limit(100)
    ))
  ]);
  const submissions = submissionSnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  const reports = reportSnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  const opportunities = opportunitySnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  const candidates = candidateSnapshot.docs
    .map((document) => ({ id: document.id, ...document.data() }))
    .sort((a, b) => {
      const first = a.discoveredAt?.toMillis?.() || 0;
      const second = b.discoveredAt?.toMillis?.() || 0;
      return second - first;
    });
  const pendingSubmissions = submissions.filter((item) => item.status === "pending");
  const pendingReports = reports.filter((item) => item.status === "pending");
  const publishedOpportunities = opportunities.filter((item) => item.listingStatus === "active");

  document.getElementById("adminStats").innerHTML = `
    <article class="stat-card active-stat"><span>Pending submissions</span><strong>${pendingSubmissions.length}</strong></article>
    <article class="stat-card"><span>Published opportunities</span><strong>${publishedOpportunities.length}</strong></article>
    <article class="stat-card"><span>Reports awaiting review</span><strong>${pendingReports.length}</strong></article>
    <article class="stat-card"><span>Discovered listings to review</span><strong>${candidates.length}</strong></article>
  `;

  document.getElementById("candidateCount").textContent =
    `${candidates.length} awaiting review`;
  document.getElementById("candidateList").innerHTML = candidates.length
    ? candidates.map((item) => {
      const listingUrl = safeHttpsUrl(item.applyUrl);
      const sourceUrl = safeHttpsUrl(item.sourceUrl);
      const reasons = Array.isArray(item.autoPublishReasons) ? item.autoPublishReasons : [];
      return `
        <article class="candidate-row">
          <div>
            <h3>${escapeHtml(item.title || "Untitled feed item")}</h3>
            <p class="candidate-meta">${escapeHtml(item.organization || "Organization not found")} · ${escapeHtml(item.category || "Category unclear")} · ${escapeHtml(item.location || "Location not found")} · ${formatDate(item.publishedAt)}</p>
            <p class="candidate-meta">Source: ${escapeHtml(item.sourceName || "Unknown source")} · Deadline: ${escapeHtml(item.deadline || "Not specified")}</p>
            ${reasons.length
              ? `<p class="candidate-reasons">Review flags: ${escapeHtml(reasons.join(" "))}</p>`
              : ""}
            <div class="candidate-links">
              ${listingUrl ? `<a href="${escapeHtml(listingUrl)}" target="_blank" rel="noopener noreferrer">Open listing</a>` : ""}
              ${sourceUrl ? `<a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">Open source feed</a>` : ""}
            </div>
          </div>
          <div class="candidate-actions">
            <button class="button button-primary" type="button" data-publish-candidate="${escapeHtml(item.id)}">Verify &amp; publish</button>
            <button class="remove-application" type="button" data-reject-candidate="${escapeHtml(item.id)}" aria-label="Reject discovered listing">×</button>
          </div>
        </article>`;
    }).join("")
    : '<div class="application-empty">No discovered listings are waiting for review.</div>';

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
  document.querySelectorAll("[data-publish-candidate]").forEach((button) => {
    button.addEventListener("click", () => publishDiscoveryCandidate(button.dataset.publishCandidate, button));
  });
  document.querySelectorAll("[data-reject-candidate]").forEach((button) => {
    button.addEventListener("click", () => rejectDiscoveryCandidate(button.dataset.rejectCandidate, button));
  });
}

async function publishDiscoveryCandidate(id, button) {
  if (!window.confirm("Verify the employer, official listing link, deadline and source terms before publishing. Publish this discovered opportunity now?")) return;
  button.disabled = true;
  try {
    const { db, firestoreSdk } = services;
    const candidateRef = firestoreSdk.doc(db, "opportunityCandidates", id);
    const opportunityId = `discovery-${id}`;
    const opportunityRef = firestoreSdk.doc(db, "opportunities", opportunityId);
    await firestoreSdk.runTransaction(db, async (transaction) => {
      const candidateSnapshot = await transaction.get(candidateRef);
      if (!candidateSnapshot.exists() || candidateSnapshot.data().candidateStatus !== "review") {
        throw new Error("This discovery candidate is no longer awaiting review.");
      }

      const candidate = candidateSnapshot.data();
      const title = String(candidate.title || "").trim();
      const organization = String(candidate.organization || "").trim();
      const applyUrl = safeHttpsUrl(candidate.applyUrl);
      const sourceUrl = safeHttpsUrl(candidate.sourceUrl);
      if (!title || !organization || !applyUrl || !sourceUrl) {
        throw new Error("The candidate needs a title, organization, HTTPS application link and HTTPS source feed before it can be published.");
      }
      if (candidate.deadline && Number.isNaN(Date.parse(candidate.deadline))) {
        throw new Error("The candidate deadline is invalid. Reject it or correct the source data before publishing.");
      }
      if (candidate.deadline
        && new Date(candidate.deadline).toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10)) {
        throw new Error("This listing deadline has passed. Reject it instead of publishing it.");
      }
      if ((await transaction.get(opportunityRef)).exists()) {
        throw new Error("This candidate has already been published or its listing ID is in use.");
      }

      const category = normalizedCategory(candidate.category || "Other opportunity");
      transaction.set(opportunityRef, {
        title,
        organization,
        category,
        location: candidate.location || "Not specified",
        type: category,
        deadline: candidate.deadline
          ? `Closes ${new Date(candidate.deadline).toLocaleDateString("en-KE")}`
          : "Not specified",
        deadlineDate: candidate.deadline || "",
        initials: initials(organization),
        accent: category === "Scholarships" ? "gold" : category === "Remote" ? "purple" : "green",
        source: candidate.sourceName || "Administrator-reviewed feed listing",
        sourceUrl,
        description: "See the official listing for full opportunity details and application instructions.",
        requirements: [],
        applyUrl,
        featured: false,
        experience: "Entry",
        keywords: `${title} ${organization} ${candidate.location || ""} ${category}`,
        listingStatus: "active",
        verificationStatus: "admin-reviewed",
        employerVerified: true,
        reviewedAt: firestoreSdk.serverTimestamp(),
        lastVerifiedAt: firestoreSdk.serverTimestamp(),
        publishedAt: firestoreSdk.serverTimestamp(),
        createdAt: firestoreSdk.serverTimestamp(),
        discoveryId: id
      });
      transaction.update(candidateRef, {
        candidateStatus: "published",
        opportunityId,
        reviewedBy: adminUser.uid,
        reviewedAt: firestoreSdk.serverTimestamp()
      });
    });
    await loadAdminData();
  } catch (error) {
    console.error("Could not publish discovery candidate:", error);
    button.disabled = false;
    window.alert(firebaseErrorMessage(error));
  }
}

async function rejectDiscoveryCandidate(id, button) {
  if (!window.confirm("Reject this discovery candidate? It will stay in the review history and will not be published.")) return;
  button.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "opportunityCandidates", id),
      {
        candidateStatus: "rejected",
        reviewedBy: adminUser.uid,
        reviewedAt: services.firestoreSdk.serverTimestamp()
      }
    );
    await loadAdminData();
  } catch (error) {
    console.error("Could not reject discovery candidate:", error);
    button.disabled = false;
    window.alert(firebaseErrorMessage(error));
  }
}

async function publishSubmission(id, button) {
  if (!window.confirm("Verify the employer identity and official source before publishing. The employer will be marked verified only when an HTTPS organization website is provided and checked. Continue?")) return;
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
      const organizationWebsite = safeHttpsUrl(submission.organizationWebsite);
      if (submission.organizationWebsite && !organizationWebsite) {
        throw new Error("The organization website must be a public HTTPS URL before it can be verified.");
      }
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
        organizationWebsite,
        organizationDescription: String(submission.organizationDescription || "").trim().slice(0, 500),
        salaryRange: String(submission.salaryRange || "").trim().slice(0, 100),
        description,
        requirements: String(submission.requirements || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        applyUrl: sourceUrl.href,
        featured: false,
        experience: "Entry",
        keywords: `${title} ${organization} ${description}`,
        listingStatus: "active",
        verificationStatus: "admin-reviewed",
        employerVerified: Boolean(organizationWebsite),
        reviewedAt: firestoreSdk.serverTimestamp(),
        lastVerifiedAt: firestoreSdk.serverTimestamp(),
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
