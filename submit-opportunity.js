import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

const form = document.getElementById("submissionForm");
const submitButton = form.querySelector('button[type="submit"]');
let session = null;
const draftKey = "kaziconnect_submission_draft";

function saveDraft() {
  try {
    const draft = Object.fromEntries(new FormData(form).entries());
    draft.confirmation = document.getElementById("confirmation").checked;
    localStorage.setItem(draftKey, JSON.stringify(draft));
    document.getElementById("submissionFeedback").textContent = "Draft saved on this device.";
  } catch (error) {
    console.warn("Could not save submission draft:", error);
  }
}

function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) || "null");
    if (!draft || typeof draft !== "object") return;
    Object.entries(draft).forEach(([name, value]) => {
      if (name === "confirmation") {
        document.getElementById("confirmation").checked = Boolean(value);
      } else {
        const field = form.elements.namedItem(name);
        if (field) field.value = value;
      }
    });
    document.getElementById("descriptionCount").textContent =
      `${document.getElementById("description").value.length} / 3000`;
    document.getElementById("submissionFeedback").textContent = "Saved draft restored.";
  } catch (error) {
    console.warn("Could not restore submission draft:", error);
  }
}

async function initializeSubmissionAccess() {
  try {
    session = await getFirebaseSession();
    if (!session.configured) {
      document.getElementById("submissionFeedback").textContent =
        "Firebase is not configured. Submissions cannot be securely saved.";
      submitButton.disabled = true;
      return;
    }
    if (!session.user) {
      document.getElementById("submissionFeedback").textContent =
        "Sign in with an employer account to submit an opportunity.";
      submitButton.textContent = "Sign in to submit";
      return;
    }
    if (session.role !== "employer") {
      document.getElementById("submissionFeedback").textContent =
        "An administrator must grant your account the employer role before you can submit listings.";
      submitButton.disabled = true;
      return;
    }
    document.getElementById("submissionFeedback").textContent =
      "Submissions are saved to Firebase and remain pending until an administrator reviews them.";
  } catch (error) {
    console.error("Could not verify employer access:", error);
    document.getElementById("submissionFeedback").textContent = firebaseErrorMessage(error);
    submitButton.disabled = true;
  }
}

function setError(fieldId, message) {
  const field = document.getElementById(fieldId);
  const wrapper = field.closest(".field");
  wrapper.classList.toggle("invalid", Boolean(message));
  const error = wrapper.querySelector(".field-error");
  if (error) error.textContent = message;
  field.setAttribute("aria-invalid", Boolean(message).toString());
}

function validateForm() {
  let valid = true;

  const requiredTextFields = [
    ["opportunityTitle", "Enter an opportunity title"],
    ["organizationName", "Enter the organization name"],
    ["category", "Select an opportunity category"],
    ["description", "Enter an opportunity description"],
    ["sourceUrl", "Enter the official source URL"]
  ];

  requiredTextFields.forEach(([fieldId, message]) => {
    const field = document.getElementById(fieldId);
    const isEmpty = !field.value.trim();
    setError(fieldId, isEmpty ? message : "");
    if (isEmpty) valid = false;
  });

  const sourceUrl = document.getElementById("sourceUrl");
  if (sourceUrl.value.trim()) {
    try {
      const parsedUrl = new URL(sourceUrl.value.trim());
      const validProtocol = parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:";
      setError("sourceUrl", validProtocol ? "" : "Use a complete HTTP or HTTPS URL");
      if (!validProtocol) valid = false;
    } catch {
      setError("sourceUrl", "Enter a complete URL, including https://");
      valid = false;
    }
  }

  const organizationWebsite = document.getElementById("organizationWebsite");
  if (organizationWebsite.value.trim()) {
    try {
      const parsedUrl = new URL(organizationWebsite.value.trim());
      const validUrl = parsedUrl.protocol === "https:" && !parsedUrl.username && !parsedUrl.password;
      setError("organizationWebsite", validUrl ? "" : "Use a public HTTPS organization website");
      if (!validUrl) valid = false;
    } catch {
      setError("organizationWebsite", "Enter a complete HTTPS URL");
      valid = false;
    }
  } else {
    setError("organizationWebsite", "");
  }

  const deadline = document.getElementById("deadline");
  if (deadline.value) {
    const selectedDate = new Date(`${deadline.value}T23:59:59`);
    if (selectedDate < new Date()) {
      setError("deadline", "Deadline cannot be in the past");
      valid = false;
    } else {
      setError("deadline", "");
    }
  }

  const confirmation = document.getElementById("confirmation");
  if (!confirmation.checked) {
    document.getElementById("submissionFeedback").textContent =
      "Please confirm that the submission information is accurate.";
    valid = false;
  } else {
    document.getElementById("submissionFeedback").textContent = "";
  }

  return valid;
}

