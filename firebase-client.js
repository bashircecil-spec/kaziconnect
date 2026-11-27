import { firebaseConfig, firebaseConfigured } from "./firebase-config.js";

export async function initializeFirebase() {
  if (!firebaseConfigured) {
    return { configured: false, auth: null, db: null };
  }

  const sdkBase = "https://www.gstatic.com/firebasejs/13.4.0";
  const [appSdk, authSdk, firestoreSdk, functionsSdk] = await Promise.all([
    import(`${sdkBase}/firebase-app.js`),
    import(`${sdkBase}/firebase-auth.js`),
    import(`${sdkBase}/firebase-firestore.js`),
    import(`${sdkBase}/firebase-functions.js`)
  ]);
  const app = appSdk.getApps().length
    ? appSdk.getApp()
    : appSdk.initializeApp(firebaseConfig);

  return {
    configured: true,
    auth: authSdk.getAuth(app),
    db: firestoreSdk.getFirestore(app),
    functions: functionsSdk.getFunctions(app, "europe-west1"),
    authSdk,
    firestoreSdk,
    functionsSdk
  };
}
