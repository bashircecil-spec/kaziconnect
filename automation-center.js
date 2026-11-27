import { initializeFirebase } from "./firebase-client.js";

const sourceTable = document.getElementById("sourceTable");
const notice = document.getElementById("firebaseNotice");
const modal = document.getElementById("sourceModal");
const engineStatus = document.querySelector(".engine-status");
const runButton = document.getElementById("runDiscovery");
const pauseButton = document.getElementById("pauseEngine");

const demoSources = [
  { id:"demo-psc", name:"PSC Kenya (sample)", url:"psc.go.ke", method:"Sitemap", frequency:"Daily", health:"Demo", initials:"PSC", approved:false },
  { id:"demo-jobs", name:"Job board example", url:"example.org/jobs", method:"RSS", frequency:"Daily", health:"Demo", initials:"EX", approved:false }
];

let services = null;
let adminAuthorized = false;
let firebaseMode = false;
let sources = demoSources;
let jobs = [];
let automationEnabled = true;

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function setNotice(text, state = "") {
  notice.textContent = text;
  notice.className = `firebase-notice ${state}`.trim();
}

function setEngineState(enabled) {
  automationEnabled = enabled;
  engineStatus.className = `engine-status${enabled ? " running" : ""}`;
  engineStatus.innerHTML = `<i></i> Health checks ${enabled ? "enabled" : "paused"}`;
  pauseButton.textContent = enabled ? "Pause checks" : "Resume checks";
}

function renderSources() {
  if (!sources.length) {
    sourceTable.innerHTML = '<div class="application-empty">No approved sources yet. Add a public RSS feed, API, or sitemap URL for review.</div>';
    return;
  }

  sourceTable.innerHTML = `
    <div class="source-row header"><span>Source</span><span>Access method</span><span>Monitoring</span><span>Health</span><span>Last scan</span><span></span></div>
    ${sources.map((source) => {
      const awaitingApproval = firebaseMode && !source.approved;
      const health = awaitingApproval ? "Awaiting approval" : source.health;
      const healthClass = health === "Healthy" || health === "success" ? "healthy" : "warning";
      return `
        <div class="source-row">
          <div class="source-name"><span>${escapeHtml(source.initials || source.name.slice(0, 2).toUpperCase())}</span><div><strong>${escapeHtml(source.name)}</strong><small>${escapeHtml(source.url)}</small></div></div>
          <span>${escapeHtml(source.method)}</span>
          <span>${escapeHtml(source.frequency || "Every 24 hours")}</span>
          <span class="health ${healthClass}">${escapeHtml(health)}</span>
          <span>${escapeHtml(source.lastScan || "Not scanned")}</span>
          ${firebaseMode && !source.approved
            ? `<button class="source-action" type="button" data-approve="${escapeHtml(source.id)}" ${!adminAuthorized ? "disabled" : ""}>Approve</button>`
            : `<button class="source-action" type="button" data-scan="${escapeHtml(source.id)}" ${!adminAuthorized ? "disabled" : ""}>Check</button>`}
        </div>`;
    }).join("")}
  `;

  document.querySelectorAll("[data-approve]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!adminAuthorized || !window.confirm("Approve this source for scheduled health checks? This does not verify its opportunities or authorize automatic publishing.")) return;
      button.disabled = true;
      try {
        const { db, firestoreSdk, auth } = services;
        await firestoreSdk.updateDoc(
          firestoreSdk.doc(db, "sourceRegistry", button.dataset.approve),
          {
            approved: true,
            approvedAt: firestoreSdk.serverTimestamp(),
            approvedBy: auth.currentUser.uid
          }
        );
        await loadFirebaseData();
        setNotice("Source approved for health checks only. Listings still require manual verification.", "ready");
      } catch (error) {
        console.error("Could not approve source:", error);
        setNotice(error.message || "Could not approve source.", "error");
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!adminAuthorized) return;
      button.disabled = true;
      button.textContent = "Checking";
      if (!firebaseMode) {
        const source = sources.find((item) => item.id === button.dataset.scan);
        if (source) {
          source.lastScan = "Preview only";
          source.health = "Demo";
        }
        renderSources();
        return;
      }
      await runSourceChecks();
    });
  });
}

function renderEngineStats() {
  const failed = sources.filter((source) => source.health === "failed").length;
  const pending = sources.filter((source) => !source.approved).length;
  document.getElementById("engineStats").innerHTML = `
    <article class="stat-card active-stat"><span>${firebaseMode ? "Monitored sources" : "Sample sources"}</span><strong>${sources.length}</strong></article>
    <article class="stat-card"><span>Discovery candidates</span><strong>0</strong></article>
    <article class="stat-card"><span>Sources awaiting approval</span><strong>${pending}</strong></article>
    <article class="stat-card"><span>Source check failures</span><strong>${failed}</strong></article>
  `;
}

