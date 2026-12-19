<h1 align="center">Deepfall</h1>

<h3 align="center">Open-Source macOS Skydive Built & Tuned for DeepSeek</h3>

<p align="center">
  Press <kbd>⌥</kbd> + <kbd>Space</kbd> and say what you want. DeepSeek Flash reads your screen and gets it done across your apps.
</p>

<p align="center">
  <a href="README.md"><strong>简体中文</strong></a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.17.0/Deepfall-0.17.0.dmg"><strong>Download Deepfall-0.17.0.dmg</strong></a>　·　<a href="#install">Install</a>　·　<a href="#permissions-and-privacy">Privacy</a>　·　<a href="#faq">FAQ</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">Feedback</a>
</p>

<p align="center">
  <img src="assets/09-hero-workspace.png" width="100%" alt="Deepfall at work: the panel at the top of the screen shows 执行中 (working) with a red stop button while a browser below searches the web by itself">
</p>

- **Just say it.** Press the shortcut and talk, or click the panel to type. Deepfall clicks, types and checks the result in Chrome, WPS, Finder and any other desktop app.
- **It never fights you for the mouse.** Move, scroll or type in other apps and it keeps working. Touch the app it is operating and it lets go at once. After you have been idle for 3 seconds it rereads the window and carries on.
- **Download and go, and your setup stays as it is.** A `.dmg` of about 3.3 MB: drag it into Applications, open it, and the onboarding installs the background service. Its own background process, its own data folder, no listening ports, and none of the plugins, hooks or patches from your everyday DSH.

> **Experimental.** The interface is mostly Chinese. Longer tasks can take several minutes and complex layouts can still trip it up. Start with windows that hold nothing private, and ask it to stop before consequential actions.

## What's new in 0.17.0

