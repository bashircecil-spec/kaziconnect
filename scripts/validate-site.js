import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const files = await readdir(root);
const htmlFiles = files.filter((file) => file.endsWith(".html"));
const errors = [];
const expectedHtmlFiles = ["admin-dashboard.html", "index.html"];
const requiredViews = [
  "accessibility", "accounts", "advancedSearch", "applications", "calendar",
  "counties", "toolkit", "employer", "launch", "opportunity",
  "organizations", "stories", "submission", "automation"
];
const { pageTemplates } = await import("../page-templates.js");
const { careerCenterTemplate } = await import("../career-center-template.js");
const expectedDirectoryRoutes = [
  "index.html", "#opportunities", "index.html?view=advanced-search",
  "index.html?view=accounts", "index.html?view=applications",
  "index.html?view=career-center",
  "index.html?view=applications#analytics", "index.html?view=applications#alerts",
  "index.html?view=applications#notifications", "index.html?view=applications#progress",
  "index.html?view=calendar", "index.html?view=counties", "index.html?view=toolkit",
  "index.html?view=employer", "index.html?view=launch", "index.html?view=organizations",
  "index.html?view=stories", "index.html?view=submission", "index.html?view=accessibility"
];

if (htmlFiles.length !== expectedHtmlFiles.length
  || expectedHtmlFiles.some((file) => !htmlFiles.includes(file))) {
  errors.push(`Expected only ${expectedHtmlFiles.join(" and ")}; found ${htmlFiles.join(", ") || "no HTML files"}.`);
}
if (!/<main\b/i.test(careerCenterTemplate) || /<script\b/i.test(careerCenterTemplate)) {
  errors.push("Career centre template must include a main landmark and must not include script tags.");
}

for (const view of requiredViews) {
  const template = pageTemplates[view];
  if (!template || !/<main\b/i.test(template)) {
    errors.push(`Missing page template or main landmark for ${view}.`);
  } else if (/<script\b/i.test(template)) {
    errors.push(`Page template ${view} must not include a duplicate script tag.`);
  }
}

const firebaseConfig = JSON.parse(await readFile(path.join(root, "firebase.json"), "utf8"));
const rewrites = new Set(firebaseConfig.hosting[0].rewrites.map((rewrite) => rewrite.source));
const routerSource = await readFile(path.join(root, "page-router.js"), "utf8");
const legacyRoutes = [...routerSource.matchAll(/^\s*"(\/[^"]+\.html)":/gm)]
  .map((match) => match[1]);
legacyRoutes.push("/automation-center.html");
for (const route of legacyRoutes) {
  if (!rewrites.has(route)) errors.push(`Missing Hosting rewrite for legacy route ${route}.`);
}

for (const file of htmlFiles) {
  const content = await readFile(path.join(root, file), "utf8");
  if (!content.includes("<main")) errors.push(`${file}: missing main landmark`);
  if (!content.includes("<title>")) errors.push(`${file}: missing title`);

  if (file === "index.html") {
    const directoryRoutes = new Set(
      [...content.matchAll(/<a class="page-directory-link" href="([^"]+)"/g)]
        .map((match) => match[1])
    );
    for (const route of expectedDirectoryRoutes) {
      if (!directoryRoutes.has(route)) errors.push(`All pages menu is missing ${route}.`);
    }
  }

  const refs = [...content.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:)/.test(ref)) continue;
    const localPath = ref.split(/[?#]/, 1)[0];
    if (!localPath) continue;
    const target = path.join(root, localPath);
    try {
      await readFile(target);
    } catch {
      errors.push(`${file}: missing local asset ${ref}`);
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Validated ${htmlFiles.length} HTML pages and local assets.`);
