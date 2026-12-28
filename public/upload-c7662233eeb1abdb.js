const $ = (id) => document.getElementById(id);
const messagesEl = $("messages");
const welcomeEl = $("welcome");
const promptEl = $("prompt");
const sendBtn = $("send");
const stopBtn = $("stop");
const chatListEl = $("chat-list");
const attachmentsEl = $("attachments");
const bannerEl = $("banner");

let conversationId = null;
let currentResponseId = null;
let busy = false;
let attachments = [];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setBusy(value) {
  busy = value;
  sendBtn.hidden = value;
  stopBtn.hidden = !value;
}

function showWelcome(show) {
  welcomeEl.hidden = !show;
  messagesEl.hidden = show;
}

function showComposer(show) {
  $("composer").hidden = !show;
}

function addUserBubble(text, files = []) {
  showWelcome(false);
  const bubble = el("div", "bubble user", text);
  for (const file of files) {
    if (file.mimeType?.startsWith("image")) {
      const img = el("img", "user-attachment");
      img.src = file.url;
      img.alt = "Your attachment";
      img.addEventListener("error", () => img.replaceWith(el("div", "attachment-label", "Attached picture (preview unavailable)")));
      bubble.appendChild(img);
    } else {
      bubble.appendChild(el("div", "", "Attached: " + (file.name || "a file")));
    }
  }
  messagesEl.appendChild(bubble);
  scrollToBottom();
}

function mediaCard(media, small = false) {
  const card = el("div", small ? "media-card small" : "media-card");
  let node;
  if (media.mediaType === "video") {
    node = el("video");
    node.controls = true;
    node.playsInline = true;
  } else if (media.mediaType === "audio") {
    node = el("audio");
    node.controls = true;
  } else {
    node = el("img");
    node.alt = "Generated image";
    node.loading = "lazy";
  }
  node.src = media.url;
  card.appendChild(node);

  const bar = el("div", "media-bar");
  bar.appendChild(el("span", "", media.mediaType === "video" ? "Video" : media.mediaType === "audio" ? "Audio" : "Image"));
  const actions = el("div", "media-actions");
  if (!small && (media.mediaType === "image" || media.mediaType === "video")) {
    const again = el("button", "develop-again", "Develop again");
    again.type = "button";
    again.onclick = () => developAgain(media);
    actions.appendChild(again);
  }
  bar.appendChild(actions);
  card.appendChild(bar);
  return card;
}

function pieceThumb(media) {
  const thumb = el("span", "piece-thumb piece-" + media.mediaType);
  if (media.mediaType === "image") {
    const img = el("img");
    img.src = media.url;
    img.alt = "";
    img.loading = "lazy";
    thumb.appendChild(img);
  } else if (media.mediaType === "video") {
    const video = el("video");
    video.src = media.url;
    video.muted = true;
    video.preload = "metadata";
    thumb.appendChild(video);
  } else {
    thumb.textContent = "♪";
  }
  return thumb;
}

