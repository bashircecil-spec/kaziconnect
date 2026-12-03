import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";
import { findSkillGaps, identifyOpportunityQualityIssues, scoreMentorMatch } from "./career-center-utils.js";
import { candidateProfileStorageKey, normalizeCandidateProfile } from "./candidate-profile.js";

const checklistKeys = ["role", "cv", "cover", "references", "interview"];
const skillLearningUrl = "https://learn.microsoft.com/training/";
let services;
let currentUser;
let currentRole;
let profile;
let applications = [];
let mentors = [];

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function setFeedback(id, message) {
  document.getElementById(id).textContent = message;
}

function renderEmpty(container, message) {
  container.innerHTML = `<p class="career-empty">${escapeHtml(message)}</p>`;
}

function timestampLabel(value) {
  if (!value) return "";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
}

function renderSkillGaps(role, skills) {
  let gaps;
  try {
    gaps = findSkillGaps(role, skills);
  } catch (error) {
    setFeedback("skillPlanFeedback", error.message);
    return;
  }
  const results = document.getElementById("skillGapResults");
  const roleLabel = document.getElementById("targetRole").selectedOptions[0].textContent;
  results.innerHTML = gaps.length
    ? `<article class="career-item"><h3>Skills to explore for ${escapeHtml(roleLabel)}</h3>
        <ul>${gaps.map((skill) => `<li>${escapeHtml(skill)}</li>`).join("")}</ul>
        <p>Start with a free learning module, then practise the skill in a small project or volunteer assignment.</p>
        <a href="${skillLearningUrl}" target="_blank" rel="noopener noreferrer">Explore Microsoft Learn</a>
        <p>Learning links are suggestions, not endorsements or guarantees of employment.</p>
      </article>`
    : '<article class="career-item"><h3>Good starting match</h3><p>Your listed skills cover the common skills in this guide. Keep building practical examples for your CV.</p></article>';
  setFeedback("skillPlanFeedback", "");
}

function parseSkills(value) {
  return [...new Set(String(value || "").split(/[,;\n]/).map((skill) => skill.trim()).filter(Boolean))]
    .slice(0, 30);
}

async function saveSkillPlan(event) {
  event.preventDefault();
  const role = document.getElementById("targetRole").value;
  const skills = parseSkills(document.getElementById("currentSkills").value);
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await services.firestoreSdk.setDoc(
      services.firestoreSdk.doc(services.db, "careerPlans", currentUser.uid),
      { userId: currentUser.uid, targetRole: role, skills, updatedAt: services.firestoreSdk.serverTimestamp() }
    );
    renderSkillGaps(role, skills);
    setFeedback("skillPlanFeedback", "Your plan is saved privately to your account.");
  } catch (error) {
    console.error("Could not save career skill plan:", error);
    setFeedback("skillPlanFeedback", firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
}

function selectedApplication() {
  const id = document.getElementById("prepApplication").value;
  return applications.find((application) => application.id === id);
}

function renderApplicationPrep() {
  const select = document.getElementById("prepApplication");
  const application = selectedApplication();
  const disabled = !application;
  document.getElementById("prepChecklist").querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.disabled = disabled;
    input.checked = Boolean(application?.prepChecklist?.[input.value]);
  });
  document.getElementById("prepNotes").disabled = disabled;
  document.getElementById("savePrep").disabled = disabled;
  document.getElementById("shareApplication").disabled = disabled;
  document.getElementById("prepNotes").value = application?.prepNotes || "";
  if (!select.value) setFeedback("prepFeedback", "Add an application in My dashboard to use this workspace.");
  else setFeedback("prepFeedback", "");
}

