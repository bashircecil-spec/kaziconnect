export const candidateProfileStorageKey = "kaziconnect_candidate_profile";

export const candidateProfileCategories = [
  "Jobs",
  "Internships",
  "Scholarships",
  "Remote work",
  "Training",
  "Funding"
];

function cleanText(value, maxLength = 500) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanList(value, maxItems = 20) {
  const values = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,\n;]/) : [];
  return [...new Set(values
    .map((item) => cleanText(item, 80))
    .filter(Boolean))]
    .slice(0, maxItems);
}

export function normalizeCandidateProfile(value) {
  const profile = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const minimumSalary = Number(profile.minimumSalary);
  return {
    displayName: cleanText(profile.displayName || profile.name, 100),
    professionalTitle: cleanText(profile.professionalTitle, 100),
    summary: cleanText(profile.summary, 700),
    skills: cleanList(profile.skills, 30),
    experience: cleanText(profile.experience, 1500),
    location: cleanText(profile.location, 100),
    preferredLocations: cleanList(profile.preferredLocations, 10),
    preferredCategories: cleanList(profile.preferredCategories, candidateProfileCategories.length)
      .filter((category) => candidateProfileCategories.includes(category)),
    experienceLevel: ["Entry", "Graduate", "Experienced"].includes(profile.experienceLevel)
      ? profile.experienceLevel
      : "",
    minimumSalary: Number.isFinite(minimumSalary) && minimumSalary > 0
      ? Math.min(Math.round(minimumSalary), 100000000)
      : 0
  };
}

export function mergeCandidateProfiles(primary, secondary) {
  const base = normalizeCandidateProfile(primary);
  const override = normalizeCandidateProfile(secondary);
  Object.entries(override).forEach(([key, value]) => {
    if (Array.isArray(value) ? value.length > 0 : value !== "" && value !== 0) {
      base[key] = value;
    }
  });
  return base;
}

export function candidateProfileCompletion(value) {
  const profile = normalizeCandidateProfile(value);
  const checks = [
    ["Full name", Boolean(profile.displayName)],
    ["Professional title", Boolean(profile.professionalTitle)],
    ["Location", Boolean(profile.location)],
    ["Professional summary", Boolean(profile.summary)],
    ["At least one skill", profile.skills.length > 0],
    ["An opportunity type", profile.preferredCategories.length > 0]
  ];
  const complete = checks.filter(([, done]) => done).length;
  const missing = checks.filter(([, done]) => !done).map(([label]) => label);
  return {
    complete,
    total: checks.length,
    percent: Math.round(complete / checks.length * 100),
    missing
  };
}

function categoryMatches(opportunity, preferences) {
  const category = `${opportunity.category || ""} ${opportunity.type || ""}`.toLowerCase();
  return preferences.some((preference) => {
    if (preference === "Jobs") return /job|employment|career/.test(category);
    if (preference === "Internships") return /intern|attachment/.test(category);
    if (preference === "Scholarships") return /scholar|education/.test(category);
    if (preference === "Remote work") return /remote/.test(category)
      || String(opportunity.location || "").toLowerCase().includes("remote");
    if (preference === "Training") return /training|course|bootcamp/.test(category);
    if (preference === "Funding") return /fund|grant|scholar/.test(category);
    return false;
  });
}

function salaryMeetsPreference(opportunity, minimumSalary) {
  const amounts = String(opportunity.salaryRange || "")
    .match(/\d[\d,]*/g)
    ?.map((amount) => Number(amount.replaceAll(",", "")))
    .filter(Number.isFinite) || [];
  return amounts.length ? Math.max(...amounts) >= minimumSalary : null;
}

export function scoreOpportunityMatch(opportunity, value) {
  const profile = normalizeCandidateProfile(value);
  const searchableText = [
    opportunity.title,
    opportunity.keywords,
    opportunity.category,
    opportunity.type,
    opportunity.location,
    opportunity.description,
    ...(Array.isArray(opportunity.requirements) ? opportunity.requirements : [])
  ].filter(Boolean).join(" ").toLowerCase();
  const checks = [];

  if (profile.skills.length) {
    const matchingSkills = profile.skills.filter((skill) => searchableText.includes(skill.toLowerCase()));
    checks.push({
      weight: 40,
      matched: matchingSkills.length / profile.skills.length,
      reason: matchingSkills.length ? `${matchingSkills.length} skill match${matchingSkills.length === 1 ? "" : "es"}` : ""
    });
  }
  if (profile.preferredCategories.length) {
    checks.push({
      weight: 25,
      matched: categoryMatches(opportunity, profile.preferredCategories) ? 1 : 0,
      reason: categoryMatches(opportunity, profile.preferredCategories) ? "Preferred opportunity type" : ""
    });
  }
  if (profile.preferredLocations.length) {
    const location = String(opportunity.location || "").toLowerCase();
    const matched = profile.preferredLocations.some((preferred) =>
      location.includes(preferred.toLowerCase())
      || (preferred.toLowerCase() === "kenya" && location !== "international")
    );
    checks.push({ weight: 20, matched: Number(matched), reason: matched ? "Preferred location" : "" });
  }
  if (profile.experienceLevel && opportunity.experience) {
    const matched = String(opportunity.experience).toLowerCase() === profile.experienceLevel.toLowerCase()
      || (profile.experienceLevel === "Graduate" && opportunity.experience === "Entry");
    checks.push({ weight: 10, matched: Number(matched), reason: matched ? "Experience level fit" : "" });
  }
  if (profile.minimumSalary) {
    const salaryMatch = salaryMeetsPreference(opportunity, profile.minimumSalary);
    if (salaryMatch !== null) {
      checks.push({ weight: 5, matched: Number(salaryMatch), reason: salaryMatch ? "Salary range meets your minimum" : "" });
    }
  }
  if (!checks.length) return { score: null, reasons: [] };

  const totalWeight = checks.reduce((total, check) => total + check.weight, 0);
  const score = Math.round(checks.reduce((total, check) => total + check.weight * check.matched, 0) / totalWeight * 100);
  return {
    score,
    reasons: checks.map((check) => check.reason).filter(Boolean)
  };
}