function piecesRow(pieces) {
  const wrap = el("div", "pieces");
  const toggle = el("button", "pieces-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  toggle.title = "Show the " + pieces.length + " pieces the agent made along the way";
  toggle.appendChild(el("span", "pieces-arrow", "›"));
  toggle.appendChild(el("span", "pieces-count", "+" + pieces.length));
  const stack = el("span", "pieces-stack");
  pieces.slice(-3).forEach((m) => stack.appendChild(pieceThumb(m)));
  toggle.appendChild(stack);
  const grid = el("div", "media-grid pieces-grid");
  grid.hidden = true;
  toggle.onclick = () => {
    const open = grid.hidden;
    if (open && !grid.childElementCount) pieces.forEach((m) => grid.appendChild(mediaCard(m, true)));
    grid.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  };
  wrap.append(toggle, grid);
  return wrap;
}

function formatCost(cost) {
  if (!cost || typeof cost.usd !== "number") return "";
  const usd = cost.usd < 0.01 && cost.usd > 0 ? "under $0.01" : "$" + cost.usd.toFixed(2);
  return (cost.settled ? "This request has cost " : "This request is estimated at ") + usd + " so far.";
}

function developAgain(media) {
  if (busy) return;
  const kind = media.mediaType === "video" ? "video" : "picture";
  sendMessage(`Develop again: make a new variation of this ${kind}, keeping the same idea and style.`, [
    { url: media.url, mimeType: media.mimeType || (kind === "video" ? "video/mp4" : "image/png"), name: "this " + kind },
  ]);
}

const PHOTO_LOADER = `
<svg class="loader" viewBox="0 0 120 90" aria-hidden="true">
  <rect class="loader-card" x="30" y="20" width="60" height="48" rx="6"/>
  <circle class="loader-sun" cx="47" cy="36" r="5.5"/>
  <path class="loader-hills" d="M33.5 64.5 L51 48 L59 55 L71 42 L86.5 59 L86.5 64.5 Z"/>
</svg>`;

function filmLoader() {
  let holes = "", frames = "";
  for (let x = 4; x < 200; x += 28) {
    holes += `<rect x="${x}" y="29" width="8" height="6" rx="1.5"/><rect x="${x}" y="55" width="8" height="6" rx="1.5"/>`;
    frames += `<rect x="${x - 2}" y="38" width="22" height="14" rx="2"/>`;
  }
  return `
<svg class="loader" viewBox="0 0 160 90" aria-hidden="true">
  <g class="loader-film">
    <rect class="loader-strip" x="0" y="25" width="200" height="40"/>
    <g class="loader-holes">${holes}</g>
    <g class="loader-frames">${frames}</g>
  </g>
</svg>`;
}

function developingCard(step) {
  const card = el("div", "developing");
  const isVideo = /video|animat|clip/i.test(step.name);
  const frame = el("div", "developing-frame" + (isVideo ? " video" : ""));
  frame.innerHTML = isVideo ? filmLoader() : PHOTO_LOADER;
  const now = performance.now();
  frame.style.setProperty("--photo-at", -(now % 2800) + "ms");
  frame.style.setProperty("--film-at", -(now % 900) + "ms");
  frame.style.setProperty("--float-at", -(now % 2400) + "ms");
  card.appendChild(frame);

  const label = el("div", "developing-label");
  label.appendChild(el("span", "", isVideo ? "Developing your video…" : "Developing your picture…"));
  const done = step.progress?.total ? `${step.progress.completed} of ${step.progress.total}` : "";
  label.appendChild(el("span", "developing-detail", step.progress?.message || done || step.name));
  card.appendChild(label);

  if (step.progress?.total) {
    const bar = el("div", "step-bar");
    const fill = el("div");
    fill.style.transform = `scaleX(${step.progress.completed / step.progress.total})`;
    bar.appendChild(fill);
    card.appendChild(bar);
  }
  return card;
}

function questionCard(request, responseId, cost) {
  const box = el("div", "question");

  if (request.kind === "approval") {
    box.appendChild(el("p", "", request.prompt || "The agent wants your OK to continue."));
    const spent = formatCost(cost);
    if (spent) box.appendChild(el("p", "prompt-line", spent));
    const row = el("div", "options");
    for (const decision of ["approve", "reject"]) {
      const btn = el("button", "option", decision === "approve" ? "Yes, go ahead" : "No");
      btn.type = "button";
      btn.onclick = () =>
        sendAnswer(responseId, request.id, { kind: "approval", decision }, btn.textContent);
      row.appendChild(btn);
    }
    box.appendChild(row);
    return box;
  }

  if (request.prompt) box.appendChild(el("p", "prompt-line", request.prompt));
  const question = request.questions[0];
  if (!question) return box;
  box.appendChild(el("p", "", question.text));

  const answerWith = (optionIds, text, label) => {
    const answer = {
      kind: "answers",
      answers: [{ question_id: question.id, selected_option_ids: optionIds, ...(text ? { text } : {}) }],
    };
    sendAnswer(responseId, request.id, answer, label);
  };

  const row = el("div", "options");
  for (const option of question.options) {
    const btn = el("button", "option", option.label);
    btn.type = "button";
    btn.title = option.description || "";
    btn.onclick = () => answerWith([option.id], null, option.label);
    row.appendChild(btn);
  }
  box.appendChild(row);

  if (question.allow_text) {
    const form = el("form", "question-text");
    const input = el("input");
    input.placeholder = "Or type your own answer…";
    input.setAttribute("aria-label", "Your own answer");
    input.autocomplete = "off";
    const btn = el("button", "option", "Send");
    form.append(input, btn);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (input.value.trim()) answerWith([], input.value.trim(), input.value.trim());
    };
    box.appendChild(form);
  }
  return box;
}

