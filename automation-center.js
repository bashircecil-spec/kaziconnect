import { firebaseErrorMessage, getFirebaseSession, signInUrl } from "./firebase-session.js";
import { jobSourceCatalog } from "./job-source-catalog.js";

const sourceTable = document.getElementById("sourceTable");
const notice = document.getElementById("firebaseNotice");
const modal = document.getElementById("sourceModal");
const engineStatus = document.querySelector(".engine-status");
const runButton = document.getElementById("runDiscovery");
const healthButton = document.getElementById("runHealthCheck");
const pauseButton = document.getElementById("pauseEngine");
const signInPanel = document.getElementById("engineSignIn");
const signInLink = document.getElementById("engineSignInLink");
const importJobSourcesButton = document.getElementById("importJobSources");

const demoSources = jobSourceCatalog.map((source, index) => ({
  id: `catalog-preview-${index}`,
  name: source.name,
  url: source.url,
  method: "website",
  frequency: "Every 24 hours",
  health: "Demo",
  initials: source.name.slice(0, 2).toUpperCase(),
  approved: false,
  enabled: true
}));

let services = null;
let adminAuthorized = false;
let firebaseMode = false;
let sources = demoSources;
let jobs = [];
let automationEnabled = true;
let workerAvailable = null;
let pendingCandidateCount = 0;

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function openSourceModal(source = null) {
  document.getElementById("sourceId").value = source?.id || "";
  document.getElementById("sourceName").value = source?.name || "";
  document.getElementById("sourceUrl").value = source?.url || "";
  document.getElementById("sourceMethod").value = (source?.method || "rss").toLowerCase();
  document.getElementById("sourceEnabled").checked = source ? source.enabled !== false : true;
  document.getElementById("sourceAutoPublish").checked = source?.autoPublishApproved === true;
  document.getElementById("sourceModalTitle").textContent = source ? "Edit monitoring source" : "Add monitoring source";
  document.getElementById("saveSource").textContent = source ? "Save changes" : "Save source";
  document.getElementById("sourceFeedback").textContent = "";
  modal.hidden = false;
  updateAutoPublishControl();
  document.getElementById("sourceName").focus();
}

function updateAutoPublishControl() {
  const rss = document.getElementById("sourceMethod").value === "rss";
  const control = document.getElementById("sourceAutoPublish");
  control.disabled = !rss;
  if (!rss) control.checked = false;
}

function setNotice(text, state = "") {
  notice.textContent = text;
  notice.className = `firebase-notice ${state}`.trim();
}

function setEngineState(enabled) {
  automationEnabled = enabled;
  engineStatus.className = `engine-status${enabled ? " running" : ""}`;
  engineStatus.innerHTML = `<i></i> Discovery ${enabled ? "enabled" : "paused"}`;
  pauseButton.textContent = enabled ? "Pause engine" : "Resume engine";
  pauseButton.setAttribute("aria-pressed", String(!enabled));
}

function setEngineLabel(label) {
  engineStatus.className = "engine-status";
  engineStatus.innerHTML = `<i></i>${label}`;
}