async function loadApplications() {
  const { firestoreSdk, db } = services;
  const result = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(db, "applications"),
    firestoreSdk.where("userId", "==", currentUser.uid)
  ));
  applications = result.docs.map((document) => {
    const data = document.data();
    return {
      id: document.id,
      name: data.opportunityName || "Untitled opportunity",
      organization: data.organization || "Organization not specified",
      prepChecklist: data.prepChecklist || {},
      prepNotes: data.prepNotes || ""
    };
  });
  const select = document.getElementById("prepApplication");
  select.innerHTML = applications.length
    ? applications.map((application) =>
      `<option value="${escapeHtml(application.id)}">${escapeHtml(application.name)} — ${escapeHtml(application.organization)}</option>`
    ).join("")
    : '<option value="">No applications saved</option>';
  renderApplicationPrep();
}

async function saveApplicationPrep() {
  const application = selectedApplication();
  if (!application) {
    setFeedback("prepFeedback", "Choose an application before saving.");
    return;
  }
  const checklist = Object.fromEntries([...document.querySelectorAll("#prepChecklist input")]
    .map((input) => [input.value, input.checked]));
  const notes = document.getElementById("prepNotes").value.trim().slice(0, 1500);
  const button = document.getElementById("savePrep");
  button.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "applications", application.id),
      { prepChecklist: checklist, prepNotes: notes, updatedAt: services.firestoreSdk.serverTimestamp() }
    );
    application.prepChecklist = checklist;
    application.prepNotes = notes;
    setFeedback("prepFeedback", "Checklist and private notes saved.");
  } catch (error) {
    console.error("Could not save application preparation:", error);
    setFeedback("prepFeedback", firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
}

function renderCandidateShares(shares) {
  const list = document.getElementById("candidateShares");
  if (!shares.length) {
    renderEmpty(list, "You have not shared an application summary yet.");
    return;
  }
  list.innerHTML = shares.map((share) => `
    <article class="career-item">
      <h4>${escapeHtml(share.opportunityName)} · ${escapeHtml(share.organization)}</h4>
      <p>Shared with ${escapeHtml(share.recipientEmail)} · ${escapeHtml(share.responseStatus || "pending")}</p>
      ${share.responseMessage ? `<p>${escapeHtml(share.responseMessage)}</p>` : ""}
      <p>Created ${escapeHtml(timestampLabel(share.createdAt))}${share.respondedAt ? ` · Updated ${escapeHtml(timestampLabel(share.respondedAt))}` : ""}</p>
    </article>
  `).join("");
}

async function loadCandidateShares() {
  const { firestoreSdk, db } = services;
  const result = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(db, "applicationShares"),
    firestoreSdk.where("ownerUid", "==", currentUser.uid)
  ));
  renderCandidateShares(result.docs.map((document) => ({ id: document.id, ...document.data() })));
}