function renderAgentBubble(bubble, view) {
  bubble.replaceChildren();

  const working = view.status === "queued" || view.status === "in_progress";
  const waitingForYou = view.phase === "waiting_for_input";

  if (view.text) {
    bubble.appendChild(el("div", "", view.text));
  } else if (working && !waitingForYou) {
    bubble.appendChild(el("div", "thinking", "Developing…"));
  }

  for (const step of view.steps || []) {
    if (step.status === "failed") {
      bubble.appendChild(el("div", "step-failed", step.error || "That step stopped without saying why. Try again, or describe it another way."));
    } else if (working && !waitingForYou && step.status === "in_progress") {
      bubble.appendChild(developingCard(step));
    }
  }

  if (view.media?.length) {
    const grid = el("div", view.media.length === 1 ? "media-grid single" : "media-grid");
    view.media.forEach((m) => grid.appendChild(mediaCard(m)));
    bubble.appendChild(grid);
  }
  if (view.pieces?.length) bubble.appendChild(piecesRow(view.pieces));

  for (const request of view.questions || []) {
    bubble.appendChild(questionCard(request, view.responseId, view.cost));
  }
  if (view.status === "completed" && view.cost?.settled) {
    bubble.appendChild(el("div", "cost-line", formatCost(view.cost).replace(" so far", "")));
  }

  if (view.status === "failed") {
    bubble.appendChild(el("div", "note-error", view.error || "The agent stopped before finishing, without saying why. Try again, or describe it another way."));
  }
  if (view.status === "cancelled") {
    bubble.appendChild(el("div", "thinking", "Stopped."));
  }
  scrollToBottom();
}

async function streamFrom(url, body, bubble) {
  setBusy(true);
  let ok = true;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "The server couldn't handle that (error " + res.status + "). Check the terminal for details, then try again.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const message = JSON.parse(line);
        if (message.type === "error") throw new Error(message.message);
        const view = message.view;
        currentResponseId = view.responseId;
        if (!conversationId && view.conversationId) {
          conversationId = view.conversationId;
          loadChatList();
        }
        renderAgentBubble(bubble, view);
      }
    }
  } catch (err) {
    ok = false;
    bubble.querySelector(".thinking")?.remove();
    const text = err instanceof TypeError
      ? "Couldn't reach Darkroom's server, so nothing was sent. It may have stopped: check the terminal, run npm start again, then try again."
      : err.message;
    bubble.appendChild(el("div", "note-error", text));
  } finally {
    setBusy(false);
    currentResponseId = null;
    scrollToBottom();
    promptEl.focus();
  }
  return ok;
}

const VIDEO_SITE = /https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|vimeo\.com|facebook\.com)\S*/i;

let artStyle = "";
const styleRow = $("style-row");
const customStyle = $("style-custom");
const chips = document.querySelectorAll(".style-chip");
function pressChip(picked) {
  chips.forEach((c) => c.setAttribute("aria-pressed", String(c === picked)));
}
for (const chip of chips) {
  chip.addEventListener("click", () => {
    artStyle = chip.dataset.style;
    customStyle.value = "";
    customStyle.classList.remove("in-use");
    pressChip(chip);
  });
}
customStyle.addEventListener("input", () => {
  artStyle = customStyle.value.trim();
  customStyle.classList.toggle("in-use", Boolean(artStyle));
  pressChip(artStyle ? null : chips[0]);
});
customStyle.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    promptEl.focus();
  }
});
$("style-left").addEventListener("click", () => styleRow.scrollBy({ left: -200, behavior: "smooth" }));
$("style-right").addEventListener("click", () => styleRow.scrollBy({ left: 200, behavior: "smooth" }));