function renderSources() {
  if (!sources.length) {
    sourceTable.innerHTML = firebaseMode && !adminAuthorized
      ? '<div class="application-empty">Sign in with an administrator account to view and manage the source registry.</div>'
      : '<div class="application-empty">No sources yet. Add an RSS feed, API, sitemap, or public jobs website to begin the review process.</div>';
    return;
  }

  sourceTable.innerHTML = `
    <div class="source-row header"><span>Source</span><span>Access method</span><span>Monitoring</span><span>Publish mode</span><span>Health</span><span>Last scan</span><span>Actions</span></div>
    ${sources.map((source) => {
      const awaitingApproval = firebaseMode && !source.approved;
      const enabled = source.enabled !== false;
      const healthLabels = {
        success: "Healthy",
        failed: "Failed",
        skipped: "Skipped",
        unverified: "Not checked",
        pending: "Not checked"
      };
      const health = !enabled
        ? "Disabled"
        : awaitingApproval
        ? "Awaiting approval"
        : healthLabels[source.health] || source.health;
      const healthClass = ["Healthy", "success"].includes(health)
        ? "healthy"
        : ["Failed", "Disabled"].includes(health)
          ? "failed"
          : "warning";
      const methodLabel = source.method === "api"
        ? "Public API"
        : source.method === "sitemap"
          ? "Sitemap"
          : source.method === "website"
            ? "Jobs website (check only)"
            : "RSS / Atom";
      const publishMode = source.method !== "rss"
        ? "Health check only"
        : source.autoPublishApproved && source.approved && enabled
          ? "Auto-publish eligible"
          : source.autoPublishApproved
            ? "Opt-in pending approval"
            : "Review only";
      return `
        <div class="source-row">
          <div class="source-name"><span>${escapeHtml(source.initials || source.name.slice(0, 2).toUpperCase())}</span><div><strong>${escapeHtml(source.name)}</strong><small>${escapeHtml(source.url)}</small></div></div>
          <span>${escapeHtml(methodLabel)}</span>
          <span>${escapeHtml(source.frequency || "Every 24 hours")}</span>
          <span class="source-mode">${publishMode}</span>
          <span class="health ${healthClass}">${escapeHtml(health)}</span>
          <span>${escapeHtml(source.lastScan || "Not scanned")}</span>
          <div class="source-actions">
            ${firebaseMode && source.approved
              ? `<button class="source-action" type="button" data-scan="${escapeHtml(source.id)}" ${!adminAuthorized || !enabled ? "disabled" : ""}>Check</button>`
              : firebaseMode
                ? `<button class="source-action" type="button" data-approve="${escapeHtml(source.id)}" ${!adminAuthorized ? "disabled" : ""}>Approve</button>`
                : ""}
            <button class="source-action" type="button" data-edit="${escapeHtml(source.id)}" ${firebaseMode && !adminAuthorized ? "disabled" : ""}>Edit</button>
            ${firebaseMode
              ? `<button class="source-action" type="button" data-toggle="${escapeHtml(source.id)}" ${!adminAuthorized ? "disabled" : ""}>${enabled ? "Disable" : "Enable"}</button>`
              : `<button class="source-action" type="button" data-toggle="${escapeHtml(source.id)}">${enabled ? "Disable" : "Enable"}</button>`}
            <button class="source-action delete-source" type="button" data-delete="${escapeHtml(source.id)}" ${firebaseMode && !adminAuthorized ? "disabled" : ""}>Delete</button>
          </div>
        </div>`;
    }).join("")}
  `;

  document.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      if (firebaseMode && !adminAuthorized) return;
      const source = sources.find((item) => item.id === button.dataset.edit);
      if (source) openSourceModal(source);
    });
  });

  document.querySelectorAll("[data-toggle]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (firebaseMode && !adminAuthorized) return;
      const source = sources.find((item) => item.id === button.dataset.toggle);
      if (!source) return;
      const enabled = source.enabled === false;
      if (!window.confirm(`${enabled ? "Enable" : "Disable"} "${source.name}"?${enabled ? "" : " It will be excluded from health checks."}`)) return;
      button.disabled = true;
      if (!firebaseMode) {
        source.enabled = enabled;
        source.health = enabled ? "Demo" : "Disabled";
        renderSources();
        renderEngineStats();
        setNotice(`Source ${enabled ? "enabled" : "disabled"} in preview mode.`, "ready");
        return;
      }
      try {
        await services.firestoreSdk.updateDoc(
          services.firestoreSdk.doc(services.db, "sourceRegistry", source.id),
          { enabled, health: enabled ? "pending" : "disabled", updatedAt: services.firestoreSdk.serverTimestamp() }
        );
        await loadFirebaseData();
        setNotice(`Source ${enabled ? "enabled" : "disabled"}.`, "ready");
      } catch (error) {
        console.error("Could not update source:", error);
        setNotice(firebaseErrorMessage(error), "error");
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (firebaseMode && !adminAuthorized) return;
      const source = sources.find((item) => item.id === button.dataset.delete);
      if (!source || !window.confirm(`Delete "${source.name}"? This cannot be undone.`)) return;
      button.disabled = true;
      if (!firebaseMode) {
        sources = sources.filter((item) => item.id !== source.id);
        renderSources();
        renderEngineStats();
        setNotice("Preview source deleted.", "ready");
        return;
      }
      try {
        await services.firestoreSdk.deleteDoc(
          services.firestoreSdk.doc(services.db, "sourceRegistry", source.id)
        );
        await loadFirebaseData();
        setNotice("Source deleted from the registry.", "ready");
      } catch (error) {
        console.error("Could not delete source:", error);
        setNotice(firebaseErrorMessage(error), "error");
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll("[data-approve]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!adminAuthorized || !window.confirm("Approve this source for health checks and RSS discovery? Auto-publishing still requires separate source opt-in and strict listing checks.")) return;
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
        setNotice("Source approved for health checks and RSS discovery. Auto-publishing remains controlled separately.", "ready");
      } catch (error) {
        console.error("Could not approve source:", error);
        setNotice(error.message || "Could not approve source.", "error");
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!firebaseMode) {
        const source = sources.find((item) => item.id === button.dataset.scan);
        if (source) {
          source.lastScan = "Preview only";
          source.health = "Demo";
        }
        renderSources();
        setNotice("Preview check complete. No live source was contacted or stored.", "ready");
        return;
      }
      await runSourceChecks(button.dataset.scan, button);
    });
  });
}

