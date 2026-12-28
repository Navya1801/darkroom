import { randomUUID } from "node:crypto";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makePicture(prompt) {
  const safe = prompt.replace(/[<>&"]/g, "").slice(0, 60);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="576">
  <rect width="768" height="576" fill="#4a2a22"/>
  <rect x="36" y="36" width="696" height="504" fill="none" stroke="#8a6a55" stroke-width="3" stroke-dasharray="14 14"/>
  <text x="384" y="250" font-family="sans-serif" font-size="40" font-weight="600" fill="#f3e3d3" text-anchor="middle">Demo sample</text>
  <text x="384" y="300" font-family="sans-serif" font-size="22" fill="#d6b9a3" text-anchor="middle">No real generation. Add a fal key to make real images.</text>
  <text x="384" y="380" font-family="sans-serif" font-size="18" fill="#b9a08b" text-anchor="middle">You asked for: ${safe}</text>
</svg>`;
}

export function createDemoAgent() {
  const files = new Map();
  const conversations = new Map();
  const responses = new Map();

  function snapshot(r) {
    const output = structuredClone(r.output);
    return {
      id: r.id,
      status: r.status,
      output,
      error: null,
      usage: r.cost ? { cost: { currency: "USD", ...r.cost } } : null,
      fal: { conversation_id: r.conversationId, phase: r.phase, final_artifact_ids: r.finalIds || [] },
      output_text: output
        .filter((o) => o.type === "message")
        .flatMap((o) => o.content.map((c) => c.text))
        .join("\n\n"),
      artifacts: output.filter((o) => o.type === "fal.artifact"),
      pending_inputs: output.filter((o) => o.type === "fal.input_request" && o.status === "pending"),
    };
  }

  function record(conv, item) {
    conv.items.push({ id: randomUUID(), sequence_number: conv.items.length, ...item });
  }

  async function* generate(r) {
    const conv = conversations.get(r.conversationId);
    const wantsVideo = /video|clip|animat/i.test(r.prompt);
    const kind = wantsVideo ? "video" : "image";
    const message = {
      id: randomUUID(),
      type: "message",
      role: "assistant",
      status: "in_progress",
      content: [{ type: "output_text", text: `Making a ${wantsVideo ? "video" : "picture"} of "${r.prompt}".`, annotations: [] }],
    };
    const op = {
      id: randomUUID(),
      type: "fal.operation",
      kind: "generation",
      name: wantsVideo ? "Generating video" : "Generating image",
      status: "in_progress",
      artifact_ids: [],
      error: null,
      progress: { completed: 0, total: 3, message: "Starting" },
    };
    r.output.push(message, op);
    r.phase = "running";
    r.status = "in_progress";

    for (let i = 1; i <= 3; i++) {
      if (r.status === "cancelled") return yield snapshot(r);
      op.progress = { completed: i - 1, total: 3, message: ["Planning", "Drawing", "Finishing"][i - 1] };
      yield snapshot(r);
      await wait(900);
    }

    let file;
    if (wantsVideo) {
      const stillId = randomUUID();
      files.set(stillId, { body: makePicture("first frame: " + r.prompt), type: "image/svg+xml" });
      const pieces = [
        { media_type: "image", file: { role: "output", url: `/demo-files/${stillId}`, mime_type: "image/svg+xml" } },
        { media_type: "video", file: { role: "output", url: "/demo/upload-0e742c09b2fecea7.mp4#piece", mime_type: "video/mp4" } },
      ];
      for (const piece of pieces) {
        const item = { id: randomUUID(), type: "fal.artifact", kind: "media", media_type: piece.media_type, revision: 1, files: [piece.file] };
        r.output.push(item);
        record(conv, { response_id: r.id, type: "output", item: structuredClone(item) });
      }
      file = { role: "output", url: "/demo/upload-0e742c09b2fecea7.mp4", mime_type: "video/mp4" };
    } else {
      const fileId = randomUUID();
      files.set(fileId, { body: makePicture(r.prompt), type: "image/svg+xml" });
      file = { role: "output", url: `/demo-files/${fileId}`, mime_type: "image/svg+xml" };
    }
    const artifact = {
      id: randomUUID(),
      type: "fal.artifact",
      kind: "media",
      media_type: kind,
      revision: 1,
      files: [file],
    };
    op.status = "completed";
    op.progress = { completed: 3, total: 3, message: "Done" };
    op.artifact_ids = [artifact.id];
    message.status = "completed";
    message.content.push({
      type: "output_text",
      text: `Demo mode can't generate anything, so this is a placeholder ${kind}. Add a fal key to get a real one.`,
      annotations: [],
    });
    r.output.push(artifact);
    r.finalIds = [artifact.id];
    r.cost = { estimated: r.estimate ?? 0.04, settled: r.estimate ?? 0.04 };
    r.status = "completed";
    r.phase = "finished";
    record(conv, { response_id: r.id, type: "output", item: structuredClone(message) });
    record(conv, { response_id: r.id, type: "output", item: structuredClone(artifact) });
    yield snapshot(r);
  }

  function* askApproval(r) {
    r.status = "in_progress";
    r.phase = "waiting_for_input";
    r.estimate = 0.42;
    r.cost = { estimated: 0.42 };
    const request = {
      id: randomUUID(),
      type: "fal.input_request",
      status: "pending",
      kind: "approval",
      prompt: "This takes 3 generations (a first frame, a clip and the final cut joined into one video). Estimated total: $0.42. Go ahead?",
      target: { item_id: "plan", revision: 1 },
      accepted_answers: ["approve", "reject"],
    };
    r.output.push(request);
    record(conversations.get(r.conversationId), { response_id: r.id, type: "output", item: structuredClone(request) });
    yield snapshot(r);
  }

  function* askStyle(r) {
    r.status = "in_progress";
    r.phase = "waiting_for_input";
    const request = {
      id: randomUUID(),
      type: "fal.input_request",
      status: "pending",
      kind: "clarification",
      prompt: "Quick question before I start",
      questions: [
        {
          id: "style",
          text: "What style would you like?",
          multiple: false,
          allow_text: true,
          options: [
            { id: "photo", label: "Realistic photo" },
            { id: "cartoon", label: "Cartoon" },
            { id: "watercolor", label: "Watercolor" },
          ],
        },
      ],
    };
    r.output.push(request);
    record(conversations.get(r.conversationId), { response_id: r.id, type: "output", item: structuredClone(request) });
    yield snapshot(r);
  }

  return {
    async *stream(request) {
      const raw =
        typeof request.input === "string"
          ? request.input
          : request.input[0].content.find((c) => c.type === "input_text")?.text || "";
      const text = raw.split("\n\n[Darkroom:")[0];

      let conv = conversations.get(request.conversation);
      if (!conv) {
        conv = { id: randomUUID(), title: text.slice(0, 40), items: [] };
        conversations.set(conv.id, conv);
      }
      record(conv, { response_id: null, type: "input", input: request.input });

      const r = {
        id: randomUUID(),
        conversationId: conv.id,
        prompt: text,
        status: "queued",
        phase: "queued",
        output: [],
      };
      responses.set(r.id, r);
      yield snapshot(r);
      await wait(400);

      if (text.trim().split(/\s+/).length < 3) {
        yield* askStyle(r);
      } else if (/video|clip|animat/i.test(text)) {
        yield* askApproval(r);
      } else {
        yield* generate(r);
      }
    },

    responses: {
      async answer(id, { input_request_id, answer }) {
        const r = responses.get(id);
        const question = r.output.find((o) => o.id === input_request_id);
        question.status = "answered";
        record(conversations.get(r.conversationId), { response_id: id, type: "answer", input_request_id, answer });
        if (answer.kind === "approval") {
          r.declined = answer.decision !== "approve";
          return snapshot(r);
        }
        const picked = answer.answers?.[0];
        const choice =
          picked?.text ||
          question.questions[0].options.find((o) => o.id === picked?.selected_option_ids?.[0])?.label ||
          "";
        r.prompt = `${r.prompt} (${choice})`;
        return snapshot(r);
      },
      async *stream(id) {
        const r = responses.get(id);
        if (r.declined) {
          r.status = "completed";
          r.phase = "finished";
          r.cost = { estimated: 0, settled: 0 };
          r.output.push({ id: randomUUID(), type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "Okay, I didn't make anything. Tell me what to change.", annotations: [] }] });
          return yield snapshot(r);
        }
        yield* generate(r);
      },
      async cancel(id) {
        const r = responses.get(id);
        if (r) {
          r.status = "cancelled";
          r.phase = "finished";
        }
        return r && snapshot(r);
      },
    },

    conversations: {
      async list() {
        return { data: [...conversations.values()].reverse(), next_cursor: null };
      },
      items: {
        async list(id) {
          return { data: conversations.get(id)?.items || [], next_cursor: null };
        },
      },
    },

    async uploadForDemo(blob) {
      const id = randomUUID();
      files.set(id, { body: Buffer.from(await blob.arrayBuffer()), type: blob.type });
      return `/demo-files/${id}`;
    },
    serveDemoFile(req, res) {
      const file = files.get(req.params.id);
      if (!file) return res.status(404).end();
      res.type(file.type).send(file.body);
    },
  };
}
