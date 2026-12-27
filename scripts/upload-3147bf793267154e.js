import fs from "node:fs";
import dotenv from "dotenv";

if (!fs.existsSync(".env")) {
  console.log("No .env file found. Make one with FAL_KEY=<your Full access key> first.");
  process.exit(1);
}
const envText = fs.readFileSync(".env", "utf8");
const adminKey = dotenv.parse(envText).FAL_KEY;
if (!adminKey) {
  console.log("FAL_KEY is empty in .env. Put your Full access key there first.");
  process.exit(1);
}

console.log("Asking fal for a new key with the AGENT preset...");
let res;
try {
  res = await fetch("https://api.fal.ai/v1/keys", {
    method: "POST",
    headers: { Authorization: `Key ${adminKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ alias: "gostudio-agent", preset: "AGENT" }),
  });
} catch (err) {
  console.log("Couldn't reach fal (" + err.message + "). Check your internet connection and try again.");
  process.exit(1);
}
const data = await res.json().catch(() => ({}));

if (!res.ok) {
  const reason = data?.error?.message || res.statusText;
  console.log(`fal said no (${res.status}): ${reason}`);
  if (res.status === 401 || res.status === 403) {
    console.log("This key isn't allowed to create keys. Make sure the key in .env is a 'Full access' key.");
  }
  process.exit(1);
}

const newKey = data.key || (data.key_id && data.key_secret ? `${data.key_id}:${data.key_secret}` : null);
if (!newKey) {
  console.log("fal made a key but didn't send it back in a way this script understands. Nothing was changed.");
  process.exit(1);
}

const updated = /^FAL_KEY=.*$/m.test(envText)
  ? envText.replace(/^FAL_KEY=.*$/m, `FAL_KEY=${newKey}`)
  : `${envText.trimEnd()}\nFAL_KEY=${newKey}\n`;
fs.writeFileSync(".env", updated);

console.log("Done! A new key with the AGENT preset is saved in .env (named 'gostudio-agent' on fal).");
console.log("Next: delete the Full access key on fal.ai/dashboard/keys, then run:  npm run check-key");
