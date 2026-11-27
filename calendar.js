import { getFirebaseSession, firebaseErrorMessage } from "./firebase-session.js";
import { opportunityCatalog } from "./opportunity-catalog.js";

let deadlines = [...opportunityCatalog];
let viewDate = new Date();

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function renderCalendar() {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  document.getElementById("monthLabel").textContent =
    viewDate.toLocaleDateString("en-KE", { month: "long", year: "numeric" });

  const first = new Date(year, month, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const previousMonthDays = new Date(year, month, 0).getDate();
  let html = "";
  for (let index = 0; index < 42; index++) {
    let day;
    let muted = false;
    if (index < mondayOffset) {
      day = previousMonthDays - mondayOffset + index + 1;
      muted = true;
    } else if (index >= mondayOffset + daysInMonth) {
      day = index - mondayOffset - daysInMonth + 1;
      muted = true;
    } else {
      day = index - mondayOffset + 1;
    }

    const date = !muted ? dateKey(year, month, day) : "";
    const dayDeadlines = date
      ? deadlines.filter((item) => item.deadlineDate === date)
      : [];
    html += `<div class="calendar-day${muted ? " muted" : ""}${dayDeadlines.length ? " deadline" : ""}">
      <span>${day}</span>${dayDeadlines.slice(0, 2).map((item) => `<strong title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</strong>`).join("")}
    </div>`;
  }
  document.getElementById("calendarGrid").innerHTML = html;
}

function renderTimeline() {
  const now = new Date();
  const today = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const upcoming = deadlines
    .filter((item) => item.deadlineDate && item.deadlineDate >= today)
    .sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));
  document.getElementById("deadlineTimeline").innerHTML = upcoming.length
    ? upcoming.map((item) => {
      const date = new Date(`${item.deadlineDate}T00:00:00`);
      return `<article class="timeline-item">
        <div class="timeline-date"><strong>${date.getDate()}</strong><span>${escapeHtml(date.toLocaleDateString("en-KE", { month: "short" }).toUpperCase())}</span></div>
        <div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.organization)}</span></div>
      </article>`;
    }).join("")
    : '<div class="application-empty">No upcoming deadlines are listed.</div>';
}

document.getElementById("previousMonth").addEventListener("click", () => {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
  renderCalendar();
});
document.getElementById("nextMonth").addEventListener("click", () => {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
  renderCalendar();
});

async function loadDeadlines() {
  const notice = document.getElementById("calendarDataNotice");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      notice.textContent = "Preview deadlines are shown. Configure Firebase for published listings.";
    } else {
      const { db, firestoreSdk } = session.services;
      const snapshot = await firestoreSdk.getDocs(firestoreSdk.query(
        firestoreSdk.collection(db, "opportunities"),
        firestoreSdk.where("listingStatus", "==", "active")
      ));
      if (snapshot.size) {
        deadlines = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
        notice.textContent = "Deadlines loaded from published Firebase opportunities.";
      } else {
        notice.textContent = "No published opportunities yet. Preview deadlines are shown.";
      }
    }
  } catch (error) {
    console.error("Could not load Firebase deadlines:", error);
    notice.textContent = `${firebaseErrorMessage(error)} Preview deadlines are shown where available.`;
  }
  renderCalendar();
  renderTimeline();
}

renderCalendar();
renderTimeline();
loadDeadlines().catch((error) => {
  console.error("Firebase deadline calendar initialization failed:", error);
  document.getElementById("calendarDataNotice").textContent = firebaseErrorMessage(error);
});
