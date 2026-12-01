import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";
import { opportunityCatalog } from "./opportunity-catalog.js";

let opportunities = [...opportunityCatalog];

const grid = document.getElementById("opportunityGrid");
const emptyState = document.getElementById("emptyState");
const dataNotice = document.getElementById("opportunityDataNotice");
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const locationSelect = document.getElementById("locationSelect");
let activeFilter = "All";
let showSavedOnly = false;

const savedStorageKey = "kaziconnect_saved_opportunities";
let savedOpportunityTitles = [];
try {
  const saved = JSON.parse(localStorage.getItem(savedStorageKey) || "[]");
  savedOpportunityTitles = Array.isArray(saved) ? saved : [];
} catch (error) {
  console.warn("Could not read locally saved opportunities:", error);
}
const reminderStorageKey = "kaziconnect_application_reminders";
let savedReminders = [];
try {
  const reminders = JSON.parse(localStorage.getItem(reminderStorageKey) || "[]");
  savedReminders = Array.isArray(reminders) ? reminders : [];
} catch (error) {
  console.warn("Could not read local deadline reminders:", error);
}
let firebaseServices = null;
let currentUser = null;
let savedOpportunityIds = new Set();
let cloudReminders = new Set();
let hasLiveListings = false;

const recentStorageKey = "kaziconnect_recent_opportunities";
let deferredInstallPrompt = null;

function renderRecentlyViewed() {
  const section = document.getElementById("recentlyViewed");
  const list = document.getElementById("recentlyViewedList");
  if (!section || !list) return;
  try {
    const stored = JSON.parse(localStorage.getItem(recentStorageKey) || "[]");
    const items = Array.isArray(stored) ? stored.filter((item) =>
      item && typeof item.title === "string"
    ).slice(0, 6) : [];
    section.hidden = items.length === 0;
    list.innerHTML = items.map((item) => {
      const title = encodeURIComponent(item.title);
      const query = item.liveListing === true
        ? `id=${encodeURIComponent(item.id || "")}&title=${title}`
        : `title=${title}`;
      return `<a href="index.html?view=opportunity&${query}" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</a>`;
    }).join("");
  } catch (error) {
    console.warn("Could not read recently viewed opportunities:", error);
  }
}

document.getElementById("clearRecentlyViewed")?.addEventListener("click", () => {
  localStorage.removeItem(recentStorageKey);
  renderRecentlyViewed();
});

