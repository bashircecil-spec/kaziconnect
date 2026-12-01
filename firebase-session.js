import { initializeFirebase } from "./firebase-client.js";

export async function getFirebaseSession() {
  const services = await initializeFirebase();
  if (!services.configured) {
    return { configured: false, services, user: null, role: null };
  }

  const user = await new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    unsubscribe = services.authSdk.onAuthStateChanged(
      services.auth,
      (currentUser) => {
        unsubscribe();
        resolve(currentUser);
      },
      (error) => {
        unsubscribe();
        reject(error);
      }
    );
  });

  if (!user) {
    return { configured: true, services, user: null, role: null };
  }

  const token = await user.getIdTokenResult();
  return { configured: true, services, user, role: token.claims.role || null };
}

export function firebaseErrorMessage(error) {
  if (error?.code === "permission-denied") {
    return "Firebase denied this action. Check your account role and Firestore rules.";
  }
  if (error?.code === "unavailable" || error?.code === "deadline-exceeded") {
    return "Firebase is temporarily unavailable. Check your connection and try again.";
  }
  return error?.message || "Firebase could not complete this action.";
}

export function signInUrl() {
  return `index.html?view=accounts&returnTo=${encodeURIComponent(
    `${window.location.pathname}${window.location.search}${window.location.hash}`
  )}`;
}
