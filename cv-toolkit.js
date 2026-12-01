import { getFirebaseSession, firebaseErrorMessage } from "./firebase-session.js";
import {
  candidateProfileCompletion,
  mergeCandidateProfiles,
  candidateProfileStorageKey,
  normalizeCandidateProfile
} from "./candidate-profile.js";

const toolTabs = [...document.querySelectorAll("[data-tool]")];
let candidateSession = null;

function activateTool(toolName) {
  const activeTab = toolTabs.find((tab) => tab.dataset.tool === toolName);
  if (!activeTab) {
    console.warn(`Career tool not found: ${toolName}`);
    return;
  }

  toolTabs.forEach((tab) => {
    const isActive = tab === activeTab;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  });
  document.querySelectorAll(".toolkit-panel").forEach((panel) => {
    panel.hidden = panel.id !== activeTab.getAttribute("aria-controls");
  });
}

toolTabs.forEach((button, index) => {
  button.addEventListener("click", () => activateTool(button.dataset.tool));
  button.addEventListener("keydown", (event) => {
    let nextIndex = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % toolTabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + toolTabs.length) % toolTabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = toolTabs.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    toolTabs[nextIndex].focus();
    activateTool(toolTabs[nextIndex].dataset.tool);
  });
});

const requestedTool = new URLSearchParams(window.location.search).get("tool");
if (requestedTool) activateTool(requestedTool);

function currentCandidateProfile() {
  return normalizeCandidateProfile({
    displayName: document.getElementById("cvName").value,
    professionalTitle: document.getElementById("cvTitle").value,
    summary: document.getElementById("cvSummary").value,
    skills: document.getElementById("cvSkills").value,
    experience: document.getElementById("cvExperience").value,
    location: document.getElementById("cvLocation").value,
    preferredLocations: document.getElementById("cvPreferredLocations").value,
    preferredCategories: [...document.querySelectorAll("[data-profile-category]:checked")]
      .map((input) => input.value),
    experienceLevel: document.getElementById("cvExperienceLevel").value,
    minimumSalary: document.getElementById("cvMinimumSalary").value
  });
}

function renderCandidateProfileCompletion() {
  const { complete, total, percent, missing } = candidateProfileCompletion(currentCandidateProfile());
  document.getElementById("profileCompletionText").textContent =
    `Profile completeness: ${percent}% (${complete} of ${total} essentials)`;
  document.getElementById("profileCompletionBar").style.width = `${percent}%`;
  document.getElementById("profileCompletionTip").textContent = missing.length
    ? `Next, add: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}.`
    : "Your profile is ready for personalized matching.";
}

function applyCandidateProfile(value) {
  const profile = normalizeCandidateProfile(value);
  document.getElementById("cvName").value = profile.displayName;
  document.getElementById("cvTitle").value = profile.professionalTitle;
  document.getElementById("cvSummary").value = profile.summary;
  document.getElementById("cvSkills").value = profile.skills.join(", ");
  document.getElementById("cvExperience").value = profile.experience;
  document.getElementById("cvLocation").value = profile.location;
  document.getElementById("cvPreferredLocations").value = profile.preferredLocations.join(", ");
  document.getElementById("cvExperienceLevel").value = profile.experienceLevel;
  document.getElementById("cvMinimumSalary").value = profile.minimumSalary || "";
  document.querySelectorAll("[data-profile-category]").forEach((input) => {
    input.checked = profile.preferredCategories.includes(input.value);
  });
  renderCandidateProfileCompletion();
}

async function initializeCandidateProfile() {
  let savedProfile = {};
  try {
    savedProfile = normalizeCandidateProfile(
      JSON.parse(localStorage.getItem(candidateProfileStorageKey) || "{}")
    );
  } catch (error) {
    console.error("Could not load the saved candidate profile from this device:", error);
    document.getElementById("candidateProfileFeedback").textContent =
      "The saved profile on this device could not be read.";
  }

  try {
    candidateSession = await getFirebaseSession();
    if (candidateSession.configured && candidateSession.user) {
      const { db, firestoreSdk } = candidateSession.services;
      const profileRef = firestoreSdk.doc(db, "profiles", candidateSession.user.uid);
      const snapshot = await firestoreSdk.getDoc(profileRef);
      if (snapshot.exists()) savedProfile = mergeCandidateProfiles(savedProfile, snapshot.data());
    }
  } catch (error) {
    console.error("Could not load the candidate profile from Firebase:", error);
    document.getElementById("candidateProfileFeedback").textContent =
      `Cloud profile could not be loaded: ${firebaseErrorMessage(error)}`;
  }

  applyCandidateProfile(savedProfile);
}