function opportunityId(opportunity) {
  return opportunity.id || opportunity.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isOpportunitySaved(opportunity) {
  return currentUser && firebaseServices
    ? savedOpportunityIds.has(opportunityId(opportunity))
    : savedOpportunityTitles.includes(opportunity.title);
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}

function listingTrustLabel(opportunity) {
  if (opportunity.employerVerified === true) return "Verified employer";
  if (opportunity.verificationStatus === "admin-reviewed") return "KaziConnect-reviewed listing";
  return "Source details shown";
}

function listingReviewDate(opportunity) {
  const value = opportunity.reviewedAt || opportunity.lastVerifiedAt;
  if (!value) return "";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : `Reviewed ${date.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })}`;
}

function opportunityCard(opportunity) {
  const isSaved = isOpportunitySaved(opportunity);
  const id = opportunityId(opportunity);
  const opportunityQuery = hasLiveListings
    ? `id=${encodeURIComponent(id)}&title=${encodeURIComponent(opportunity.title)}`
    : `title=${encodeURIComponent(opportunity.title)}`;
  const reminderIsSaved = cloudReminders.has(id) ||
    savedReminders.some((reminder) => reminder.opportunity === opportunity.title);
  return `
    <article class="opportunity-card">
      <div class="card-top">
        <div class="organization">
          <span class="organization-logo">${escapeHtml(opportunity.initials)}</span>
          <div>
            <strong><a class="organization-profile-link" href="index.html?view=organizations&organization=${encodeURIComponent(opportunity.organization)}">${escapeHtml(opportunity.organization)}</a></strong>
            <span>${escapeHtml(opportunity.type)}</span>
          </div>
        </div>
        <span class="listing-trust-badge${opportunity.employerVerified === true ? " verified-employer" : ""}">${escapeHtml(listingTrustLabel(opportunity))}</span>
      </div>
      <h3>${escapeHtml(opportunity.title)}</h3>
      <div class="meta-row">
        <span>
          <svg viewBox="0 0 24 24"><path d="M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z"/><circle cx="12" cy="10" r="2"/></svg>
          ${escapeHtml(opportunity.location)}
        </span>
        <span>
          <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>
          ${escapeHtml(opportunity.category)}
        </span>
        ${opportunity.salaryRange ? `<span class="salary-range">${escapeHtml(opportunity.salaryRange)}</span>` : ""}
      </div>
      <div class="listing-trust-row">
        <span>${escapeHtml(listingReviewDate(opportunity) || (opportunity.source ? "Source information provided" : "Source not confirmed"))}</span>
      </div>
      <div class="card-footer">
        <span class="deadline"><strong>${escapeHtml(opportunity.deadline)}</strong></span>
        <a class="opportunity-link" href="index.html?view=opportunity&${opportunityQuery}" aria-label="View ${escapeHtml(opportunity.title)}">View details →</a>
        <button class="reminder-button${reminderIsSaved ? " active" : ""}" type="button" data-reminder="${escapeHtml(opportunity.title)}" data-opportunity-id="${escapeHtml(id)}" data-deadline="${escapeHtml(opportunity.deadline)}">${reminderIsSaved ? "Reminder set" : "Remind me"}</button>
        <button class="report-button" type="button" data-report="${escapeHtml(opportunity.title)}" data-opportunity-id="${escapeHtml(id)}">Report</button>
        <button class="save-opportunity${isSaved ? " saved" : ""}" type="button" data-save="${escapeHtml(opportunity.title)}" aria-label="${isSaved ? "Remove" : "Save"} ${escapeHtml(opportunity.title)}" aria-pressed="${isSaved}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4Z"/></svg>
        </button>
      </div>
    </article>
  `;
}

function renderOpportunities() {
  const keyword = searchInput.value.trim().toLowerCase();
  const location = locationSelect.value.toLowerCase();

  const filtered = opportunities.filter((item) => {
    const matchesFilter = activeFilter === "All" || item.category === activeFilter;
    const matchesSaved = !showSavedOnly || isOpportunitySaved(item);
    const searchable = `${item.title} ${item.organization} ${item.category} ${item.location} ${item.type}`.toLowerCase();
    const matchesKeyword = !keyword || searchable.includes(keyword);
    const matchesLocation = !location || item.location.toLowerCase().includes(location) ||
      (location === "remote" && item.category === "Remote");
    return matchesFilter && matchesSaved && matchesKeyword && matchesLocation;
  });

  grid.innerHTML = filtered.map(opportunityCard).join("");
  emptyState.hidden = filtered.length !== 0;
  grid.hidden = filtered.length === 0;
  const searchStatus = document.getElementById("searchResultStatus");
  if (searchStatus) {
    searchStatus.textContent = `${filtered.length} ${filtered.length === 1 ? "opportunity matches" : "opportunities match"} your current search`;
  }

  if (showSavedOnly && filtered.length === 0) {
    emptyState.querySelector("strong").textContent = "No saved opportunities yet";
    emptyState.querySelector("p").textContent = "Use the bookmark button on an opportunity to save it.";
  } else {
    emptyState.querySelector("strong").textContent = "No opportunities found";
    emptyState.querySelector("p").textContent = "Try a different keyword or location.";
  }

  document.querySelectorAll("[data-save]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleSavedOpportunity(button.dataset.save).catch((error) => {
        console.error("Could not update saved opportunity:", error);
        dataNotice.textContent = firebaseErrorMessage(error);
      });
    });
  });

  document.getElementById("savedCount").textContent = currentUser
    ? savedOpportunityIds.size
    : savedOpportunityTitles.length;
  document.querySelectorAll("[data-category-count]").forEach((counter) => {
    const category = counter.dataset.categoryCount;
    const count = hasLiveListings
      ? opportunities.filter((item) => item.category === category).length
      : 0;
    counter.textContent = `${count} listing${count === 1 ? "" : "s"}`;
  });
}

async function toggleSavedOpportunity(title) {
  const opportunity = opportunities.find((item) => item.title === title);
  if (!opportunity) return;

  if (currentUser && firebaseServices) {
    const { db, firestoreSdk } = firebaseServices;
    const id = opportunityId(opportunity);
    const reference = firestoreSdk.doc(db, "savedOpportunities", `${currentUser.uid}_${id}`);
    if (savedOpportunityIds.has(id)) {
      await firestoreSdk.deleteDoc(reference);
      savedOpportunityIds.delete(id);
    } else {
      await firestoreSdk.setDoc(reference, {
        userId: currentUser.uid,
        opportunityId: id,
        createdAt: firestoreSdk.serverTimestamp()
      });
      savedOpportunityIds.add(id);
    }
    renderOpportunities();
    return;
  }

  if (savedOpportunityTitles.includes(title)) {
    savedOpportunityTitles = savedOpportunityTitles.filter((savedTitle) => savedTitle !== title);
  } else {
    savedOpportunityTitles.push(title);
  }
  localStorage.setItem(savedStorageKey, JSON.stringify(savedOpportunityTitles));
  if (firebaseServices?.configured) {
    dataNotice.textContent = "Saved on this device only. Sign in to sync saved opportunities with Firebase.";
  }
  renderOpportunities();
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  renderOpportunities();
  document.getElementById("opportunities").scrollIntoView({ behavior: "smooth" });
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((tab) => tab.classList.remove("active"));
    button.classList.add("active");
    renderOpportunities();
  });
});

