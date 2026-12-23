# Emerald DevTools MCP

An **MCP (Model Context Protocol)** server that lets an LLM drive a running Emerald app through the **Chrome DevTools Protocol**: read the page as an outline, click and type with real input events, answer native dialogs, read the console, take screenshots. It works from outside, as its own process, with nothing of it built into the app.

How to use it from a coding assistant is in [`Documentation/mcp.md`](../../Documentation/mcp.md). This file covers setup by hand, configuration and how it works.

## What this is not

- Not a Tauri test runner. It drives the rendered WebView, not the Rust side.
- Not tied to a specific LLM. It speaks MCP, so any MCP client works.
- Not a CI tool. It launches a local dev instance of Emerald for interactive use.
- Not headless, despite the missing window. The app runs normally, just off-screen, which is what keeps screenshots showing the truth.

## How it works

```
┌─────────────────────┐     ┌─────────────────────┐     ┌──────────────────┐
│   LLM / MCP client  │────▶│  This MCP server    │────▶│  Edge WebView2   │
│                     │ MCP │  (Python, stdio)    │ CDP │  port 9223       │
└─────────────────────┘     └─────────────────────┘     └──────────────────┘
```

- **`server.py`** — the tools and their handlers.
- **`cdp.py`** — a thin aiohttp client for the DevTools WebSocket. What it runs inside the page (the outline behind `snapshot`, locating elements, checking that input arrived) is `pagelib.js`.
- **`dialogs.py`** — file pickers and message boxes are windows of the app's process, not part of the WebView, and are found and answered through the window system.
- **`instance.py`** — works out which checkout the session belongs to and derives port, identifier and paths from it.
- **`launcher.py`**, **`start_emerald_mcp.bat`**, **`start_emerald_mcp.sh`** — start the app when a tool needs it and nothing answers on the port.
- **`seed/`** — gives a new instance a vault of test data. `seed/imports/` holds files of older versions — backups `"12"` (altar tables) and `"13"` (sigil blocks of v42–v63, an altar as an operation) and two `.emerald` files — written by `seed/build_import_fixtures.mjs`. The backups and `entry-v2-sigils.emerald` are of unreleased 0.2.0 development builds, so the app refuses them, the 0.1.x converter too (`npm run check:legacy`) — hand them to the import to see the notice; `altar-v1.emerald` is in 0.1.x's own format and is converted.
- **`tauri_config.py`**, **`window.py`** — generate the Tauri overlay and, on Windows, move the window off-screen, so a run does not put a window in front of whoever is using the machine. On macOS the dev bridge makes the window invisible instead.

