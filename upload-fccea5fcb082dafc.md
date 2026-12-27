<img src="assets/darkroom-camera.svg" align="left" width="320" alt="A little camera blinks, takes a photo with a flash, and the photo hangs on a wire and slowly develops">

# Darkroom

Darkroom is a chat web app where you describe what you want and an AI agent, built on the **fal Agent SDK**, creates or edits images and videos for you. Think of it as a small version of fal.ai/agent or pollo.ai/agent.

<br clear="left">

> **Testing status:** every feature has been tested end to end in demo mode (`npm run demo`). The live fal Agent has been tested on Windows with a key using fal's Agent preset: making a picture, editing it, and making a 12-second video all worked, including fal's approval step before each paid generation. The fixed photo and video upload (see Known limits) still needs one more live test.

## Screenshots

<p align="center">
  <img src="screenshots/upload-caf0871b0caa5fac.jpg" width="49%" alt="Darkroom's home screen in the light theme">
  <img src="screenshots/upload-713b617ebc74403c.jpg" width="49%" alt="Darkroom's home screen in the dark theme">
</p>
<p align="center">
  <img src="screenshots/upload-2d9806049b0144d4.jpg" width="49%" alt="A chat where Darkroom made a watercolor picture, with the Develop again button">
  <img src="screenshots/upload-9229846b649b0c80.jpg" width="49%" alt="The same chat turned into a short video of a cat">
</p>
<p align="center">
  <img src="screenshots/upload-499a2bcee6d1285d.jpg" width="49%" alt="The floating developing-photo loader while a picture is being made">
  <img src="screenshots/upload-02d0b807efe7c1fa.jpg" width="49%" alt="The Gallery in the dark theme, with prints hanging from a slanted wire">
</p>

## Loading animations

While fal is making something, Darkroom shows a small floating loader in the middle of the chat: a photo that develops for pictures, and a rolling film strip for videos. Both follow the light or dark theme.

<p align="center">
  <img src="assets/loader-photo.svg" width="200" alt="A small photo floats while its sun rises and hills fade in, like a print developing">
  &nbsp;&nbsp;&nbsp;
  <img src="assets/loader-film.svg" width="260" alt="A strip of film rolls past, frame after frame">
</p>

## Version 1 (what's built)

