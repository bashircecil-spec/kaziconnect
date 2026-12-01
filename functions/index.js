const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { isIP } = require("node:net");

initializeApp();
const db = getFirestore();

const region = "europe-west1";
const allowedMethods = new Set(["rss", "api", "sitemap"]);

function isPublicHttpUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (url.protocol === "https:" || url.protocol === "http:")
      && !url.username
      && !url.password
      && !isIP(host)
      && host !== "localhost"
      && host !== "127.0.0.1"
      && host !== "::1"
      && !host.endsWith(".local")
      && !/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);
  } catch {
    return false;
  }
}

async function checkSource(source) {
  const accessMethod = String(source.accessMethod || "").toLowerCase();
  const feedUrl = source.feedUrl || source.url;
  if (!allowedMethods.has(accessMethod)) {
    return { status: "skipped", reason: "Access method is not an approved feed, API, or sitemap." };
  }
  if (!isPublicHttpUrl(feedUrl)) {
    return { status: "skipped", reason: "URL must be a public HTTP(S) URL." };
  }

  try {
    const response = await fetch(feedUrl, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: { "User-Agent": "KaziConnectSourceHealth/1.0" }
    });
    const contentType = response.headers.get("content-type") || "";
    await response.body?.cancel();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    return { status: "success", statusCode: response.status, contentType };
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof Error ? error.message : "Source request failed"
    };
  }
}

async function runApprovedSourceHealthChecks(trigger, sourceId = null) {
  const startedAt = new Date();
  const jobRef = db.collection("automationJobs").doc();
  await jobRef.set({
    jobType: "sourceHealthCheck",
    trigger,
    status: "running",
    startedAt: FieldValue.serverTimestamp()
  });

  try {
    const controlSnapshot = await db.doc("systemConfig/automation").get();
    if (controlSnapshot.exists && controlSnapshot.data().enabled === false) {
      await jobRef.set({
        status: "paused",
        result: { checked: 0, reason: "Automation is paused." },
        completedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      return { checked: 0, paused: true };
    }

    let sourceDocs;
    if (sourceId) {
      const sourceSnapshot = await db.collection("sourceRegistry").doc(sourceId).get();
      if (!sourceSnapshot.exists) {
        throw new HttpsError("not-found", "The selected source no longer exists.");
      }
      const source = sourceSnapshot.data();
      if (source.enabled !== true || source.approved !== true) {
        throw new HttpsError("failed-precondition", "Only enabled, administrator-approved sources can be checked.");
      }
      sourceDocs = [sourceSnapshot];
    } else {
      const snapshot = await db.collection("sourceRegistry")
        .where("enabled", "==", true)
        .where("approved", "==", true)
        .limit(100)
        .get();
      sourceDocs = snapshot.docs;
    }
    const results = [];

    for (let index = 0; index < sourceDocs.length; index += 5) {
      const batch = sourceDocs.slice(index, index + 5);
      const batchResults = await Promise.all(batch.map(async (doc) => {
        const source = doc.data();
        const result = await checkSource(source);
        await doc.ref.set({
          lastScanAt: FieldValue.serverTimestamp(),
          health: result.status,
          lastScanError: result.error || null
        }, { merge: true });
        return { sourceId: doc.id, sourceName: source.name || "Unnamed source", ...result };
      }));
      results.push(...batchResults);
    }

    await jobRef.set({
      status: "completed",
      result: { checked: results.length, results },
      completedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    return { checked: results.length, results };
  } catch (error) {
    await jobRef.set({
      status: "failed",
      error: error instanceof Error ? error.message : "Source health check failed",
      completedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    throw error;
  }
}

exports.scheduledSourceHealthCheck = onSchedule({
  schedule: "every 24 hours",
  timeZone: "Africa/Nairobi",
  region,
  timeoutSeconds: 300,
  memory: "256MiB"
}, async () => {
  await runApprovedSourceHealthChecks("schedule");
});

exports.runSourceHealthCheck = onCall({ region, timeoutSeconds: 300 }, async (request) => {
  if (!request.auth || request.auth.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Administrator access is required.");
  }
  let sourceId = null;
  if (request.data?.sourceId !== undefined) {
    if (
      typeof request.data.sourceId !== "string"
      || !request.data.sourceId.trim()
      || request.data.sourceId.length > 500
      || request.data.sourceId.includes("/")
    ) {
      throw new HttpsError("invalid-argument", "The source ID is invalid.");
    }
    sourceId = request.data.sourceId.trim();
  }
  return runApprovedSourceHealthChecks("admin", sourceId);
});

exports.setAutomationEnabled = onCall({ region }, async (request) => {
  if (!request.auth || request.auth.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Administrator access is required.");
  }
  if (typeof request.data?.enabled !== "boolean") {
    throw new HttpsError("invalid-argument", "The enabled value must be boolean.");
  }
  await db.doc("systemConfig/automation").set({
    enabled: request.data.enabled,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: request.auth.uid
  }, { merge: true });
  return { enabled: request.data.enabled };
});