function renderPipeline() {
  const stages = [
    ["1","Source health checks",firebaseMode ? "Live via Firebase Functions" : "Preview only",sources.length],
    ["2","Feed ingestion","Not implemented",0],
    ["3","Opportunity extraction","Not implemented",0],
    ["4","Verification and review","Manual review required",0],
    ["5","Publication","Disabled until verified workflow exists",0]
  ];
  document.getElementById("pipelineList").innerHTML = stages.map(([initial,title,detail,count]) =>
    `<div class="pipeline-row"><span class="stage-icon">${initial}</span><div><strong>${title}</strong><span>${detail}</span></div><b class="pipeline-count">${count}</b></div>`
  ).join("");
}

function formatTime(value) {
  if (!value) return "Time not recorded";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Time not recorded" : date.toLocaleString("en-KE");
}

function renderJobs() {
  document.getElementById("jobList").innerHTML = jobs.length
    ? jobs.map((job) => {
      const failed = job.status === "failed";
      return `<div class="job-row"><span class="stage-icon">J</span><div><strong>${escapeHtml(job.jobType || "Source health check")}</strong><span>${escapeHtml(formatTime(job.startedAt))}</span></div><b class="job-result ${failed ? "failed" : "success"}">${escapeHtml(job.status || "unknown")}</b></div>`;
    }).join("")
    : '<div class="application-empty">No real automation runs recorded yet.</div>';
}

function renderHealth() {
  const database = firebaseMode ? "Firebase Firestore" : "Not configured";
  const authStatus = adminAuthorized ? "Admin authenticated" : "Not authenticated as admin";
  const worker = firebaseMode ? "Cloud Function configured" : "Firebase project required";
  document.getElementById("healthList").innerHTML = `
    <div class="health-row"><span class="health-dot">DB</span><div><strong>Database</strong><span>${database}</span></div><b class="health ${firebaseMode ? "healthy" : "warning"}">${firebaseMode ? "Ready" : "Setup"}</b></div>
    <div class="health-row"><span class="health-dot">A</span><div><strong>Administrator</strong><span>${authStatus}</span></div><b class="health ${adminAuthorized ? "healthy" : "warning"}">${adminAuthorized ? "Verified" : "Required"}</b></div>
    <div class="health-row"><span class="health-dot">W</span><div><strong>Cloud worker</strong><span>${worker}</span></div><b class="health ${firebaseMode ? "healthy" : "warning"}">${firebaseMode ? "Ready" : "Setup"}</b></div>
  `;
}

async function loadFirebaseData() {
  const { db, firestoreSdk } = services;
  const sourcesSnapshot = await firestoreSdk.getDocs(firestoreSdk.collection(db, "sourceRegistry"));
  sources = sourcesSnapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      name: data.name || "Unnamed source",
      url: data.feedUrl || data.url || "",
      method: data.accessMethod || "unknown",
      frequency: data.monitoringFrequency || "Every 24 hours",
      health: data.health || "unverified",
      initials: (data.name || "S").slice(0, 2).toUpperCase(),
      approved: data.approved === true,
      lastScan: formatTime(data.lastScanAt)
    };
  });

  const jobsQuery = firestoreSdk.query(
    firestoreSdk.collection(db, "automationJobs"),
    firestoreSdk.orderBy("startedAt", "desc"),
    firestoreSdk.limit(10)
  );
  const jobsSnapshot = await firestoreSdk.getDocs(jobsQuery);
  jobs = jobsSnapshot.docs.map((doc) => doc.data());
  const controlSnapshot = await firestoreSdk.getDoc(
    firestoreSdk.doc(db, "systemConfig", "automation")
  );
  automationEnabled = controlSnapshot.exists()
    ? controlSnapshot.data().enabled !== false
    : true;
  setEngineState(automationEnabled);
  renderSources();
  renderEngineStats();
  renderJobs();
  renderPipeline();
}

async function runSourceChecks() {
  if (!adminAuthorized) {
    setNotice("Sign in with an administrator account to run source checks.", "error");
    return;
  }
  runButton.disabled = true;
  runButton.textContent = "Checking approved sources…";
  setNotice("Running live health checks for administrator-approved public feeds.", "ready");
  try {
    const call = services.functionsSdk.httpsCallable(services.functions, "runSourceHealthCheck");
    const response = await call({});
    setNotice(`Live source checks completed. ${response.data.checked} approved source(s) checked.`, "ready");
    await loadFirebaseData();
  } catch (error) {
    console.error("Firebase source check failed:", error);
    setNotice(error.message || "Source checks failed. Check Cloud Functions deployment and permissions.", "error");
  } finally {
    runButton.disabled = false;
    runButton.textContent = "Run source health check";
  }
}