document.querySelectorAll("[data-category]").forEach((button) => {
  button.addEventListener("click", () => {
    const category = button.dataset.category;
    const matchingTab = [...document.querySelectorAll("[data-filter]")]
      .find((tab) => tab.dataset.filter === category);
    if (matchingTab) matchingTab.click();
    document.getElementById("opportunities").scrollIntoView({ behavior: "smooth" });
  });
});

document.querySelectorAll("[data-search]").forEach((button) => {
  button.addEventListener("click", () => {
    searchInput.value = button.dataset.search;
    renderOpportunities();
    document.getElementById("opportunities").scrollIntoView({ behavior: "smooth" });
  });
});

const menuButton = document.getElementById("menuButton");
const mobileNav = document.getElementById("mobileNav");
menuButton.addEventListener("click", () => {
  const isOpen = mobileNav.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(isOpen));
});
mobileNav.addEventListener("click", (event) => {
  if (!(event.target instanceof Element) || !event.target.closest("a")) return;
  mobileNav.classList.remove("open");
  menuButton.setAttribute("aria-expanded", "false");
});

document.getElementById("headerSearch").addEventListener("click", () => {
  searchInput.focus();
  document.querySelector(".hero").scrollIntoView({ behavior: "smooth" });
});

document.addEventListener("keydown", (event) => {
  const target = event.target;
  const isTyping = target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement;
  if (event.key === "/" && !isTyping) {
    event.preventDefault();
    searchInput.focus();
    document.querySelector(".hero").scrollIntoView({ behavior: "smooth" });
  }
});

document.querySelectorAll("[data-open-auth]").forEach((button) => {
  button.addEventListener("click", () => {
    document.getElementById("authModal").hidden = false;
  });
});

document.getElementById("closeAuth").addEventListener("click", () => {
  document.getElementById("authModal").hidden = true;
});

document.getElementById("authModal").addEventListener("click", (event) => {
  if (event.target.id === "authModal") {
    event.target.hidden = true;
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    document.getElementById("authModal").hidden = true;
    closeReportModal();
    closeReminderModal();
    closeCareerGuide();
  }
});

document.getElementById("savedButton").addEventListener("click", () => {
  showSavedOnly = !showSavedOnly;
  document.getElementById("savedButton").classList.toggle("active", showSavedOnly);
  renderOpportunities();
  document.getElementById("opportunities").scrollIntoView({ behavior: "smooth" });
});

const reportStorageKey = "kaziconnect_opportunity_reports";
let activeReportTitle = "";
let activeReportId = "";
let activeReminderTitle = "";
let activeReminderId = "";

function closeReportModal() {
  document.getElementById("reportModal").hidden = true;
  document.getElementById("reportFeedback").textContent = "";
  document.getElementById("reportForm").reset();
}

document.addEventListener("click", (event) => {
  const reportButton = event.target.closest("[data-report]");
  if (!reportButton) return;
  activeReportTitle = reportButton.dataset.report;
  activeReportId = reportButton.dataset.opportunityId;
  document.getElementById("reportListingName").textContent =
    `Reporting: ${activeReportTitle}. Tell us what looks suspicious. Never include passwords or mobile-money PINs.`;
  document.getElementById("reportModal").hidden = false;
  document.getElementById("reportReason").focus();
});

document.getElementById("closeReport").addEventListener("click", closeReportModal);

document.getElementById("reportModal").addEventListener("click", (event) => {
  if (event.target.id === "reportModal") closeReportModal();
});

document.getElementById("reportForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const reason = document.getElementById("reportReason").value;
  const details = document.getElementById("reportDetails").value.trim();

  if (!reason) {
    document.getElementById("reportFeedback").textContent = "Please select a reason.";
    return;
  }

  const feedback = document.getElementById("reportFeedback");
  if (firebaseServices?.configured) {
    if (!currentUser) {
      window.location.href = signInUrl();
      return;
    }

    try {
      await firebaseServices.firestoreSdk.addDoc(
        firebaseServices.firestoreSdk.collection(firebaseServices.db, "reports"),
        {
          reporterId: currentUser.uid,
          opportunityId: activeReportId,
          opportunityTitle: activeReportTitle,
          reason,
          details,
          status: "pending",
          createdAt: firebaseServices.firestoreSdk.serverTimestamp()
        }
      );
      feedback.textContent = "Report sent for safety review. Thank you for helping protect the community.";
      setTimeout(closeReportModal, 1600);
    } catch (error) {
      console.error("Could not submit opportunity report:", error);
      feedback.textContent = firebaseErrorMessage(error);
    }
    return;
  }

  let reports = [];
  try {
    const saved = JSON.parse(localStorage.getItem(reportStorageKey) || "[]");
    reports = Array.isArray(saved) ? saved : [];
  } catch (error) {
    console.warn("Could not read local safety reports:", error);
  }
  reports.push({ opportunity: activeReportTitle, reason, details, reportedAt: new Date().toISOString() });
  localStorage.setItem(reportStorageKey, JSON.stringify(reports));
  feedback.textContent = "Report saved on this device. Configure Firebase to send it for review.";
  setTimeout(closeReportModal, 1600);
});

