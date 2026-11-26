<div align="center">

<img src="docs/cover.jpg" alt="BA Studio" width="100%">

### Create new miracles, together with you.

**A desktop workbench for Blue Archive–style story scenes**<br>
Performed the official way · Edit right on the stage · Stage it with your AI over MCP · Render to video up to 4K

<br>

![Electron](https://img.shields.io/badge/Electron-47848F?style=flat-square&logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React_18-149ECA?style=flat-square&logo=react&logoColor=white)
![PixiJS](https://img.shields.io/badge/PixiJS_8-E72264?style=flat-square)
![Spine](https://img.shields.io/badge/Spine_4.2-FF6F00?style=flat-square)
![MCP](https://img.shields.io/badge/MCP-ready-128AFA?style=flat-square)
![ffmpeg](https://img.shields.io/badge/ffmpeg-007808?style=flat-square&logo=ffmpeg&logoColor=white)

[简体中文](README.md) · **English**

</div>

<br>

<p align="center"><img src="docs/screenshot.webp" alt="Blue Archive Studio" width="100%"></p>

## What it is

Blue Archive Studio turns a story into a chain of **nodes**: scenes, music and lines. The stage then performs them the way the official story does:

> Sprites change expressions, hop and shake their heads, official animated emoticons pop over their heads, the camera pushes in, flashbacks fade to sepia, and every new scene gets its title card and location banner.

Edit it by hand right on the stage, or hand your plain-text script to an AI and let it stage the whole scene over MCP. When you're done, render it frame by frame to video.

For chats with your students, open MomoTalk: send messages one by one, pop up reply options and bond story cards, with an official-style chat view right beside you.

<table>
<tr>
<td width="33%" valign="top">

### Faithful staging

Spine sprites and expressions, official emoticons and motions, camera and tone, 19 background effects, title cards and location banners

</td>
<td width="33%" valign="top">

### Edit on the stage

Click the dialogue box to edit a line, right-click a character to change expression or motion, drag to reposition, undo everything

</td>
<td width="33%" valign="top">

### Write with an AI

A built-in MCP server lets your AI read the script, pick assets, write nodes, check its work with screenshots, and act on your ideas

</td>
</tr>
</table>

## Features

<details open>
<summary><b>Faithful to the official story presentation</b></summary>
<br>

- Spine sprites with expressions, five stage slots, slide and fade entrances, exits and position swaps
- Official animated emoticons (keyframes and sounds from the official data) and official motions: bow, jump, head shake, fall down…
- Camera push-in and pan, screen shake, white and black flashes, tone filters (flashback, night)
- 19 background effects: floating dust, flashback filter, focus lines, rain, snow, cherry blossoms, firelight, film grain…
- Official-style title card, location banner and centered text (letters, monologues)
- Spine animated backgrounds
- Official-style choice buttons: each choice plays its own lines and then rejoins the main line, and choices can nest inside branches
- Typewriter text, dialogue pop sound, emoticon sounds and per-line sound effects
- AUTO and 2X buttons in the top right of the stage, for both preview and back-to-back playback

</details>

<details open>
<summary><b>Editing</b></summary>
<br>

- Nodes listed in playback order: drag to reorder; add, duplicate and delete, all undoable (<kbd>⌘</kbd> <kbd>Z</kbd>); branches and where they rejoin are visible right in the list
- Search the node list by line, character or node ID (<kbd>⌘</kbd> <kbd>F</kbd>)
- Click the dialogue box on the stage to edit the line in place; type `Serika: …` to switch speakers
- Write `~~add a surprised face, then have her leave~~` inside a line: it stays out of the dialogue and becomes an idea for the AI
- Changes from the AI go to **Review** first: nodes with pending changes are highlighted in the list and only written to the script once you approve; you can leave a note when rejecting, and undo an approval or rejection within 5 seconds
- Write tasks for the AI in **Review**; it picks them up and submits changes, and the task completes once you approve
- Right-click a character: make them speak, change expression (with mood hints from the official story), motion, emoticon, slot, or exit
- Drag a character sideways to move them, drag them off the stage to make them leave; stepping onto an occupied slot pushes the other character off
- Asset browser with search for backgrounds, characters, BGM and emoticons, most-used first, with BGM preview
- Validator that flags missing speakers, missing assets, slot conflicts and branches that never rejoin the main line, each with a suggested fix

</details>

<details open>
<summary><b>MomoTalk</b></summary>
<br>

- The MomoTalk button left of **剧集** (Episodes) in the top bar opens a separate editor for student chats; switching back keeps the stage and your selected node
- Four message types: student, sensei, reply options and bond story card; send text or stickers, and switch speakers in group chats
- Pick a speaker and just type: <kbd>Enter</kbd> sends, <kbd>⌘</kbd> <kbd>1</kbd>–<kbd>9</kbd> switches speakers
- Drag messages to reorder, search (<kbd>⌘</kbd> <kbd>F</kbd>), duplicate (<kbd>⌘</kbd> <kbd>D</kbd>), undo (<kbd>⌘</kbd> <kbd>Z</kbd>), and change the BGM from any message
- An official-style chat preview on the right shows everything up to the selected message, or plays it from the start with typing and sounds
- Click characters, BGM and stickers in the asset browser to use them, or drag them onto a message
- Edit the chat script (JSON) directly; the selected message is highlighted in it

</details>

<details open>
<summary><b>Episodes and export</b></summary>
<br>

- An episode list laid out like a level select: reorder, create, and play back-to-back from any episode
- Frame-by-frame render to **60 fps** mp4 at 1080P, 2K, 2.5K or 4K, at 1X or 2X speed, with BGM and sound effects mixed in, plus an srt subtitle file
- Exports take the first choice, highlighting the button before entering the branch; you can cancel an export at any time
- Import official story chapters, with choices restored as real choices and branches, to see how the official presentation is written

</details>

<details open>
<summary><b>Settings</b></summary>
<br>

- **设置** (Settings) in the top bar, or <kbd>⌘</kbd> <kbd>,</kbd>
- Follow the system, light or dark appearance; button sounds can be turned off
- View, switch and open the asset pack and workspace, and check that all asset files are present
- Detect ffmpeg, see the MCP address and copy the Claude Code setup command, check for updates

</details>

## Working with an AI (MCP)

While the app is open it serves MCP locally at `http://127.0.0.1:7801/mcp`

**Claude Code**

```bash
claude mcp add --transport http --scope user blue-archive-studio http://127.0.0.1:7801/mcp
```

**Other MCP clients** (e.g. Cursor)

```json
{
  "mcpServers": {
    "blue-archive-studio": { "type": "http", "url": "http://127.0.0.1:7801/mcp" }
  }
}
```

Then just ask:

| You say | It will |
|---|---|
| "Stage my script" | Read the plain-text script and pick backgrounds, BGM, expressions and motions for the whole scene |
| "Check my ideas" | Read the `~~ ~~` ideas in your lines, apply them, and clear them |
| "Do the tasks in Review" | Read the tasks you wrote and submit changes for you to approve |
| "Import official chapter 1 so we can see how it's done" | Import an official chapter as a reference |

<details>
<summary><b>All MCP tools</b></summary>
<br>

| Tool | Purpose |
|---|---|
| `script_get` | Read the plain-text script |
| `assets_list` | Search characters, backgrounds, BGM, emoticons and sound effects (most-used first) |
| `character_get` | List a character's expressions, each with its mood and sample lines from the official story |
| `episode_get` / `episode_list` / `episode_create` | Read, list and create episodes |
| `nodes_upsert` / `node_update` / `nodes_delete` | Submit change requests to write, edit or delete nodes (choice nodes included); written only once approved |
| `proposals_get` | See how change requests were handled and why any were rejected |
| `tasks_get` | Read the tasks the user wrote |
| `episode_validate` | Check the whole episode, with fixes |
| `episode_preview` | Screenshot the stage at a given node |
| `comments_get` / `comment_resolve` | Read the user's ideas and clear them when done |
| `selection_get` | See which line the user has selected |
| `episode_render` / `render_status` | Render a video and track its progress |
| `official_search` / `official_import` | Search and import official story chapters (overwriting an existing episode also needs approval) |

</details>

## Assets

> [!IMPORTANT]
> **This repository contains no game assets** (sprites, backgrounds, music, sound effects, fonts) and no official story text. Prepare your own and place them in `assets/ba-assets/`.

<details>
<summary><b>Folder layout</b></summary>
<br>

```
assets/ba-assets/
├─ manifest.json          asset index: characters / backgrounds / bgm / emoticons / sfx / fonts
├─ characters/<id>/       Spine sprites (.skel / .atlas / .png, Spine 4.2)
├─ backgrounds/           background images
├─ bgm/  sfx/             music and sound effects
├─ emoticons/             emoticon images and MomoTalk stickers (ClanChat_Emoji_*_Jp.png)
├─ emoticon-anim/         official emoticon animation data
├─ motion/                official character motion data
├─ scenario-title/        official title card
├─ spinebg/               Spine animated backgrounds
├─ momotalk/              MomoTalk UI pieces (ui/) and round portraits (portraits/)
├─ fonts/                 fonts (Resource Han Rounded by default)
├─ asset-labels.json      Chinese names and usage counts for backgrounds / BGM (optional)
└─ expression-guide.json  mood and sample lines for each expression (optional)
```

</details>

Anything missing falls back gracefully: static emoticons instead of animated ones, a simple title card instead of the official one, and so on.

## Episode files

Each episode lives in `workspace/<episode id>/`:

| File | Contents |
|---|---|
| `episode.json` | The nodes; `start` points to the first one and each node links to the next with `next` |
| `script.md` | The plain-text script |
| `comments.json` | Ideas for the AI |
| `review.json` | The AI's change requests and the tasks you wrote for it |

MomoTalk chats are saved as `workspace/_momotalk/<chat id>.json`, one file per chat.

<details>
<summary><b>Node example</b></summary>
<br>

```json
{
  "id": "l1",
  "type": "message",
  "speaker": "shiroko",
  "text": "Sensei, today's patrol is done.",
  "expression": "01",
  "enter": ["shiroko@2"],
  "next": "l2"
}
```

The full format is described by the MCP server itself, so a connected AI picks it up automatically.

</details>

---

<div align="center">
<sub>
This is an unofficial fan-made tool and is not affiliated with NEXON Games or Yostar.<br>
Blue Archive and all related names and assets belong to their respective owners.
</sub>
</div>
