const test = require("node:test");
const assert = require("node:assert/strict");

test("curated job source catalog contains 100 unique HTTPS sources", async () => {
  const { jobSourceCatalog } = await import("../../job-source-catalog.js");
  const hosts = jobSourceCatalog.map((source) =>
    new URL(source.url).hostname.toLowerCase().replace(/^www\./, "")
  );

  assert.equal(jobSourceCatalog.length, 100);
  assert.equal(new Set(jobSourceCatalog.map((source) => source.name)).size, 100);
  assert.equal(new Set(hosts).size, 100);
  assert.ok(jobSourceCatalog.every((source) => new URL(source.url).protocol === "https:"));
});