function closeReminderModal() {
  document.getElementById("reminderModal").hidden = true;
  document.getElementById("reminderFeedback").textContent = "";
  document.getElementById("reminderForm").reset();
}

document.addEventListener("click", (event) => {
  const reminderButton = event.target.closest("[data-reminder]");
  if (!reminderButton) return;
  activeReminderTitle = reminderButton.dataset.reminder;
  activeReminderId = reminderButton.dataset.opportunityId;
  document.getElementById("reminderListingName").textContent =
    `${activeReminderTitle} — ${reminderButton.dataset.deadline}`;
  document.getElementById("reminderModal").hidden = false;
  document.getElementById("reminderTiming").focus();
});

document.getElementById("closeReminder").addEventListener("click", closeReminderModal);

document.getElementById("reminderModal").addEventListener("click", (event) => {
  if (event.target.id === "reminderModal") closeReminderModal();
});

document.getElementById("reminderForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const daysBefore = Number(document.getElementById("reminderTiming").value);

  if (firebaseServices?.configured) {
    if (!currentUser) {
      window.location.href = signInUrl();
      return;
    }

    try {
      const selectedOpportunity = opportunities.find((item) => opportunityId(item) === activeReminderId);
      await firebaseServices.firestoreSdk.setDoc(
        firebaseServices.firestoreSdk.doc(
          firebaseServices.db,
          "deadlineReminders",
          `${currentUser.uid}_${activeReminderId}`
        ),
        {
          userId: currentUser.uid,
          opportunityId: activeReminderId,
          opportunityTitle: activeReminderTitle,
          deadline: selectedOpportunity?.deadline || "",
          daysBefore,
          createdAt: firebaseServices.firestoreSdk.serverTimestamp()
        }
      );
      cloudReminders.add(activeReminderId);
      document.getElementById("reminderFeedback").textContent =
        `Reminder preference saved to your Firebase account: ${daysBefore} day${daysBefore === 1 ? "" : "s"} before the deadline.`;
      renderOpportunities();
      setTimeout(closeReminderModal, 1600);
    } catch (error) {
      console.error("Could not save deadline reminder:", error);
      document.getElementById("reminderFeedback").textContent = firebaseErrorMessage(error);
    }
    return;
  }

  savedReminders = savedReminders.filter((reminder) => reminder.opportunity !== activeReminderTitle);
  savedReminders.push({
    opportunity: activeReminderTitle,
    daysBefore,
    createdAt: new Date().toISOString()
  });
  localStorage.setItem(reminderStorageKey, JSON.stringify(savedReminders));

  document.getElementById("reminderFeedback").textContent =
    `Reminder preference saved: ${daysBefore} day${daysBefore === 1 ? "" : "s"} before the deadline.`;
  renderOpportunities();
  setTimeout(closeReminderModal, 1600);
});

async function loadFirebaseData() {
  const session = await getFirebaseSession();
  if (!session.configured) {
    dataNotice.textContent = "Preview listings are shown. Configure Firebase to load live opportunities.";
    renderOpportunities();
    return;
  }

  firebaseServices = session.services;
  currentUser = session.user;
  const { db, firestoreSdk } = firebaseServices;

  try {
    const listings = await firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(db, "opportunities"),
      firestoreSdk.where("listingStatus", "==", "active")
    ));
    if (listings.size) {
      opportunities = listings.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }));
      hasLiveListings = true;
      dataNotice.textContent = "Live opportunities loaded from Firebase.";
    } else {
      hasLiveListings = false;
      opportunities = [...opportunityCatalog];
      dataNotice.textContent = "No published opportunities yet. Preview listings are shown until an administrator publishes verified listings.";
    }

    if (currentUser) {
      const saved = await firestoreSdk.getDocs(firestoreSdk.query(
        firestoreSdk.collection(db, "savedOpportunities"),
        firestoreSdk.where("userId", "==", currentUser.uid)
      ));
      savedOpportunityIds = new Set(saved.docs.map((snapshot) => snapshot.data().opportunityId));

      const reminders = await firestoreSdk.getDocs(firestoreSdk.query(
        firestoreSdk.collection(db, "deadlineReminders"),
        firestoreSdk.where("userId", "==", currentUser.uid)
      ));
      cloudReminders = new Set(reminders.docs.map((snapshot) => snapshot.data().opportunityId));
    }
  } catch (error) {
    console.error("Could not load Firebase opportunities or personal data:", error);
    dataNotice.textContent = `${firebaseErrorMessage(error)} Preview listings are shown where available.`;
  }

  const liveCount = document.getElementById("liveCount");
  if (liveCount) liveCount.textContent = String(hasLiveListings ? opportunities.length : 0);
  renderOpportunities();
}