1. **Chat that feels live.** The agent's reply streams in as it works, so you never stare at a blank screen.
2. **Darkroom loaders.** While a picture is being made, a small photo "develops" (the sun rises, the hills appear); while a video is being made, a strip of film rolls past. They only show while something is really being made, follow light and dark mode, and stay still for people who turn off motion.
3. **Results in the chat.** Images show as cards and videos play in a built-in player, each with a **Develop again** button that makes a new variation without retyping.
4. **The agent can ask you questions.** If your request is unclear, the agent asks, and you answer with one tap (or type your own answer). Approvals show as Yes / No buttons.
5. **Attach your own media.** Upload a photo or video from your computer, or paste a link, for the agent to edit or use as a reference. Pasted links are checked first, so a web page or a YouTube link gets a clear message instead of a failed run.
6. **Conversation history and Gallery.** Past chats are listed in the sidebar; reopen one to carry on. The **Gallery** shows every result from recent chats as prints hanging on wires, each with a frame number and the art style used; click one to open its chat. History comes from fal's own conversation store, so there's no database to set up.
7. **Follow-ups.** "Make it darker" or "now turn it into a video" keeps working in the same conversation.
8. **Stop button.** Cancel a task that's taking too long or going the wrong way.
9. **Clear errors.** Every error says in plain words why it happened and what to do next (a missing key, a key without Agent access, no credit, no internet, a link that isn't a picture), instead of raw technical text.
10. **Art styles.** One row of style buttons (Photo, Watercolor, Anime and more), or "Describe your own", adds a style to your request.
11. **First-time help.** An empty chat shows example prompts you can click to fill the box.
12. **Demo mode.** Try the whole interface with no key and no credit (it uses a pretend agent that shows a sample picture or video).

## Version 2 (what I'd build next, in priority order)

1. **Model picker for image and video.** Power users have favourite models, and it makes results more predictable.
2. **Cost so far.** fal already asks before each paid generation; a running total of what a chat has spent would help people stay on budget.
3. **Saved skills (one-click recipes).** Repeat tasks like "product photo on white background" become a single click.
4. **Edit the agent's plan.** For multi-step jobs, letting the user reorder or remove steps before they run saves time and money.
5. **User login.** So each person sees only their own history, and the app can be shared safely.
6. **Better mobile layout.** The sidebar is hidden on small screens today; a slide-out menu would bring history back.
7. **Audio and 3D results.** The agent can make them; they'd need their own players.

## What you need

- **Node.js 22.22 or newer.** Check with `node -v`. Download the LTS version from nodejs.org if needed.
- **A fal account and API key with Agent access** (the AGENT preset). See "Getting a fal key" below.
- **A little fal credit** to generate real images and videos. Demo mode needs none.

## Quick start for reviewers

1. `npm install`
2. Open `.env` and put your fal key (with the Agent preset) after `FAL_KEY=`
3. `npm start` and open http://localhost:3000

No key? `npm run demo` shows the whole interface with sample results.

## Setup

In a terminal (Command Prompt on Windows), inside the project folder:

```
npm install
```

Then open the `.env` file in the project folder and put your key after `FAL_KEY=`:

```
FAL_KEY=your-fal-key-here
```

### Environment variables

| Name | Required | What it is |
|---|---|---|
| `FAL_KEY` | Yes, for real results | Your fal API key. It must have the **AGENT** preset. Without it, the app runs in demo mode. |
| `PORT` | No | The port the app runs on. Defaults to `3000`. |

The key stays on the server. The browser never sees it.

## Run it

```
npm start
```

Then open **http://localhost:3000** in your browser.

To try the interface without spending credit:

```
npm run demo
```

## Getting a fal key

The fal Agent only accepts keys made with the **AGENT** preset. If you use a normal key, fal answers with *"This API key requires the AGENT preset permissions"*.

1. Go to **fal.ai/dashboard/keys** and create a key. If you see an **AGENT** preset, pick it, put the key in `.env`, and you're done.
2. If the AGENT preset isn't in the list, create a **Full access** key instead and put it in `.env` as `FAL_KEY`.
3. Run `npm run make-agent-key`. It asks fal's key API for a new key with the AGENT preset and saves it into `.env` for you, without showing it on screen.
4. Go back to fal.ai/dashboard/keys and **delete the Full access key**. It can do anything on your account.
5. Run `npm run check-key` to confirm. It checks your key for free, without printing it.

## How it works

```
Browser (public/)  ──►  Node server (server.js)  ──►  fal Agent
   chat screen          keeps FAL_KEY secret          picks models, makes media
       ▲                         │
       └──── streams updates ◄───┘
```

- `server.js` holds the key and talks to fal with `createFalClient().agent`. When you send a message, it calls `agent.stream(...)`, which yields a snapshot of the task every time something changes. The server forwards each snapshot to the browser as one line of JSON, so the screen updates live.
- `agent-view.js` shrinks fal's detailed snapshots into what the screen needs: text, running steps, media links and pending questions. It also turns errors into plain sentences.
- `public/app.js` draws the chat and redraws the agent's bubble on every snapshot. Each snapshot is the full current state, so it replaces the bubble rather than adding to it.
- Follow-ups pass fal's `conversation_id` back, so the agent remembers the chat. Answers to questions go through `agent.responses.answer(...)`.
- Uploads go to fal's storage (`fal.storage.upload`), which returns a link the agent can open.
- `demo-agent.js` is a stand-in with the same methods as fal's agent, used only in demo mode.

## Project files

```
server.js          the web server and all routes
agent-view.js      simplifies fal's responses and errors
demo-agent.js      pretend agent for demo mode
public/index.html  the page layout
public/style.css   how it looks
public/app.js      what happens in the browser
scripts/check-key.js       checks your key has Agent access
scripts/make-agent-key.js  makes an AGENT-preset key from a Full access key
.env               your fal key goes here (comes empty; never share it)
assets/            the camera and loader animations in this README
screenshots/       pictures of the app for this README
public/demo/       the sample video demo mode shows
```

## Known limits

- In the first live test, uploaded photos failed because the link fal storage gave back wasn't open to the agent (it got "403 Forbidden"). Uploads now ask fal for a link anyone can open, and the server checks the link works before sending it. This fix hasn't had its own live test yet.
- YouTube, TikTok and Instagram links can't be used, because those sites don't let other apps download their videos. Darkroom says so and asks you to attach the clip instead.
- fal asks for your OK before each paid generation, based on your fal account's cost settings. Darkroom shows that as a Yes / No card and doesn't skip it.

- The Agent SDK is in alpha (`@fal-ai/client@1.11.0-alpha.4`), so details may change.
- Generated file links from fal can expire after a while, so very old chats may show broken images.
- When the agent asks several questions at once, the app answers the first one; the agent asks again if it needs more.
