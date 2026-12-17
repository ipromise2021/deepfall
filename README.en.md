<p align="center">
  <img src="assets/deepfall.png" width="100%" alt="Deepfall — Computer use with DeepSeek Flash for macOS">
</p>

<p align="center">
  <a href="README.md"><strong>简体中文</strong></a>　·　<a href="#install">Install</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.12.0">Download 0.12.0</a>　·　<a href="#permissions-and-data">Privacy</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">Feedback</a>
</p>

<h2 align="center">Press ⌥ Space. Give your Mac a task.</h2>

<p align="center">
  Type in a small panel at the top of your screen, or hold the shortcut and speak. Watch your apps respond.<br>
  Change the instructions mid-task or stop and take over.
</p>

<p align="center">
  <img src="assets/panel.svg" width="540" alt="The macOS panel takes a request, asks for Calculator access and shows the answer, 456.">
  <br>
  <sub>Actual panel screenshots, illustrative timing　·　<a href="assets/ready.png">Ready</a> → <a href="assets/prompt.png">Ask</a> → <a href="assets/approval.png">Allow</a> → <a href="assets/answer.png">Result</a></sub>
</p>

Deepfall is an independent community plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness). Use the native macOS panel to give instructions and read replies without switching to a chat tab. Deepfall runs in its own background DSH process, kept running by macOS. It needs no open DSH Web page and loads none of the plugins, hooks or patches of your everyday DSH. This is an **experimental release**. The panel labels and local command shortcuts are currently in Chinese.

## Try it

| Task | Instruction |
| --- | --- |
| Watch Calculator work | 用计算器算 38 × 12，读回结果，不看历史。 |
| Switch dictionaries | In Dictionary, select the English–Chinese dictionary, look up “lighthouse” and leave the result on screen. |
| Stop before creating anything | In Grapher’s New Graph window, switch to 3D, select Spherical System and stop before creating the graph. |

The first example asks Calculator to multiply 38 by 12 and read the display. It clears the current value. Use standard mode with unit conversion off. For the other examples, enable the dictionary or open the New Graph window first. Start with a window that contains no private data.

**Change your mind**　Click **改口** or press the shortcut again while a task runs. Wait for the previous task to pause, then give new instructions. **停止** stops the task. Esc dismisses the editor. Stopping does not undo completed actions.

## Install