- **The app updates itself, with one click.** Deepfall installed from the `.dmg` now carries [Sparkle 2](https://sparkle-project.org) in-app updates: it checks once when it opens and every 12 hours after. When a new version is out it asks you, and one click on **安装更新** (Install Update) is the whole consent. If a task is running, the upgrade waits until that task is done; the panel says so, and the menu bar menu lets you skip this time. Both the update feed and the download are signature-checked, and anything that does not match is refused.
- **"Check for updates on launch" can be switched off at any time.** It lives in Settings › About & Uninstall › Updates and is on by default. With it off, nothing goes out on its own; press **检查更新** (Check for updates) when you want to look. Installs from the terminal or npm have no built-in updater and keep the manual check, which opens the release page.
- **Window border and pointer animations out of the box.** While it operates an app, the window edge lights up in blue and the pointer flies to the spot it is about to click, so you can see what it is doing. The animator is DSH's own, signed and notarized inside the `.dmg`. To turn it off, switch off **操作时显示蓝框和指针动画** in Settings › Experience; the spot is then marked without motion, a little faster.
- **Fewer needless stops.** A hand resting on the mouse no longer stalls a task. Typing in another window (a password prompt, say) before it has picked the app to operate no longer stops it. A finished task is no longer reported as unchecked, and "open X and do Y" no longer opens an app that does not exist.
- **A failed upgrade can repair itself.** **Retry** after an upgrade error reinstalls the bundled plugin, filling in files missing from a damaged copy. Checking for updates no longer freezes the panel.

<p align="center">
  <img src="assets/v017-settings-experience.png" width="48%" alt="Settings, Experience pane: the first switch, 操作时显示蓝框和指针动画 (show the blue border and pointer animation while operating), is on; its note says the window edge lights up blue and the pointer flies to the spot, and that turning it off only marks the spot, a little faster. Below are the live actions and code drawer switch, the no-microphone hint switch and the four thinking levels">
  <img src="assets/v017-settings-about-update.png" width="48%" alt="Settings, About & Uninstall pane: version 0.17.0, host and panel running, start at login on; under 更新 (Updates), the 启动时自动检查更新 (check for updates on launch) switch is on, with a note that it checks when Deepfall opens and every 12 hours after, a line saying a new version asks you once and waits for the task at hand, and a 检查更新 (Check for updates) button">
</p>

**Upgrading from 0.16.x:** older versions have no built-in updater, so download the 0.17.0 `.dmg` by hand this once (see [Upgrading from an earlier version](#upgrading-from-an-earlier-version) below). From 0.17.0 on, new versions come to you.

## What's new in 0.16.1

- **Permission buttons respond on macOS 27.3.** The permission buttons in the onboarding and Settings open System Settings again every time, and from 27.3 Accessibility lands on Privacy & Security instead of doing nothing.
- **The microphone asks even when opened straight from the disk image.** The first click on the microphone shows the macOS prompt instead of a silent refusal; after a refusal it says where to turn it on, or to type instead.
- **Bluetooth headsets and AirPods no longer get stuck.** When the headset switches to its call mode as the mic opens, the panel picks up the new audio input and keeps listening instead of staying on "listening" forever; if the headset drops and no other microphone is left, it says so and closes the mic.
- **The input box grows with your text.** It grows from one to four lines and then scrolls inside in whole lines, with no half-cut line at the top. Return sends, Shift+Return adds a line.
- **Problems surface on their own.** With the panel collapsed, a failure, a stop that needs your check or a block-list refusal opens it with an orange notice; waiting on a system prompt is shown in the bar too.
- **Another source when a page will not load.** Without a proxy, two failed fetches from the same site in a row make it look for another source instead of retrying the same place.
- **It talks like a person.** Panel notices and replies are a sentence or two in everyday words, without formatting symbols or jargon.

## What's new in 0.16.0

- **Clearer ownership of grants: folder prompts say "Deepfall".** The background process is now started and kept by the signed `Deepfall` app. When it needs to read Desktop, Downloads or Documents, macOS asks on behalf of "Deepfall" with a plain reason, instead of an unfamiliar "node". Start at login and opening the app by hand use the same background process, so one grant covers both.
- **Permission guidance follows your macOS version, and Settings › System Permissions is regrouped.** It tells you where to look on your version: Accessibility before macOS 27, Device Control and Data Access on 27, and from 27.3 macOS may open System & App Protection Override. Each card asks only for the grant you clicked, so Screen Recording no longer pops up Accessibility too. The pane is split into 电脑操作（核心必需） (computer control, required) and 按需使用 (on demand): Calendar and Reminders show their live status, and a Desktop, Downloads and Documents row explains that macOS asks when first needed and leads to System Settings.
- **Steadier computer control.** When the host already returned a whole window's controls after an action, that is used directly instead of reading the same window again. A long web page in the current window can be read as text in parts of about 6000 characters with no extra permission; it says plainly when it read only part, and never returns passwords, input contents or link addresses. A file access that times out or is cancelled no longer counts as your permanent refusal.
- **Steadier upgrades and uninstall.** Reinstalling from the terminal keeps your custom folders, keychain item name and start-at-login switch. Uninstall waits for the background process to exit fully before it removes the data and the keychain item, and only then moves the app to the Trash.
- **A layered standard for computer control.** New abilities go into one of four layers (general desktop actions, general local tools, guarded system interfaces, pluggable extensions) and are changed once at that layer's shared entry, never patched for a single app. The ten rules are in [AGENTS.md](AGENTS.md).

<p align="center">
  <img src="assets/v016-settings-permissions.png" width="48%" alt="Settings, System Permissions pane: the top group, computer control (required), lists Accessibility and Screen Recording for DSH Computer Use, both allowed, with a note to turn it on in Device Control and Data Access; the on-demand group below lists the microphone, Calendar and Reminders for Deepfall, all allowed, and a last row, Desktop, Downloads and Documents, asked by macOS when first needed, with a button to open System Settings">
  <img src="assets/v016-settings-about.png" width="48%" alt="Settings, About & Uninstall pane: version 0.16.0, host and panel running, the computer-use helper not running (normal before any action), start at login on; the Update row says it is the latest version (current v0.16.0)">
</p>

### Upgrading from an earlier version

Download the new `.dmg`, drag `Deepfall` into Applications to replace the old one, then **open the new app once**. It upgrades the background plugin to the same version by itself and keeps your DeepSeek account, custom folders, start-at-login switch and preferences, with no need to go through the onboarding again.

## What's new in 0.15.0

- **Keeps working while you use other apps, and yields at once in its own.** Moving, scrolling or typing in another app no longer stops it. A key press or click in the app it is operating stops it right away, and it rereads the window and continues by itself once you are idle.
- **Steadier and faster.** The panel sets the desktop picture itself: that step takes about 0.3 seconds, with no trip to System Settings. After a pixel click on a self-drawn area such as a web canvas, a fresh screenshot comes straight back, so the next click lands more accurately. False "stuck" reminders are gone.
- **Writes to Calendar and Reminders directly.** Say "remind me to send the report at 9 tomorrow" or "add a meeting on Friday afternoon" and it creates the item in Apple's Reminders or Calendar. The system asks once for each the first time, and a refusal is never asked again. Put Calendar or Reminders on the block list and it will not write to them.
- **Smoother everyday use.** In the input box, <kbd>↑</kbd> and <kbd>↓</kbd> walk the lines you sent in this conversation, and <kbd>↓</kbd> brings back an unsent draft. The menu bar menu keeps favourite instructions; picking one while a task runs only fills the box and does not interrupt the task. Settings › About & Uninstall gains a **检查更新** (Check for updates) button.
- **It never force quits your apps.** It will not use Activity Monitor, the Force Quit window or the command line to kill a desktop app you are using. When an app hangs, it stops and tells you.

## What's new in 0.14.1

- **The real whale icon.** The Dock, Launchpad and Applications now show the deep-blue icon with a bright blue whale.
- **One Deepfall in Spotlight.** The panel carried inside the plugin no longer counts as a second app, so Spotlight and Launchpad list only the one you installed.
- **A slim 2–3 line code strip.** While working, the strip under the panel shows only the latest one to three whole lines of steps and code instead of covering half the screen. It **does not catch the mouse**, so a button under it still gets clicked.
- **Four thinking levels.** Settings › Experience offers Off, Low, Medium and High. Off is the default and the fastest; raise it for complex cross-app tasks. Switching starts a new conversation.
- **A fresh conversation after 10 idle minutes.** A new instruction after a long pause starts clean, so earlier context does not lead it astray.
- **Quit apps stay quit.** An instruction such as "quit Safari" goes through the app's own Quit menu, and the app is not opened again afterwards.

## What's new in 0.14.0

### 1. A native five-step onboarding: no terminal, live permission lights

The first time you open `Deepfall.app`, five steps (Welcome → Connect → Permissions → Wake → Try it) get you going. A new Mac without DSH or Node.js is fine: the onboarding downloads and installs the dedicated background service by itself (usually 1–2 minutes) and leaves your everyday DSH alone. Each permission turns green the moment you allow it in System Settings, with no restart.

<p align="center">
  <img src="assets/v014-onboarding-welcome.png" width="32%" alt="Onboarding Welcome step: the whale icon, Deepfall and three key points">
  <img src="assets/v014-onboarding-permissions.png" width="32%" alt="Onboarding Permissions step: Accessibility and Screen Recording allowed with green lights, the microphone still to allow">
  <img src="assets/v014-onboarding-wake.png" width="32%" alt="Onboarding Wake step: the current shortcut ⌥ Space shown large, five presets below and three tip cards">
</p>

### 2. A native settings window with six panes (<kbd>⌘</kbd> + <kbd>,</kbd>)

Deepfall icon in the menu bar › **设置…** (<kbd>⌘</kbd> + <kbd>,</kbd>). Six panes: **General & Wake** (shortcut, start at login, rerun the onboarding), **DeepSeek Account**, **Permissions**, **App Block List**, **Experience** (pointer animation, code strip, no-microphone hint, thinking level) and **About & Uninstall** (live status, copy diagnostics, one-click full uninstall).

<p align="center">
  <img src="assets/v014-settings-general.png" width="45%" alt="Settings, General & Wake pane: the current shortcut, five presets, record a new shortcut and the start-at-login switch">
  <img src="assets/v014-settings-experience.png" width="45%" alt="Settings, Experience pane: switches for the pointer flight animation, opening the live code drawer by default and the no-microphone hint, and the thinking level with Off, Low, Medium and High, Off selected">
</p>

### 3. One-line live progress and a 2–3 line code strip that clicks pass through

While working, the panel says in one short line what it is doing: looking at the screen, writing action code, clicking. Click the small arrow to open the dark code strip below, which shows the latest one to three whole lines of steps and action code. While a task runs, the strip **does not catch the mouse**: anything Deepfall needs to click under it still gets clicked. When the task ends you can scroll back and select the code.

<p align="center">
  <img src="assets/v014-live-code-drawer.png" width="70%" alt="The panel while working: 正在点击… (clicking) with a red stop button, and the dark code strip below showing three whole lines of steps and action code, with circle 9 on the canvas visible through it">
</p>

### 4. Faster and steadier

Measured on one Mac: clicking 12 circles in order on a web canvas in as little as **11.7 seconds with 0 misclicks**; editing a quantity and a status and totalling amounts in a back-office-style web ledger in **20.6 seconds**; cross-app office work with **0 system prompts**.

## What it can actually do

Say any of these, or paste one into the panel:

| Job | Say |
| --- | --- |
| **Find an image, build slides** | Search the web for a seaside sunset. Right-click to save a photo, then put it on the cover of a three-slide weekend itinerary in WPS. |
| **Do the sums, fill it in** | Calculate 128 × 17 + 36 in Calculator. Put the expression and result in a new TextEdit document. Leave it unsaved. |
| **Click through a web page** | Visit example.com in the browser, follow the link and tell me the final page title and address. |
| **Tidy files** | In Downloads, create a Weekend folder with Originals and Picks inside. Keep existing items and show me the folder when done. |
| **Read the screen and answer** | Look at the window in front of me and tell me which row of the table has the largest amount. |

Changed your mind midway? Say “Make it Qingdao and keep that photo.” Deepfall stops cleanly, rereads the window and continues with the change. Saying 停, 停下 or 取消 stops the task.

## The panel and the menu

There is one slim panel, centred at the top of the screen. It never takes focus or covers your windows.

| State | Screenshot | What is happening |
| --- | --- | --- |
| **Standby** | <img src="assets/01-panel-idle-standby.png" width="400" alt="Standby panel: whale icon, Deepfall, 点击打字 (click to type) and a microphone on the right"> | Click 点击打字 to type. Click the microphone to listen: just talk, and about 1.5 seconds of silence ends the sentence and starts the task. You can keep going sentence after sentence. |
| **Typing** | <img src="assets/02-panel-typing.png" width="400" alt="Typing: the field reads 算一下 19 乘 23 (work out 19 times 23), with send and microphone buttons on the right"> | Press Return or the blue arrow to send, <kbd>⇧</kbd> + Return for a new line, <kbd>Esc</kbd> to leave. |
| **Hide on hover** | <img src="assets/03-panel-hover-fold.png" width="400" alt="On hover, an × appears at the top left of the panel"> | Hover and an × appears at the top left. Click it or press the shortcut again to hide the panel and turn the mic off. **The running task is not affected.** |
| **Short reply bubble** | <img src="assets/05-panel-reply-bubble.png" width="400" alt="A reply bubble below the panel: 19 乘 23 等于 437 (19 times 23 is 437)"> | The answer opens below the panel in one sentence. Pure actions show no bubble, just 已完成 (Done) for 2 seconds. |
| **Menu** | <img src="assets/01-tray-menu.png" width="260" alt="Deepfall menu in the menu bar: wake voice, type an instruction, live actions and code, settings, check permissions, end conversation, quit"> | 唤醒语音 (wake voice), 输入指令 (type), 实时查看操作与代码 (live actions and code), 设置… (<kbd>⌘</kbd> + <kbd>,</kbd>), 检查系统授权 (check permissions), 结束对话 (end conversation), 退出 Deepfall (quit). After a reply, 查看最近回复 and 复制最近回复 show and copy it. |

## More than a wrapper

Anyone can wire a model to screenshots and a mouse. The hard part is making DeepSeek Flash click accurately, move fast and stay out of your way. Deepfall does that with these pieces:

**1. Apple's own vision labels the screen first**
For every screenshot, the panel runs Apple's built-in text recognition on your Mac and turns clickable text and colour blocks into a table with pixel coordinates for Flash. Flash does not have to guess positions, so custom-drawn interfaces and web canvases without standard controls can be clicked accurately too. The scan has a time limit. If it times out or fails, the task simply goes on with the original image.

**2. Speed: work in the background and finish in one pass**
Clicks and typing go to controls by their IDs in the background whenever possible, without pulling apps to the front. The blue border and pointer animation are on by default so you can see where it clicks; switch them off in Settings › Experience for a little more speed. A set of actions on one screen runs as one program and is checked once at the end. Plain calculations and app launches take a local shortcut that skips the model. The session warms up in the background as soon as you open the panel.

**3. Its own process, separate from your everyday DSH**
Deepfall runs its own headless [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) background service, with its own process, data folder and plugin list, kept running by macOS. It loads only the official parts computer use needs. It loads none of the plugins, global hooks, rule files, skills or patches from your everyday DSH, and it does not read AGENTS.md files in your projects. Nothing you do there affects it, and it never touches your files there.

**4. You touch its app, it stops**
The panel uses the system's hardware idle timer to tell whether you are using the keyboard or mouse. That needs no Input Monitoring permission and never reads which keys you press. Using other apps does not interrupt it. When it sees a key press or click in the app it is operating, it stops before the next action and lets go of the keyboard and mouse. After 3 idle seconds it must reread the target window before going on. It never reuses old coordinates or replays input it has already sent.

**5. Privacy and no local ports**
The panel and the background process talk over a private pair of pipes. **No listening ports are opened.** Panel sessions live only in memory and are never written to session files. Voice is checked for speech on your Mac first. Only spoken segments go to DeepSeek for transcription, and local recordings are deleted once transcribed. Local install paths are removed from error messages before they reach the model.

## Install

macOS 15.4 or later, on Apple Silicon or Intel. No administrator rights, and no DSH, Homebrew or Node.js needed first.

### Option 1 (recommended, no terminal): download the `.dmg`

1. From [GitHub Releases](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.17.0), download **[`Deepfall-0.17.0.dmg`](https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.17.0/Deepfall-0.17.0.dmg)** (about 3.3 MB, universal for Apple Silicon and Intel). It is signed with an Apple Developer ID and notarized by Apple, so Gatekeeper opens it without a warning.
2. Open the `.dmg`, drag `Deepfall` into Applications and double-click it.
3. On a first install, follow the five-step onboarding. It installs the dedicated background service over the network (on a new Mac without DSH or Node.js too, usually in 1–2 minutes, without touching your everyday DSH), connects DeepSeek, walks you through the permissions, lets you pick the wake shortcut and ends with a test run. Upgrading from an earlier version only needs the new app opened once; see [Upgrading from an earlier version](#upgrading-from-an-earlier-version).

### Option 2: command line

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.17.0/install.sh | sh
```

The installer checks the release package, installs a Node.js runtime used only by Deepfall if Node is missing, installs the dedicated DSH host (0.3.0-rc.3) and the plugin, then puts `Deepfall.app` in `~/Applications` and opens it. It needs access to GitHub, npm and DeepSeek, plus nodejs.org when Node is missing. Running the same command again reinstalls.

### Connect DeepSeek

If your everyday DSH already has an official sign-in or key, reuse it with one click in the onboarding's Connect step or in the settings window's DeepSeek Account pane. Otherwise get an API key from the [DeepSeek Platform](https://platform.deepseek.com/api_keys) and paste it in. It is stored in your Mac's keychain only after it passes a check. The command-line installer also takes `--setup-key`:

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.17.0/install.sh | sh -s -- --setup-key
```

Deepfall is free and open source. DeepSeek API usage may incur charges. Never paste a key into the panel's input box.

### Permissions

The onboarding's Permissions step takes you to grant **DSH Computer Use** Accessibility and Screen Recording, and each turns green once allowed. Where to find them differs between macOS versions, and the onboarding follows yours. **Deepfall** asks for the microphone separately. Typing works without it. You can check them any time in the settings window's Permissions pane.

<details>
<summary><strong>Manual install, building from source and other paths</strong></summary>

- **Manual download**　From the [v0.17.0 release page](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.17.0), download `install.sh`, `SHA256SUMS` and `dsh-flash-control-0.17.0.tgz` into one directory and run `sh install.sh --tgz dsh-flash-control-0.17.0.tgz`. The script checks the package against `SHA256SUMS` first.
- **A specific version**　`DEEPFALL_VERSION=x.y.z sh install.sh` installs one release. Without it, the latest release is installed.
- **Build from source**　You need an Xcode toolchain with a macOS 15.4 or newer SDK. In the source directory run `npm ci && npm run build && npm pack`, then `sh packaging/install.sh --tgz dsh-flash-control-0.17.0.tgz`. To build your own `.dmg`, run `sh packaging/build-dmg.sh`.
- **Other paths**　`DEEPFALL_HOME`, `DEEPFALL_HOST`, `DAILY_DSH_HOME` and `DEEPFALL_NODE_DIR` override the data directory, the host directory, the everyday DSH directory and the directory that holds node.

</details>

## Everyday controls

| You want to | Do this |
| --- | --- |
| Speak an instruction | Press <kbd>⌥</kbd> + <kbd>Space</kbd> and talk. About 1.5 seconds of silence ends the sentence. |
| Type an instruction | Click the panel, choose **输入指令** in the menu, or double-click Deepfall in Applications. |
| Change your mind midway | Say or send another line. The task is not cancelled. Deepfall continues with the change. |
| Step in yourself | Press a key or click in the app it is operating. Deepfall pauses, then rereads the window and continues after 3 idle seconds; after repeated handoffs it waits longer and, a few times in, waits for you to click 继续 (Continue). Using other apps does not interrupt it. |
| Bring back a sent line | Press <kbd>↑</kbd> or <kbd>↓</kbd> in the input box. This covers the current conversation only and is cleared by 结束对话 (end conversation). |
| Keep a favourite instruction | Choose 收藏最近一条指令 (save the last instruction) in the menu, then pick it from 常用指令 (favourites) to fill the input box. |
| Stop for good | Click **停止** on the panel, or say 停, 停下 or 取消. |
| Watch the code it writes | Click the small arrow on the panel to open the code strip, or tick **实时查看操作与代码** in the menu. |
| Hide the panel and turn the mic off | Press the shortcut again, or click the × that appears at the top left on hover. Work continues. |
| Turn the mic off but keep the panel | Click the microphone icon on the right of the panel, or press <kbd>Esc</kbd> while it is listening. |
| See the last answer again | **查看最近回复** and **复制最近回复** in the menu. |
| Start over with a clean context | **结束对话** in the menu. |
| Change settings | **设置…** in the menu (<kbd>⌘</kbd> + <kbd>,</kbd>). |
| Check for a new version | The `.dmg` app checks on its own; you can also press Settings › About & Uninstall › **检查更新** (Check for updates). A new version asks you, and **安装更新** (Install Update) does the rest. Installs from the terminal or npm open the release page instead. |
| Quit completely | **退出 Deepfall** in the menu. The background process quits too and is not restarted behind your back. |

### Custom wake shortcut

The settings window's General & Wake pane offers five presets: <kbd>⌥</kbd> Space (default), <kbd>⌃</kbd><kbd>⌥</kbd> Space, <kbd>⌘</kbd><kbd>⇧</kbd> Space, <kbd>⌃</kbd><kbd>⌘</kbd> Space and <kbd>⌥</kbd> D. Or click **录制新快捷键…** and press your own combination (it must include ⌘, ⌃ or ⌥; <kbd>Esc</kbd> cancels). If another app already holds the new combination, the old shortcut stays. **恢复默认** puts the default back.

### App block list

For apps you want left alone, such as banking or chat, add them in the settings window's App Block List pane. It applies at once, including to apps the current task already uses, and going around it through the command line is refused too. The list starts empty, is stored on your Mac and survives restarts. Deepfall never operates its own panel.

### About voice

- The mic is on only while the panel is open and shows 正在听 (Listening). Hiding the panel, clicking the microphone icon or locking the screen turns it off at once.
- Speech is detected on your Mac first. Only spoken segments go to DeepSeek for transcription, and the text is then handled exactly like typed input. One segment can last about two minutes.
- Speaking during a task counts as a change of instruction. For a long task in a noisy room, hide the panel. The task keeps running.

### Background service and command line

macOS (`launchd`) keeps Deepfall's background process, started through the signed `Deepfall` app: it starts at login and survives closing the terminal. It is not restarted after a crash. Starting at login can be switched in the General & Wake pane. The command-line entry is `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`:

| Command | What it does |
| --- | --- |
| `deepfall status` | Shows whether the background process, the panel and the computer-use helper are running |
| `deepfall start` / `deepfall stop` | Starts or stops the background process |
| `deepfall uninstall` | Removes the login item |
| `deepfall uninstall --all` | Full uninstall: stops the background process, removes the login item, Deepfall's data folder and its own keychain item. Your everyday DSH is left alone |

**Uninstall**　The easiest way is About & Uninstall › **一键完全卸载…** in the settings window: it stops the background process, removes the login item, Deepfall's data and its own keychain item, and moves the app to the Trash. From the command line, run `deepfall uninstall --all`, then drag `Deepfall.app` to the Trash.

**Batch edits to office files (optional)**　For batch edits to a named docx, xlsx or pptx, set up a separate office Python environment at `~/.local/share/deepfall/office-venv` with python-docx, openpyxl, python-pptx and lxml. Flash then edits the file directly in one pass. Without it, Deepfall works in the app window. Set `DEEPFALL_OFFICE_PYTHON` to use another Python.

## Permissions and privacy

- **One consent.** Once macOS grants Accessibility and Screen Recording, Deepfall may read and control any app without asking app by app. Put apps you want left alone on the block list.
- **What goes to DeepSeek.** Your instructions, text from app controls and screenshots of target windows. With voice, also the recordings of spoken segments. Keep passwords and verification codes out of the panel.
- **What it will not do for you.** Passwords, verification codes, sign-ins and system permission prompts are yours alone. Deleting, paying, sending or installing happens only when your own words say so. It never force quits a desktop app you are using.
- **Desktop, Downloads and Documents.** The first time it needs a file in one of these folders, macOS asks once on behalf of **Deepfall** and shows why. After a refusal, the System Permissions pane leads you to System Settings to turn it back on. It only reads the file you named or the folder you asked it to tidy, and never looks through other folders to test access.
- **Calendar and Reminders.** The first time it creates a reminder or an event, macOS asks once for Reminders and once for Calendar, on behalf of the **Deepfall** panel. After a refusal it does not ask again; you can change it in System Settings at any time.
- **Two touchpoints with your everyday DSH.** Sign-in: when you choose to reuse it, Deepfall reads the sign-in your everyday DSH has saved in order to reach DeepSeek. With its own API key stored, it uses only that. System permissions: Accessibility and Screen Recording are granted to the official DSH Computer Use helper. Beyond these, the two are unrelated.
- **Update checks.** Only a signed version list is downloaded and nothing about you is sent. With **启动时自动检查更新** (check for updates on launch) off, it does not go online to check on its own.
- **Diagnostics stay private.** **复制诊断信息** in the settings window copies only the version, architecture and running state, with no keys, user names or file paths.

> While Deepfall is working, do not run computer-use tasks in your everyday DSH at the same time. One Mac has one keyboard and mouse, and the two would interfere.

## FAQ

**Does it cost anything?**
Deepfall is free and open source. Model calls run on your own DeepSeek account or API key and may incur charges.

**Do I need DSH, Node.js or another plugin first?**
No. Open the `.dmg` and the onboarding installs everything it needs, even on a brand-new Mac.

**Will it clash with the plugins or patches in my everyday DSH?**
No. It is a different process with a different data folder, and it loads none of your plugins, hooks or patches.

**Is it always listening?**
No. The mic is on only while the panel is open and shows 正在听. Hide the panel and it is off. Non-speech audio is dropped on your Mac and never uploaded.

**Why does it stop the moment I touch the keyboard or mouse?**
That is the yield: when you press a key or click in the app it is operating, it will not fight you. After 3 idle seconds it rereads the window and continues. Using other apps does not interrupt it. While the app it is operating is in front, pressing the shortcut to hide the panel is a key press too, so it pauses briefly and then carries on. Click **停止** to stop for good.

**Why did my task end after the screen locked or went to sleep?**
Deepfall stops and turns the mic off when the screen locks or sleeps, and does not resume by itself after you unlock. Give the instruction again. Keep the display awake for long tasks.

**The shortcut clashes with another app.**
Pick another preset in the General & Wake pane, or record your own.

**macOS asks for the microphone again after an upgrade.**
From 0.14.0 the app in the `.dmg` is signed with a Developer ID and notarized by Apple. When upgrading from an earlier, locally signed version, macOS may ask once more. Allow it when asked.

**Is there an English interface?**
Not yet. The interface is mostly Chinese. Instructions in English are understood.

**Upgrading from the web plugin (0.8.4 or earlier)?**
End the conversation, quit DSH Web and run `dsh plugin --profile web remove dsh-flash-control` to remove the old plugin, then follow the steps above. The block list is not carried over, so add your apps again.

## Help make it better

[Show us where it got stuck](https://github.com/kingcharleslzy-ai/deepfall/issues/new). The most useful report has an instruction that can be retried, the app and version, the starting screen, the expected result and where the task actually stopped. Remove private content from screenshots; the text from **复制诊断信息** can be pasted as is. Please read [AGENTS.md](AGENTS.md) before contributing code.

## Credits and licenses

Deepfall is community-maintained and independent of DeepSeek and OpenAI. It is inspired by OpenAI Skydive. Thanks to these projects. Their MIT notices are kept in `third-party/` and apply only to their respective upstream materials:

| Project | What Deepfall borrows | License |
| --- | --- | --- |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | The plugin framework, [Computer Use](https://api-docs.deepseek.com/guides/computer_use/), and the window border and pointer animator shipped with the app | [MIT](third-party/LICENSE.DSH) |
| [Sparkle](https://github.com/sparkle-project/Sparkle) | In-app updates and signature checks for the `.dmg` app | [MIT](third-party/LICENSE.Sparkle) |
| [Freefall](https://github.com/walidboulanouar/freefall) | Ideas for shortcuts and repeated-action feedback, and the settings window layout | [MIT](third-party/LICENSE.Freefall) |
| [Peekaboo](https://github.com/steipete/Peekaboo) | Direct menu invoke, path-based navigation in file dialogs, and restoring the clipboard after a temporary write | [MIT](third-party/LICENSE.Peekaboo) |
| [Cua](https://github.com/trycua/cua) | Menu-bar direct invoke that does nothing when it cannot match | [MIT](third-party/LICENSE.Cua) |