document.getElementById("cvForm").addEventListener("input", renderCandidateProfileCompletion);
document.getElementById("cvForm").addEventListener("change", renderCandidateProfileCompletion);
document.getElementById("saveCandidateProfile").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const profile = currentCandidateProfile();
  const feedback = document.getElementById("candidateProfileFeedback");
  button.disabled = true;
  try {
    localStorage.setItem(candidateProfileStorageKey, JSON.stringify(profile));
  } catch (error) {
    console.error("Could not save candidate profile on this device:", error);
    feedback.textContent = "Could not save the profile on this device. Check available browser storage.";
    button.disabled = false;
    return;
  }

  if (!candidateSession?.configured || !candidateSession.user) {
    feedback.textContent = "Profile saved on this device. Sign in to sync it with your account.";
    button.disabled = false;
    return;
  }

  try {
    const { db, firestoreSdk } = candidateSession.services;
    const profileRef = firestoreSdk.doc(db, "profiles", candidateSession.user.uid);
    const existing = await firestoreSdk.getDoc(profileRef);
    const profileData = {
      displayName: profile.displayName,
      professionalTitle: profile.professionalTitle,
      summary: profile.summary,
      skills: profile.skills,
      experience: profile.experience,
      location: profile.location,
      preferredLocations: profile.preferredLocations,
      preferredCategories: profile.preferredCategories,
      experienceLevel: profile.experienceLevel,
      minimumSalary: profile.minimumSalary,
      updatedAt: firestoreSdk.serverTimestamp()
    };
    if (!existing.exists()) {
      if (candidateSession.role && candidateSession.role !== "user") {
        feedback.textContent = "Profile saved on this device. Only job-seeker accounts can create a cloud profile.";
        return;
      }
      profileData.email = candidateSession.user.email || "";
      profileData.role = "user";
      profileData.createdAt = firestoreSdk.serverTimestamp();
    }
    await firestoreSdk.setDoc(profileRef, profileData, { merge: true });
    feedback.textContent = "Profile saved and synced to your account. Your match scores will use these preferences.";
  } catch (error) {
    console.error("Could not sync candidate profile to Firebase:", error);
    feedback.textContent = `Saved on this device, but cloud sync failed: ${firebaseErrorMessage(error)}`;
  } finally {
    button.disabled = false;
  }
});

initializeCandidateProfile().catch((error) => {
  console.error("Candidate profile initialization failed:", error);
  document.getElementById("candidateProfileFeedback").textContent =
    `Candidate profile could not be initialized: ${firebaseErrorMessage(error)}`;
});

function setFeedback(elementId, message) {
  document.getElementById(elementId).textContent = message;
}

async function copyText(previewId, feedbackId) {
  const preview = document.getElementById(previewId);
  if (preview.dataset.generated !== "true") {
    setFeedback(feedbackId, "Generate a draft before copying it.");
    return;
  }

  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error("Clipboard access is unavailable. Use the download button instead.");
    }
    await navigator.clipboard.writeText(preview.textContent);
    setFeedback(feedbackId, "Draft copied to the clipboard.");
  } catch (error) {
    console.error("Could not copy generated draft:", error);
    setFeedback(feedbackId, error.message || "Could not copy the draft. Use the download button instead.");
  }
}

