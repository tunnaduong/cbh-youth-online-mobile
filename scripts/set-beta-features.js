// Sets every prop in BETA_FEATURES inside app/config/betaFeatures.js to 0 or 1.
// Usage: node scripts/set-beta-features.js <0|1>
const fs = require("fs");
const path = require("path");

const raw = process.argv[2];
if (raw !== "0" && raw !== "1") {
  console.error("Usage: node scripts/set-beta-features.js <0|1>");
  process.exit(1);
}
const targetValue = raw;

const file = path.join(__dirname, "..", "app", "config", "betaFeatures.js");
const before = fs.readFileSync(file, "utf8");

const blockRegex = /(export const BETA_FEATURES\s*=\s*\{)([\s\S]*?)(\};)/;
const match = blockRegex.exec(before);
if (!match) {
  console.error("Could not find export const BETA_FEATURES = { ... }; in app/config/betaFeatures.js");
  process.exit(1);
}

let count = 0;
const updatedBody = match[2].replace(
  /^(\s*[a-zA-Z0-9_$]+\s*:\s*)[01](\s*,?)/gm,
  (_, prefix, suffix) => {
    count += 1;
    return `${prefix}${targetValue}${suffix}`;
  }
);

if (count === 0) {
  console.log("BETA_FEATURES has no numeric 0/1 flags to update.");
  process.exit(0);
}

const after = before.replace(blockRegex, `$1${updatedBody}$3`);

// Verify no property inside BETA_FEATURES keeps the opposite value.
const verifyMatch = blockRegex.exec(after);
const opposite = targetValue === "0" ? "1" : "0";
const leftoverRegex = new RegExp(`^\\s*[a-zA-Z0-9_$]+\\s*:\\s*${opposite}\\s*,?`, "m");
if (!verifyMatch || leftoverRegex.test(verifyMatch[2])) {
  console.error(`Failed to set all BETA_FEATURES props to ${targetValue} in app/config/betaFeatures.js`);
  process.exit(1);
}

if (after !== before) {
  fs.writeFileSync(file, after, "utf8");
}
console.log(`Set ${count} BETA_FEATURES prop(s) to ${targetValue} in app/config/betaFeatures.js`);