async function shareApplication() {
  const application = selectedApplication();
  const email = document.getElementById("shareEmployerEmail").value.trim().toLowerCase();
  const context = document.getElementById("shareContext").value.trim();
  const consent = document.getElementById("shareConsent").checked;
  const feedback = "shareFeedback";
  if (!application) return setFeedback(feedback, "Choose an application first.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFeedback(feedback, "Enter a valid employer account email.");
  if (email === String(currentUser.email || "").toLowerCase()) return setFeedback(feedback, "Choose the employer's account email, not your own.");
  if (!consent) return setFeedback(feedback, "Confirm consent before sharing any details.");
  const button = document.getElementById("shareApplication");
  button.disabled = true;
  try {
    await services.firestoreSdk.addDoc(
      services.firestoreSdk.collection(services.db, "applicationShares"),
      {
        ownerUid: currentUser.uid,
        recipientEmail: email,
        applicantName: profile.displayName || currentUser.displayName || "KaziConnect member",
        opportunityName: application.name,
        organization: application.organization,
        context,
        consent: true,
        responseStatus: "pending",
        responseMessage: "",
        createdAt: services.firestoreSdk.serverTimestamp()
      }
    );
    document.getElementById("shareContext").value = "";
    document.getElementById("shareConsent").checked = false;
    setFeedback(feedback, "Response request created. The employer must sign in with that email and an approved employer account to reply.");
    await loadCandidateShares();
  } catch (error) {
    console.error("Could not create employer response request:", error);
    setFeedback(feedback, firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
}

function renderEmployerShares(shares) {
  const list = document.getElementById("employerShares");
  if (!shares.length) {
    renderEmpty(list, "No candidates have shared response requests with this employer account.");
    return;
  }
  list.innerHTML = shares.map((share) => `
    <article class="career-item">
      <h4>${escapeHtml(share.opportunityName)} · ${escapeHtml(share.organization)}</h4>
      <p>Candidate: ${escapeHtml(share.applicantName)} · Shared ${escapeHtml(timestampLabel(share.createdAt))}</p>
      ${share.context ? `<p>${escapeHtml(share.context)}</p>` : ""}
      <p>Current response: ${escapeHtml(share.responseStatus || "pending")}</p>
      ${share.responseMessage ? `<p>${escapeHtml(share.responseMessage)}</p>` : ""}
      <label for="response-${escapeHtml(share.id)}">Update response</label>
      <select id="response-${escapeHtml(share.id)}" data-response-status="${escapeHtml(share.id)}">
        ${["pending", "reviewing", "interview", "offer", "not-selected"].map((status) =>
          `<option value="${status}"${(share.responseStatus || "pending") === status ? " selected" : ""}>${status.replace("-", " ")}</option>`
        ).join("")}
      </select>
      <label for="response-note-${escapeHtml(share.id)}">Message to candidate</label>
      <textarea id="response-note-${escapeHtml(share.id)}" maxlength="500" rows="2">${escapeHtml(share.responseMessage || "")}</textarea>
      <button class="button button-outline" type="button" data-save-response="${escapeHtml(share.id)}">Send update</button>
    </article>
  `).join("");
  list.querySelectorAll("[data-save-response]").forEach((button) => {
    button.addEventListener("click", () => updateEmployerResponse(button.dataset.saveResponse, button));
  });
}

async function loadEmployerShares() {
  if (currentRole !== "employer" || !currentUser.email) return;
  document.getElementById("employerInbox").hidden = false;
  const { firestoreSdk, db } = services;
  const result = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(db, "applicationShares"),
    firestoreSdk.where("recipientEmail", "==", currentUser.email.toLowerCase())
  ));
  renderEmployerShares(result.docs.map((document) => ({ id: document.id, ...document.data() })));
}

async function updateEmployerResponse(id, button) {
  const status = document.getElementById(`response-${id}`).value;
  const responseMessage = document.getElementById(`response-note-${id}`).value.trim().slice(0, 500);
  button.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "applicationShares", id),
      { responseStatus: status, responseMessage, respondedAt: services.firestoreSdk.serverTimestamp() }
    );
    await loadEmployerShares();
    setFeedback("careerCenterStatus", "Employer response update sent to the candidate.");
  } catch (error) {
    console.error("Could not update employer response:", error);
    setFeedback("careerCenterStatus", firebaseErrorMessage(error));
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

function renderListingAudit(opportunities) {
  const issues = identifyOpportunityQualityIssues(opportunities);
  const summary = document.getElementById("listingAuditSummary");
  const results = document.getElementById("listingAuditResults");
  summary.textContent = `${opportunities.length} active listings checked · ${issues.length} need a closer look.`;
  if (!issues.length) {
    renderEmpty(results, "No quality flags found in the currently published listings.");
    return;
  }
  results.innerHTML = issues.slice(0, 30).map((item) => `
    <article class="career-item">
      <h4>${escapeHtml(item.title || "Untitled listing")}</h4>
      <p>${escapeHtml(item.organization || "Organization not listed")}</p>
      <p>${item.issues.map((issue) => `<span class="badge">${escapeHtml(issue)}</span>`).join("")}</p>
      <button class="button button-outline" type="button" data-report-listing="${escapeHtml(item.id)}" data-report-title="${escapeHtml(item.title || "Untitled listing")}" data-report-issues="${escapeHtml(item.issues.join(", "))}">Report a possible issue</button>
    </article>
  `).join("");
  results.querySelectorAll("[data-report-listing]").forEach((button) => {
    button.addEventListener("click", () => reportListing(button));
  });
}

async function loadListingAudit() {
  const { firestoreSdk, db } = services;
  const result = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(db, "opportunities"),
    firestoreSdk.where("listingStatus", "==", "active"),
    firestoreSdk.limit(500)
  ));
  const opportunities = result.docs.map((document) => ({ id: document.id, ...document.data() }));
  renderListingAudit(opportunities);
}

