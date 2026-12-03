export const targetRoleSkills = Object.freeze({
  "data-analyst": ["Excel", "SQL", "Data visualization", "Statistics", "Communication"],
  "software-developer": ["JavaScript", "Version control", "Testing", "Problem solving", "Communication"],
  "project-coordinator": ["Planning", "Communication", "Budget tracking", "Reporting", "Problem solving"],
  "customer-service": ["Communication", "Active listening", "Problem solving", "Digital literacy", "Record keeping"],
  "accounting-assistant": ["Bookkeeping", "Excel", "Attention to detail", "Reconciliation", "Communication"],
  "digital-marketer": ["Content writing", "Analytics", "Social media", "SEO", "Communication"]
});

export function findSkillGaps(targetRole, currentSkills) {
  const requiredSkills = targetRoleSkills[targetRole];
  if (!requiredSkills) throw new Error("Choose a supported target role.");
  const knownSkills = new Set((Array.isArray(currentSkills) ? currentSkills : [])
    .map((skill) => String(skill).trim().toLowerCase())
    .filter(Boolean));
  return requiredSkills.filter((skill) => !knownSkills.has(skill.toLowerCase()));
}

export function scoreMentorMatch(mentor, targetRole, candidateSkills = [], candidateCounty = "") {
  const searchText = `${mentor.field || ""} ${(mentor.expertise || []).join(" ")}`.toLowerCase();
  const roleTerms = String(targetRole || "").replaceAll("-", " ").toLowerCase().split(/\s+/).filter(Boolean);
  const matchingRoleTerms = roleTerms.filter((term) => searchText.includes(term));
  const matchingSkills = candidateSkills.filter((skill) => searchText.includes(String(skill).toLowerCase()));
  const countyMatches = Boolean(candidateCounty)
    && String(mentor.county || "").toLowerCase() === candidateCounty.toLowerCase();
  const reasons = [];
  if (matchingRoleTerms.length) reasons.push("Target field");
  if (matchingSkills.length) reasons.push(`${matchingSkills.length} shared skill${matchingSkills.length === 1 ? "" : "s"}`);
  if (countyMatches) reasons.push("Same county");
  return {
    score: matchingRoleTerms.length * 3 + matchingSkills.length + Number(countyMatches),
    reasons
  };
}

function normalizedName(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function timestampMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  const result = Date.parse(value);
  return Number.isNaN(result) ? 0 : result;
}

export function identifyOpportunityQualityIssues(opportunities, now = Date.now()) {
  const duplicateKeys = new Set();
  const seenKeys = new Set();
  for (const item of opportunities) {
    const key = `${normalizedName(item.title)}|${normalizedName(item.organization)}`;
    if (seenKeys.has(key)) duplicateKeys.add(key);
    seenKeys.add(key);
  }

  return opportunities.map((item) => {
    const issues = [];
    const key = `${normalizedName(item.title)}|${normalizedName(item.organization)}`;
    if (duplicateKeys.has(key)) issues.push("Possible duplicate");

    const deadline = timestampMillis(item.deadlineDate);
    if (deadline && deadline < new Date(now).setHours(0, 0, 0, 0)) {
      issues.push("Deadline may have passed");
    } else if (!deadline && (!item.deadline || /not specified|no deadline/i.test(item.deadline))) {
      issues.push("Deadline not listed");
    }

    if (!String(item.salaryRange || "").trim()) issues.push("Salary not listed");
    const reviewed = timestampMillis(item.lastVerifiedAt || item.reviewedAt || item.publishedAt);
    if (reviewed && now - reviewed > 60 * 24 * 60 * 60 * 1000) {
      issues.push("Review is over 60 days old");
    } else if (!reviewed) {
      issues.push("Review date unavailable");
    }

    return { ...item, issues };
  }).filter((item) => item.issues.length);
}