On macOS and Linux the webview has no debug port. The launcher there builds the app with the cargo feature `devbridge` and names a port in `EMERALD_DEVBRIDGE_PORT`; `src-tauri/src/devbridge.rs` then serves the target list and the part of the protocol used here from inside the app, so `cdp.py` talks to it as it would to WebView2. What it cannot do is listed under [Known limitations](#known-limitations), and how it is kept out of release builds in [`Documentation/security.md`](../../Documentation/security.md#the-dev-bridge).

## The instance

The server drives the app checkout the session runs in: the git toplevel of the working directory, so a session in a worktree drives that worktree. A client can start the server in the main checkout while its session works in a worktree of the same repository; on macOS and Linux the server then takes the worktree from the client's working directory, and `checkout_source` reads `client-cwd`. On Windows that directory is not readable, so such a session has to set `EMERALD_APP_DIR`. That variable forces a checkout on every platform and means the caller arranges the instance: nothing is derived for a worktree then, and the other settings below fall to their defaults unless set too.

It builds and starts that checkout as an instance of its own, apart from the regular dev build, so both can run at once:

| | Regular dev build | MCP instance |
| --- | --- | --- |
| Debug port | none | 9223 (macOS, Linux: the dev bridge), in a linked worktree from 9300 |
| Vite port | 1420 | 1430, in a linked worktree from 1500 |
| App identifier | `com.emerald.app.dev` | `com.emerald.mcp`, in a linked worktree `com.emerald.mcp.w<key>` |
| Cargo target dir | `src-tauri/target` | `%LOCALAPPDATA%\emerald-mcp-target`, elsewhere `~/.local/share/emerald-mcp-target`, in a linked worktree `emerald-mcp-worktree-<key>` there |

The identifier of its own gives the instance its own app data and therefore its own vaults; see [Test data](#test-data). The build directory of its own is needed because Windows refuses to overwrite an `.exe` that is running.

`status` reports the instance; `python instance.py` prints the same without starting anything, as far as it runs from the same place.

## Setup

**Prerequisites:** Python 3.10 or newer, and everything a dev build of Emerald needs (see [`CONTRIBUTING.md`](../../CONTRIBUTING.md)). On Windows, `start_emerald_mcp.bat` expects the Visual Studio Build Tools under `C:\BuildTools`; set `EMERALD_BUILD_TOOLS` if yours are elsewhere.

**Claude Code:** run `npm run mcp:register` in the checkout. It writes the entry from `mcp.example.json` into the checkout's `.mcp.json`, and Claude Code then starts the server through [uv](https://github.com/astral-sh/uv), which installs the dependencies on the fly.

**Other clients** register `server.py` themselves. Install the dependencies first:

```bash
cd tools/mcp
uv venv
uv pip install -r requirements.txt
```

Then point the client at the venv's Python and `server.py`, for example in Claude Desktop (`%APPDATA%\Claude\claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "emerald-devtools": {
      "command": "C:/path/to/Emerald-App/tools/mcp/.venv/Scripts/python.exe",
      "args": ["C:/path/to/Emerald-App/tools/mcp/server.py"]
    }
  }
}
```

**The `mcp` pin matters.** `server.py` is written against the 1.x low-level API (`@app.list_tools()`, `@app.call_tool()`), which mcp 2.0 removed. An unpinned install pulls 2.x and the server dies on import; the client then shows a server with no tools, and the traceback only appears on the server's stderr.

## Starting the app

Nothing to do by hand. When a tool call needs the app and nothing answers on the port, the server spawns the launcher script — `start_emerald_mcp.bat` on Windows, `start_emerald_mcp.sh` elsewhere — detached and waits for the port. The first build takes 5 to 15 minutes; a tool call during that time comes back with "Emerald is still starting" and is simply repeated. Once launched, the app keeps running after the MCP server exits.

Set `EMERALD_AUTO_LAUNCH=0` to start it yourself. Run by hand, the launcher script uses the checked-in `tauri.mcp.conf.json`, which leaves the window on screen, and creates no test vault.

To check the debug port:

```bash
curl http://127.0.0.1:<port>/json/version
```

## Tools

| Tool | What it does |
| --- | --- |
| `status` | Which instance this session drives, whether it is running and attached, and how a launch in progress is doing. On macOS and Linux it names the checkout of the running instance and warns when that is another one |
| `connect` | List the CDP targets (WebView pages) of the instance |
| `attach` | Attach to a specific target instead of the main window |
| `snapshot` | The page as a compact outline: one line per element that is structure or can be acted on, with role, name, value and state. Actionable elements carry a ref (`@e7`). Options: `selector` (a subtree), `interactive` (flat list of what can be acted on), `classes` |
| `click` | Click with real mouse events - left, right, double. Refuses an element that is disabled, hidden or covered, and names what covers it; `force` clicks anyway |
| `hover` | Move the mouse over an element; says when CSS `:hover` is not active on it |
| `type_text` | Type into an input, textarea or contenteditable editor (Tiptap) through the keyboard path; reports what the field reads afterwards |
| `press_key` | Press a key or shortcut (`Enter`, `Escape`, `Control+K`); `Enter` and `Space` press a focused control |
| `wait_for` | Wait until an element is `visible` (default), `attached`, `hidden` or `detached` |
| `eval` | Run JavaScript as in a DevTools console - top-level `await` works, DOM nodes come back as outerHTML, the result is capped at `max_chars` |
| `console_logs` | Console output and uncaught exceptions; `level`, `limit`, `clear` |
| `screenshot` | Capture a PNG of the window or of one element (`selector`), optionally scaled. Returns a viewable image plus the path it was saved to under the instance's state dir |
| `navigate` | Load a URL, or reload when none is given, and wait for the page to finish loading |
| `dialog` | List and answer the app's native dialogs - file pickers and message boxes, which are not part of the page |

Every `selector` accepts three forms: a CSS selector, a ref from `snapshot`
(`@e7`), or `text=Visible text`. A ref stays valid for as long as its element
is in the page, so a snapshot followed by a few actions needs no selector
guessing at all. A failed tool call is returned with `isError` set.

## Test data

A new instance would open on the vault picker, with nothing to test a view against. The launcher therefore gives it a vault of test data first, in `%APPDATA%\<identifier>\vaults\seed`, and registers it as the active vault.

`seed/build_seed.mjs` builds the database by bundling the checkout's own `src/lib/schema.ts` and calling the real `createSchema`, `seedBuiltins` and `seedBuiltinTemplates` (so every start category has its start template, as in a fresh vault), the way `scripts/schema-check.mjs` does. A checkout whose branch changed the schema gets a vault for its schema, which a database file committed here could not offer. `seed/fixture.json` holds the data, in the app's current model: entries for every built-in view (a dream among them), categories of its own added to the Knowledge view (`view_categories`), tags, internal links, a template of its own, a task linking to another, an altar (an entry of the category Altars), pictures in Images tagged "Altar Library", an own symbol, a full-moon ritual (moon phase and astrology blocks, a linked task) and a new-moon note, a start template for the fixture's Rituals category, an entry with a canvas and a painting block, and one trashed row each for the Journal, Practice and Knowledge views, tasks, tags, categories and Images. Entry and template content becomes block rows through the app's own block store, `tags` rows of the tag link tables. The pictures are files in `seed/images`: rows name them as `@@file(moon.png)@@`, `build_seed.mjs` turns that into the name the vault stores them under (the SHA-256 of the content) and `provision.mjs` copies them into the vault's `images` folder.

The fixture names its rows readably (`seed-entry-moon`); the builder turns every such id into a stable UUID wherever it occurs, because the app follows internal links only to UUIDs. Trashed rows are dated about a day before the build, since a fixed date would age past the trash retention and the app would purge them on opening.

So that the test vault behaves like an encrypted one, the dev build encrypts it on its first start with the test password `emerald-seed` and unlocks it with that from then on. The launcher passes folder and password as `EMERALD_DEV_SEED_VAULT` and `EMERALD_DEV_SEED_PASSWORD`; release builds do not read them, and every other vault still asks for its own password.

The vault is created once. `seed/provision.mjs` stops as soon as the instance has a `vaults.json`, so an instance that has been worked in is never touched; `EMERALD_MCP_SEED=force` empties the vault folder and builds it anew. `seed/check_seed.mjs <emerald.db>` checks a built database before the app has encrypted it.

### A fresh vault for another machine

When a format change makes an old test vault unopenable (the app refuses it), build a new one with the checkout of the app version that has to open it, and copy the result to the other machine. Run it from the repository root after `npm ci`, with an empty scratch folder (a folder that already has a `vaults.json` makes `provision.mjs` print `skipped` and build nothing):

```bash
node tools/mcp/seed/provision.mjs --checkout . --app-data <scratch dir> --vault-id Emerald-Studio-Test --locale de
```

Copy `<scratch dir>/vaults/Emerald-Studio-Test` to the other machine and add it in the vault picker with "Choose folder…"; the picker names the vault after its folder. The vault opens unencrypted; it can be encrypted under Settings → Security. Add it as a new vault and do not relocate an old picker entry onto it (an old entry is marked as encrypted and refuses a plain database); rename or keep the old vault rather than deleting it. The content is `seed/fixture.json`, including the full-moon ritual with moon phase and astrology and the start template of the Rituals category.

## Configuration

| Var | Default | Description |
| --- | --- | --- |
| `EMERALD_APP_DIR` | discovered | Force the app checkout instead of deriving it from the session's directory. Nothing is then derived for a worktree |
| `EMERALD_CDP_HOST` | `127.0.0.1` | Debug host |
| `EMERALD_CDP_PORT` | `9223`, in a linked worktree from `9300` | Debug port; on macOS and Linux the port the dev bridge is told to answer on |
| `EMERALD_MCP_VITE_PORT` | `1430`, in a linked worktree from `1500` | Port of the instance's Vite dev server |
| `EMERALD_MCP_IDENTIFIER` | `com.emerald.mcp`, in a linked worktree `com.emerald.mcp.w<key>` | App identifier, which decides where the instance keeps its data |
| `EMERALD_MCP_HOME` | `%LOCALAPPDATA%\emerald-mcp`, elsewhere `~/.local/share/emerald-mcp` | Generated Tauri config, launch logs, screenshots; a linked worktree's are in `worktrees/<key>` below it |
| `CARGO_TARGET_DIR` | see above | The instance's build directory |
| `EMERALD_MCP_SEED` | unset | `force` rebuilds the test vault on the next start |
| `EMERALD_MCP_OFFSCREEN_XY` | off-screen | Windows: `40,40` keeps the window on screen, for watching a run |
| `EMERALD_MCP_SHOW_WINDOW` | unset | macOS: `1` leaves the window visible, for watching a run |
| `EMERALD_CALL_DEADLINE` | `60` | Seconds after which any tool call is answered with an error that names `dialog` — a native message stopping the page must not leave a call hanging. `eval`'s `timeout` and `wait_for`'s `timeout_ms` raise it for that call (plus 15 s) |
| `EMERALD_AUTO_ATTACH` | `1` | Attach to the app's main page on first use |
| `EMERALD_AUTO_LAUNCH` | `1` | Start the app when no target is found |
| `EMERALD_LAUNCHER_PATH` | the platform's `start_emerald_mcp` script | Launcher script |
| `EMERALD_LAUNCH_TIMEOUT` | `900` | Seconds to keep waiting for a cold start before giving up |
| `EMERALD_LAUNCH_POLL_WAIT` | `25` | Seconds one tool call waits for the port |
| `EMERALD_LAUNCH_POLL_INTERVAL` | `1.5` | Seconds between port checks |
| `EMERALD_LAUNCH_LOG_DIR` | `<home>/logs` | Where launch logs are written |
| `EMERALD_BUILD_TOOLS` | `C:\BuildTools` | Visual Studio Build Tools, for the launcher script |

## The skill file

`skills/emerald-app-control.md` collects what works when driving Emerald: selectors per area, how each area commits an edit, and pitfalls. The `qacheck` agent reads it. It is also written as a skill for the [Hermes](https://hermes-agent.nousresearch.com) desktop app and has placeholders for local paths at its top; fill those in a copy of your own, not in the repository.

## Development

Run the server by hand to see its log on stderr:

```bash
python server.py
```

Inspect what would be decided, without starting anything:

```bash
python instance.py            # checkout, ports, paths
python tauri_config.py        # the Tauri overlay that would be generated
```

Run the tests. They drive a headless Edge, Chromium or Chrome showing `tests/page.html`, the same engine as WebView2, so they need no Emerald build:

```bash
pip install -r requirements-dev.txt
python -m pytest
```

The dialog tests open real Windows dialogs for a moment and are skipped unless `EMCP_TEST_DIALOGS=1` is set.

Everything that looks at the DOM is in `pagelib.js`, which `cdp.py` sends along with each call; `tests/test_cdp.py` is where a change to it is checked.

## Known limitations

- **The port does not say whose instance answers on it.** The server attaches
  to whatever is on its port. On macOS and Linux it reads that process's checkout through
  `lsof`: `status` and `connect` warn when it is not the session's, as does the
  first answer after attaching. On Windows it cannot tell.

- **macOS and Linux go through the dev bridge, which does less.** A left
  click, and a mouse move with the left button held (a drag, which selects
  text), is a real mouse event on macOS; everything else - typing, key presses,
  hovering, and every click on Linux - is events dispatched in the page: the
  app's handlers and the editor see them, a `:hover` style does not follow, and
  `hover` says so. Those events have no default action: the bridge itself lets
  Enter press a focused button or link and Space a focused button, checkbox or
  radio, but Enter does not submit a form from a field, and a click may not
  focus what it clicks, so pass `selector` to `press_key`. `eval` returns the value of an expression; a list
  of statements runs, has no value, and the answer says so. Screenshots exist on macOS only. On macOS the bridge makes the
  window invisible where it stands rather than moving it away - WebKit stops
  rendering a page whose window is off the screen - and gives the keyboard
  back to the app that was in front; on Linux the window opens on screen.
  `Emerald.window` (`{"visible": true}`, not part of the DevTools protocol)
  shows a window that is out of sight and puts it away again.
  Linux is currently not supported: CI does not compile it and it has not been run.
- **Dialogs on macOS and Linux are held back, not shown.** macOS lets nothing
  outside a file dialog confirm it or choose its path, so the bridge catches
  the page's dialog calls before a window opens and `dialog` answers those.
  The flow the app goes through is the same; the native window is not part of
  it. The dialogs the Rust side opens - the folder picker for automatic
  backups and the import window's file picker - ask the bridge as well
  (`devbridge::pick_folder`, `devbridge::pick_file`); another one added there
  without that would be native and, on macOS, could only be listed, cancelled
  or accepted as it stands.
- **One instance per checkout.** Two sessions on one checkout drive the same
  window. Without `lsof`, and always on Windows, a worktree stays on the ports
  its path gives, so two that land on the same pair share an instance. Two
  servers that start while neither instance listens yet can also pick the same
  pair; the later one then only gets the warning.
- **The test vault is created, never reset.** It is built when the instance
  is new and then keeps what runs put into it. A running instance's database
  cannot be replaced from outside: the app holds `emerald.db` open.
- **First Emerald build takes 5-15 minutes.** Pre-compiled `target/`
  artifacts are not included in this repo; you build locally. Only the first
  build into an empty MCP target dir is expensive — once warm, an unchanged
  MCP start is ~15 s.
- **The window flashes for an instant at startup.** Windows refuses to create
  a window whose rectangle is entirely off-screen and quietly substitutes its
  default position — in the middle of the screen. So the window is born one
  pixel inside the bottom-right corner and moved out of sight as soon as the
  app is up. What you see is a sliver, in the corner, once per app start.
- **Off-screen, not hidden — on purpose.** `visible: false` would be simpler
  and is wrong: WebView2 stops producing frames for a window it treats as
  hidden, so `screenshot` would return a stale or empty image while everything
  else appeared to work. If screenshots ever do come back stale, check that
  `CalculateNativeWinOcclusion` is still in the `--disable-features` list
  (`instance.browser_args`) — Windows classifies a fully off-screen window as
  occluded, and an occluded window stops compositing.
- **`backgroundThrottling` is not the answer.** It exists as a Tauri window
  config key and reads like exactly what this needs, but its own schema says
  *Linux / Windows / Android: Unsupported*. The browser flags are the only
  lever on Windows.
- **On Windows, native dialogs are driven through the window system, not CDP.** File
  pickers and message boxes belong to the app's process, not to the WebView,
  so `snapshot` and `screenshot` do not show them; `dialog` does: it reads
  them, presses their buttons and fills in a file or folder path. The message
  of a task dialog (the modern message box) is drawn rather than made of
  controls and is read through UI Automation via PowerShell, which takes about
  half a second. Windows only. A path the app then refuses - Emerald only
  writes below the user's own folders - comes back as a follow-up dialog with
  the reason in it.
- **"Ready" means the app's page, not the debug port.** The port answers while
  the window is still on `about:blank`; a tool call in that moment waits for
  the real page and otherwise says to retry.
- **Real input first, synthetic as fallback.** `click` and `type_text` send
  input events through CDP and check that they arrived; if the page never saw
  them, the click is dispatched at the element instead and the result says
  so. Seeing that on every click means the real path is not getting through
  to this WebView.
- **Native (macOS) menu items are not exposed via CDP.** The title bar's
  Export button and its export menu are HTML and can be driven.
- **No undo/redo exposed.** Tauri WebView doesn't give CDP control over
  these. The skill works around this by being explicit about state.
