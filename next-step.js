import { getFirebaseSession, firebaseErrorMessage } from "./firebase-session.js";

const progressKey = "kaziconnect_next_step";
let progress = {};
let services = null;
let user = null;
let hasSavedOpportunity = false;

const plans = {
  job: ["Search 3 roles that match your skills", "Tailor your CV for one role", "Save one opportunity and set a reminder"],
  internship: ["Search entry-level or attachment opportunities", "Prepare a short motivation letter", "Ask your institution for an attachment letter"],
  scholarship: ["Search 3 relevant funding opportunities", "Review eligibility and deadline requirements", "Prepare academic and identification documents"],
  skills: ["Choose one in-demand skill", "Enroll in a free course", "Complete one small practical exercise"]
};

function todayKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function persistProgress() {
  if (services && user) {
    return services.firestoreSdk.setDoc(
      services.firestoreSdk.doc(services.db, "userProgress", user.uid),
      { ...progress, updatedAt: services.firestoreSdk.serverTimestamp() }
    );
  }
  localStorage.setItem(progressKey, JSON.stringify(progress));
  return Promise.resolve();
}

function updateStreak() {
  const today = todayKey();
  if (!progress.lastCheckIn) {
    progress.streak = 1;
    progress.lastCheckIn = today;
  } else if (progress.lastCheckIn !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
    progress.streak = progress.lastCheckIn === yesterdayKey ? (progress.streak || 1) + 1 : 1;
    progress.lastCheckIn = today;
  }
  document.getElementById("streakCount").textContent = String(progress.streak || 0);
  document.getElementById("streakDots").innerHTML = Array.from({ length: 7 }, (_, index) =>
    `<i class="streak-dot${index < Math.min(progress.streak || 0, 7) ? " done" : ""}"></i>`
  ).join("");
}

function renderPlan() {
  if (!progress.plan?.goal || !plans[progress.plan.goal]) {
    document.getElementById("planOutput").textContent = "Create a plan to see your next steps here.";
    return;
  }
  document.getElementById("careerGoal").value = progress.plan.goal;
  document.getElementById("careerStage").value = progress.plan.stage || "student";
  document.getElementById("planOutput").innerHTML = plans[progress.plan.goal]
    .map((text, index) => `<article class="plan-step"><span>${index + 1}</span><div><strong>${text}</strong><p>${index === 0 ? "Start today" : "Complete within the next few days"}</p></div></article>`)
    .join("");
}

function renderAchievements() {
  const hasPlan = Boolean(progress.plan);
  const achievements = [
    { icon: "🌱", title: "Started with purpose", detail: "Created a next-step plan", unlocked: hasPlan },
    { icon: "🔥", title: "One-day explorer", detail: "Completed a daily check-in", unlocked: Boolean(progress.lastCheckIn) },
    { icon: "🔎", title: "Opportunity scout", detail: "Saved an opportunity", unlocked: hasSavedOpportunity }
  ];
  document.getElementById("achievementGrid").innerHTML = achievements.map((achievement) =>
    `<article class="achievement${achievement.unlocked ? " unlocked" : ""}"><span class="achievement-badge">${achievement.icon}</span><div><strong>${achievement.title}</strong><span>${achievement.detail}</span></div></article>`
  ).join("");
}

document.getElementById("nextStepForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  progress.plan = {
    goal: document.getElementById("careerGoal").value,
    stage: document.getElementById("careerStage").value
  };
  try {
    await persistProgress();
    renderPlan();
    renderAchievements();
    document.getElementById("nextStepStatus").textContent =
      user ? "Your plan is synced to Firebase." : "Your plan is saved on this device only.";
  } catch (error) {
    console.error("Could not save career plan:", error);
    document.getElementById("nextStepStatus").textContent = firebaseErrorMessage(error);
  }
});

document.getElementById("dailyCheckIn").addEventListener("click", async () => {
  progress.lastCheckIn = todayKey();
  progress.streak = Math.max(1, progress.streak || 0);
  updateStreak();
  try {
    await persistProgress();
    renderAchievements();
    document.getElementById("nextStepStatus").textContent =
      user ? "Check-in saved to your Firebase account." : "Check-in saved on this device only.";
  } catch (error) {
    console.error("Could not save daily check-in:", error);
    document.getElementById("nextStepStatus").textContent = firebaseErrorMessage(error);
  }
});

async function start() {
  const status = document.getElementById("nextStepStatus");
  try {
    const session = await getFirebaseSession();
    if (session.configured && session.user) {
      services = session.services;
      user = session.user;
      const progressSnapshot = await services.firestoreSdk.getDoc(
        services.firestoreSdk.doc(services.db, "userProgress", user.uid)
      );
      progress = progressSnapshot.exists() ? progressSnapshot.data() : {};
      const savedSnapshot = await services.firestoreSdk.getDocs(services.firestoreSdk.query(
        services.firestoreSdk.collection(services.db, "savedOpportunities"),
        services.firestoreSdk.where("userId", "==", user.uid)
      ));
      hasSavedOpportunity = !savedSnapshot.empty;
      status.textContent = "Your progress is stored in your Firebase account.";
    } else {
      try {
        const savedProgress = JSON.parse(localStorage.getItem(progressKey) || "{}");
        progress = savedProgress && typeof savedProgress === "object" ? savedProgress : {};
      } catch (error) {
        console.warn("Could not read local career progress:", error);
      }
      hasSavedOpportunity = Boolean(localStorage.getItem("kaziconnect_saved_opportunities"));
      status.textContent = "Sign in to sync your career plan and check-ins across devices.";
    }

    updateStreak();
    renderPlan();
    renderAchievements();
    await persistProgress();
  } catch (error) {
    console.error("Could not load career progress:", error);
    status.textContent = firebaseErrorMessage(error);
  }
}

start();
