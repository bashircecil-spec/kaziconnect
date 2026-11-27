import { getFirebaseSession, firebaseErrorMessage, signInUrl } from "./firebase-session.js";

let services = null;
let user = null;
let notifications = [];

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function formatTime(value) {
  if (!value) return "Time not recorded";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Time not recorded" : date.toLocaleString("en-KE");
}

function renderNotifications() {
  const unread = notifications.filter((notification) => !notification.read).length;
  document.getElementById("unreadCount").textContent = `${unread} unread`;
  document.getElementById("markAllRead").disabled = unread === 0;
  document.getElementById("notificationList").innerHTML = notifications.length
    ? notifications.map((notification) => `
      <article class="notification-row${notification.read ? "" : " unread"}">
        <span class="notification-icon">${notification.type === "deadline" ? "!" : notification.type === "new" ? "+" : "✓"}</span>
        <div class="notification-copy">
          <strong>${escapeHtml(notification.title)}</strong>
          <p>${escapeHtml(notification.message)}</p>
          <small>${escapeHtml(formatTime(notification.createdAt))}</small>
        </div>
        ${notification.read ? "" : `<button type="button" data-read="${escapeHtml(notification.id)}">Mark read</button>`}
      </article>
    `).join("")
    : '<div class="application-empty">No Firebase notifications yet. Deadline email and push delivery are not enabled.</div>';

  document.querySelectorAll("[data-read]").forEach((button) => {
    button.addEventListener("click", () => markRead(button.dataset.read));
  });
}

async function loadNotifications() {
  const snapshot = await services.firestoreSdk.getDocs(services.firestoreSdk.query(
    services.firestoreSdk.collection(services.db, "notifications", user.uid, "items"),
    services.firestoreSdk.orderBy("createdAt", "desc"),
    services.firestoreSdk.limit(50)
  ));
  notifications = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  renderNotifications();
}

async function markRead(id) {
  try {
    await services.firestoreSdk.updateDoc(
      services.firestoreSdk.doc(services.db, "notifications", user.uid, "items", id),
      { read: true, readAt: services.firestoreSdk.serverTimestamp() }
    );
    notifications = notifications.map((notification) =>
      notification.id === id ? { ...notification, read: true } : notification
    );
    renderNotifications();
  } catch (error) {
    console.error("Could not mark notification as read:", error);
    document.getElementById("notificationStatus").textContent = firebaseErrorMessage(error);
  }
}

document.getElementById("markAllRead").addEventListener("click", async () => {
  const unread = notifications.filter((notification) => !notification.read);
  const { firestoreSdk, db } = services;
  try {
    for (let offset = 0; offset < unread.length; offset += 450) {
      const batch = firestoreSdk.writeBatch(db);
      unread.slice(offset, offset + 450).forEach((notification) => {
        batch.update(
          firestoreSdk.doc(db, "notifications", user.uid, "items", notification.id),
          { read: true, readAt: firestoreSdk.serverTimestamp() }
        );
      });
      await batch.commit();
    }
    notifications = notifications.map((notification) => ({ ...notification, read: true }));
    renderNotifications();
  } catch (error) {
    console.error("Could not mark all notifications as read:", error);
    document.getElementById("notificationStatus").textContent = firebaseErrorMessage(error);
  }
});

async function start() {
  const status = document.getElementById("notificationStatus");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      status.textContent = "Firebase is not configured. Notifications are unavailable.";
      return;
    }
    if (!session.user) {
      window.location.href = signInUrl();
      return;
    }
    services = session.services;
    user = session.user;
    await loadNotifications();
    status.textContent = "Notifications are loaded from your Firebase account.";
  } catch (error) {
    console.error("Could not load Firebase notifications:", error);
    status.textContent = firebaseErrorMessage(error);
  }
}

start();