function withStyle(text) {
  if (!artStyle || text.toLowerCase().includes(artStyle.toLowerCase())) return text;
  return `${text} (art style: ${artStyle})`;
}

async function sendMessage(text, files = attachments) {
  if (busy || !text.trim()) return;
  if (files === attachments) text = withStyle(text.trim());
  if (VIDEO_SITE.test(text)) {
    return showNote("Video sites like YouTube don't let other apps download their videos, so the agent can't watch that link. Save the clip to your computer, attach it with the paperclip, and take the link out of your message.");
  }
  addUserBubble(text, files);
  promptEl.value = "";
  attachments = [];
  drawAttachments();

  const bubble = el("div", "bubble agent");
  bubble.appendChild(el("div", "thinking", "Developing…"));
  messagesEl.appendChild(bubble);

  const ok = await streamFrom("/api/chat", { text, conversationId, attachments: files }, bubble);

  if (!ok && !promptEl.value) {
    promptEl.value = text.replace(/ \(art style: [^)]+\)$/, "");
    attachments = files;
    drawAttachments();
  }
}

async function sendAnswer(responseId, inputRequestId, answer, label) {
  if (busy) return;
  document.querySelectorAll(".question button, .question input").forEach((b) => (b.disabled = true));
  addUserBubble(label);
  const bubble = el("div", "bubble agent");
  bubble.appendChild(el("div", "thinking", "Developing…"));
  messagesEl.appendChild(bubble);
  await streamFrom("/api/answer", { responseId, inputRequestId, answer }, bubble);
}

const noteEl = $("composer-note");
function showNote(text) {
  noteEl.textContent = text;
  noteEl.hidden = !text;
}

function drawAttachments() {
  attachmentsEl.replaceChildren();
  attachments.forEach((file, index) => {
    const chip = el("div", "attachment-chip");
    if (file.mimeType?.startsWith("image")) {
      const img = el("img");
      img.src = file.url;
      chip.appendChild(img);
    }
    chip.appendChild(el("span", "", file.name));
    const remove = el("button", "", "×");
    remove.type = "button";
    remove.title = "Remove";
    remove.setAttribute("aria-label", "Remove " + file.name);
    remove.onclick = () => {
      attachments.splice(index, 1);
      drawAttachments();
    };
    chip.appendChild(remove);
    attachmentsEl.appendChild(chip);
  });
}

$("file-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  showNote("");
  if (file.size > 50 * 1024 * 1024) return showNote("That file is over 50 MB, which is too big to upload. Pick a smaller file, or trim the video first.");

  const chip = { url: "", mimeType: file.type, name: "Uploading " + file.name + "…" };
  attachments.push(chip);
  drawAttachments();
  try {
    const res = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    Object.assign(chip, { url: data.url, name: file.name });
  } catch (err) {
    attachments = attachments.filter((a) => a !== chip);
    showNote(err instanceof TypeError ? "Couldn't reach Darkroom's server, so the upload didn't start. Check the terminal, run npm start again, then try again." : err.message);
  }
  drawAttachments();
});

