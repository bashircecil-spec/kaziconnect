import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

const form = document.getElementById("alertForm");
let services = null;
let user = null;

async function loadPreferences() {
  const reference = services.firestoreSdk.doc(services.db, "alertPreferences", user.uid);
  const snapshot = await services.firestoreSdk.getDoc(reference);
  const saved = snapshot.exists() ? snapshot.data() : { email: user.email };
  document.getElementById("alertEmail").value = saved.email || user.email || "";
  document.getElementById("alertFrequency").value = saved.frequency || "daily";
  document.getElementById("browserAlerts").checked = Boolean(saved.browserAlerts);
  document.querySelectorAll("#alertCategories input").forEach((checkbox) => {
    checkbox.checked = (saved.categories || ["Jobs"]).includes(checkbox.value);
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("alertEmail").value.trim();
  const frequency = document.getElementById("alertFrequency").value;
  const categories = [...document.querySelectorAll("#alertCategories input:checked")]
    .map((checkbox) => checkbox.value);
  const browserAlerts = document.getElementById("browserAlerts").checked;
  const feedback = document.getElementById("alertFeedback");

  if (!email) {
    feedback.textContent = "Enter an email address.";
    return;
  }
  if (!categories.length) {
    feedback.textContent = "Choose at least one category.";
    return;
  }

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    if (browserAlerts && "Notification" in window && Notification.permission !== "granted") {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        document.getElementById("browserAlerts").checked = false;
        throw new Error("Browser notification permission was not granted.");
      }
    }
    await services.firestoreSdk.setDoc(
      services.firestoreSdk.doc(services.db, "alertPreferences", user.uid),
      { email, frequency, categories, browserAlerts, updatedAt: services.firestoreSdk.serverTimestamp() }
    );
    feedback.textContent = "Alert preferences saved to your Firebase account.";
  } catch (error) {
    console.error("Could not save alert preferences:", error);
    feedback.textContent = firebaseErrorMessage(error);
  } finally {
    button.disabled = false;
  }
});

async function start() {
  const feedback = document.getElementById("alertFeedback");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      feedback.textContent = "Firebase is not configured. Alert preferences cannot be saved.";
      form.querySelector('button[type="submit"]').disabled = true;
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    services = session.services;
    user = session.user;
    await loadPreferences();
  } catch (error) {
    console.error("Could not load alert preferences:", error);
    feedback.textContent = firebaseErrorMessage(error);
  }
}

start();
