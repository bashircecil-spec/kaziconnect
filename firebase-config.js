export const firebaseConfig = {
  apiKey: "AIzaSyBg_FbhW0of1JoUrn0GxZBnTnxMsxHQV3Y",
  authDomain: "kaziconnect-kenya-656db.firebaseapp.com",
  projectId: "kaziconnect-kenya-656db",
  storageBucket: "kaziconnect-kenya-656db.firebasestorage.app",
  messagingSenderId: "443985889740",
  appId: "1:443985889740:web:ffd11348b73d9eea9d7569",
  measurementId: "G-MEW83JGQ1V"
};
export const firebaseConfigured = Object.values(firebaseConfig).every(
  (value) => value && !value.startsWith("YOUR_")
);
