import fs from "node:fs";
import dotenv from "dotenv";
import { createFalClient } from "@fal-ai/client";

const hint = (key) => (key ? `...${key.slice(-4)} (${key.length} characters)` : "none");

const fromTerminal = process.env.FAL_KEY;
const envFile = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env")) : null;

console.log("\n1. Where your key comes from");
if (!envFile) {
  console.log("   No .env file in this folder. Make a file called .env and put FAL_KEY=... in it.");
  process.exit(1);
}
console.log("   .env file FAL_KEY:  " + hint(envFile.FAL_KEY));
if (fromTerminal && fromTerminal !== envFile.FAL_KEY) {
  console.log("   Terminal FAL_KEY:   " + hint(fromTerminal));
  console.log("   Note: your terminal has a DIFFERENT FAL_KEY set. This app uses the .env one,");
  console.log("   but other tools may not. Close the terminal and open a new one to clear it.");
}
if (!envFile.FAL_KEY) {
  console.log("   FAL_KEY is empty in .env. Add your key after FAL_KEY= and save.");
  process.exit(1);
}
if (/\s|"|'/.test(envFile.FAL_KEY)) {
  console.log("   Your key has a space or quote mark in it. Remove those and save .env.");
}

console.log("\n2. Asking fal whether this key has Agent access (free, makes nothing)...");
const agent = createFalClient({ credentials: envFile.FAL_KEY }).agent;
try {
  await agent.conversations.list({ limit: 1, timeoutMs: 30000 });
  console.log("   Yes! This key has Agent access. You can run: npm start\n");
} catch (err) {
  const text = JSON.stringify(err, Object.getOwnPropertyNames(err)) + String(err?.cause?.cause?.cause?.body?.error?.message || "");
  if (text.includes("AGENT preset")) {
    console.log("   No: fal says this key doesn't have the AGENT preset.");
    console.log("   Fix: make a 'Full access' key on fal.ai/dashboard/keys, put it in .env,");
    console.log("   then run:  npm run make-agent-key   (see README, 'Getting a fal key').\n");
  } else if (err?.status === 401 || text.includes("401")) {
    console.log("   No: fal doesn't recognise this key. It may be deleted or mistyped. Make a new one.\n");
  } else {
    console.log("   Couldn't check: " + (err?.message || err) + "\n");
  }
  process.exit(1);
}
