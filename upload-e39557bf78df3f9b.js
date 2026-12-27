function pickFile(artifact) {
  const files = artifact.files || [];
  const wanted = artifact.media_type;
  return files.find((f) => f.mime_type?.startsWith(wanted + "/")) || files[0] || null;
}

function toMedia(artifact) {
  if (artifact.kind !== "media") return null;
  const file = pickFile(artifact);
  if (!file) return null;
  return {
    id: artifact.id,
    mediaType: artifact.media_type || file.mime_type.split("/")[0],
    url: file.url,
    mimeType: file.mime_type,
  };
}

export function toView(response) {
  const steps = (response.output || [])
    .filter((item) => item.type === "fal.operation")
    .map((op) => ({
      id: op.id,
      name: op.name,
      status: op.status,
      progress: op.progress || null,
      error: friendlyAgentText(op.error?.message),
    }));

  return {
    responseId: response.id,
    conversationId: response.fal?.conversation_id,
    status: response.status,
    phase: response.fal?.phase,
    text: response.output_text || "",
    steps,
    media: (response.artifacts || []).map(toMedia).filter(Boolean),
    questions: (response.pending_inputs || []).filter((q) => q.status === "pending"),
    error: friendlyAgentText(response.error?.message),
  };
}

function messageText(message) {
  return (message.content || [])
    .map((part) => (part.type === "output_text" ? part.text : part.fallback_text || ""))
    .filter(Boolean)
    .join("\n\n");
}

function userTurn(input) {
  if (typeof input === "string") return { role: "user", text: input, attachments: [] };
  const content = input[0]?.content || [];
  return {
    role: "user",
    text: content.filter((c) => c.type === "input_text").map((c) => c.text).join("\n"),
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
  for (const item of sorted) {
    if (item.type === "input") {
      messages.push(userTurn(item.input));
      agentBubble = null;
    } else if (item.type === "answer") {
      messages.push({ role: "user", text: answerLabel(item.answer, askedQuestions.get(item.input_request_id)), attachments: [] });
      agentBubble = null;
    } else if (item.type === "output") {
      if (!agentBubble) {
        agentBubble = { role: "agent", text: "", media: [] };
        messages.push(agentBubble);
      }
      const out = item.item;
      if (out.type === "message") {
        const text = messageText(out);
        agentBubble.text = agentBubble.text ? agentBubble.text + "\n\n" + text : text;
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
