import test from "node:test";
import assert from "node:assert/strict";
import {
  findSkillGaps,
  identifyOpportunityQualityIssues,
  scoreMentorMatch
} from "../career-center-utils.js";

test("skill gaps match candidate skills without case sensitivity", () => {
  assert.deepEqual(
    findSkillGaps("data-analyst", ["excel", "SQL"]),
    ["Data visualization", "Statistics", "Communication"]
  );
});

test("skill gap planner rejects unknown roles", () => {
  assert.throws(() => findSkillGaps("unknown", []), /supported target role/);
});

test("mentor matching ranks relevant field, skills and county", () => {
  const result = scoreMentorMatch({
    field: "Data analyst",
    expertise: ["SQL", "Excel"],
    county: "Nairobi"
  }, "data-analyst", ["SQL"], "Nairobi");
  assert.equal(result.score, 8);
  assert.deepEqual(result.reasons, ["Target field", "1 shared skill", "Same county"]);
});

test("listing audit flags duplicates, expired deadlines, missing information and stale reviews", () => {
  const now = Date.parse("2026-12-03T00:00:00Z");
  const items = [
    { id: "one", title: "Analyst", organization: "Org", deadlineDate: "2026-01-01", lastVerifiedAt: "2026-01-01" },
    { id: "two", title: "Analyst", organization: "Org" }
  ];
  const [first, second] = identifyOpportunityQualityIssues(items, now);
  assert.ok(first.issues.includes("Possible duplicate"));
  assert.ok(first.issues.includes("Deadline may have passed"));
  assert.ok(first.issues.includes("Salary not listed"));
  assert.ok(first.issues.includes("Review is over 60 days old"));
  assert.ok(second.issues.includes("Review date unavailable"));
});

test("listing audit excludes fresh records with salary and future deadlines", () => {
  const now = Date.parse("2026-12-03T00:00:00Z");
  const result = identifyOpportunityQualityIssues([{
    title: "Graduate trainee",
    organization: "Example",
    deadlineDate: "2026-12-15",
    salaryRange: "KES 40,000",
    lastVerifiedAt: "2026-12-01"
  }], now);
  assert.deepEqual(result, []);
});