async function start() {
  renderPipeline();
  renderJobs();
  renderHealth();
  try {
    services = await initializeFirebase();
    firebaseMode = services.configured;
    if (!firebaseMode) {
      setNotice("Preview mode: Firebase is not configured. Sample source rows are not real monitored sources.", "");
      renderSources();
      renderEngineStats();
      renderHealth();
      return;
    }

    const user = await new Promise((resolve, reject) => {
      const unsubscribe = services.authSdk.onAuthStateChanged(
        services.auth,
        (currentUser) => { unsubscribe(); resolve(currentUser); },
        (error) => { unsubscribe(); reject(error); }
      );
    });
    if (!user) {
      sources = [];
      adminAuthorized = false;
      setNotice("Sign in with an administrator account to manage the source registry.", "error");
      document.getElementById("addSource").disabled = true;
      runButton.disabled = true;
      pauseButton.disabled = true;
      renderSources();
      renderEngineStats();
      renderHealth();
      return;
    }

    const token = await user.getIdTokenResult();
    adminAuthorized = token.claims.role === "admin";
    if (!adminAuthorized) {
      sources = [];
      setNotice("This Firebase account does not have the administrator role.", "error");
      document.getElementById("addSource").disabled = true;
      runButton.disabled = true;
      pauseButton.disabled = true;
      renderSources();
      renderEngineStats();
      renderHealth();
      return;
    }

    setNotice("Connected to Firebase. Source registry, job history and controls use live Firestore data. Health checks do not extract or publish listings.", "ready");
    await loadFirebaseData();
  } catch (error) {
    console.error("Firebase automation console initialization failed:", error);
    firebaseMode = true;
    sources = [];
    setNotice("Could not load Firebase admin data. Check Firestore rules and project configuration.", "error");
    renderSources();
    renderEngineStats();
    renderHealth();
  }
}

document.getElementById("addSource").addEventListener("click", () => {
  if (firebaseMode && !adminAuthorized) return;
  modal.hidden = false;
  document.getElementById("sourceName").focus();
});
document.getElementById("closeSourceModal").addEventListener("click", () => { modal.hidden = true; });
modal.addEventListener("click", (event) => { if (event.target === modal) modal.hidden = true; });

document.getElementById("sourceForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.getElementById("sourceName").value.trim();
  const url = document.getElementById("sourceUrl").value.trim();
  const accessMethod = document.getElementById("sourceMethod").value;
  try {
    const parsedUrl = new URL(url);
    if (!["https:", "http:"].includes(parsedUrl.protocol)) throw new Error("Use a public HTTPS or HTTP source URL.");
    if (firebaseMode && parsedUrl.protocol !== "https:") throw new Error("Live sources must use HTTPS.");
    if (!name) throw new Error("Enter a source name.");

    if (firebaseMode) {
      if (!adminAuthorized) throw new Error("Administrator access is required.");
      const { db, firestoreSdk } = services;
      await firestoreSdk.addDoc(firestoreSdk.collection(db, "sourceRegistry"), {
        name,
        url,
        accessMethod,
        monitoringFrequency: "24 hours",
        enabled: true,
        approved: false,
        reliability: 0,
        health: "pending",
        createdAt: firestoreSdk.serverTimestamp()
      });
      await loadFirebaseData();
      setNotice("Source added as unapproved. It will not be scanned until an administrator approves it.", "ready");
    } else {
      sources.push({ id:`demo-${Date.now()}`, name, url, method:accessMethod, frequency:"Preview", health:"Demo", initials:name.slice(0,2).toUpperCase(), approved:false });
      renderSources();
      renderEngineStats();
      setNotice("Preview source added locally; configure Firebase for persistent registry storage.", "");
    }
    event.target.reset();
    document.getElementById("sourceFeedback").textContent = "Saved for review. This source is not approved or monitored yet.";
    setTimeout(() => { modal.hidden = true; }, 900);
  } catch (error) {
    document.getElementById("sourceFeedback").textContent = error.message || "Could not save this source.";
  }
});

pauseButton.addEventListener("click", async () => {
  if (!firebaseMode || !adminAuthorized) {
    setNotice("Pause controls require a configured Firebase project and administrator sign-in.", "error");
    return;
  }
  pauseButton.disabled = true;
  try {
    const call = services.functionsSdk.httpsCallable(services.functions, "setAutomationEnabled");
    const response = await call({ enabled: !automationEnabled });
    setEngineState(response.data.enabled);
    setNotice(`Scheduled source checks ${response.data.enabled ? "enabled" : "paused"}.`, "ready");
  } catch (error) {
    console.error("Could not update automation state:", error);
    setNotice(error.message || "Could not change scheduled check state.", "error");
  } finally {
    pauseButton.disabled = false;
  }
});

runButton.addEventListener("click", runSourceChecks);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") modal.hidden = true; });

for (const id of ["trustedRule", "thirdPartyRule", "unknownRule"]) {
  document.getElementById(id).disabled = true;
}

start();
