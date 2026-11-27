import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function dateValue(value) {
  if (!value) return null;
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function renderCategoryChart(opportunities) {
  const counts = new Map();
  opportunities.forEach((item) => {
    const category = item.category || "Other";
    counts.set(category, (counts.get(category) || 0) + 1);
  });
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(([, count]) => count));
  document.getElementById("categoryChart").innerHTML = rows.length
    ? rows.map(([category, count]) => `
      <div class="category-row">
        <span><b>${escapeHtml(category)}</b><b>${count}</b></span>
        <div><i style="width:${Math.round(count / max * 100)}%"></i></div>
      </div>
    `).join("")
    : '<div class="application-empty">No published opportunities yet.</div>';
}

function renderActivity(submissions, reports, opportunities) {
  const events = [
    ...submissions.map((item) => ({
      name: `Submission ${item.status || "received"}`,
      description: item.opportunityTitle,
      date: dateValue(item.createdAt)
    })),
    ...reports.map((item) => ({
      name: `Safety report ${item.status || "received"}`,
      description: item.opportunityTitle || item.opportunity || item.reason,
      date: dateValue(item.createdAt || item.reportedAt)
    })),
    ...opportunities.map((item) => ({
      name: "Opportunity published",
      description: item.title,
      date: dateValue(item.publishedAt || item.createdAt)
    }))
  ].filter((event) => event.date).sort((a, b) => b.date - a.date).slice(0, 10);

  document.getElementById("analyticsEventCount").textContent = `${events.length} recorded events`;
  document.getElementById("analyticsEvents").innerHTML = events.length
    ? events.map((event) => `
      <div class="analytics-event-row">
        <strong>${escapeHtml(event.name)}</strong>
        <span>${escapeHtml(event.description)}</span>
        <span>${escapeHtml(event.date.toLocaleString("en-KE"))}</span>
      </div>
    `).join("")
    : '<div class="application-empty">No timestamped Firebase activity has been recorded yet.</div>';
}

async function start() {
  const status = document.getElementById("analyticsStatus");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      status.textContent = "Firebase is not configured. Platform analytics are unavailable.";
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    if (session.role !== "admin") {
      status.textContent = "Platform analytics are restricted to administrator accounts.";
      return;
    }

    const { db, firestoreSdk } = session.services;
    const [submissionSnapshot, reportSnapshot, opportunitySnapshot, sourceSnapshot] = await Promise.all([
      firestoreSdk.getDocs(firestoreSdk.collection(db, "employerSubmissions")),
      firestoreSdk.getDocs(firestoreSdk.collection(db, "reports")),
      firestoreSdk.getDocs(firestoreSdk.collection(db, "opportunities")),
      firestoreSdk.getDocs(firestoreSdk.collection(db, "sourceRegistry"))
    ]);
    const submissions = submissionSnapshot.docs.map((document) => document.data());
    const reports = reportSnapshot.docs.map((document) => document.data());
    const opportunities = opportunitySnapshot.docs
      .map((document) => document.data())
      .filter((item) => item.listingStatus === "active");
    const pendingSubmissions = submissions.filter((item) => item.status === "pending").length;
    const pendingReports = reports.filter((item) => item.status === "pending").length;
    const approvedSources = sourceSnapshot.docs.filter((document) => document.data().approved === true).length;

    document.getElementById("analyticsStats").innerHTML = `
      <article class="stat-card active-stat"><span>Published opportunities</span><strong>${opportunities.length}</strong></article>
      <article class="stat-card"><span>Pending submissions</span><strong>${pendingSubmissions}</strong></article>
      <article class="stat-card"><span>Reports awaiting review</span><strong>${pendingReports}</strong></article>
      <article class="stat-card"><span>Approved monitored sources</span><strong>${approvedSources}</strong></article>
    `;
    renderCategoryChart(opportunities);
    renderActivity(submissions, reports, opportunities);
    document.getElementById("trendChart").innerHTML =
      '<div class="application-empty">Only recorded Firebase events are shown below; no synthetic trend data is generated.</div>';
    status.textContent = "Live Firebase snapshot. User application records are excluded from platform-wide analytics.";
  } catch (error) {
    console.error("Could not load Firebase analytics:", error);
    status.textContent = firebaseErrorMessage(error);
  }
}

start();