function downloadText(previewId, feedbackId, nameFieldId, suffix) {
  const preview = document.getElementById(previewId);
  if (preview.dataset.generated !== "true") {
    setFeedback(feedbackId, "Generate a draft before downloading it.");
    return;
  }

  const enteredName = document.getElementById(nameFieldId).value.trim();
  const safeName = enteredName.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const filename = `${safeName || "career"}-${suffix}.txt`;
  let objectUrl = "";
  try {
    objectUrl = URL.createObjectURL(new Blob([preview.textContent], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    setFeedback(feedbackId, `Draft downloaded as ${filename}.`);
  } catch (error) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    console.error("Could not download generated draft:", error);
    setFeedback(feedbackId, error.message || "Could not download the draft.");
  }
}

document.getElementById("copyCv").addEventListener("click", () => copyText("cvPreview", "cvFeedback"));
document.getElementById("downloadCv").addEventListener("click", () =>
  downloadText("cvPreview", "cvFeedback", "cvName", "cv")
);
document.getElementById("copyCover").addEventListener("click", () => copyText("coverPreview", "coverFeedback"));
document.getElementById("downloadCover").addEventListener("click", () =>
  downloadText("coverPreview", "coverFeedback", "coverName", "cover-letter")
);
function printDraft(previewId, feedbackId) {
  const preview = document.getElementById(previewId);
  if (preview.dataset.generated !== "true") {
    setFeedback(feedbackId, "Generate a draft before printing it.");
    return;
  }
  const printWindow = window.open("", "_blank", "noopener,noreferrer");
  if (!printWindow) {
    setFeedback(feedbackId, "Allow pop-ups to print this draft.");
    return;
  }
  printWindow.document.write(`<!doctype html><html><head><title>Career document</title><style>body{font-family:Arial,sans-serif;max-width:720px;margin:40px auto;white-space:pre-wrap;line-height:1.6;color:#222}@media print{body{margin:0}}</style></head><body>${preview.textContent.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}
document.getElementById("printCv").addEventListener("click", () =>
  printDraft("cvPreview", "cvFeedback")
);
document.getElementById("printCover").addEventListener("click", () =>
  printDraft("coverPreview", "coverFeedback")
);

document.getElementById("cvForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("cvName").value.trim() || "Your Name";
  const title = document.getElementById("cvTitle").value.trim() || "Professional Title";
  const summary = document.getElementById("cvSummary").value.trim() || "Professional summary";
  const skills = document.getElementById("cvSkills").value.trim() || "Key skills";
  const experience = document.getElementById("cvExperience").value.trim() || "Experience and education";
  const preview = document.getElementById("cvPreview");
  preview.textContent =
`${name.toUpperCase()}
${title}

PROFESSIONAL SUMMARY
${summary}

KEY SKILLS
${skills}

EXPERIENCE AND EDUCATION
${experience}`;
  preview.dataset.generated = "true";
  setFeedback("cvFeedback", "Draft generated. Review and tailor it before applying.");
});

document.getElementById("coverForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("coverName").value.trim() || "Your Name";
  const role = document.getElementById("coverRole").value.trim() || "the advertised role";
  const organization = document.getElementById("coverOrganization").value.trim() || "the organization";
  const strength = document.getElementById("coverStrength").value.trim() || "I offer relevant skills";
  const reason = document.getElementById("coverReason").value.trim() || "This opportunity matches my career goals";
  const preview = document.getElementById("coverPreview");
  preview.textContent =
`Dear Hiring Team,

I am writing to apply for ${role} at ${organization}.

${strength}

${reason}

I would welcome the opportunity to discuss how I can contribute to ${organization}. Thank you for considering my application.

Sincerely,
${name}`;
  preview.dataset.generated = "true";
  setFeedback("coverFeedback", "Draft generated. Personalize it for the organization before applying.");
});

const checklistStorageKey = "kaziconnect_application_checklist";
const checklistItems = [...document.querySelectorAll("#applicationChecklist input")];
const checklistStatus = document.getElementById("checkStatus");

function renderChecklistProgress() {
  const complete = checklistItems.filter((item) => item.checked).length;
  document.getElementById("checkProgress").textContent =
    `${complete} of ${checklistItems.length} complete`;
  document.getElementById("checkProgressBar").style.width =
    `${complete / checklistItems.length * 100}%`;
}

try {
  const savedChecklist = localStorage.getItem(checklistStorageKey);
  if (savedChecklist) {
    const parsedChecklist = JSON.parse(savedChecklist);
    if (!parsedChecklist || typeof parsedChecklist !== "object" || Array.isArray(parsedChecklist)) {
      throw new Error("Saved checklist progress has an invalid format.");
    }
    checklistItems.forEach((item) => {
      item.checked = parsedChecklist[item.dataset.checkId] === true;
    });
  }
} catch (error) {
  console.error("Could not load saved checklist progress:", error);
  checklistStatus.textContent = "Could not read saved checklist progress from this browser.";
}

checklistItems.forEach((checkbox) => {
  checkbox.addEventListener("change", () => {
    renderChecklistProgress();
    const savedChecklist = Object.fromEntries(
      checklistItems.map((item) => [item.dataset.checkId, item.checked])
    );
    try {
      localStorage.setItem(checklistStorageKey, JSON.stringify(savedChecklist));
      checklistStatus.textContent = "Checklist progress saved on this device.";
    } catch (error) {
      console.error("Could not save checklist progress:", error);
      checklistStatus.textContent = "Could not save checklist progress in this browser.";
    }
  });
});
renderChecklistProgress();

const interviewQuestions = [
  {
    id: "introduction",
    question: "Tell me about yourself.",
    guidance: "Give a brief introduction that connects your background to this role.",
    tips: ["Mention relevant study, experience or projects.", "Name one or two strengths with evidence.", "Finish with why this opportunity interests you."]
  },
  {
    id: "motivation",
    question: "Why are you interested in this role and organization?",
    guidance: "Show that you understand the role and have a genuine reason for applying.",
    tips: ["Refer to a real responsibility or goal in the job description.", "Connect it to your skills or career direction.", "Avoid relying only on what the role can do for you."]
  },
  {
    id: "achievement",
    question: "Tell me about a challenge you handled.",
    guidance: "Use STAR: explain the Situation, Task, Action and Result.",
    tips: ["Choose a true example from work, study, volunteering or a project.", "Focus on the actions you personally took.", "End with the result and what you learned."]
  },
  {
    id: "teamwork",
    question: "Describe a time you worked with other people to reach a goal.",
    guidance: "Explain how you contributed and how you worked with the team.",
    tips: ["Choose a specific shared goal.", "Describe communication or problem-solving you used.", "Be clear about your own contribution."]
  },
  {
    id: "strength",
    question: "What is one strength you would bring to this role?",
    guidance: "Choose a strength that matters for this role and support it with an example.",
    tips: ["Avoid listing several unsupported qualities.", "Explain when you used this strength.", "Connect the example to the employer’s needs."]
  }
];
const practiceStorageKey = "kaziconnect_interview_practice";
const questionSelect = document.getElementById("interviewQuestion");
const answerInput = document.getElementById("interviewAnswer");
const interviewStatus = document.getElementById("interviewStatus");
let practiceAnswers = {};
let practiceDrafts = {};
let practiceLoadError = "";

questionSelect.innerHTML = interviewQuestions.map((item) =>
  `<option value="${item.id}">${item.question}</option>`
).join("");
let activeInterviewQuestionId = questionSelect.value;

function currentInterviewQuestion() {
  return interviewQuestions.find((item) => item.id === questionSelect.value);
}

function renderInterviewQuestion() {
  const question = currentInterviewQuestion();
  if (!question) return;
  document.getElementById("interviewPrompt").textContent = question.question;
  document.getElementById("interviewGuidance").textContent = question.guidance;
  document.getElementById("interviewTips").innerHTML =
    question.tips.map((tip) => `<li>${tip}</li>`).join("");
  answerInput.value = practiceDrafts[question.id] ?? practiceAnswers[question.id] ?? "";
  interviewStatus.textContent = practiceAnswers[question.id]
    ? "Saved answer loaded from this device."
    : practiceLoadError;
}

function updateSavedAnswerCount() {
  const count = interviewQuestions.filter((question) => practiceAnswers[question.id]).length;
  document.getElementById("interviewSavedCount").textContent =
    `${count} of ${interviewQuestions.length} answers saved on this device.`;
}

try {
  const storedAnswers = localStorage.getItem(practiceStorageKey);
  if (storedAnswers) {
    const parsedAnswers = JSON.parse(storedAnswers);
    if (!parsedAnswers || typeof parsedAnswers !== "object" || Array.isArray(parsedAnswers)) {
      throw new Error("Saved interview answers have an invalid format.");
    }
    practiceAnswers = Object.fromEntries(
      Object.entries(parsedAnswers).filter(([id, answer]) =>
        interviewQuestions.some((question) => question.id === id) && typeof answer === "string"
      )
    );
  }
} catch (error) {
  console.error("Could not load saved interview answers:", error);
  practiceLoadError = "Could not read saved answers from this browser.";
}

questionSelect.addEventListener("change", () => {
  practiceDrafts[activeInterviewQuestionId] = answerInput.value;
  activeInterviewQuestionId = questionSelect.value;
  renderInterviewQuestion();
});
document.getElementById("saveInterviewAnswer").addEventListener("click", () => {
  const question = currentInterviewQuestion();
  const answer = answerInput.value.trim();
  if (!answer) {
    interviewStatus.textContent = "Write an answer before saving.";
    answerInput.focus();
    return;
  }

  const updatedAnswers = { ...practiceAnswers, [question.id]: answer };
  try {
    localStorage.setItem(practiceStorageKey, JSON.stringify(updatedAnswers));
    practiceAnswers = updatedAnswers;
    practiceDrafts[question.id] = answer;
    practiceLoadError = "";
    updateSavedAnswerCount();
    interviewStatus.textContent = "Answer saved on this device.";
  } catch (error) {
    console.error("Could not save interview answer:", error);
    interviewStatus.textContent = "Could not save your answer in this browser. Your text is still in the box.";
  }
});

document.getElementById("clearInterviewAnswers").addEventListener("click", () => {
  if (!Object.keys(practiceAnswers).length && !practiceLoadError) {
    interviewStatus.textContent = "There are no saved answers to clear.";
    return;
  }
  if (!window.confirm("Clear all interview answers saved on this device?")) return;

  try {
    localStorage.removeItem(practiceStorageKey);
    practiceAnswers = {};
    practiceDrafts = {};
    practiceLoadError = "";
    answerInput.value = "";
    updateSavedAnswerCount();
    interviewStatus.textContent = "Saved interview answers were cleared.";
  } catch (error) {
    console.error("Could not clear saved interview answers:", error);
    interviewStatus.textContent = "Could not clear saved answers from this browser.";
  }
});

renderInterviewQuestion();
updateSavedAnswerCount();
