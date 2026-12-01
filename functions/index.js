const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { isIP } = require("node:net");
const { createHash } = require("node:crypto");
const {
  assessAutoPublish,
  isPublicHttpsUrl,
  normalizedCategory,
  parseFeedItems
} = require("./discovery.cjs");

initializeApp();
const db = getFirestore();

const region = "europe-west1";
const allowedMethods = new Set(["rss", "api", "sitemap", "website"]);

function isPublicHttpUrl(value) {
  try {
    if (typeof value !== "string" || value.length > 2048) return false;
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    return (url.protocol === "https:" || url.protocol === "http:")
      && !url.username
      && !url.password
      && !isIP(host)
      && host !== "localhost"
      && !host.endsWith(".localhost")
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

function canonicalizeListingUrl(value) {
  const url = new URL(value);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

function listingHash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function safeText(value, maxLength) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

async function readFeedBody(response, maxBytes = 2_000_000) {
  const advertisedLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(advertisedLength) && advertisedLength > maxBytes) {
    throw new Error("The feed is larger than the 2 MB safety limit.");
  }
  if (!response.body) throw new Error("The feed returned an empty response.");

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("The feed is larger than the 2 MB safety limit.");
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

async function fetchRssItems(source) {
  const feedUrl = source.feedUrl || source.url;
  if (String(source.accessMethod || "").toLowerCase() !== "rss") {
    return { skipped: true, reason: "Discovery currently supports RSS and Atom feeds only." };
  }
  if (!isPublicHttpUrl(feedUrl) || !feedUrl.startsWith("https://")) {
    return { skipped: true, reason: "Feed URL must be a public HTTPS URL." };
  }

  const response = await fetch(feedUrl, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1",
      "User-Agent": "KaziConnectOpportunityDiscovery/1.0"
    }
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Feed request returned HTTP ${response.status}.`);
  }
  const xml = await readFeedBody(response);
  return { items: parseFeedItems(xml, 20) };
}

function buildOpportunity(candidate, sourceName, opportunityId) {
  const deadlineDate = candidate.deadline ? new Date(candidate.deadline) : null;
  const category = candidate.category || "Other";
  return {
    title: candidate.title,
    organization: candidate.organization,
    category,
    location: candidate.location || "Not specified",
    type: category,
    deadline: deadlineDate && !Number.isNaN(deadlineDate.getTime())
      ? `Closes ${deadlineDate.toLocaleDateString("en-KE")}`
      : "Not specified",
    deadlineDate: deadlineDate && !Number.isNaN(deadlineDate.getTime())
      ? deadlineDate.toISOString().slice(0, 10)
      : "",
    initials: candidate.organization.split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase(),
    accent: category === "Scholarships" ? "gold" : category === "Remote" ? "purple" : "green",
    source: sourceName,
    sourceUrl: candidate.sourceUrl,
    description: "See the official listing for full opportunity details and application instructions.",
    requirements: [],
    applyUrl: candidate.applyUrl,
    featured: false,
    experience: "Entry",
    keywords: `${candidate.title} ${candidate.organization} ${candidate.location} ${category}`,
    listingStatus: "active",
    verificationStatus: "source-feed",
    publishedAt: FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    discoveryId: opportunityId
  };
}

async function recordFeedCandidate(sourceDoc, source, item, counters) {
  const sourceUrl = source.feedUrl || source.url;
  const canonicalUrl = item.url && isPublicHttpsUrl(item.url)
    ? canonicalizeListingUrl(item.url)
    : "";
  const candidateKey = canonicalUrl || `${sourceDoc.id}:${item.title}:${item.publishedAt}`;
  const hash = listingHash(candidateKey);
  const candidateRef = db.collection("opportunityCandidates").doc(hash);
  const opportunityId = `feed-${hash.slice(0, 40)}`;
  const opportunityRef = db.collection("opportunities").doc(opportunityId);
  const category = normalizedCategory(`${item.category} ${item.title} ${item.keywords}`);
  const candidate = {
    title: safeText(item.title, 180),
    organization: safeText(item.organization, 160),
    location: safeText(item.location, 100),
    category,
    publishedAt: item.publishedAt,
    deadline: item.deadline,
    applyUrl: canonicalUrl,
    sourceUrl,
    sourceId: sourceDoc.id,
    sourceName: safeText(source.name, 100),
    candidateStatus: "review",
    autoPublishReasons: [],
    discoveredAt: FieldValue.serverTimestamp(),
    lastSeenAt: FieldValue.serverTimestamp(),
    seenCount: 1
  };
  const assessment = assessAutoPublish(candidate, source);
  candidate.autoPublishReasons = assessment.reasons;

  const outcome = await db.runTransaction(async (transaction) => {
    const candidateSnapshot = await transaction.get(candidateRef);
    if (candidateSnapshot.exists) {
      transaction.update(candidateRef, {
        lastSeenAt: FieldValue.serverTimestamp(),
        seenCount: FieldValue.increment(1)
      });
      return "duplicate";
    }

    const opportunitySnapshot = await transaction.get(opportunityRef);
    if (opportunitySnapshot.exists) {
      transaction.set(candidateRef, {
        ...candidate,
        candidateStatus: "duplicate",
        autoPublishReasons: ["A listing with the same discovery ID already exists."]
      });
      return "duplicate";
    }

    if (assessment.eligible) {
      candidate.candidateStatus = "auto-published";
      candidate.opportunityId = opportunityId;
      transaction.create(opportunityRef, buildOpportunity(candidate, source.name, opportunityId));
      transaction.create(candidateRef, candidate);
      return "autoPublished";
    }

    transaction.create(candidateRef, candidate);
    return "review";
  });
  counters[outcome] += 1;
}

async function discoverFromSource(sourceDoc) {
  const source = sourceDoc.data();
  const counters = { discovered: 0, autoPublished: 0, review: 0, duplicate: 0, skipped: 0 };
  try {
    const feed = await fetchRssItems(source);
    if (feed.skipped) {
      counters.skipped = 1;
      return { sourceId: sourceDoc.id, sourceName: source.name || "Unnamed source", ...counters, note: feed.reason };
    }
    for (const item of feed.items) {
      if (!item.title && !item.url) {
        counters.skipped += 1;
        continue;
      }
      counters.discovered += 1;
      await recordFeedCandidate(sourceDoc, source, item, counters);
    }
    await sourceDoc.ref.set({
      health: "success",
      lastScanAt: FieldValue.serverTimestamp(),
      lastDiscoveryAt: FieldValue.serverTimestamp(),
      lastScanError: null
    }, { merge: true });
    return { sourceId: sourceDoc.id, sourceName: source.name || "Unnamed source", ...counters };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Feed discovery failed.";
    await sourceDoc.ref.set({
      health: "failed",
      lastScanAt: FieldValue.serverTimestamp(),
      lastDiscoveryAt: FieldValue.serverTimestamp(),
      lastScanError: message
    }, { merge: true });
    return {
      sourceId: sourceDoc.id,
      sourceName: source.name || "Unnamed source",
      ...counters,
      failed: true,
      error: message
    };
  }
}

async function runOpportunityDiscovery(trigger) {
  const jobRef = db.collection("automationJobs").doc();
  await jobRef.set({
    jobType: "opportunityDiscovery",
    trigger,
    status: "running",
    startedAt: FieldValue.serverTimestamp()
  });

  try {
    const controlSnapshot = await db.doc("systemConfig/automation").get();
    if (controlSnapshot.exists && controlSnapshot.data().enabled === false) {
      await jobRef.set({
        status: "paused",
        result: { checkedSources: 0, reason: "Automation is paused." },
        completedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      return { checkedSources: 0, paused: true };
    }

    const snapshot = await db.collection("sourceRegistry")
      .where("enabled", "==", true)
      .where("approved", "==", true)
      .where("accessMethod", "==", "rss")
      .limit(25)
      .get();
    const results = [];
    for (let index = 0; index < snapshot.docs.length; index += 5) {
      const batch = snapshot.docs.slice(index, index + 5);
      results.push(...await Promise.all(batch.map(discoverFromSource)));
    }
    const result = results.reduce((totals, item) => {
      totals.checkedSources += 1;
      for (const key of ["discovered", "autoPublished", "review", "duplicate", "skipped"]) {
        totals[key] += item[key] || 0;
      }
      if (item.failed) totals.failedSources += 1;
      return totals;
    }, {
      checkedSources: 0,
      discovered: 0,
      autoPublished: 0,
      review: 0,
      duplicate: 0,
      skipped: 0,
      failedSources: 0
    });
    result.sources = results;
    await jobRef.set({
      status: result.failedSources ? "completed_with_errors" : "completed",
      result,
      completedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    return result;
  } catch (error) {
    await jobRef.set({
      status: "failed",
      error: error instanceof Error ? error.message : "Opportunity discovery failed.",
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
  await runOpportunityDiscovery("schedule");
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

exports.runOpportunityDiscovery = onCall({ region, timeoutSeconds: 300 }, async (request) => {
  if (!request.auth || request.auth.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Administrator access is required.");
  }
  return runOpportunityDiscovery("admin");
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