Use macOS 15.4 or later and [Node.js](https://nodejs.org/) 26.13.1 and above, or 24.22.3 and above in the 24.x line. No administrator rights are needed and your global DSH is left untouched. The panel includes both Apple Silicon and Intel binaries. Desktop operation has been tested on Apple Silicon only.

**1. Get Node**　Skip this step if you already have a matching Node.

```sh
brew install node@26
```

**2. Run the installer**

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.12.0/install.sh | sh
```

The script downloads and verifies the release package, installs Deepfall's own DSH host (`0.3.0-rc.3`) and the plugin, copies `Deepfall.app` to `~/Applications`, then registers the background job and starts it. Run it again to upgrade.

**3. Open the panel and check permissions**　Press <kbd>⌥</kbd> + <kbd>Space</kbd>, or double-click `Deepfall.app` in Applications. Choose **检查系统授权** in the panel menu and grant Accessibility and Screen Recording in System Settings when asked. Return sends, Shift + Return inserts a line break.

**Model account**　By default Deepfall reuses the sign-in or key your everyday DSH has saved (`~/.dsh`), so sign in to an official DeepSeek account or enter an API key there first. You can also keep the key in the keychain and name the keychain item in `DEEPFALL_KEYCHAIN_SERVICE` before installing. Deepfall stores only that name, never the key. Third-party gateways are unsupported.

<details>
<summary><strong>Manual install, building from source and other paths</strong></summary>

- **Manual download**　From the [v0.12.0 release page](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.12.0), download `install.sh`, `SHA256SUMS` and `dsh-flash-control-0.12.0.tgz` into one directory and run `sh install.sh --tgz dsh-flash-control-0.12.0.tgz`. The script checks the package against `SHA256SUMS` first.
- **A specific version**　`DEEPFALL_VERSION=x.y.z sh install.sh` installs one release. Without it, the latest release is installed.
- **Build from source**　You need an Xcode toolchain with a macOS 15.4 or newer SDK. In the source directory run `npm ci && npm run build && npm pack`, then `sh packaging/install.sh --tgz dsh-flash-control-0.12.0.tgz`.
- **Other paths**　`DEEPFALL_HOME`, `DEEPFALL_HOST`, `DAILY_DSH_HOME` and `DEEPFALL_NODE_DIR` override the data directory, the host directory, the everyday DSH directory and the directory that holds node.
- **Signing**　The panel is ad hoc signed and has not been notarized by Apple. If macOS blocks it, you can build from source.

</details>

### Everyday use

- **Background job**　macOS (`launchd`) keeps Deepfall's background process: it starts at login and survives closing the terminal. It is not restarted after a crash, and **退出 Deepfall** in the panel menu really quits. Below, `deepfall` means `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`: `start`, `stop` and `status` do what they say, `install` and `uninstall` add or remove the login item, and `run` is the foreground mode the login item uses.
- **Wake shortcut**　The default is <kbd>⌥</kbd> + <kbd>Space</kbd>. If another tool uses it, open **唤醒快捷键** in the panel menu and pick a preset, or choose **录制新快捷键…** and press your own combination. It switches at once and keeps the old shortcut when the new one is taken.
- **Voice input**　Click the microphone in the panel to speak and click again to send, or hold the wake shortcut for more than 0.35 seconds, speak and release. The recording is transcribed by DeepSeek's official cloud service and then carried out. No speech model is installed locally and no listening port is opened. One recording can last up to 120 seconds. macOS asks for microphone access on first use. Because the app is ad hoc signed, you need to allow it once more after an upgrade.
- **Minimal panel**　The menu offers **查看最近回复** and **复制最近回复** for the latest reply, and a live **光标飞行动画** switch for the pointer animation (off is faster, on is easier to follow) that needs no restart. A plain operation such as one click or one typed line ends with a short receipt.

> While Deepfall is working, do not run computer-use tasks in your everyday DSH at the same time. Both share one keyboard and mouse and would interfere with each other.

**Migrating from the old web plugin**　Versions up to 0.8.4 were a plugin inside DSH Web. End the panel session, quit DSH Web and run `dsh plugin --profile web remove dsh-flash-control` to remove the old plugin, then follow the steps above. The plugin settings page is gone. Permission checks and the block list live in the panel menu. The block list is not carried over, so add your apps again.

**Uninstall**　Run `deepfall stop` and `deepfall uninstall`, then delete `~/Applications/Deepfall.app` and `~/Library/Application Support/Deepfall`.

## Permissions and data

- There is a single consent mode. Once macOS grants Accessibility and Screen Recording, Deepfall may read and control any app and use system input without asking app by app. Voice input also needs microphone access, which you can leave off if you do not use it.
- To keep Deepfall away from an app, add it to the **block list** (禁止名单). In the panel's settings menu, pick a running app or choose one from the Applications folder. The list starts empty, is saved in your local profile and survives restarts. Changes apply immediately, including to apps the current session already uses. Deepfall never operates its own panel.
- The panel runs its own private session. It assembles only the official DSH parts needed for computer use, without the prompts, presets, rules files or skill folders of regular DSH chats, and does not read the AGENTS.md of your projects.
- DSH handles model requests. Instructions, text from app controls and screenshots of target windows may be sent to DeepSeek. With voice input, the recording is also sent to DeepSeek for transcription and the local recording file is deleted right after. Keep passwords and verification codes out of the panel. For consequential actions, ask Deepfall to stop before saving, sending or deleting.

## Under the hood

Some calculator and app-launch requests have [local shortcuts](src/instant.ts). Everything else is carried out step by step by Flash through the [controller](src/control.ts). After a program takes a screenshot, the panel runs a quick local scan of that image with Apple's native text recognition and gives the model pixel coordinates of clickable targets. If the scan times out or fails, the original result is used as is. When a program fails, the plugin strips local install paths from the error before the model sees it.

For batch edits to a named docx, xlsx or pptx, set up a separate office Python environment at `~/.local/share/deepfall/office-venv` with python-docx, openpyxl, python-pptx and lxml. Flash then edits the file directly in one pass. Without it, Deepfall works in the app window. Set `DEEPFALL_OFFICE_PYTHON` to use another Python.

Flash can group actions in a short [native DSH Computer Use program](https://api-docs.deepseek.com/guides/computer_use/). The plugin checks window focus and can flag revisited control states. Batching is opportunistic. Deepfall does not automatically search the web for instructions.

**Hands-on results for the earlier 0.8.4 release**　On one Mac, Deepfall reached the requested end state in Automator, Dictionary, Grapher and LibreOffice Writer. In a separate three-word lookup, Back failed to return to the second word. Deepfall reported the failure. Background clicks, window changes and response times can still be inconsistent.

## Share a task

[Show us where it got stuck](https://github.com/kingcharleslzy-ai/deepfall/issues/new). A useful report includes the exact instruction, app and version, starting screen, expected result and where the task actually stopped. Remove private content from screenshots.

Deepfall is independent of DeepSeek and OpenAI. Thanks to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) for the plugin and Computer Use infrastructure, and [Freefall](https://github.com/walidboulanouar/freefall) for ideas on shortcuts and repeated-action feedback. The [DSH](third-party/LICENSE.DSH) and [Freefall](third-party/LICENSE.Freefall) notices apply to their respective upstream materials.
