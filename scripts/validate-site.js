import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const files = await readdir(root);
const htmlFiles = files.filter((file) => file.endsWith(".html"));
const errors = [];

for (const file of htmlFiles) {
  const content = await readFile(path.join(root, file), "utf8");
  if (!content.includes("<main")) errors.push(`${file}: missing main landmark`);
  if (!content.includes("<title>")) errors.push(`${file}: missing title`);

  const refs = [...content.matchAll(/(?:href|src)="([^"#]+)"/g)].map((match) => match[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:)/.test(ref)) continue;
    const target = path.join(root, ref);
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