function renderEngineStats() {
  const failed = sources.filter((source) => source.health === "failed").length;
  const pending = sources.filter((source) => !source.approved).length;
  document.getElementById("engineStats").innerHTML = `
    <article class="stat-card active-stat"><span>${firebaseMode ? "Monitored sources" : "Curated sources"}</span><strong>${sources.length}</strong></article>
    <article class="stat-card"><span>Awaiting listing review</span><strong>${pendingCandidateCount}</strong></article>
    <article class="stat-card"><span>Sources awaiting approval</span><strong>${pending}</strong></article>
    <article class="stat-card"><span>Source check failures</span><strong>${failed}</strong></article>
  `;
}

function renderPipeline() {
  const stages = [
    ["1","Approved RSS / Atom feeds",firebaseMode ? "Fetched at most once per daily run" : "Local preview only",sources.filter((source) => source.approved && source.method === "rss").length],
    ["2","Listing extraction and deduplication","Metadata only; full descriptions are not copied",0],
    ["3","Strict auto-publish checks","Per-source opt-in plus fresh, complete listings only",0],
    ["4","Administrator review","Uncertain candidates wait in the review queue",pendingCandidateCount],
    ["5","Websites, APIs and sitemaps","Health checks only; source-specific extraction is not enabled",0]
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
      const result = job.result || {};
      const detail = job.status === "failed"
        ? job.error || "Check failed"
        : job.jobType === "opportunityDiscovery"
          ? `${Number(result.discovered) || 0} candidate(s), ${Number(result.autoPublished) || 0} auto-published, ${Number(result.review) || 0} for review`
          : result.reason || `${Number(result.checked) || 0} source(s) checked`;
      const resultClass = failed ? "failed" : job.status === "completed" ? "success" : "neutral";
      return `<div class="job-row"><span class="stage-icon">J</span><div><strong>${escapeHtml(job.jobType || "Source health check")}</strong><span>${escapeHtml(formatTime(job.startedAt))} · ${escapeHtml(detail)}</span></div><b class="job-result ${resultClass}">${escapeHtml(job.status || "unknown")}</b></div>`;
    }).join("")
    : '<div class="application-empty">No real automation runs recorded yet.</div>';
}