async function reportListing(button) {
  const reportButton = button;
  button.disabled = true;
  try {
    await services.firestoreSdk.addDoc(
      services.firestoreSdk.collection(services.db, "reports"),
      {
        reporterId: currentUser.uid,
        opportunityId: button.dataset.reportListing,
        opportunityTitle: button.dataset.reportTitle,
        reason: "Listing quality: " + button.dataset.reportIssues,
        details: "Candidate-submitted quality flag; please verify against the official source.",
        status: "pending",
        createdAt: services.firestoreSdk.serverTimestamp()
      }
    );
    button.textContent = "Report sent for review";
    setFeedback("listingAuditSummary", "Thank you. The possible listing issue has been sent to the admin review queue.");
  } catch (error) {
    console.error("Could not report listing quality issue:", error);
    setFeedback("listingAuditSummary", firebaseErrorMessage(error));
    reportButton.disabled = false;
  }
}

async function submitMentorApplication(event) {
  event.preventDefault();
  const consent = document.getElementById("mentorConsent").checked;
  if (!consent) return setFeedback("mentorFeedback", "Confirm the profile visibility consent before applying.");
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const reference = services.firestoreSdk.doc(services.db, "mentorApplications", currentUser.uid);
    const previous = await services.firestoreSdk.getDoc(reference);
    const existing = previous.exists() ? previous.data() : null;
    if (existing?.status === "pending" || existing?.status === "approved") {
      setFeedback("mentorFeedback", `Your mentor application is ${existing.status}.`);
      return;
    }
    await services.firestoreSdk.setDoc(reference, {
      userId: currentUser.uid,
      displayName: document.getElementById("mentorName").value.trim().slice(0, 80),
      field: document.getElementById("mentorField").value.trim().slice(0, 80),
      county: document.getElementById("mentorCounty").value.trim().slice(0, 60),
      expertise: parseSkills(document.getElementById("mentorTopics").value).slice(0, 12),
      availability: document.getElementById("mentorAvailability").value,
      consent: true,
      status: "pending",
      submittedAt: services.firestoreSdk.serverTimestamp(),
      updatedAt: services.firestoreSdk.serverTimestamp()
    }, { merge: true });
    setFeedback("mentorFeedback", "Application sent for admin review. Your profile is not visible until approved.");
  } catch (error) {
    console.error("Could not submit mentor application:", error);
    setFeedback("mentorFeedback", firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
}

function renderMentorDirectory() {
  const list = document.getElementById("mentorDirectory");
  if (!mentors.length) {
    renderEmpty(list, "No approved mentor profiles are listed yet.");
    return;
  }
  list.innerHTML = mentors.map((mentor) => `
    <article class="career-item">
      <h4>${escapeHtml(mentor.displayName)}</h4>
      <p>${escapeHtml(mentor.field)}${mentor.county ? ` · ${escapeHtml(mentor.county)}` : ""}</p>
      <p>Match: ${escapeHtml(mentor.matchReasons.length ? mentor.matchReasons.join(", ") : "Browse this mentor's expertise")}</p>
      <p>${(mentor.expertise || []).map((topic) => `<span class="badge">${escapeHtml(topic)}</span>`).join("")}</p>
      <p>Availability: ${escapeHtml(mentor.availability || "Not specified")}</p>
      <label for="mentor-goal-${escapeHtml(mentor.id)}">Your mentoring goal</label>
      <input id="mentor-goal-${escapeHtml(mentor.id)}" maxlength="100" placeholder="e.g. Prepare for a data role">
      <label for="mentor-type-${escapeHtml(mentor.id)}">Connection type</label>
      <select id="mentor-type-${escapeHtml(mentor.id)}"><option value="mentorship">Mentorship</option><option value="referral">Referral request</option></select>
      <label for="mentor-message-${escapeHtml(mentor.id)}">Short introduction</label>
      <textarea id="mentor-message-${escapeHtml(mentor.id)}" maxlength="500" rows="2" placeholder="Do not include contact or sensitive details"></textarea>
      <button class="button button-outline" type="button" data-request-mentor="${escapeHtml(mentor.id)}">Request a connection</button>
    </article>
  `).join("");
  list.querySelectorAll("[data-request-mentor]").forEach((button) => {
    button.addEventListener("click", () => createMentorRequest(button.dataset.requestMentor, button));
  });
}

async function loadMentors() {
  const { firestoreSdk, db } = services;
  const result = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(db, "mentorProfiles"),
    firestoreSdk.where("status", "==", "approved"),
    firestoreSdk.limit(100)
  ));
  mentors = result.docs
    .filter((snapshotDocument) => snapshotDocument.id !== currentUser.uid)
    .map((snapshotDocument) => {
      const mentor = { id: snapshotDocument.id, ...snapshotDocument.data() };
      const match = scoreMentorMatch(
        mentor,
        document.getElementById("targetRole").value,
        profile.skills,
        profile.location
      );
      return { ...mentor, matchScore: match.score, matchReasons: match.reasons };
    })
    .sort((first, second) => second.matchScore - first.matchScore);
  renderMentorDirectory();
}