form.querySelectorAll("input, select, textarea").forEach((field) => {
  field.addEventListener("input", () => {
    if (field.id && field.closest(".field")) setError(field.id, "");
    saveDraft();
  });
});
form.querySelectorAll("select, input[type=\"checkbox\"]").forEach((field) => {
  field.addEventListener("change", saveDraft);
});

document.getElementById("description").addEventListener("input", (event) => {
  document.getElementById("descriptionCount").textContent =
    `${event.target.value.length} / 3000`;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!validateForm()) {
    form.querySelector(".invalid input, .invalid select, .invalid textarea")?.focus();
    return;
  }

  if (!session?.configured) {
    document.getElementById("submissionFeedback").textContent =
      "Firebase is not ready. Refresh the page or contact support.";
    return;
  }
  if (!session.user) {
    window.location.href = signInUrl();
    return;
  }
  if (session.role !== "employer") {
    document.getElementById("submissionFeedback").textContent =
      "Your account is not authorized to submit listings. Ask an administrator to grant the employer role.";
    return;
  }

  const formData = new FormData(form);
  const data = {
    employerId: session.user.uid,
    opportunityTitle: formData.get("opportunityTitle").trim(),
    organizationName: formData.get("organizationName").trim(),
    category: formData.get("category"),
    location: formData.get("location").trim(),
    opportunityType: formData.get("opportunityType"),
    deadline: formData.get("deadline"),
    salaryRange: formData.get("salaryRange").trim(),
    description: formData.get("description").trim(),
    requirements: formData.get("requirements").trim(),
    sourceUrl: formData.get("sourceUrl").trim(),
    organizationWebsite: formData.get("organizationWebsite").trim(),
    organizationDescription: formData.get("organizationDescription").trim(),
    contactEmail: formData.get("contactEmail").trim(),
    submitterName: formData.get("submitterName").trim(),
    status: "pending",
    createdAt: session.services.firestoreSdk.serverTimestamp()
  };

  submitButton.disabled = true;
  try {
    await session.services.firestoreSdk.addDoc(
      session.services.firestoreSdk.collection(session.services.db, "employerSubmissions"),
      data
    );
    form.reset();
    localStorage.removeItem(draftKey);
    document.getElementById("descriptionCount").textContent = "0 / 3000";
    document.querySelectorAll(".field.invalid").forEach((field) => field.classList.remove("invalid"));
    document.getElementById("submissionFeedback").textContent =
      "Submission saved in Firebase and marked pending for administrator review.";
    document.querySelector(".submission-status strong").textContent = "Submitted for review";
  } catch (error) {
    console.error("Could not save employer submission:", error);
    document.getElementById("submissionFeedback").textContent = firebaseErrorMessage(error);
  } finally {
    submitButton.disabled = false;
  }
});

submitButton.addEventListener("click", (event) => {
  if (!session?.user) {
    event.preventDefault();
    window.location.href = signInUrl();
  }
});

initializeSubmissionAccess();
restoreDraft();