function renderHealth() {
  const database = firebaseMode ? "Firebase Firestore" : "Not configured";
  const authStatus = adminAuthorized ? "Admin authenticated" : "Not authenticated as admin";
  const worker = !firebaseMode
    ? "Firebase project required"
    : workerAvailable === true
      ? "Callable functions responded"
      : workerAvailable === false
        ? "Function call failed"
        : "Not yet tested";
  const workerLabel = workerAvailable === true ? "Ready" : workerAvailable === false ? "Check" : "Unverified";
  document.getElementById("healthList").innerHTML = `
    <div class="health-row"><span class="health-dot">DB</span><div><strong>Database</strong><span>${database}</span></div><b class="health ${firebaseMode ? "healthy" : "warning"}">${firebaseMode ? "Ready" : "Setup"}</b></div>
    <div class="health-row"><span class="health-dot">A</span><div><strong>Administrator</strong><span>${authStatus}</span></div><b class="health ${adminAuthorized ? "healthy" : "warning"}">${adminAuthorized ? "Verified" : "Required"}</b></div>
    <div class="health-row"><span class="health-dot">W</span><div><strong>Discovery worker</strong><span>${worker}</span></div><b class="health ${workerAvailable === true ? "healthy" : "warning"}">${workerLabel}</b></div>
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
      method: String(data.accessMethod || "rss").toLowerCase(),
      frequency: data.monitoringFrequency || "Every 24 hours",
      health: data.health || "unverified",
      initials: (data.name || "S").slice(0, 2).toUpperCase(),
      approved: data.approved === true,
      autoPublishApproved: data.autoPublishApproved === true,
      enabled: data.enabled !== false,
      lastScan: data.lastScanAt ? formatTime(data.lastScanAt) : "Not scanned"
    };
  });

  const jobsQuery = firestoreSdk.query(
    firestoreSdk.collection(db, "automationJobs"),
    firestoreSdk.orderBy("startedAt", "desc"),
    firestoreSdk.limit(10)
  );
  const jobsSnapshot = await firestoreSdk.getDocs(jobsQuery);
  jobs = jobsSnapshot.docs.map((doc) => doc.data());
  const candidatesSnapshot = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(db, "opportunityCandidates"),
    firestoreSdk.where("candidateStatus", "==", "review"),
    firestoreSdk.limit(100)
  ));
  pendingCandidateCount = candidatesSnapshot.size;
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
  updateJobSourceImportButton();
}

function sourceHost(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function catalogSourceId(source) {
  const host = sourceHost(source.url);
  return `catalog-${host.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

function sourcesMissingFromRegistry() {
  const registeredHosts = new Set(sources.map((source) => sourceHost(source.url)).filter(Boolean));
  return jobSourceCatalog.filter((source) => {
    const host = sourceHost(source.url);
    if (!host || registeredHosts.has(host)) return false;
    registeredHosts.add(host);
    return true;
  });
}

function updateJobSourceImportButton() {
  importJobSourcesButton.hidden = !firebaseMode || !adminAuthorized;
  if (importJobSourcesButton.hidden) return;
  const missing = sourcesMissingFromRegistry().length;
  importJobSourcesButton.disabled = missing === 0;
  importJobSourcesButton.textContent = missing
    ? `Import ${missing} curated job sources`
    : "All curated sources are registered";
}

async function importJobSources() {
  if (!firebaseMode || !adminAuthorized) {
    setNotice("A configured Firebase project and administrator access are required to import sources.", "error");
    return;
  }
  const missing = sourcesMissingFromRegistry();
  if (!missing.length) {
    updateJobSourceImportButton();
    setNotice("All curated job sources are already in the registry.", "ready");
    return;
  }
  if (!window.confirm(
    `Add ${missing.length} curated job sources as unapproved proposals? They will not be checked or used for discovery until an administrator reviews and approves them.`
  )) return;

  importJobSourcesButton.disabled = true;
  try {
    const { db, firestoreSdk } = services;
    const batch = firestoreSdk.writeBatch(db);
    missing.forEach((source) => {
      const reference = firestoreSdk.doc(db, "sourceRegistry", catalogSourceId(source));
      batch.set(reference, {
        name: source.name,
        url: source.url,
        feedUrl: source.url,
        accessMethod: "website",
        monitoringFrequency: "Every 24 hours",
        enabled: true,
        approved: false,
        autoPublishApproved: false,
        reliability: 0,
        health: "pending",
        createdAt: firestoreSdk.serverTimestamp()
      });
    });
    await batch.commit();
    sources.push(...missing.map((source) => ({
      id: catalogSourceId(source),
      name: source.name,
      url: source.url,
      method: "website",
      frequency: "Every 24 hours",
      health: "pending",
      initials: source.name.slice(0, 2).toUpperCase(),
      approved: false,
      autoPublishApproved: false,
      enabled: true
    })));
    renderSources();
    renderEngineStats();
    updateJobSourceImportButton();
    setNotice(`Added ${missing.length} job sources as unapproved proposals. Review each source before enabling checks.`, "ready");
    try {
      await loadFirebaseData();
    } catch (error) {
      console.error("Could not refresh the source registry after import:", error);
      setNotice("Sources were imported, but the registry could not refresh. Reload the page to see current data.", "error");
    }
  } catch (error) {
    console.error("Could not import curated job sources:", error);
    setNotice(firebaseErrorMessage(error), "error");
    updateJobSourceImportButton();
  }
}

async function runSourceChecks(sourceId = null, sourceButton = null) {
  if (!adminAuthorized) {
    setNotice("Sign in with an administrator account to run source checks.", "error");
    return;
  }
  const actionButton = sourceButton || healthButton;
  const originalLabel = actionButton.textContent;
  actionButton.disabled = true;
  actionButton.textContent = sourceId ? "Checking…" : "Checking approved sources…";
  setNotice(
    sourceId
      ? "Checking the selected administrator-approved public source."
      : "Running health checks for administrator-approved public feeds.",
    "ready"
  );
  try {
    const call = services.functionsSdk.httpsCallable(services.functions, "runSourceHealthCheck");
    const response = await call(sourceId ? { sourceId } : {});
    workerAvailable = true;
    renderPipeline();
    renderHealth();
    if (response.data.paused) {
      setNotice("Scheduled checks are paused. Resume the engine before running checks.", "error");
    } else {
      const checked = Number(response.data.checked) || 0;
      setNotice(
        sourceId
          ? `Source check completed. ${checked} source checked.`
          : `Source checks completed. ${checked} approved source(s) checked.`,
        "ready"
      );
    }
  } catch (error) {
    console.error("Firebase source check failed:", error);
    workerAvailable = false;
    renderPipeline();
    renderHealth();
    setNotice(firebaseErrorMessage(error), "error");
  } finally {
    if (actionButton.isConnected) {
      actionButton.disabled = false;
      actionButton.textContent = originalLabel;
    }
  }
  if (workerAvailable) {
    try {
      await loadFirebaseData();
    } catch (error) {
      console.error("Could not refresh automation data after a source check:", error);
      setNotice("The source check finished, but the latest registry and job history could not be refreshed.", "error");
    }
  }
}

async function runDiscovery() {
  if (!adminAuthorized) {
    setNotice("Sign in with an administrator account to run job discovery.", "error");
    return;
  }
  const originalLabel = runButton.textContent;
  runButton.disabled = true;
  runButton.textContent = "Looking for jobs...";
  setNotice("Scanning approved RSS/Atom feeds. This does not crawl general websites.", "ready");
  try {
    const call = services.functionsSdk.httpsCallable(services.functions, "runOpportunityDiscovery");
    const response = await call({});
    workerAvailable = true;
    const result = response.data;
    if (result.paused) {
      setNotice("The automation engine is paused. Resume it before discovery.", "error");
    } else {
      setNotice(
        `Discovery complete: ${result.discovered || 0} listing(s), ${result.autoPublished || 0} auto-published, ${result.review || 0} sent for review, ${result.failedSources || 0} source error(s).`,
        result.failedSources ? "error" : "ready"
      );
    }
    await loadFirebaseData();
  } catch (error) {
    console.error("Opportunity discovery failed:", error);
    workerAvailable = false;
    renderHealth();
    setNotice(firebaseErrorMessage(error), "error");
  } finally {
    runButton.disabled = false;
    runButton.textContent = originalLabel;
  }
}

async function start() {
  renderPipeline();
  renderJobs();
  renderHealth();
  try {
    const session = await getFirebaseSession();
    services = session.services;
    firebaseMode = session.configured;
    if (!firebaseMode) {
      setNotice("Preview mode: Firebase is not configured. Sample sources are local examples and no live checks can run.", "");
      setEngineLabel("Preview only");
      renderSources();
      renderEngineStats();
      renderHealth();
      runButton.disabled = true;
      healthButton.disabled = true;
      pauseButton.disabled = true;
      return;
    }

    const user = session.user;
    if (!user) {
      sources = [];
      adminAuthorized = false;
      setEngineLabel("Administrator sign-in required");
      setNotice("Sign in with an administrator account to manage the source registry.", "error");
      signInLink.href = signInUrl();
      signInPanel.hidden = false;
      document.getElementById("addSource").disabled = true;
      runButton.disabled = true;
      healthButton.disabled = true;
      pauseButton.disabled = true;
      renderSources();
      renderEngineStats();
      renderHealth();
      return;
    }

    const token = await user.getIdTokenResult(true);
    adminAuthorized = token.claims.role === "admin";
    if (!adminAuthorized) {
      sources = [];
      setEngineLabel("Administrator role required");
      setNotice("This Firebase account does not have the administrator role.", "error");
      signInLink.href = signInUrl();
      signInPanel.hidden = false;
      document.getElementById("addSource").disabled = true;
      runButton.disabled = true;
      healthButton.disabled = true;
      pauseButton.disabled = true;
      renderSources();
      renderEngineStats();
      renderHealth();
      return;
    }

    signInPanel.hidden = true;
    document.getElementById("addSource").disabled = false;
    runButton.disabled = false;
    healthButton.disabled = false;
    pauseButton.disabled = false;
    setNotice("Connected. Discovery reads approved RSS/Atom feeds, deduplicates items, and applies per-source publishing rules.", "ready");
    await loadFirebaseData();
  } catch (error) {
    console.error("Firebase automation console initialization failed:", error);
    sources = [];
    setEngineLabel("Connection issue");
    setNotice(firebaseErrorMessage(error), "error");
    renderSources();
    renderEngineStats();
    renderHealth();
    runButton.disabled = true;
    healthButton.disabled = true;
    pauseButton.disabled = true;
  }
}

document.getElementById("addSource").addEventListener("click", () => {
  if (firebaseMode && !adminAuthorized) return;
  openSourceModal();
});
document.getElementById("closeSourceModal").addEventListener("click", () => { modal.hidden = true; });
modal.addEventListener("click", (event) => { if (event.target === modal) modal.hidden = true; });

document.getElementById("sourceForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const sourceId = document.getElementById("sourceId").value;
  const name = document.getElementById("sourceName").value.trim();
  const url = document.getElementById("sourceUrl").value.trim();
  const accessMethod = document.getElementById("sourceMethod").value;
  const enabled = document.getElementById("sourceEnabled").checked;
  const requestedAutoPublish = accessMethod === "rss"
    && document.getElementById("sourceAutoPublish").checked;
  const saveButton = document.getElementById("saveSource");
  saveButton.disabled = true;
  try {
    const parsedUrl = new URL(url);
    if (!["https:", "http:"].includes(parsedUrl.protocol)) throw new Error("Use a public HTTPS or HTTP source URL.");
    if (firebaseMode && parsedUrl.protocol !== "https:") throw new Error("Live sources must use HTTPS.");
    if (parsedUrl.href.length > 2048) throw new Error("Source URLs must be 2,048 characters or fewer.");
    if (parsedUrl.username || parsedUrl.password) throw new Error("Do not include account credentials in a source URL.");
    if (!name) throw new Error("Enter a source name.");

    if (firebaseMode) {
      if (!adminAuthorized) throw new Error("Administrator access is required.");
      const { db, firestoreSdk } = services;
      if (sourceId) {
        const existingSource = sources.find((source) => source.id === sourceId);
        const sourceChanged = existingSource &&
          (existingSource.url !== parsedUrl.href || existingSource.method !== accessMethod);
        await firestoreSdk.updateDoc(
          firestoreSdk.doc(db, "sourceRegistry", sourceId),
          {
            name,
            url,
            feedUrl: parsedUrl.href,
            accessMethod,
            approved: sourceChanged ? false : existingSource?.approved === true,
            autoPublishApproved: !sourceChanged && requestedAutoPublish,
            monitoringFrequency: "Every 24 hours",
            enabled,
            health: enabled ? "pending" : "disabled",
            updatedAt: firestoreSdk.serverTimestamp()
          }
        );
        setNotice(
          sourceChanged
            ? "Source URL or method changed. Approval and auto-publish permission were cleared; review the source again."
            : "Source changes saved.",
          "ready"
        );
      } else {
        await firestoreSdk.addDoc(firestoreSdk.collection(db, "sourceRegistry"), {
          name,
          url,
          feedUrl: parsedUrl.href,
          accessMethod,
          autoPublishApproved: requestedAutoPublish,
          monitoringFrequency: "Every 24 hours",
          enabled,
          approved: false,
          reliability: 0,
          health: "pending",
          createdAt: firestoreSdk.serverTimestamp()
        });
        setNotice("Source added as unapproved. It will not be scanned until an administrator approves it.", "ready");
      }
      await loadFirebaseData();
    } else {
      if (sourceId) {
        const source = sources.find((item) => item.id === sourceId);
        if (!source) throw new Error("The preview source no longer exists.");
        const sourceChanged = source.url !== parsedUrl.href || source.method !== accessMethod;
        source.name = name;
        source.url = parsedUrl.href;
        source.method = accessMethod;
        source.autoPublishApproved = !sourceChanged && requestedAutoPublish;
        if (sourceChanged) source.approved = false;
        source.enabled = enabled;
        source.initials = name.slice(0, 2).toUpperCase();
        source.health = enabled ? "Demo" : "Disabled";
        setNotice("Preview source changes saved locally.", "ready");
      } else {
        sources.push({
          id:`demo-${Date.now()}`,
          name,
          url:parsedUrl.href,
          method:accessMethod,
          frequency:"Every 24 hours",
          health: enabled ? "Demo" : "Disabled",
          initials:name.slice(0,2).toUpperCase(),
          approved:false,
          autoPublishApproved:requestedAutoPublish,
          enabled
        });
        setNotice("Preview source added locally; configure Firebase for persistent registry storage.", "");
      }
      renderSources();
      renderEngineStats();
    }
    event.target.reset();
    document.getElementById("sourceId").value = "";
    document.getElementById("sourceFeedback").textContent = "Saved.";
    setTimeout(() => { modal.hidden = true; }, 900);
  } catch (error) {
    document.getElementById("sourceFeedback").textContent = error.message || "Could not save this source.";
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("sourceMethod").addEventListener("change", updateAutoPublishControl);
importJobSourcesButton.addEventListener("click", importJobSources);

pauseButton.addEventListener("click", async () => {
  if (!firebaseMode || !adminAuthorized) {
    setNotice("Pause controls require a configured Firebase project and administrator sign-in.", "error");
    return;
  }
  pauseButton.disabled = true;
  try {
    const call = services.functionsSdk.httpsCallable(services.functions, "setAutomationEnabled");
    const response = await call({ enabled: !automationEnabled });
    workerAvailable = true;
    setEngineState(response.data.enabled);
    setNotice(`Scheduled source checks and discovery ${response.data.enabled ? "enabled" : "paused"}.`, "ready");
    renderHealth();
    renderPipeline();
  } catch (error) {
    console.error("Could not update automation state:", error);
    workerAvailable = false;
    renderHealth();
    renderPipeline();
    setNotice(firebaseErrorMessage(error), "error");
  } finally {
    pauseButton.disabled = false;
  }
});

runButton.addEventListener("click", runDiscovery);
healthButton.addEventListener("click", () => runSourceChecks());
document.addEventListener("keydown", (event) => { if (event.key === "Escape") modal.hidden = true; });

start();