const linkRow = $("link-row");
const linkInput = $("link-input");
function toggleLinkRow(open) {
  linkRow.hidden = !open;
  $("link-button").setAttribute("aria-expanded", String(open));
  if (open) linkInput.focus();
  else linkInput.value = "";
}
$("link-button").addEventListener("click", () => toggleLinkRow(linkRow.hidden));
$("link-cancel").addEventListener("click", () => {
  toggleLinkRow(false);
  showNote("");
});
async function addLink() {
  const url = linkInput.value.trim();
  if (!url) return showNote("The box is empty, so there's no link to add. Paste a link to a picture or video, or press Cancel.");
  if (!/^https?:\/\//i.test(url)) return showNote("That doesn't look like a web link, because it doesn't start with https://. Copy the full address from your browser's address bar and paste it again.");
  showNote("");
  $("link-add").textContent = "Checking…";
  try {
    const res = await fetch("/api/check-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) return showNote(data.error);
    attachments.push({ url, mimeType: data.mimeType, name: url.split("/").pop().split("?")[0].slice(0, 30) || "Link" });
    drawAttachments();
    toggleLinkRow(false);
  } catch {
    showNote("Couldn't check that link, because Darkroom's server didn't answer. Check the terminal is still running, then try again.");
  } finally {
    $("link-add").textContent = "Add";
  }
}
$("link-add").addEventListener("click", addLink);
linkInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addLink();
  } else if (event.key === "Escape") {
    toggleLinkRow(false);
  }
});

async function loadChatList() {
  try {
    const res = await fetch("/api/conversations");
    const chats = await res.json();
    if (!res.ok) throw new Error(chats.error);
    chatListEl.replaceChildren();
    if (chats.length === 0) chatListEl.appendChild(el("li", "empty", "Your chats will show up here."));
    for (const chat of chats) {
      const item = el("li");
      const btn = el("button", chat.id === conversationId ? "active" : "", chat.title);
      btn.title = chat.title;
      btn.onclick = () => openChat(chat.id);
      if (chat.id === conversationId) btn.setAttribute("aria-current", "true");
      item.appendChild(btn);
      chatListEl.appendChild(item);
    }
  } catch (err) {
    chatListEl.replaceChildren(el("li", "empty", "Couldn’t load your chats, because fal didn’t answer. Refresh the page to try again."));
  }
}

async function openChat(id) {
  if (busy) return;
  showComposer(true);
  conversationId = id;
  messagesEl.replaceChildren();
  showWelcome(false);
  loadChatList();
  try {
    const res = await fetch("/api/conversations/" + encodeURIComponent(id));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    for (const message of data.messages) {
      if (message.role === "user") {
        addUserBubble(message.text, message.attachments);
      } else {
        const bubble = el("div", "bubble agent");
        messagesEl.appendChild(bubble);
        renderAgentBubble(bubble, { text: message.text, media: message.media, pieces: message.pieces, status: "completed" });
      }
    }
  } catch (err) {
    messagesEl.appendChild(el("div", "bubble agent error", "Couldn't open this chat. " + err.message));
  }
}

async function showGallery() {
  if (busy) return;
  conversationId = null;
  showWelcome(false);
  showComposer(false);
  loadChatList();
  const sheet = el("section", "gallery");
  sheet.appendChild(el("h2", "gallery-title", "Gallery"));
  const status = el("p", "gallery-note", "Hanging up your prints…");
  sheet.appendChild(status);
  messagesEl.replaceChildren(sheet);
  try {
    const res = await fetch("/api/gallery");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (data.frames.length === 0) {
      status.textContent = "Nothing here yet, because you haven't made any pictures or videos. Ask for one and it will show up here.";
      return;
    }
    status.textContent = `${data.frames.length} result${data.frames.length === 1 ? "" : "s"} from your recent chats. Click one to open its chat.`;
    const lines = el("div", "drying-lines");
    sheet.appendChild(lines);
    hangPrints(lines, data.frames);
    leanTowardsCursor(lines);
    const rehang = () => (lines.isConnected ? hangPrints(lines, data.frames) : window.removeEventListener("resize", rehang));
    window.addEventListener("resize", rehang);
  } catch (err) {
    status.textContent = "Couldn't hang up your prints. " + (err instanceof TypeError ? "Darkroom's server didn't answer: check the terminal, run npm start again, then try again." : err.message);
  }
}

