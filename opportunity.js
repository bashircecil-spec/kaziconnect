import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";
import { opportunityCatalog } from "./opportunity-catalog.js";

const params = new URLSearchParams(window.location.search);
const requestedId = params.get("id");
const requestedTitle = params.get("title");
const savedKey = "kaziconnect_saved_opportunities";
const recentKey = "kaziconnect_recent_opportunities";
let session = null;
let data = opportunityCatalog.find((item) =>
  (requestedId && item.id === requestedId) || (requestedTitle && item.title === requestedTitle)
);
let opportunityKey = requestedId || data?.id || "";
let previewDetails = true;

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function safeExternalUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

function formatListingDate(value) {
  if (!value) return "";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
}

function renderUnavailable(message) {
  document.getElementById("detailsTitle").textContent = "Opportunity not found";
  document.getElementById("breadcrumbTitle").textContent = "Not found";
  document.getElementById("detailsOrganization").textContent = "Not specified";
  document.getElementById("detailsDescription").textContent = message;
  document.getElementById("detailsDeadline").textContent = "Not specified";
  document.getElementById("applyButton").hidden = true;
  document.getElementById("trackApplication").hidden = true;
  document.getElementById("saveDetail").hidden = true;
  document.getElementById("organizationProfileLink").hidden = true;
  document.getElementById("reportDetail").hidden = true;
}

function updateSaveButton(isSaved) {
  const button = document.getElementById("saveDetail");
  button.textContent = isSaved ? "Saved" : "Save opportunity";
  button.classList.toggle("saved", isSaved);
}

function renderDetails(opportunity) {
  if (!opportunity) {
    renderUnavailable("This opportunity could not be loaded. Return to the listings and choose another opportunity.");
    return;
  }

  document.title = `${opportunity.organization} - ${opportunity.title} | KaziConnect Kenya`;
  document.getElementById("detailsTitle").textContent = opportunity.title;
  document.getElementById("breadcrumbTitle").textContent = opportunity.title;
  document.getElementById("detailsCategory").textContent = opportunity.category;
  document.getElementById("detailsLogo").textContent = opportunity.initials || "KC";
  document.getElementById("detailsOrganization").textContent = opportunity.organization;
  const organizationLink = document.getElementById("organizationProfileLink");
  organizationLink.href = `index.html?view=organizations&organization=${encodeURIComponent(opportunity.organization || "")}`;
  organizationLink.hidden = !opportunity.organization;
  const source = opportunity.source || "Source details not specified";
  document.getElementById("detailsSource").textContent =
    previewDetails ? `Preview listing — ${source}` : source;
  const sourceLink = safeExternalUrl(opportunity.applyUrl || opportunity.sourceUrl);
  const trustStatus = opportunity.employerVerified === true
    ? "Verified employer"
    : opportunity.verificationStatus === "admin-reviewed"
      ? "KaziConnect-reviewed listing"
      : "Review the official source before applying";
  const reviewedDate = formatListingDate(opportunity.reviewedAt || opportunity.lastVerifiedAt);
  document.getElementById("detailsTrust").innerHTML = `
    <span class="listing-trust-badge${opportunity.employerVerified === true ? " verified-employer" : ""}">${escapeHtml(trustStatus)}</span>
    ${reviewedDate ? `<span>Reviewed ${escapeHtml(reviewedDate)}</span>` : ""}
    ${opportunity.salaryRange ? `<span class="salary-range">${escapeHtml(opportunity.salaryRange)}</span>` : ""}
    ${sourceLink ? `<a href="${escapeHtml(sourceLink)}" target="_blank" rel="noopener noreferrer">Check source ↗</a>` : ""}
  `;
  document.getElementById("detailsDescription").textContent = opportunity.description || "Review the official source for full details.";
  document.getElementById("detailsDeadline").textContent = opportunity.deadline || "Not specified";
  document.getElementById("detailsMeta").innerHTML = `
    <span>${escapeHtml(opportunity.location || "Location not specified")}</span>
    <span>${escapeHtml(opportunity.type || "Type not specified")}</span>
  `;
  document.getElementById("detailsRequirements").innerHTML =
    (Array.isArray(opportunity.requirements) ? opportunity.requirements : [])
      .map((requirement) => `<li>${escapeHtml(requirement)}</li>`).join("");
  document.getElementById("detailsSummary").innerHTML = `
    <div><dt>Category</dt><dd>${escapeHtml(opportunity.category || "Not specified")}</dd></div>
    <div><dt>Location</dt><dd>${escapeHtml(opportunity.location || "Not specified")}</dd></div>
    <div><dt>Type</dt><dd>${escapeHtml(opportunity.type || "Not specified")}</dd></div>
    ${opportunity.salaryRange ? `<div><dt>Salary</dt><dd>${escapeHtml(opportunity.salaryRange)}</dd></div>` : ""}
    <div><dt>Employer status</dt><dd>${escapeHtml(opportunity.employerVerified === true ? "Verified" : "Not verified")}</dd></div>
    <div><dt>Source</dt><dd>${escapeHtml(opportunity.source || "Not specified")}</dd></div>
  `;
  const trackParams = new URLSearchParams({
    name: opportunity.title || "",
    organization: opportunity.organization || ""
  });
  const trackButton = document.getElementById("trackApplication");
  trackButton.href = `index.html?view=applications&${trackParams.toString()}`;
  trackButton.hidden = false;

  const applyButton = document.getElementById("applyButton");
  const applyUrl = safeExternalUrl(opportunity.applyUrl);
  if (applyUrl) {
    applyButton.href = applyUrl;
    applyButton.hidden = false;
  } else {
    applyButton.href = "#";
    applyButton.hidden = false;
    applyButton.addEventListener("click", (event) => event.preventDefault());
    applyButton.textContent = "Official link not specified";
  }
  rememberRecentlyViewed(opportunity);
}