const careerResources = [
  {
    id: "cv-writing",
    title: "Write a clear, effective CV",
    category: "CV & Applications",
    duration: "8 min read",
    summary: "Structure your skills, experience and education to match Kenyan job applications.",
    sections: [
      {
        heading: "Start with a clear structure",
        paragraphs: [
          "Keep your CV easy to scan, usually one or two pages. Put your name and contact details at the top, followed by a short profile, relevant skills, experience, education and relevant training.",
          "Use reverse chronological order so the most recent experience or education appears first. If you are new to work, include volunteering, attachments, projects, leadership and practical coursework."
        ],
        bullets: [
          "Use a professional email address and a phone number you can access.",
          "Use consistent headings, spacing and dates.",
          "Include only contact details needed to reach you; never include passwords, PINs or account credentials."
        ]
      },
      {
        heading: "Show evidence, not just duties",
        paragraphs: [
          "For each role or project, explain what you did and what changed as a result. Add accurate numbers when you know them, such as customers supported, time saved or work completed."
        ],
        bullets: [
          "Instead of “responsible for sales,” describe the products you promoted and the results you achieved.",
          "Match genuine skills and experience to the requirements in the advert.",
          "Do not invent qualifications, dates, references or achievements."
        ]
      },
      {
        heading: "Tailor the CV to the opportunity",
        paragraphs: [
          "Read the advert carefully and identify the skills and qualifications the employer says are essential. Move the most relevant, truthful evidence higher on the page and use familiar wording for your skills without copying whole sentences from the advert.",
          "You do not need a different life story for every application. Keep a complete master CV for yourself, then make a focused copy for each role and remove information that does not help the employer assess your fit."
        ],
        bullets: [
          "Keep dates, job titles and organization names consistent across your CV and application form.",
          "Explain employment or education gaps briefly and honestly if they are relevant.",
          "Ask a trusted person to review clarity, not to add experience you did not have."
        ]
      },
      {
        heading: "Use a concise profile and skill list",
        paragraphs: [
          "A short profile can summarize the kind of role you are seeking, your strongest relevant skills and one source of evidence. Avoid vague claims such as “hard-working team player” unless you show how you work with others.",
          "For a first role, transferable skills can come from coursework, volunteering, family responsibilities, community projects or personal work. Label the setting accurately so the reader understands what was paid employment and what was not."
        ],
        bullets: [
          "Choose skills that appear in the advert and that you can discuss in an interview.",
          "Group related tools or qualifications instead of repeating them in several sections.",
          "Do not include sensitive identity, financial or account information."
        ]
      },
      {
        heading: "Review before sending",
        paragraphs: [
          "Check spelling, phone number, email address and dates. Follow the employer’s requested file format and name the file clearly, for example Jane-Wanjiku-CV.pdf. Use the CV builder to create a first draft, then edit it for each role.",
          "Open the saved file before sending to make sure the formatting survived. If applying by email, attach the correct version and write a short message that names the position."
        ],
        bullets: [
          "Confirm every claim is accurate and every link works.",
          "Use a readable font, clear section headings and consistent spacing.",
          "Keep a copy of the exact CV and advert used for each application."
        ]
      }
    ],
    action: { label: "Open the CV builder", href: "index.html?view=toolkit&tool=cv" }
  },
  {
    id: "interview-preparation",
    title: "Prepare for a first job interview",
    category: "Interview",
    duration: "8 min read",
    summary: "Practice common questions and present your strengths with specific examples.",
    sections: [
      {
        heading: "Prepare for the conversation",
        paragraphs: [
          "Read the job description and research the organization using its official website. Be ready to explain why the role interests you and how your real experience relates to its requirements."
        ],
        bullets: [
          "Plan your route or test the video-call link and connection in advance.",
          "Keep your CV, certificates and references ready if requested.",
          "Prepare two or three thoughtful questions about the role and team."
        ]
      },
      {
        heading: "Use a specific example",
        paragraphs: [
          "For experience-based questions, use STAR: describe the Situation, your Task, the Action you took and the Result. A school project, attachment, community activity or personal project can be a good example if it is relevant and truthful."
        ],
        bullets: [
          "Keep the context brief and focus on what you personally did.",
          "Explain the result and what you learned.",
          "Practice aloud, but avoid memorizing a script."
        ]
      },
      {
        heading: "Build a small story bank",
        paragraphs: [
          "Prepare three or four real examples that show useful skills such as solving a problem, learning quickly, helping a customer, working with a team or taking responsibility. One example can answer several questions if you explain the relevant part honestly.",
          "A simple outline is enough: what was happening, what you were responsible for, what you personally did, and what happened afterward. If the result was mixed, say what you learned and what you would change next time."
        ],
        bullets: [
          "Use examples from work, school, an attachment, volunteering or a personal project.",
          "Be clear about your own contribution when a group was involved.",
          "Do not disclose another person’s private information."
        ]
      },
      {
        heading: "Practice questions and thoughtful questions",
        paragraphs: [
          "Practice a short introduction, why you want the role, a strength you can demonstrate, a challenge you handled and what you hope to learn. Keep answers focused; the interviewer can ask follow-up questions.",
          "Prepare questions that help you understand the work, such as what a typical week looks like, how success is measured, what training is provided and what the next hiring steps are."
        ],
        bullets: [
          "Listen to the whole question and ask for clarification if needed.",
          "If you do not know an answer, explain how you would find out.",
          "Do not pay an interview, recruitment or placement fee."
        ]
      },
      {
        heading: "Handle the practical details safely",
        paragraphs: [
          "Confirm the interview time, location and contact person through a trusted channel. A legitimate employer should not ask you to pay a fee to attend an interview or secure a job. Afterward, send a brief thank-you if you have a verified contact."
        ],
        bullets: []
      }
    ],
    action: { label: "Start interview practice", href: "index.html?view=toolkit&tool=interview" }
  },
  {
    id: "recruitment-scams",
    title: "Spot recruitment scams",
    category: "Safety",
    duration: "7 min read",
    summary: "Recognize payment requests, fake profiles and suspicious application instructions.",
    sections: [
      {
        heading: "Warning signs",
        paragraphs: [
          "Be cautious if a recruiter pressures you to act immediately, offers a guaranteed job without a credible process or communicates only through an unofficial account."
        ],
        bullets: [
          "Requests for application, interview, training, medical or placement fees.",
          "Requests for your mobile-money PIN, password, one-time code or bank login.",
          "Links that imitate an organization’s name or ask for unnecessary identity documents."
        ]
      },
      {
        heading: "Verify before sharing information",
        paragraphs: [
          "Find the organization’s official website independently and compare the vacancy, contact details and application instructions. Contact the organization through a phone number or email listed on its official site, not only the details in a suspicious message.",
          "If you already shared financial credentials, contact your bank or mobile-money provider immediately using its official support channel. Report suspicious listings to the platform."
        ],
        bullets: []
      },
      {
        heading: "Pause and check unusual requests",
        paragraphs: [
          "A professional-looking logo or a message from a familiar name does not prove that the sender represents the organization. Scammers can copy branding, use look-alike web addresses and pressure applicants to move a conversation to a private messaging account.",
          "Do not send money, mobile-money PINs, passwords, one-time codes, bank logins or original identity documents to an unverified contact. A job offer should not depend on paying an unofficial fee."
        ],
        bullets: [
          "Do not open unexpected attachments or install software sent by a recruiter.",
          "Check the sender’s email domain character by character against the official site.",
          "If you are unsure, stop replying and contact the organization using independently found contact details."
        ]
      },
      {
        heading: "If something feels wrong",
        paragraphs: [
          "Keep the message, listing link and payment instructions as evidence, but do not forward sensitive identity or financial information. Report the listing to the platform and contact the real organization through its official channel.",
          "If you have already shared a password or one-time code, change the affected password from the official service and contact your bank or mobile-money provider promptly if financial access may be at risk."
        ],
        bullets: []
      }
    ],
    action: { label: "Browse verified opportunities", href: "index.html#opportunities" }
  },
  {
    id: "cover-letter",
    title: "Write an application cover letter",
    category: "CV & Applications",
    duration: "8 min read",
    summary: "Use a simple, professional format that explains your fit for each opportunity.",
    sections: [
      {
        heading: "Make the purpose obvious",
        paragraphs: [
          "Address the letter to the named contact if the advert provides one. Otherwise, “Dear Hiring Team” is appropriate. State the role and organization in the opening, and keep the letter concise—usually three or four short paragraphs."
        ],
        bullets: [
          "Use the same name and contact details as your CV.",
          "Use a clear subject line when sending by email.",
          "Follow any length or file-format instructions in the advert."
        ]
      },
      {
        heading: "Connect your evidence to the role",
        paragraphs: [
          "Choose one or two relevant strengths and support each with a genuine example. Explain why this particular role or organization interests you, rather than repeating your CV or using a generic letter."
        ],
        bullets: [
          "Be specific about the skill and the situation where you used it.",
          "Do not claim experience or qualifications you do not have.",
          "Close politely and invite the employer to discuss your application."
        ]
      },
      {
        heading: "Use a simple four-part structure",
        paragraphs: [
          "Paragraph one: name the role and say where you found it. Paragraph two: connect one or two relevant strengths to the employer’s requirements. Paragraph three: explain why the organization or work interests you and include another specific example. Paragraph four: thank the reader and state how you can be contacted.",
          "A useful sentence pattern is: “In [real setting], I used [skill] to [action], which led to [accurate result or learning].” Replace every bracketed part with your own truthful details; do not send a template with placeholders still in it."
        ],
        bullets: [
          "Keep the letter to one page unless the employer asks for something different.",
          "Use a professional greeting when a contact is named; otherwise use a neutral greeting.",
          "Do not repeat your entire CV or make claims you cannot support."
        ]
      },
      {
        heading: "Proofread and send",
        paragraphs: [
          "Check the organization and role names carefully, then read the letter aloud. Save it as a PDF if requested and use a descriptive filename. The cover-letter builder can help you make a draft to personalize."
        ],
        bullets: [
          "Check that the greeting, role title and organization name are correct.",
          "Use the requested file format and a clear filename.",
          "Attach the final version and keep a copy of the message you sent."
        ]
      }
    ],
    action: { label: "Open the cover-letter builder", href: "index.html?view=toolkit&tool=cover" }
  },
  {
    id: "salary-expectations",
    title: "Answer salary expectations",
    category: "Interview",
    duration: "6 min read",
    summary: "Research compensation and give a confident, realistic response.",
    sections: [
      {
        heading: "Research before choosing a figure",
        paragraphs: [
          "Look for reliable, recent salary information for similar roles, experience levels and locations. Consider whether the advert describes gross or take-home pay, and whether it includes benefits, allowances or commission."
        ],
        bullets: [
          "Use more than one credible source where possible.",
          "Set a realistic range based on the role and your experience.",
          "Do not rely on an unverified recruiter’s promise of unusually high pay."
        ]
      },
      {
        heading: "Answer clearly and stay open",
        paragraphs: [
          "You can give a researched range and explain that you are open to discussing the full responsibilities and compensation package. If the role has not been described clearly, ask for the employer’s budgeted range first."
        ],
        bullets: [
          "Be truthful about your expectations.",
          "Clarify benefits and working arrangements respectfully.",
          "Never pay money to receive an offer or negotiate a salary."
        ]
      },
      {
        heading: "Respond when you need more information",
        paragraphs: [
          "If you are asked for a figure before you understand the role, ask about the responsibilities, location, working hours and the employer’s budgeted range. You can explain that you are considering the full compensation package and are open to a reasonable discussion.",
          "If you choose to give a range, base it on reliable research and your experience. State whether you mean gross pay or take-home pay, and avoid giving a number you would not genuinely consider."
        ],
        bullets: [
          "Compare similar roles, experience levels and locations rather than relying on one informal comment.",
          "Consider benefits, allowances, commission, contract length and work expenses.",
          "Ask for important offer terms in writing before making a decision."
        ]
      },
      {
        heading: "Keep the discussion professional",
        paragraphs: [
          "Listen to the full offer, ask questions calmly and take reasonable time to consider it. If the offer is below your researched range, explain your evidence and ask whether there is flexibility. You can also ask about a review date or other parts of the package.",
          "Treat unusually high promises, pressure to accept immediately, or requests for a fee as warning signs. Verify the employer and the offer independently before sharing documents or money."
        ],
        bullets: []
      }
    ],
    action: { label: "Practice interview questions", href: "index.html?view=toolkit&tool=interview" }
  },
  {
    id: "verify-opportunity",
    title: "Verify an opportunity before applying",
    category: "Safety",
    duration: "7 min read",
    summary: "Check the organization, official source, application link and published deadline.",
    sections: [
      {
        heading: "Check the original source",
        paragraphs: [
          "Search for the vacancy on the employer’s official website or verified careers page. Compare the role title, location, requirements, deadline and contact details with the listing you received."
        ],
        bullets: [
          "Check the spelling of the website domain before opening or submitting information.",
          "If a listing links to another site, confirm that the employer identifies it as an authorized application provider.",
          "Be cautious of requests for payment, PINs, passwords or unrelated personal documents."
        ]
      },
      {
        heading: "Keep a reliable record",
        paragraphs: [
          "Save the official advert link, deadline and the date you applied. If details conflict, contact the organization using contact information from its own website before sharing personal information."
        ],
        bullets: [
          "Save the official advert URL, closing date and contact details.",
          "Record when you applied and which documents you shared.",
          "Use a separate, strong password if the employer’s application site requires an account."
        ]
      },
      {
        heading: "Check the application process",
        paragraphs: [
          "A trustworthy application should explain what information is needed and how to submit it. Be cautious if the process asks for payment, a mobile-money PIN, passwords, one-time codes or unrelated financial details.",
          "Only provide identity or qualification documents when the employer has a clear, legitimate need and you have verified the recipient and submission channel. Do not send original documents or expose private data in a public post."
        ],
        bullets: [
          "Check that the closing date has not passed and note any time zone or time of day stated.",
          "Make sure the role location, eligibility and required qualifications fit your situation.",
          "If links or details conflict, pause and verify with the organization before applying."
        ]
      }
    ],
    action: { label: "Browse opportunities", href: "index.html#opportunities" }
  }
];

