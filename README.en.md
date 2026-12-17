<h1 align="center">Deepfall</h1>

<h3 align="center">Open-Source macOS Skydive Built & Tuned for DeepSeek</h3>

<p align="center">
  Press <kbd>⌥</kbd> + <kbd>Space</kbd> and say what you want. DeepSeek Flash reads your screen and gets it done across your apps.
</p>

<p align="center">
  <a href="README.md"><strong>简体中文</strong></a>　·　<a href="#install">Install</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0">Download 0.13.0</a>　·　<a href="#permissions-and-privacy">Privacy</a>　·　<a href="#faq">FAQ</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">Feedback</a>
</p>

<p align="center">
  <img src="assets/09-hero-workspace.png" width="100%" alt="Deepfall at work: the panel at the top of the screen shows 执行中 (working) with a red stop button while a browser below searches the web by itself">
</p>

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh
```

- **Just say it.** Press the shortcut and talk, or click the panel to type. Deepfall clicks, types and checks the result in Chrome, WPS, Finder and any other desktop app.
- **It never fights you for the mouse.** Touch the keyboard or mouse while it works and it pauses at once. After you have been idle for 3 seconds it rereads the window and carries on.
- **It leaves your setup alone.** Its own background process, its own data folder, no listening ports. No Node, Homebrew or DSH needed first, and it loads none of the plugins, hooks or patches from your everyday DSH.

> **Experimental.** The interface is mostly Chinese. Longer tasks can take several minutes and complex layouts can still trip it up. Start with windows that hold nothing private, and ask it to stop before consequential actions.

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

## The panel and its settings, state by state

There is one small bar at the top centre of the screen. It never takes focus or covers your windows. Every setting lives under the Deepfall icon in the Mac menu bar.

| State | Screenshot | What is happening |
| --- | --- | --- |
| **Standby** (188×34) | <img src="assets/01-panel-idle-standby.png" width="400" alt="The standby panel: whale icon, Deepfall, 点击打字 and a microphone on the right"> | The panel when it is open and not listening. Click 点击打字 (click to type) to type, or click the microphone on the right and just talk. About 1.5 seconds of silence ends a sentence and starts the work. Keep going sentence after sentence. |
| **Typing** (232×34) | <img src="assets/02-panel-typing.png" width="400" alt="Typing: the input holds a short instruction, with a send button and the microphone on the right"> | Click the panel to type. Return or the blue arrow sends, <kbd>⇧</kbd> + Return adds a line, <kbd>Esc</kbd> leaves. |
| **Hover to hide** | <img src="assets/03-panel-hover-fold.png" width="400" alt="A close button at the top left of the panel on hover"> | Hover and an × appears at the top left. Click it or press the shortcut again to hide the panel and turn the mic off. **Work in progress keeps going.** |
| **Working, with one-click stop** | <img src="assets/04-panel-running.png" width="400" alt="Working: a moving waveform and 执行中 on the left, the microphone and a red 停止 button on the right"> | While a task runs, the waveform moves and the panel shows 执行中 (working). Click the red **停止** (stop) on the right, or say 停, 停下 or 取消, to stop. You can also just say what to change. |
| **Short reply** | <img src="assets/05-panel-reply-bubble.png" width="400" alt="A reply expanded below the panel: 19 乘 23 等于 437."> | Ask a question and the answer opens right below the bar in one short line. This one answers “what is 19 times 23”. |
| **Menu bar** | <img src="assets/06-panel-menu-settings.png" width="400" alt="The Deepfall menu open in the Mac menu bar, with the panel on the left"> | Hide and turn the mic off (or wake voice), type an instruction, wake shortcut, view and copy the latest reply, block list, pointer animation, permission check, end the conversation, quit Deepfall. |
| **Change the shortcut** | <img src="assets/07-panel-hotkey-submenu.png" width="400" alt="The wake shortcut submenu: five presets, record a new shortcut and restore the default"> | Pick one of five presets, or choose 录制新快捷键… and press your own. It applies at once. |
| **Reply and permission check** | <img src="assets/08-panel-perms-check.png" width="400" alt="A reply expanded below the panel saying Accessibility and Screen Recording are on and voice also needs the microphone"> | Answers and notices open below the bar, then close after 24 seconds. This one is the result of 检查系统授权 (check system permissions): it tells you what is already granted and what is still missing. A plain operation shows no bubble, only 已完成 (Done) for 2 seconds. |
| **Block list** | <img src="assets/08b-panel-blocklist-submenu.png" width="400" alt="The block list submenu: empty by default, add a running app, choose from the Applications folder"> | Empty by default, so every app is allowed. Add any app you want left alone from 添加正在运行的应用 or 从应用程序文件夹选择… and it takes effect immediately. |

## Why this is more than a wrapper

Wiring a model to screenshots and a mouse is easy. Making DeepSeek Flash accurate, fast and polite is the work. Here is what Deepfall does for that.

**1. Apple's native vision labels the screen first**
After every screenshot, the panel runs Apple's built-in text recognition on your Mac and hands Flash a table of clickable text and colour blocks with their pixel coordinates. Flash does not have to guess positions, so custom-drawn interfaces and web canvases without standard controls are still clickable. The scan has a time limit. If it runs out or fails, the original screenshot is used as is.

**2. Speed: stay in the background, finish in one go**
Deepfall prefers clicking and typing by control number in the background, without pulling apps to the front. The pointer flight animation is off by default, so a click does not wait for the pointer to travel. A group of actions on one screen runs as a single program with one check at the end. Clear-cut sums and app launches take a local shortcut with no model wait. The session warms up the moment you open the panel.

**3. Its own process, separate from your everyday DSH**
Deepfall ships a dedicated headless [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) background process with its own data folder and its own plugin list, kept by macOS. It assembles only the official parts that computer use needs. It loads none of your everyday DSH plugins, global hooks, rules files, skills or patches, and does not read the AGENTS.md of your projects. Whatever you do over there cannot break it, and it changes nothing over there.

**4. You move, it stops**
The panel watches the system's hardware idle timers to tell whether you are using the keyboard or mouse. That needs no Input Monitoring permission and never sees which keys you press. When you step in, Deepfall settles and releases the keyboard and mouse before the next action goes out. After 3 idle seconds it must reread the target window before continuing. It never reuses old coordinates and never replays input it already sent.

**5. Privacy and no local ports**
The panel and the background process talk over a private pair of pipes. **Nothing listens on a port.** The panel's session lives in memory and writes no session file. Voice is checked for speech on your Mac first. Only spoken segments go to DeepSeek for transcription, and the local recording is deleted right after. Local install paths are stripped from program errors before the model sees them.

## Install

macOS 15.4 or newer, Apple Silicon or Intel (hands-on testing used Apple Silicon). No administrator rights, and no existing DSH, Homebrew or Node.js required.

**1. Paste this in Terminal**

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh
```

