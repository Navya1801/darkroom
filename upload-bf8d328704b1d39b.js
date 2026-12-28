const SKIP_ROLES = ["preview", "thumbnail", "thumb", "poster", "proxy", "cover"];
const MEDIA_EXT = /\.(mp4|webm|mov|m4v|png|jpe?g|webp|gif|svg|mp3|wav|m4a|ogg|aac|flac)(\?|#|$)/i;
const RANK = { video: 3, image: 2, audio: 1 };

function kindOf(mime = "", url = "") {
  const type = mime.split("/")[0];
  if (RANK[type]) return type;
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url)) return "video";
  if (/\.(mp3|wav|m4a|ogg|aac|flac)(\?|#|$)/i.test(url)) return "audio";
  if (/\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(url)) return "image";
  return null;
}

function pickFile(artifact) {
  const files = (artifact.files || []).filter((f) => f.url && kindOf(f.mime_type, f.url));
  const wanted = artifact.media_type;
  const main = files.filter((f) => !SKIP_ROLES.includes(String(f.role || "").toLowerCase()));
  const pool = main.length ? main : files;
  return pool.find((f) => kindOf(f.mime_type, f.url) === wanted) || pool[0] || null;
}

function toMedia(artifact) {
  if (!artifact || artifact.kind === "data") return null;
  const file = pickFile(artifact);
  if (!file) return null;
  return {
    id: artifact.id,
    mediaType: kindOf(file.mime_type, file.url) || artifact.media_type,
    url: file.url,
    mimeType: file.mime_type,
  };
}

function mediaInBlock(block, artifactsById) {
  const found = [];
  const seen = new Set();
  const add = (media) => {
    if (media && media.url && !seen.has(media.url)) {
      seen.add(media.url);
      found.push(media);
    }
  };
  const walk = (value, depth = 0) => {
    if (!value || depth > 6) return;
    if (typeof value === "string") {
      if (/^https?:\/\//i.test(value) && MEDIA_EXT.test(value)) add({ id: value, mediaType: kindOf("", value), url: value });
      return;
    }
    if (Array.isArray(value)) return value.forEach((v) => walk(v, depth + 1));
    if (typeof value !== "object") return;
    const ref = value.artifact_id || value.artifactId;
    if (ref && artifactsById.has(ref)) add(toMedia(artifactsById.get(ref)));
    if (value.type === "fal.artifact") add(toMedia(value));
    const url = value.url || value.file_url || value.src;
    const mime = value.mime_type || value.content_type || value.mimeType || "";
    if (typeof url === "string" && /^https?:\/\/|^\//.test(url) && kindOf(mime, url)) {
      add({ id: value.id || url, mediaType: kindOf(mime, url), url, mimeType: mime || undefined });
    }
    for (const v of Object.values(value)) walk(v, depth + 1);
  };
  walk(block.data);
  return found;
}

function blockMedia(output, artifactsById) {
  return output
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content || [])
    .filter((part) => part.type === "fal.block" && part.kind !== "plan")
    .flatMap((part) => mediaInBlock(part, artifactsById));
}

// One finished result per request: what fal marks as final, else what the agent
// handed over in its message, else the richest last piece. The rest are "pieces".
export function splitResults(all, finalIds = [], fromBlocks = []) {
  let finals = [];
  if (finalIds.length) finals = all.filter((m) => finalIds.includes(m.id));
  if (!finals.length && fromBlocks.length) finals = [fromBlocks[fromBlocks.length - 1]];
  if (!finals.length && all.length) {
    const best = Math.max(...all.map((m) => RANK[m.mediaType] || 0));
    finals = [[...all].reverse().find((m) => (RANK[m.mediaType] || 0) === best)];
  }
  const finalUrls = new Set(finals.map((m) => m.url));
  const pieces = all.filter((m) => !finalUrls.has(m.url));
  return { media: finals, pieces };
}

function money(cost) {
  if (!cost) return null;
  const value = cost.settled ?? cost.reserved ?? cost.estimated;
  return typeof value === "number" ? { usd: value, settled: cost.settled != null } : null;
}

export function toView(response) {
  const output = response.output || [];
  const steps = output
    .filter((item) => item.type === "fal.operation")
    .map((op) => ({
      id: op.id,
      name: op.name,
      status: op.status,
      progress: op.progress || null,
      error: friendlyAgentText(op.error?.message),
    }));

  const artifacts = output.filter((item) => item.type === "fal.artifact");
  const byId = new Map(artifacts.map((a) => [a.id, a]));
  const fromBlocks = blockMedia(output, byId);
  const all = [...artifacts.map(toMedia).filter(Boolean)];
  for (const m of fromBlocks) if (!all.some((x) => x.url === m.url)) all.push(m);

  const finished = response.status === "completed" || response.status === "incomplete";
  const split = finished
    ? splitResults(all, response.fal?.final_artifact_ids || [], fromBlocks)
    : { media: [], pieces: all };

  return {
    responseId: response.id,
    conversationId: response.fal?.conversation_id,
    status: response.status,
    phase: response.fal?.phase,
    text: response.output_text || "",
    steps,
    media: split.media,
    pieces: split.pieces,
    cost: money(response.usage?.cost),
    questions: (response.pending_inputs || []).filter((q) => q.status === "pending"),
    error: friendlyAgentText(response.error?.message),
  };
}

function messageText(message, artifactsById) {
  return (message.content || [])
    .map((part) => {
      if (part.type === "output_text") return part.text;
      if (part.type === "fal.block" && mediaInBlock(part, artifactsById).length) return "";
      return part.fallback_text || "";
    })
    .filter(Boolean)
    .join("\n\n");
}

export const GUIDE_MARK = "\n\n[Darkroom:";

function stripGuide(text) {
  const at = text.indexOf(GUIDE_MARK);
  return at === -1 ? text : text.slice(0, at);
}

function userTurn(input) {
  if (typeof input === "string") return { role: "user", text: stripGuide(input), attachments: [] };
  const content = input[0]?.content || [];
  return {
    role: "user",
    text: stripGuide(content.filter((c) => c.type === "input_text").map((c) => c.text).join("\n")),
    attachments: content
      .filter((c) => c.type === "input_image" || c.type === "input_file")
      .map((c) => ({ url: c.image_url || c.file_url, mimeType: c.mime_type || "image/*" })),
  };
}

const STYLES = [
  ["watercolor", "Watercolor"], ["watercolour", "Watercolor"], ["oil paint", "Oil painting"],
  ["pixel", "Pixel art"], ["anime", "Anime"], ["cartoon", "Cartoon"], ["comic", "Comic"],
  ["pencil", "Pencil sketch"], ["sketch", "Sketch"], ["charcoal", "Charcoal"], ["ink", "Ink"],
  ["3d", "3D render"], ["claymation", "Claymation"], ["clay", "Clay"], ["low poly", "Low poly"],
  ["photoreal", "Photo"], ["realistic", "Photo"], ["photo", "Photo"], ["cinematic", "Cinematic"],
  ["film noir", "Film noir"], ["noir", "Film noir"], ["vintage", "Vintage"], ["retro", "Retro"],
  ["minimal", "Minimal"], ["neon", "Neon"], ["pastel", "Pastel"], ["vector", "Vector"],
];
export function detectStyle(text = "") {
  const t = text.toLowerCase();
  return STYLES.find(([word]) => t.includes(word))?.[1] || null;
}

export function galleryFrames(chats) {
  const frames = [];
  for (const { chat, messages } of chats) {
    let prompt = "";
    let context = "";
    for (const message of messages) {
      if (message.role === "user") {
        prompt = message.text;
        context += " " + message.text;
        continue;
      }
      for (const media of message.media || []) {
        frames.push({
          number: frames.length + 1,
          url: media.url,
          mediaType: media.mediaType,
          chatId: chat.id,
          chatTitle: chat.title || "Untitled chat",
          prompt,
          style: detectStyle(prompt) || detectStyle(context),
        });
        if (frames.length >= 60) return frames;
      }
    }
  }
  return frames;
}

function answerLabel(answer, request) {
  if (answer?.kind === "approval") return answer.decision === "approve" ? "Yes, go ahead" : "No";
  const first = answer?.answers?.[0];
  if (first?.text) return first.text;
  const options = request?.questions?.find((q) => q.id === first?.question_id)?.options || [];
  const labels = (first?.selected_option_ids || []).map((id) => options.find((o) => o.id === id)?.label || id);
  return labels.join(", ") || "(answered the agent's question)";
}

export function itemsToMessages(items) {
  const messages = [];
  let agentBubble = null;
  const askedQuestions = new Map();

  const sorted = [...items].sort((a, b) => a.sequence_number - b.sequence_number);
  const artifactsById = new Map(
    sorted.filter((i) => i.type === "output" && i.item?.type === "fal.artifact").map((i) => [i.item.id, i.item]),
  );
  for (const item of sorted) {
    if (item.type === "input") {
      messages.push(userTurn(item.input));
      agentBubble = null;
    } else if (item.type === "answer") {
      messages.push({ role: "user", text: answerLabel(item.answer, askedQuestions.get(item.input_request_id)), attachments: [] });
      agentBubble = null;
    } else if (item.type === "output") {
      if (!agentBubble) {
        agentBubble = { role: "agent", text: "", media: [], fromBlocks: [] };
        messages.push(agentBubble);
      }
      const out = item.item;
      if (out.type === "message") {
        const text = messageText(out, artifactsById);
        if (text) agentBubble.text = agentBubble.text ? agentBubble.text + "\n\n" + text : text;
        for (const m of blockMedia([out], artifactsById)) {
          agentBubble.fromBlocks.push(m);
          if (!agentBubble.media.some((x) => x.url === m.url)) agentBubble.media.push(m);
        }
      } else if (out.type === "fal.artifact") {
        const media = toMedia(out);
        if (media) agentBubble.media.push(media);
      } else if (out.type === "fal.input_request") {
        askedQuestions.set(out.id, out);
        const asked = out.kind === "clarification" ? out.questions?.[0]?.text : out.prompt;
        if (asked) agentBubble.text = agentBubble.text ? agentBubble.text + "\n\n" + asked : asked;
      }
    }
  }
  for (const message of messages) {
    if (message.role !== "agent") continue;
    const { media, pieces } = splitResults(message.media, [], message.fromBlocks);
    message.media = media;
    message.pieces = pieces;
    delete message.fromBlocks;
  }
  return messages;
}

export function friendlyAgentText(message) {
  if (!message) return null;
  const m = message.toLowerCase();
  if (m.includes("download failed") || m.includes("did not return an image") || m.includes("403") || m.includes("forbidden")) {
    return "The agent couldn't open your attachment, because the link to it didn't lead straight to a picture or video it was allowed to download. If you pasted a link, use one that ends in the picture or video file (right-click the picture and choose Copy image address). If you uploaded a file, attach it again.";
  }
  if (m.includes("balance") || m.includes("credit") || m.includes("insufficient")) {
    return "Your fal account ran out of credit, so this step stopped. Add credit on fal.ai, then try again.";
  }
  if (m.includes("safety") || m.includes("content policy") || m.includes("nsfw")) {
    return "The model turned this one down because of its safety rules. Describe it another way and try again.";
  }
  console.error("Agent error:", message);
  return "That step stopped with an error fal didn't explain. Try again, or describe it another way.";
}

export function friendlyError(err) {
  const messages = [];
  let status;
  for (let e = err; e; e = e.cause) {
    if (e.message) messages.push(e.message);
    if (e.body?.error?.message) messages.push(e.body.error.message);
    status ??= e.status;
    if (messages.length > 10) break;
  }
  const all = messages.join(" ").toLowerCase();

  if (all.includes("agent preset")) {
    return "Your fal key doesn't have Agent access, so fal refused it. Make a key with the Agent preset, put it in .env, and restart the app.";
  }
  if (status === 401 || all.includes("unauthorized") || all.includes("credentials")) {
    return "fal didn't accept the API key, so nothing could run. Check that FAL_KEY in .env holds the whole key with no spaces, then restart the app.";
  }
  if (status === 402 || all.includes("balance") || all.includes("credit") || all.includes("insufficient")) {
    return "Your fal account is out of credit, so fal stopped the request. Add credit on fal.ai, then try again.";
  }
  if (status === 429) {
    return "fal got too many requests at once, so it asked us to slow down. Wait a few seconds and try again.";
  }
  if (all.includes("fetch failed") || all.includes("network") || all.includes("enotfound")) {
    return "Couldn't reach fal, so the request didn't go through. Check your internet connection and try again.";
  }
  if (all.includes("timeout") || all.includes("aborted")) {
    return "This is taking longer than usual, so the app stopped waiting. It may still finish: open this chat from the sidebar in a minute to check.";
  }
  console.error("Unrecognised error:", messages.join(" | "));
  return "Something unexpected went wrong, so this didn't finish. Try again, and if it keeps happening, the terminal shows the details.";
}