let activeResourceFilter = "All";

function renderCareerResources() {
  const resources = careerResources.filter((resource) =>
    activeResourceFilter === "All" || resource.category === activeResourceFilter
  );

  document.getElementById("resourceGrid").innerHTML = resources.map((resource) => `
    <article class="career-resource">
      <div class="career-resource-top">
        <span class="resource-type">${escapeHtml(resource.category)}</span>
        <span class="resource-duration">${escapeHtml(resource.duration)}</span>
      </div>
      <h3>${escapeHtml(resource.title)}</h3>
      <p>${escapeHtml(resource.summary)}</p>
      <button type="button" data-resource="${escapeHtml(resource.id)}">Read guide <span>→</span></button>
    </article>
  `).join("");
}

document.querySelectorAll("[data-resource-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    activeResourceFilter = button.dataset.resourceFilter;
    document.querySelectorAll("[data-resource-filter]").forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    renderCareerResources();
  });
});

document.addEventListener("click", (event) => {
  const resourceButton = event.target instanceof Element
    ? event.target.closest("[data-resource]")
    : null;
  if (!resourceButton) return;
  openCareerGuide(resourceButton.dataset.resource, resourceButton);
});

const guideModal = document.getElementById("guideModal");
const guideDialog = guideModal.querySelector(".guide-modal");
let lastGuideTrigger = null;

