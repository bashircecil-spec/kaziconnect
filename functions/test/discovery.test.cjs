const test = require("node:test");
const assert = require("node:assert/strict");
const {
  assessAutoPublish,
  isPublicHttpsUrl,
  normalizedCategory,
  parseFeedItems
} = require("../discovery.cjs");

test("parses RSS listing metadata without retaining full descriptions", () => {
  const items = parseFeedItems(`<?xml version="1.0"?>
    <rss><channel><item>
      <title>Graduate job</title>
      <link>https://jobs.example.org/listing/1</link>
      <company>Example Employer</company>
      <location>Nairobi</location>
      <category>Jobs</category>
      <pubDate>Mon, 01 Dec 2026 08:00:00 GMT</pubDate>
      <deadline>2026-12-20</deadline>
      <description>Long description not persisted by the parser</description>
    </item></channel></rss>`);

  assert.equal(items.length, 1);
  assert.equal(items[0].organization, "Example Employer");
  assert.equal(items[0].location, "Nairobi");
  assert.equal(items[0].url, "https://jobs.example.org/listing/1");
  assert.equal(Object.hasOwn(items[0], "description"), false);
});

test("parses Atom alternate links and namespaced fields", () => {
  const items = parseFeedItems(`<feed xmlns="http://www.w3.org/2005/Atom" xmlns:job="urn:job">
    <entry><title>Research internship</title>
      <link rel="alternate" href="https://jobs.example.org/listing/2"/>
      <job:company>Research Org</job:company>
      <job:location>Kisumu</job:location>
      <published>2026-12-01T08:00:00Z</published>
      <job:deadline>2026-12-30</job:deadline>
    </entry></feed>`);

  assert.equal(items[0].url, "https://jobs.example.org/listing/2");
  assert.equal(items[0].organization, "Research Org");
  assert.equal(items[0].location, "Kisumu");
});

test("rejects malformed or oversized feeds", () => {
  assert.throws(() => parseFeedItems("<rss><channel>"), /invalid XML/i);
  assert.throws(() => parseFeedItems("x".repeat(2_000_001)), /2 MB/i);
});

test("automatic publishing requires a fresh, complete, explicitly opted-in listing", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const candidate = {
    title: "Graduate vacancy",
    organization: "Example Employer",
    location: "Nairobi",
    category: "Jobs",
    url: "https://jobs.example.org/listing/3",
    publishedAt: "2026-12-01T08:00:00Z",
    deadline: "2026-12-20"
  };
  assert.equal(assessAutoPublish(candidate, { autoPublishApproved: true }, now).eligible, true);
  assert.equal(assessAutoPublish(candidate, { autoPublishApproved: false }, now).eligible, false);
  assert.equal(assessAutoPublish({ ...candidate, organization: "" }, { autoPublishApproved: true }, now).eligible, false);
  assert.equal(assessAutoPublish({ ...candidate, deadline: "2026-11-30" }, { autoPublishApproved: true }, now).eligible, false);
  assert.equal(assessAutoPublish({ ...candidate, publishedAt: "2026-12-03T08:00:00Z" }, { autoPublishApproved: true }, now).eligible, false);
});

test("accepts only public HTTPS links and maps known opportunity types", () => {
  assert.equal(isPublicHttpsUrl("https://jobs.example.org"), true);
  assert.equal(isPublicHttpsUrl("http://jobs.example.org"), false);
  assert.equal(isPublicHttpsUrl("https://127.0.0.1"), false);
  assert.equal(isPublicHttpsUrl("https://service.localhost"), false);
  assert.equal(isPublicHttpsUrl(`https://jobs.example.org/${"x".repeat(2048)}`), false);
  assert.equal(normalizedCategory("industrial attachment"), "Internships");
  assert.equal(normalizedCategory("unrelated news"), "");
});
