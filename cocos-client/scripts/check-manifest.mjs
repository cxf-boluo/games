import fs from "node:fs";
const p = new URL("../../assets/characters/manifest.json", import.meta.url);
if (!fs.existsSync(p)) { console.log("manifest not yet generated"); process.exit(0); }
const m = JSON.parse(fs.readFileSync(p, "utf8"));
console.log("manifest ok:", Object.keys(m).length, "top-level keys");