function openCareerGuide(id, trigger) {
  const resource = careerResources.find((item) => item.id === id);
  if (!resource) {
    console.error(`Career guide not found: ${id}`);
    return;
  }

  lastGuideTrigger = trigger;
  document.getElementById("guideMeta").textContent = `${resource.category} · ${resource.duration}`;
  document.getElementById("guideTitle").textContent = resource.title;
  document.getElementById("guideContent").innerHTML = `
    <p class="guide-intro">${escapeHtml(resource.summary)}</p>
    ${resource.sections.map((section) => `
      <section>
        <h3>${escapeHtml(section.heading)}</h3>
        ${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
        ${section.bullets.length
          ? `<ul>${section.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul>`
          : ""}
      </section>
    `).join("")}
    <a class="button button-primary guide-action" href="${escapeHtml(resource.action.href)}">${escapeHtml(resource.action.label)}</a>
  `;
  guideModal.hidden = false;
  document.getElementById("closeGuide").focus();
}

function closeCareerGuide() {
  if (guideModal.hidden) return;
  guideModal.hidden = true;
  if (lastGuideTrigger?.isConnected) lastGuideTrigger.focus();
}

document.getElementById("closeGuide").addEventListener("click", closeCareerGuide);
guideModal.addEventListener("click", (event) => {
  if (event.target === guideModal) closeCareerGuide();
});
guideDialog.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeCareerGuide();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...guideDialog.querySelectorAll('a[href], button:not([disabled])')];
  if (!focusable.length) {
    event.preventDefault();
    guideDialog.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

renderOpportunities();
renderRecentlyViewed();
renderCareerResources();
loadFirebaseData().catch((error) => {
  console.error("Firebase homepage initialization failed:", error);
  dataNotice.textContent = firebaseErrorMessage(error);
});

document.getElementById("mascotLauncher").addEventListener("click", () => {
  document.getElementById("mascotPanel").hidden = false;
});
document.getElementById("closeMascot").addEventListener("click", () => {
  document.getElementById("mascotPanel").hidden = true;
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const installButton = document.getElementById("installAppButton");
  if (installButton) installButton.hidden = false;
});

document.getElementById("installAppButton")?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById("installAppButton").hidden = true;
});

document.querySelectorAll("[data-mascot-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const message = document.getElementById("mascotMessage");
    if (button.dataset.mascotAction === "search") {
      window.location.href = "index.html?view=advanced-search";
    } else if (button.dataset.mascotAction === "plan") {
      window.location.href = "index.html?view=applications#progress";
    } else {
      message.textContent = "Check the official domain, verify the deadline and never send payment or a PIN to apply.";
    }
  });
});

document.getElementById("loadMore").addEventListener("click", () => {
  window.location.href = "index.html?view=advanced-search";
});