function rememberRecentlyViewed(opportunity) {
  try {
    const existing = JSON.parse(localStorage.getItem(recentKey) || "[]");
    const items = Array.isArray(existing) ? existing : [];
    const next = [
      {
        id: opportunity.id || opportunityKey,
        liveListing: !previewDetails,
        title: opportunity.title,
        organization: opportunity.organization,
        viewedAt: Date.now()
      },
      ...items.filter((item) => item?.id !== (opportunity.id || opportunityKey))
    ].slice(0, 8);
    localStorage.setItem(recentKey, JSON.stringify(next));
  } catch (error) {
    console.warn("Could not save recently viewed opportunity:", error);
  }
}

function setOpportunityFeedback(message) {
  document.getElementById("opportunityActionFeedback").textContent = message;
}

async function shareOpportunity() {
  if (!data) return;
  const shareData = {
    title: `${data.title} - ${data.organization}`,
    text: `View this opportunity on KaziConnect Kenya: ${data.title}`,
    url: window.location.href
  };
  try {
    if (navigator.share) {
      await navigator.share(shareData);
      setOpportunityFeedback("Opportunity shared.");
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(window.location.href);
      setOpportunityFeedback("Opportunity link copied.");
    } else {
      setOpportunityFeedback("Copy the opportunity link from the address bar.");
    }
  } catch (error) {
    if (error?.name !== "AbortError") setOpportunityFeedback("The opportunity could not be shared.");
  }
}

document.getElementById("shareOpportunity").addEventListener("click", shareOpportunity);
document.getElementById("printOpportunity").addEventListener("click", () => window.print());

async function loadOpportunity() {
  try {
    session = await getFirebaseSession();
    if (session.configured && requestedId) {
      const reference = session.services.firestoreSdk.doc(
        session.services.db,
        "opportunities",
        requestedId
      );
      const snapshot = await session.services.firestoreSdk.getDoc(reference);
      if (snapshot.exists()) {
        const remoteOpportunity = { id: snapshot.id, ...snapshot.data() };
        if (remoteOpportunity.listingStatus === "active" || session.role === "admin") {
          data = remoteOpportunity;
          opportunityKey = snapshot.id;
          previewDetails = false;
        } else {
          data = null;
        }
      }
    }

    renderDetails(data);
    if (!data) return;

    if (session?.configured && session.user) {
      const savedQuery = session.services.firestoreSdk.query(
        session.services.firestoreSdk.collection(session.services.db, "savedOpportunities"),
        session.services.firestoreSdk.where("userId", "==", session.user.uid)
      );
      const savedSnapshot = await session.services.firestoreSdk.getDocs(savedQuery);
      updateSaveButton(savedSnapshot.docs.some((document) =>
        document.data().opportunityId === opportunityKey
      ));
    } else {
      let savedTitles = [];
      try {
        const saved = JSON.parse(localStorage.getItem(savedKey) || "[]");
        savedTitles = Array.isArray(saved) ? saved : [];
      } catch (error) {
        console.warn("Could not read locally saved opportunities:", error);
      }
      updateSaveButton(savedTitles.includes(data.title));
    }
  } catch (error) {
    console.error("Could not load Firebase opportunity details:", error);
    if (data) {
      renderDetails(data);
      document.getElementById("detailsSource").textContent =
        `Preview details — ${firebaseErrorMessage(error)}`;
      updateSaveButton(false);
    } else {
      renderUnavailable(firebaseErrorMessage(error));
    }
  }
}