async function createMentorRequest(mentorId, button) {
  const goal = document.getElementById(`mentor-goal-${mentorId}`).value.trim();
  const message = document.getElementById(`mentor-message-${mentorId}`).value.trim();
  const requestType = document.getElementById(`mentor-type-${mentorId}`).value;
  if (!goal || !message) {
    setFeedback("mentorFeedback", "Add a mentoring goal and a short introduction.");
    return;
  }
  button.disabled = true;
  try {
    const id = `${mentorId}_${currentUser.uid}`;
    const reference = services.firestoreSdk.doc(services.db, "mentorRequests", id);
    const existing = await services.firestoreSdk.getDoc(reference);
    if (existing.exists()) {
      setFeedback("mentorFeedback", `A request to this mentor is already ${existing.data().status}.`);
      return;
    }
    await services.firestoreSdk.setDoc(reference, {
      requesterId: currentUser.uid,
      mentorId,
      requestType,
      goal: goal.slice(0, 100),
      message: message.slice(0, 500),
      status: "pending",
      responseMessage: "",
      createdAt: services.firestoreSdk.serverTimestamp()
    });
    setFeedback("mentorFeedback", "Mentorship request sent. The mentor can accept or decline it.");
    await loadMentorRequests();
  } catch (error) {
    console.error("Could not create mentor request:", error);
    setFeedback("mentorFeedback", firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
}

function renderMentorRequests(container, requests, received) {
  if (!requests.length) {
    renderEmpty(container, received ? "You have no incoming mentorship requests." : "You have not sent a mentorship request.");
    return;
  }
  container.innerHTML = requests.map((request) => `
    <article class="career-item">
      <h4>${received ? "Request from a KaziConnect member" : "Mentorship request"}</h4>
      <p>Connection type: ${escapeHtml(request.requestType || "mentorship")}</p>
      <p>Goal: ${escapeHtml(request.goal)}</p>
      <p>${escapeHtml(request.message)}</p>
      <p>Status: ${escapeHtml(request.status)}</p>
      ${request.responseMessage ? `<p>${escapeHtml(request.responseMessage)}</p>` : ""}
      ${received && request.status === "pending" ? `
        <label for="mentor-reply-${escapeHtml(request.id)}">Reply to the request</label>
        <textarea id="mentor-reply-${escapeHtml(request.id)}" maxlength="500" rows="2"></textarea>
        <button class="button button-outline" type="button" data-mentor-decision="${escapeHtml(request.id)}" data-decision="accepted">Accept</button>
        <button class="button button-outline" type="button" data-mentor-decision="${escapeHtml(request.id)}" data-decision="declined">Decline</button>
      ` : ""}
    </article>
  `).join("");
  container.querySelectorAll("[data-mentor-decision]").forEach((button) => {
    button.addEventListener("click", () => respondToMentorRequest(button));
  });
}

async function loadMentorRequests() {
  const { firestoreSdk, db } = services;
  const collection = firestoreSdk.collection(db, "mentorRequests");
  const [sent, received] = await Promise.all([
    firestoreSdk.getDocs(firestoreSdk.query(collection, firestoreSdk.where("requesterId", "==", currentUser.uid))),
    firestoreSdk.getDocs(firestoreSdk.query(collection, firestoreSdk.where("mentorId", "==", currentUser.uid)))
  ]);
  renderMentorRequests(
    document.getElementById("mentorRequests"),
    sent.docs.map((document) => ({ id: document.id, ...document.data() })),
    false
  );
  renderMentorRequests(
    document.getElementById("mentorIncomingRequests"),
    received.docs.map((document) => ({ id: document.id, ...document.data() })),
    true
  );
}

async function respondToMentorRequest(button) {
  const message = document.getElementById(`mentor-reply-${button.dataset.mentorDecision}`).value.trim().slice(0, 500);
  button.disabled = true;
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "mentorRequests", button.dataset.mentorDecision),
      {
        status: button.dataset.decision,
        responseMessage: message,
        respondedAt: services.firestoreSdk.serverTimestamp()
      }
    );
    await loadMentorRequests();
    setFeedback("mentorFeedback", "Your reply has been sent.");
  } catch (error) {
    console.error("Could not respond to mentor request:", error);
    setFeedback("mentorFeedback", firebaseErrorMessage(error));
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function loadMentorAdminQueue() {
  if (currentRole !== "admin") return;
  const container = document.getElementById("mentorAdminQueue");
  container.hidden = false;
  const result = await services.firestoreSdk.getDocs(services.firestoreSdk.query(
    services.firestoreSdk.collection(services.db, "mentorApplications"),
    services.firestoreSdk.where("status", "==", "pending"),
    services.firestoreSdk.limit(100)
  ));
  const applicationsToReview = result.docs.map((document) => ({ id: document.id, ...document.data() }));
  if (!applicationsToReview.length) {
    renderEmpty(container, "No mentor applications are awaiting review.");
    return;
  }
  container.innerHTML = `<h3>Mentor applications awaiting review</h3>${applicationsToReview.map((application) => `
    <article class="career-item">
      <h4>${escapeHtml(application.displayName)} · ${escapeHtml(application.field)}</h4>
      <p>${escapeHtml(application.county)} · ${(application.expertise || []).map(escapeHtml).join(", ")}</p>
      <p>Availability: ${escapeHtml(application.availability)}</p>
      <button class="button button-primary" type="button" data-approve-mentor="${escapeHtml(application.id)}">Approve profile</button>
      <button class="button button-outline" type="button" data-reject-mentor="${escapeHtml(application.id)}">Decline</button>
    </article>
  `).join("")}`;
  container.querySelectorAll("[data-approve-mentor]").forEach((button) => {
    button.addEventListener("click", () => reviewMentorApplication(button.dataset.approveMentor, "approved", button));
  });
  container.querySelectorAll("[data-reject-mentor]").forEach((button) => {
    button.addEventListener("click", () => reviewMentorApplication(button.dataset.rejectMentor, "rejected", button));
  });
}

async function reviewMentorApplication(userId, decision, button) {
  button.disabled = true;
  try {
    const { firestoreSdk, db } = services;
    const applicationRef = firestoreSdk.doc(db, "mentorApplications", userId);
    const result = await firestoreSdk.getDoc(applicationRef);
    if (!result.exists() || result.data().status !== "pending") {
      throw new Error("This mentor application is no longer pending review.");
    }
    const application = result.data();
    if (decision === "approved") {
      await firestoreSdk.setDoc(firestoreSdk.doc(db, "mentorProfiles", userId), {
        displayName: application.displayName,
        field: application.field,
        county: application.county,
        expertise: application.expertise,
        availability: application.availability,
        status: "approved",
        approvedAt: firestoreSdk.serverTimestamp()
      });
    }
    await firestoreSdk.updateDoc(applicationRef, {
      status: decision,
      reviewedAt: firestoreSdk.serverTimestamp(),
      reviewedBy: currentUser.uid
    });
    await loadMentorAdminQueue();
    await loadMentors();
    setFeedback("careerCenterStatus", `Mentor application ${decision}.`);
  } catch (error) {
    console.error("Could not review mentor application:", error);
    setFeedback("careerCenterStatus", firebaseErrorMessage(error));
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function loadCareerPlan() {
  let localProfile = {};
  try {
    localProfile = normalizeCandidateProfile(JSON.parse(localStorage.getItem(candidateProfileStorageKey) || "{}"));
  } catch (error) {
    console.warn("Could not read local candidate profile:", error);
  }
  const profileResult = await services.firestoreSdk.getDoc(
    services.firestoreSdk.doc(services.db, "profiles", currentUser.uid)
  );
  profile = normalizeCandidateProfile({
    ...localProfile,
    ...(profileResult.exists() ? profileResult.data() : {}),
    displayName: profileResult.data()?.displayName || localProfile.displayName
  });
  document.getElementById("currentSkills").value = profile.skills.join(", ");
  const result = await services.firestoreSdk.getDoc(
    services.firestoreSdk.doc(services.db, "careerPlans", currentUser.uid)
  );
  if (result.exists()) {
    document.getElementById("targetRole").value = result.data().targetRole;
    document.getElementById("currentSkills").value = (result.data().skills || profile.skills).join(", ");
    renderSkillGaps(result.data().targetRole, result.data().skills || profile.skills);
  } else {
    renderSkillGaps(document.getElementById("targetRole").value, profile.skills);
  }
}

async function start() {
  const status = document.getElementById("careerCenterStatus");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      status.textContent = "Firebase is not configured. Sign-in features are unavailable.";
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    services = session.services;
    currentUser = session.user;
    currentRole = session.role;
    status.textContent = "Your application information is private. Sharing with employers is optional and requires your consent.";

    document.getElementById("skillPlanForm").addEventListener("submit", saveSkillPlan);
    document.getElementById("prepApplication").addEventListener("change", renderApplicationPrep);
    document.getElementById("savePrep").addEventListener("click", saveApplicationPrep);
    document.getElementById("shareApplication").addEventListener("click", shareApplication);
    document.getElementById("mentorApplicationForm").addEventListener("submit", submitMentorApplication);

    await Promise.all([loadCareerPlan(), loadApplications()]);
    await Promise.all([
      loadCandidateShares(),
      loadListingAudit(),
      loadMentors(),
      loadMentorRequests(),
      loadMentorAdminQueue()
    ]);
    await loadEmployerShares();
  } catch (error) {
    console.error("Could not load career centre:", error);
    status.textContent = firebaseErrorMessage(error);
  }
}

start();
