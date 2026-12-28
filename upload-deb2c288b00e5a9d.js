import dotenv from "dotenv";
import express from "express";
import { createFalClient } from "@fal-ai/client";
import { toView, itemsToMessages, galleryFrames, friendlyError, GUIDE_MARK } from "./agent-view.js";
import { createDemoAgent } from "./demo-agent.js";

dotenv.config({ override: true, quiet: true });

const PORT = process.env.PORT || 3000;

const hasKey = Boolean(process.env.FAL_KEY);
const demoMode = process.argv.includes("--demo") || !hasKey;

const fal = createFalClient();
const agent = demoMode ? createDemoAgent() : fal.agent;

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

function startStream(res) {
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
}

function writeLine(res, data) {
  res.write(JSON.stringify(data) + "\n");
}

async function pipeSnapshots(snapshots, res) {
  try {
    for await (const snapshot of snapshots) {
      writeLine(res, { type: "update", view: toView(snapshot) });
    }
  } catch (err) {
    console.error("Agent error:", err);
    writeLine(res, { type: "error", message: friendlyError(err) });
  }
  res.end();
}

function abortOnClose(req, res) {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  return controller.signal;
}

const GUIDE =
  GUIDE_MARK +
  " before you generate anything, plan the whole job and tell me in one message the estimated total cost of every generation it needs, then ask once for my approval." +
  " Only make the generations the final result needs." +
  " Hand back exactly one finished result: if the job has several parts (clips, voice lines, music, stills), join them yourself into one final video or image and mark only that file as the final result." +
  " Keep a video at its full length unless I ask you to trim it.]";

function buildInput(rawText, attachments = []) {
  const text = rawText + GUIDE;
  if (attachments.length === 0) return text;
  const content = [{ type: "input_text", text }];
  for (const file of attachments) {
    if (file.mimeType?.startsWith("image/")) {
      content.push({ type: "input_image", image_url: file.url });
    } else {
      content.push({ type: "input_file", file_url: file.url, mime_type: file.mimeType });
    }
  }
  return [{ role: "user", content }];
}

app.get("/api/status", (req, res) => {
  res.json({ demoMode, hasKey });
});

app.post("/api/chat", async (req, res) => {
  const { text, conversationId, attachments } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: "Your message was empty, so there was nothing to make. Type what you'd like to create, then press Develop." });
  }

  const request = { input: buildInput(text.trim(), attachments) };
  if (conversationId) request.conversation = conversationId;

  startStream(res);
  const snapshots = agent.stream(request, {
    timeoutMs: 15 * 60 * 1000,
    signal: abortOnClose(req, res),
  });
  await pipeSnapshots(snapshots, res);
});

app.post("/api/answer", async (req, res) => {
  const { responseId, inputRequestId, answer } = req.body;
  startStream(res);
  try {
    await agent.responses.answer(responseId, { input_request_id: inputRequestId, answer });
  } catch (err) {
    console.error("Answer error:", err);
    writeLine(res, { type: "error", message: friendlyError(err) });
    return res.end();
  }
  const snapshots = agent.responses.stream(responseId, {
    timeoutMs: 15 * 60 * 1000,
    signal: abortOnClose(req, res),
  });
  await pipeSnapshots(snapshots, res);
});

app.post("/api/cancel", async (req, res) => {
  try {
    await agent.responses.cancel(req.body.responseId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: friendlyError(err) });
  }
});

async function mediaTypeOf(url) {
  try {
    const res = await fetch(url, {
      headers: { Range: "bytes=0-1023" },
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    res.body?.cancel();
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "").split(";")[0].trim();
    return type.startsWith("image/") || type.startsWith("video/") ? type : null;
  } catch {
    return null;
  }
}

app.post("/api/check-link", async (req, res) => {
  const url = String(req.body.url || "");
  if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: "That doesn't look like a web link, because it doesn't start with https://. Copy the full address from your browser's address bar and paste it again." });
  if (/(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|vimeo\.com|facebook\.com|x\.com|twitter\.com)/i.test(url)) {
    return res.status(400).json({ error: "Video sites like YouTube don't let other apps download their videos, so the agent can't use that link. Save the clip to your computer and attach it with the paperclip instead." });
  }
  if (demoMode) return res.json({ mimeType: /\.(mp4|mov|webm)(\?|$)/i.test(url) ? "video/mp4" : "image/jpeg" });
  const mimeType = await mediaTypeOf(url);
  if (!mimeType) {
    return res.status(400).json({ error: "That link opens a web page (or a site that blocks downloads), not a picture or video file, so the agent couldn't use it. Right-click the picture and choose Copy image address, then paste that." });
  }
  res.json({ mimeType });
});

app.post(
  "/api/upload",
  express.raw({ type: () => true, limit: "50mb" }),
  async (req, res) => {
    try {
      const mimeType = req.headers["content-type"] || "application/octet-stream";
      const blob = new Blob([req.body], { type: mimeType });
      if (demoMode) return res.json({ url: await agent.uploadForDemo(blob), mimeType });

      let url;
      try {
        url = await fal.storage.upload(blob, { lifecycle: { initialAcl: { default: "allow" } } });
      } catch (aclErr) {
        console.error("Upload with public link failed, trying plain upload:", aclErr.message);
        url = await fal.storage.upload(blob);
      }
      if (!(await mediaTypeOf(url))) {
        console.error("Uploaded file can't be opened:", url);
        return res.status(502).json({ error: "fal saved your file but won't let anyone open the link to it, so the agent couldn't use it. Try attaching it again, and if that fails, check the terminal for details." });
      }
      res.json({ url, mimeType });
    } catch (err) {
      console.error("Upload error:", err);
      res.status(500).json({ error: friendlyError(err) });
    }
  },
);

app.get("/api/conversations", async (req, res) => {
  try {
    const page = await agent.conversations.list({ limit: 30 });
    res.json(page.data.map((c) => ({ id: c.id, title: c.title || "Untitled chat" })));
  } catch (err) {
    console.error("History error:", err);
    res.status(500).json({ error: friendlyError(err) });
  }
});

app.get("/api/gallery", async (req, res) => {
  try {
    const page = await agent.conversations.list({ limit: 12 });
    const chats = await Promise.all(
      page.data.map(async (chat) => {
        try {
          const items = await agent.conversations.items.list(chat.id, { limit: 100 });
          return { chat, messages: itemsToMessages(items.data) };
        } catch {
          return { chat, messages: [] };
        }
      }),
    );
    res.json({ frames: galleryFrames(chats) });
  } catch (err) {
    console.error("Gallery error:", err);
    res.status(500).json({ error: friendlyError(err) });
  }
});

app.get("/api/conversations/:id", async (req, res) => {
  try {
    const page = await agent.conversations.items.list(req.params.id, { limit: 100 });
    res.json({ messages: itemsToMessages(page.data) });
  } catch (err) {
    console.error("Load chat error:", err);
    res.status(500).json({ error: friendlyError(err) });
  }
});

if (demoMode) app.get("/demo-files/:id", (req, res) => agent.serveDemoFile(req, res));

app.listen(PORT, () => {
  console.log(`\nDarkroom is running: open http://localhost:${PORT} in your browser`);
  if (demoMode) {
    console.log(
      hasKey
        ? "DEMO MODE: using a pretend agent (no fal credit used). Run 'npm start' for the real one."
        : "DEMO MODE: no FAL_KEY found in .env, so the app is using a pretend agent.",
    );
  }
});
