import { initializeFirebase } from "./firebase-client.js";

const form = document.getElementById("demoSignIn");
const statusMessage = document.getElementById("firebaseStatus");
const feedback = document.getElementById("demoAuthFeedback");
let creatingAccount = false;
let services;

function routeForRole(role) {
  if (role === "admin") return "admin-dashboard.html";
  if (role === "employer") return "index.html?view=employer";
  return "index.html?view=applications";
}

function getPostAuthDestination(role) {
  const returnTo = new URLSearchParams(window.location.search).get("returnTo");
  if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) return returnTo;
  return routeForRole(role);
}

function showError(error) {
  const messages = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/email-already-in-use": "An account already uses this email.",
    "auth/weak-password": "Choose a stronger password with at least 8 characters.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/too-many-requests": "Too many attempts. Wait a while and try again.",
    "auth/operation-not-allowed": "Email/password sign-in is disabled for this Firebase project. Enable it in Firebase Authentication settings.",
    "auth/unauthorized-domain": "This website domain is not authorized for Firebase Authentication. Add it under Firebase Authentication settings.",
    "auth/network-request-failed": "Could not reach Firebase. Check your internet connection and try again."
  };
  feedback.textContent = messages[error.code] || "Firebase could not complete the request. Check setup and try again.";
}

function updateMode() {
  document.getElementById("authHeading").textContent = creatingAccount ? "Create your account" : "Sign in";
  document.getElementById("authSubmit").textContent = creatingAccount ? "Create account" : "Sign in";
  document.getElementById("toggleAuthMode").textContent = creatingAccount
    ? "Already registered? Sign in"
    : "New here? Create an account";
  document.getElementById("demoPassword").autocomplete = creatingAccount ? "new-password" : "current-password";
}

document.getElementById("toggleAuthMode").addEventListener("click", () => {
  creatingAccount = !creatingAccount;
  feedback.textContent = "";
  updateMode();
});

document.getElementById("forgotPassword").addEventListener("click", async () => {
  if (!services?.configured) {
    feedback.textContent = "Configure Firebase before requesting a password reset.";
    return;
  }

  const emailInput = document.getElementById("demoEmail");
  const email = emailInput.value.trim();
  if (!email) {
    feedback.textContent = "Enter the admin email address first.";
    emailInput.focus();
    return;
  }
  emailInput.value = email;
  if (!emailInput.checkValidity()) {
    emailInput.reportValidity();
    feedback.textContent = "Enter a valid email address for the account.";
    return;
  }

  const button = document.getElementById("forgotPassword");
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Sending reset link...";
  feedback.textContent = "";
  try {
    await services.authSdk.sendPasswordResetEmail(services.auth, email);
    feedback.textContent =
      "If this email belongs to an account, Firebase sent a reset link. Check your inbox and spam folder, follow the link to choose a new password, then return here to sign in.";
  } catch (error) {
    console.error("Firebase password reset request failed:", error);
    if (error.code === "auth/user-not-found") {
      feedback.textContent =
        "If this email belongs to an account, Firebase sent a reset link. Check your inbox and spam folder.";
    } else {
      showError(error);
    }
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
});

document.getElementById("signOutButton").addEventListener("click", async () => {
  if (!services?.configured) return;
  const button = document.getElementById("signOutButton");
  button.disabled = true;
  try {
    await services.authSdk.signOut(services.auth);
    feedback.textContent = "You are signed out.";
    statusMessage.textContent = "Firebase Authentication is ready.";
  } catch (error) {
    console.error("Firebase sign out failed:", error);
    showError(error);
  } finally {
    button.disabled = false;
  }
});

try {
  services = await initializeFirebase();
  if (!services.configured) {
    statusMessage.textContent = "Firebase is not configured yet. Add your Firebase Web app settings to firebase-config.js.";
    document.getElementById("authSubmit").disabled = true;
  } else {
    statusMessage.textContent = "Firebase Authentication is ready.";
    services.authSdk.onAuthStateChanged(services.auth, (user) => {
      const signOutButton = document.getElementById("signOutButton");
      signOutButton.hidden = !user;
      if (user) statusMessage.textContent = `Signed in as ${user.email || "your account"}.`;
    });
  }
} catch (error) {
  console.error("Firebase initialization failed:", error);
  statusMessage.textContent = "Could not initialize Firebase. Check the project configuration and authorized domain.";
  document.getElementById("authSubmit").disabled = true;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!services?.configured) {
    feedback.textContent = "Configure Firebase before creating an account or signing in.";
    return;
  }

  const email = document.getElementById("demoEmail").value.trim();
  const password = document.getElementById("demoPassword").value;
  const { auth, authSdk, db, firestoreSdk } = services;
  const submitButton = document.getElementById("authSubmit");
  submitButton.disabled = true;
  feedback.textContent = "";

  try {
    let credential;
    if (creatingAccount) {
      credential = await authSdk.createUserWithEmailAndPassword(auth, email, password);
      await firestoreSdk.setDoc(firestoreSdk.doc(db, "profiles", credential.user.uid), {
        email,
        role: "user",
        createdAt: firestoreSdk.serverTimestamp()
      });
    } else {
      credential = await authSdk.signInWithEmailAndPassword(auth, email, password);
    }

    const token = await credential.user.getIdTokenResult(true);
    window.location.href = getPostAuthDestination(token.claims.role);
  } catch (error) {
    console.error("Firebase authentication failed:", error);
    showError(error);
  } finally {
    submitButton.disabled = false;
  }
});

updateMode();
