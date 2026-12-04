import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const failures = [];
const requiredFonts = [
  "cairo-arabic-400-normal.woff2",
  "cairo-arabic-700-normal.woff2",
  "cairo-latin-400-normal.woff2",
  "cairo-latin-700-normal.woff2",
  "Cairo-OFL.txt"
];

for (const font of requiredFonts) {
  const path = join(root, "public", "assets", "fonts", font);
  if (!existsSync(path) || statSync(path).size === 0) failures.push(`missing font asset: ${font}`);
}

const materialSource = readFileSync(join(root, "src", "materials", "proceduralPixels.ts"), "utf8");
const materialIds = [...materialSource.matchAll(/^\s*id: "([a-z]+)",$/gm)].map((match) => match[1]);
const expectedMaterials = ["stone", "volcanic", "grass", "snow", "sand", "metal", "wood", "dirt", "lava"];
if (JSON.stringify(materialIds) !== JSON.stringify(expectedMaterials)) {
  failures.push(`material registry mismatch: ${materialIds.join(", ")}`);
}

const markers = ["TO" + "DO", "FIX" + "ME"];
const externalPattern = /https?:\/\//;
const sourceFiles = [];
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.(ts|css|html|js|mjs)$/.test(entry.name)) sourceFiles.push(path);
  }
}
walk(join(root, "src"));
sourceFiles.push(join(root, "index.html"), join(root, "vite.config.ts"), join(root, "eslint.config.js"));
for (const path of sourceFiles) {
  const text = readFileSync(path, "utf8");
  for (const marker of markers) {
    if (new RegExp(`\\b${marker}\\b`).test(text)) failures.push(`${relative(root, path)} contains ${marker}`);
  }
  if (externalPattern.test(text)) failures.push(`${relative(root, path)} contains an external URL`);
}

let distBytes = 0;
if (existsSync(join(root, "dist"))) {
  const files = [];
  const collect = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) collect(path);
      else files.push(path);
    }
  };
  collect(join(root, "dist"));
  distBytes = files.reduce((total, path) => total + statSync(path).size, 0);
  if (distBytes > 15 * 1024 * 1024) failures.push(`dist exceeds 15 MiB: ${distBytes}`);
}

const result = {
  fonts: requiredFonts.length,
  proceduralMaterials: materialIds.length,
  generatedMapsAtRuntime: materialIds.length * 3,
  mapResolution: 512,
  distBytes,
  checkedSourceFiles: sourceFiles.length,
  failures
};
console.log(JSON.stringify(result, null, 2));
if (failures.length > 0) process.exit(1);
