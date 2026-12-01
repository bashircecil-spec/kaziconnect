const { isIP } = require("node:net");
const { XMLParser, XMLValidator } = require("fast-xml-parser");

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  cdataPropName: "#cdata",
  trimValues: true
});

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value) {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (Array.isArray(value)) return text(value[0]);
  if (!value || typeof value !== "object") return "";
  return text(value["#text"] || value["#cdata"] || value["@_href"] || value["@_url"] || "");
}

function field(item, aliases) {
  const wanted = new Set(aliases.map((name) => name.toLowerCase()));
  for (const [key, value] of Object.entries(item)) {
    if (wanted.has(key.toLowerCase().replace(/[^a-z]/g, ""))) {
      const result = text(value);
      if (result) return result;
    }
  }
  return "";
}

function feedLink(item) {
  const links = asArray(item.link);
  const alternate = links.find((link) =>
    link && typeof link === "object" && String(link["@_rel"] || "").toLowerCase() === "alternate"
  );
  return text(alternate || links[0] || item.url);
}

function parseFeedItems(xml, limit = 30) {
  if (typeof xml !== "string" || !xml.trim()) throw new Error("The feed response was empty.");
  if (xml.length > 2_000_000) throw new Error("The feed is larger than the 2 MB safety limit.");
  const validation = XMLValidator.validate(xml);
  if (validation !== true) throw new Error(`The feed contains invalid XML: ${validation.err.msg}`);

  const parsed = parser.parse(xml);
  const items = asArray(parsed.rss?.channel?.item || parsed.feed?.entry);
  return items.slice(0, limit).map((item) => ({
    title: field(item, ["title"]),
    url: feedLink(item),
    organization: field(item, ["organization", "employer", "company", "companyname", "employername"]),
    location: field(item, ["location", "joblocation", "workplace"]),
    category: field(item, ["category", "jobtype", "employmenttype"]),
    publishedAt: field(item, ["pubdate", "published", "updated", "date", "issued"]),
    deadline: field(item, ["deadline", "closingdate", "expires", "validto"]),
    keywords: [
      field(item, ["title"]),
      field(item, ["category", "jobtype", "employmenttype"])
    ].filter(Boolean).join(" ")
  })).filter((item) => item.title || item.url);
}

function isPublicHttpsUrl(value) {
  try {
    if (typeof value !== "string" || value.length > 2048) return false;
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    return url.protocol === "https:"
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

function normalizedCategory(value) {
  const textValue = String(value || "").toLowerCase();
  if (/intern|attachment|apprentice/.test(textValue)) return "Internships";
  if (/scholar|bursar|fellowship|grant/.test(textValue)) return "Scholarships";
  if (/training|course|certification/.test(textValue)) return "Training";
  if (/remote|work from home/.test(textValue)) return "Remote";
  if (/job|vacan|career|employ|position|recruit/.test(textValue)) return "Jobs";
  return "";
}

function parseDate(value) {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp) : null;
}

function parseDeadline(value) {
  const date = parseDate(value);
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    date.setUTCHours(23, 59, 59, 999);
  }
  return date;
}

function assessAutoPublish(candidate, source, now = new Date()) {
  const reasons = [];
  const publishedAt = parseDate(candidate.publishedAt);
  const deadline = parseDeadline(candidate.deadline);
  const ageDays = publishedAt ? (now.getTime() - publishedAt.getTime()) / 86_400_000 : Infinity;

  if (source.autoPublishApproved !== true) reasons.push("Source is not approved for automatic publishing.");
  if (!candidate.title) reasons.push("Listing title is missing.");
  if (!candidate.organization) reasons.push("Employer or organization is missing.");
  if (!candidate.location) reasons.push("Location is missing.");
  if (!candidate.category) reasons.push("Opportunity category could not be identified.");
  if (!isPublicHttpsUrl(candidate.url)) reasons.push("Application link is not a public HTTPS URL.");
  if (!publishedAt || ageDays < -1 || ageDays > 30) reasons.push("Posting date is missing, future-dated, or older than 30 days.");
  if (!deadline || deadline.getTime() < now.getTime()) reasons.push("A valid, unexpired application deadline is required.");

  return {
    eligible: reasons.length === 0,
    reasons,
    publishedAt,
    deadline
  };
}

module.exports = {
  assessAutoPublish,
  isPublicHttpsUrl,
  normalizedCategory,
  parseFeedItems
};