The installer checks the package, adds a private Node.js runtime for Deepfall if none is found, installs a dedicated DSH host (0.3.0-rc.3) and the plugin, then puts `Deepfall.app` in `~/Applications` and starts it. Allow network access to GitHub, npm and DeepSeek, plus nodejs.org when Node is missing. Rerun the same command to reinstall.

**2. Connect DeepSeek**

If your everyday DSH already has an official sign-in or key, Deepfall reuses it and you are done. Otherwise get a key from the [DeepSeek platform](https://platform.deepseek.com/api_keys), answer y when the installer offers to store it in the Keychain and paste it at the hidden prompt. To set or replace it later:

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh -s -- --setup-key
```

Deepfall is free and open source. DeepSeek API usage may incur charges. Never paste a key into the panel's input box.

**3. Grant permissions**

Click the Deepfall icon in the Mac menu bar and choose **检查系统授权**. Grant **DSH Computer Use** Accessibility and Screen Recording, one at a time, then check again. **Deepfall** asks for the microphone separately. Typing works without it.

<details>
<summary><strong>Manual install, building from source and other paths</strong></summary>

- **Manual download**　From the [v0.13.0 release page](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0), download `install.sh`, `SHA256SUMS` and `dsh-flash-control-0.13.0.tgz` into one directory and run `sh install.sh --tgz dsh-flash-control-0.13.0.tgz`. The script checks the package against `SHA256SUMS` first.
- **A specific version**　`DEEPFALL_VERSION=x.y.z sh install.sh` installs one release. Without it, the latest release is installed.
- **Build from source**　You need an Xcode toolchain with a macOS 15.4 or newer SDK. In the source directory run `npm ci && npm run build && npm pack`, then `sh packaging/install.sh --tgz dsh-flash-control-0.13.0.tgz`.
- **Other paths**　`DEEPFALL_HOME`, `DEEPFALL_HOST`, `DAILY_DSH_HOME` and `DEEPFALL_NODE_DIR` override the data directory, the host directory, the everyday DSH directory and the directory that holds node.
- **Signing**　The panel is ad hoc signed and has not been notarized by Apple. If macOS blocks it, you can build from source. macOS may ask for the microphone again after an upgrade.

</details>

## Everyday controls

| You want to | Do this |
| --- | --- |
| Speak an instruction | Press <kbd>⌥</kbd> + <kbd>Space</kbd> and talk. About 1.5 seconds of silence ends the sentence. |
| Type an instruction | Click the panel, choose **输入指令** in the menu, or double-click Deepfall in Applications. |
| Change your mind midway | Say or send another line. The task is not cancelled. Deepfall continues with the change. |
| Step in yourself | Just use the keyboard or mouse. Deepfall pauses, then rereads the window and continues after 3 idle seconds. |
| Stop for good | Click **停止** on the panel, or say 停, 停下 or 取消. |
| Hide the panel and turn the mic off | Press the shortcut again, or click the × that appears at the top left on hover. Work continues. |
| Turn the mic off but keep the panel | Click the microphone icon on the right of the panel, or press <kbd>Esc</kbd> while it is listening. |
| See the last answer again | **查看最近回复** and **复制最近回复** in the menu. |
| Start over with a clean context | **结束对话** in the menu. |
| Quit completely | **退出 Deepfall** in the menu. The background process quits too and is not restarted behind your back. |

### Custom wake shortcut

**唤醒快捷键** in the menu offers five presets: <kbd>⌥</kbd> Space (default), <kbd>⌃</kbd><kbd>⌥</kbd> Space, <kbd>⌘</kbd><kbd>⇧</kbd> Space, <kbd>⌃</kbd><kbd>⌘</kbd> Space and <kbd>⌥</kbd> D. Or choose **录制新快捷键…** and press your own combination (it must include ⌘, ⌃ or ⌥; <kbd>Esc</kbd> cancels). If another app already holds the new combination, the old shortcut stays. **恢复默认** puts the default back.

### Block list

For apps you want left alone, such as banking or chat, open **禁止名单** in the menu and pick from **添加正在运行的应用**, or use **从应用程序文件夹选择…**. It applies at once, including to apps the current task already uses, and going around it through the command line is refused too. Click an app in the list to remove it. The list starts empty, is stored on your Mac and survives restarts. Deepfall never operates its own panel.

### About voice

- The mic is on only while the panel is open and shows 正在听 (Listening). Hiding the panel, clicking the microphone icon or locking the screen turns it off at once.
- Speech is detected on your Mac first. Only spoken segments go to DeepSeek for transcription, and the text is then handled exactly like typed input. One segment can last about two minutes.
- Speaking during a task counts as a change of instruction. For a long task in a noisy room, hide the panel. The task keeps running.

### Pointer flight animation

**光标飞行动画** in the menu is off by default, which is fastest. Turn it on to see where Deepfall clicks. It switches at once with no restart.

### Background service and command line

macOS (`launchd`) keeps Deepfall's background process: it starts at login and survives closing the terminal. It is not restarted after a crash. The command-line entry is `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`:

| Command | What it does |
| --- | --- |
| `deepfall status` | Shows whether the background process, the panel and the computer-use helper are running |
| `deepfall start` / `deepfall stop` | Starts or stops the background process |
| `deepfall install` / `deepfall uninstall` | Adds or removes the login item |

**Uninstall**　Run `deepfall stop` and `deepfall uninstall`, then delete `~/Applications/Deepfall.app` and `~/Library/Application Support/Deepfall`.

**Batch edits to office files (optional)**　For batch edits to a named docx, xlsx or pptx, set up a separate office Python environment at `~/.local/share/deepfall/office-venv` with python-docx, openpyxl, python-pptx and lxml. Flash then edits the file directly in one pass. Without it, Deepfall works in the app window. Set `DEEPFALL_OFFICE_PYTHON` to use another Python.

## Permissions and privacy

- **One consent.** Once macOS grants Accessibility and Screen Recording, Deepfall may read and control any app without asking app by app. Put apps you want left alone on the block list.
- **What goes to DeepSeek.** Your instructions, text from app controls and screenshots of target windows. With voice, also the recordings of spoken segments. Keep passwords and verification codes out of the panel.
- **What it will not do for you.** Passwords, verification codes, sign-ins and system permission prompts are yours alone. Deleting, paying, sending or installing happens only when your own words say so.
- **Two touchpoints with your everyday DSH.** Sign-in: without a key of its own, Deepfall reads the sign-in your everyday DSH has saved in order to reach DeepSeek. After `--setup-key` it uses only its own. System permissions: Accessibility and Screen Recording are granted to the official DSH Computer Use helper. Beyond these, the two are unrelated.

> While Deepfall is working, do not run computer-use tasks in your everyday DSH at the same time. One Mac has one keyboard and mouse, and the two would interfere.

## FAQ

**Does it cost anything?**
Deepfall is free and open source. Model calls run on your own DeepSeek account or API key and may incur charges.

**Do I need DSH or another plugin first?**
No. One command installs everything it needs, even on a brand-new Mac.

**Will it clash with the plugins or patches in my everyday DSH?**
No. It is a different process with a different data folder, and it loads none of your plugins, hooks or patches.

**Is it always listening?**
No. The mic is on only while the panel is open and shows 正在听. Hide the panel and it is off. Non-speech audio is dropped on your Mac and never uploaded.

**Why does it stop the moment I touch the keyboard or mouse?**
That is the yield: it will not fight you. After 3 idle seconds it rereads the window and continues. Pressing the shortcut to hide the panel is a key press too, so it pauses briefly and then carries on. Click **停止** to stop for good.

**Why did my task end after the screen locked or went to sleep?**
Deepfall stops and turns the mic off when the screen locks or sleeps, and does not resume by itself after you unlock. Give the instruction again. Keep the display awake for long tasks.

**The shortcut clashes with another app.**
Pick another preset under **唤醒快捷键**, or record your own.

**macOS refuses to open it, or asks for the microphone again after an upgrade.**
The panel is ad hoc signed and not notarized by Apple. You can build from source. After an upgrade, allow the microphone again when asked.

**Is there an English interface?**
Not yet. The interface is mostly Chinese. Instructions in English are understood.

**Upgrading from the web plugin (0.8.4 or earlier)?**
End the conversation, quit DSH Web and run `dsh plugin --profile web remove dsh-flash-control` to remove the old plugin, then follow the steps above. The block list is not carried over, so add your apps again.

## Help make it better

[Show us where it got stuck](https://github.com/kingcharleslzy-ai/deepfall/issues/new). The most useful report has an instruction that can be retried, the app and version, the starting screen, the expected result and where the task actually stopped. Remove private content from screenshots. Please read [AGENTS.md](AGENTS.md) before contributing code.

Deepfall is community-maintained and independent of DeepSeek and OpenAI. It is inspired by OpenAI Skydive. Thanks to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) for the plugin framework and [Computer Use](https://api-docs.deepseek.com/guides/computer_use/), and to [Freefall](https://github.com/walidboulanouar/freefall) for ideas on shortcuts and repeated-action feedback. The [DSH](third-party/LICENSE.DSH) and [Freefall](third-party/LICENSE.Freefall) notices apply to their respective upstream materials.