document.getElementById("saveDetail").addEventListener("click", async () => {
  const button = document.getElementById("saveDetail");
  button.disabled = true;
  try {
    if (session?.configured) {
      if (!session.user) {
        window.location.href = signInUrl();
        return;
      }
      const savedQuery = session.services.firestoreSdk.query(
        session.services.firestoreSdk.collection(session.services.db, "savedOpportunities"),
        session.services.firestoreSdk.where("userId", "==", session.user.uid)
      );
      const savedSnapshot = await session.services.firestoreSdk.getDocs(savedQuery);
      const savedDocuments = savedSnapshot.docs.filter((document) =>
        document.data().opportunityId === opportunityKey
      );
      if (savedDocuments.length) {
        await Promise.all(savedDocuments.map((savedDocument) =>
          session.services.firestoreSdk.deleteDoc(savedDocument.ref)
        ));
        updateSaveButton(false);
      } else {
        await session.services.firestoreSdk.setDoc(
          session.services.firestoreSdk.doc(
          session.services.db,
          "savedOpportunities",
          `${session.user.uid}_${opportunityKey}`
          ),
          {
          userId: session.user.uid,
          opportunityId: opportunityKey,
          createdAt: session.services.firestoreSdk.serverTimestamp()
          }
        );
        updateSaveButton(true);
      }
      return;
    }

    let savedTitles = [];
    try {
      const saved = JSON.parse(localStorage.getItem(savedKey) || "[]");
      savedTitles = Array.isArray(saved) ? saved : [];
    } catch (error) {
      console.warn("Could not read locally saved opportunities:", error);
    }
    savedTitles = savedTitles.includes(data.title)
      ? savedTitles.filter((title) => title !== data.title)
      : [...savedTitles, data.title];
    localStorage.setItem(savedKey, JSON.stringify(savedTitles));
    updateSaveButton(savedTitles.includes(data.title));
  } catch (error) {
    console.error("Could not update saved opportunity:", error);
    window.alert(firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
});

document.getElementById("reportDetail").addEventListener("click", () => {
  if (!data) return;
  const form = document.getElementById("detailReportForm");
  form.hidden = !form.hidden;
  if (!form.hidden) document.getElementById("detailReportReason").focus();
});

document.getElementById("detailReportForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const feedback = document.getElementById("detailReportFeedback");
  const reason = document.getElementById("detailReportReason").value;
  if (!reason || !data) {
    feedback.textContent = "Choose a reason before sending your report.";
    return;
  }
  if (!session?.configured) {
    feedback.textContent = "Safety reports are temporarily unavailable because Firebase is not configured.";
    return;
  }
  if (!session.user) {
    window.location.href = signInUrl();
    return;
  }

  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const { db, firestoreSdk } = session.services;
    await firestoreSdk.addDoc(firestoreSdk.collection(db, "reports"), {
      reporterId: session.user.uid,
      opportunityId: opportunityKey,
      opportunityTitle: data.title,
      reason,
      details: document.getElementById("detailReportDetails").value.trim(),
      status: "pending",
      createdAt: firestoreSdk.serverTimestamp()
    });
    feedback.textContent = "Report sent for safety review. Thank you for helping protect the community.";
    event.currentTarget.reset();
  } catch (error) {
    console.error("Could not submit opportunity safety report:", error);
    feedback.textContent = firebaseErrorMessage(error);
  } finally {
    button.disabled = false;
  }
});

loadOpportunity();
