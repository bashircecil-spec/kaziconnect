import test from "node:test";
import assert from "node:assert/strict";
import {
  candidateProfileCompletion,
  mergeCandidateProfiles,
  normalizeCandidateProfile,
  scoreOpportunityMatch
} from "../candidate-profile.js";

test("normalizes candidate profile choices and bounds list data", () => {
  const profile = normalizeCandidateProfile({
    displayName: "  Amina  ",
    skills: "Excel, Communication\nExcel",
    preferredCategories: ["Jobs", "Unknown"],
    minimumSalary: "45000"
  });

  assert.equal(profile.displayName, "Amina");
  assert.deepEqual(profile.skills, ["Excel", "Communication"]);
  assert.deepEqual(profile.preferredCategories, ["Jobs"]);
  assert.equal(profile.minimumSalary, 45000);
});

test("scores matches using only preferences the candidate has supplied", () => {
  const result = scoreOpportunityMatch({
    title: "Excel Support Analyst",
    category: "Jobs",
    location: "Nairobi",
    salaryRange: "KES 50,000–70,000 per month",
    experience: "Entry"
  }, {
    skills: ["Excel", "Reporting"],
    preferredCategories: ["Jobs"],
    preferredLocations: ["Nairobi"],
    minimumSalary: 45000
  });

  assert.equal(result.score, 78);
  assert.deepEqual(result.reasons, [
    "1 skill match",
    "Preferred opportunity type",
    "Preferred location",
    "Salary range meets your minimum"
  ]);
});

test("does not score listings on missing salary information", () => {
  const result = scoreOpportunityMatch({ title: "Graduate Analyst", category: "Jobs" }, {
    minimumSalary: 50000
  });
  assert.deepEqual(result, { score: null, reasons: [] });
});

test("reports profile completeness as a percentage of useful profile fields", () => {
  assert.deepEqual(candidateProfileCompletion({
    displayName: "Amina",
    professionalTitle: "Analyst",
    location: "Nairobi",
    summary: "Early-career analyst",
    skills: ["Excel"],
    preferredCategories: ["Jobs"]
  }), { complete: 6, total: 6, percent: 100, missing: [] });
});

test("keeps local preferences when a cloud profile only contains account basics", () => {
  const profile = mergeCandidateProfiles({
    skills: ["Excel"],
    preferredLocations: ["Nairobi"]
  }, {
    displayName: "Amina",
    skills: [],
    preferredLocations: []
  });

  assert.equal(profile.displayName, "Amina");
  assert.deepEqual(profile.skills, ["Excel"]);
  assert.deepEqual(profile.preferredLocations, ["Nairobi"]);
});