function hangPrints(lines, frames) {
  const room = lines.clientWidth - 24;
  const perWire = Math.max(1, Math.floor((room + 22) / (150 + 22)));
  const width = Math.floor((room - (perWire - 1) * 22) / perWire);
  lines.style.setProperty("--print-w", Math.max(150, width) + "px");
  lines.replaceChildren();
  for (let i = 0; i < frames.length; i += perWire) {
    const wire = el("div", "wire " + ((i / perWire) % 2 ? "slant-up" : "slant-down"));
    for (const frame of frames.slice(i, i + perWire)) wire.appendChild(printFor(frame));
    lines.appendChild(wire);
  }
}

function printFor(frame) {
  const btn = el("button", "print");
  btn.type = "button";
  btn.title = frame.prompt || frame.chatTitle;
  const card = el("span", "print-card");
  card.style.setProperty("--tilt", (frame.number % 2 ? -2 : 1.5) + "deg");
  card.style.setProperty("--delay", (frame.number % 4) * -0.7 + "s");
  btn.appendChild(card);
  card.appendChild(el("span", "clip"));
  const thumb = frame.mediaType === "video" ? el("video") : el("img");
  thumb.src = frame.url;
  if (frame.mediaType === "video") { thumb.muted = true; thumb.preload = "metadata"; }
  else { thumb.alt = frame.prompt || "A result from " + frame.chatTitle; thumb.loading = "lazy"; }
  card.appendChild(thumb);
  const caption = el("span", "print-caption");
  caption.appendChild(el("span", "print-number", String(frame.number).padStart(2, "0") + (frame.mediaType === "video" ? " ▸" : "")));
  caption.appendChild(el("span", "print-style", frame.style || "No style named"));
  card.appendChild(caption);
  card.appendChild(el("span", "print-title", frame.chatTitle));
  btn.onclick = () => openChat(frame.chatId);
  return btn;
}

function leanTowardsCursor(area) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  area.addEventListener("mousemove", (event) => {
    for (const print of area.querySelectorAll(".print")) {
      const box = print.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2);
      const lean = Math.max(-1, Math.min(1, dx / 300)) * -4;
      print.style.setProperty("--lean", lean.toFixed(2) + "deg");
    }
  });
  area.addEventListener("mouseleave", () => {
    for (const print of area.querySelectorAll(".print")) print.style.setProperty("--lean", "0deg");
  });
}

function newChat() {
  if (busy) return;
  showComposer(true);
  conversationId = null;
  messagesEl.replaceChildren();
  showWelcome(true);
  loadChatList();
  promptEl.focus();
}

$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(promptEl.value);
});

promptEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage(promptEl.value);
  }
});

promptEl.addEventListener("input", () => {
  promptEl.style.height = "auto";
  promptEl.style.height = promptEl.scrollHeight + "px";
});

document.querySelectorAll(".example").forEach((btn) => {
  btn.addEventListener("click", () => {
    promptEl.value = btn.textContent;
    promptEl.focus();
  });
});

stopBtn.addEventListener("click", async () => {
  if (!currentResponseId) return;
  await fetch("/api/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ responseId: currentResponseId }),
  });
});

$("new-chat").addEventListener("click", newChat);
$("gallery").addEventListener("click", showGallery);

const themeBtn = $("theme-toggle");
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function currentTheme() {
  return document.documentElement.dataset.theme || (systemDark.matches ? "dark" : "light");
}

function showTheme() {
  const dark = currentTheme() === "dark";
  themeBtn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0d0503" : "#fbf7f2");
}

themeBtn.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("darkroom-theme", next);
  } catch {
  }
  showTheme();
});
systemDark.addEventListener("change", showTheme);
showTheme();

async function start() {
  showWelcome(true);
  const status = await fetch("/api/status").then((r) => r.json());
  if (status.demoMode) {
    bannerEl.hidden = false;
    bannerEl.textContent = status.hasKey
      ? "Demo mode. Results are samples and no fal credit is used. Run npm start for real images and videos."
      : "Demo mode. No fal key was found, so results are samples. Add FAL_KEY to your .env file and restart for real ones.";
  }
  loadChatList();
  promptEl.focus();
}

start();
