import { readFileSync, writeFileSync } from "fs";
const src = readFileSync("js/data-real.js", "utf8");
const lines = src.split("\n");
let lastId = null;
const mapping = {};
for (const line of lines) {
  const idm = line.match(/"id":\s*"([^"]+)"/);
  if (idm) lastId = idm[1];
  const cm = line.match(/"cover":\s*"(https:\/\/covers\.openlibrary\.org\/[^"]+)"/);
  if (cm && lastId) {
    mapping[lastId] = cm[1];
  }
}
console.log(Object.keys(mapping).length, "remote covers");
// download
import { execSync } from "child_process";
for (const [id, url] of Object.entries(mapping)) {
  const out = "assets/covers/" + id + ".jpg";
  execSync('curl -sL -o "' + out + '" "' + url + '"', { stdio: "inherit" });
  console.log("downloaded", id);
}
// update data-real.js
let updated = src;
for (const [id, url] of Object.entries(mapping)) {
  updated = updated.split(url).join("assets/covers/" + id + ".jpg");
}
writeFileSync("js/data-real.js", updated);
console.log("updated data-real.js");