<p align="center">
  <img src="assets/deepfall.png" width="100%" alt="Deepfall — Computer use with DeepSeek Flash for macOS">
</p>

<p align="center">
  <a href="README.md"><strong>简体中文</strong></a>　·　<a href="#install">Install</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.8.4">Download 0.8.4</a>　·　<a href="#permissions-and-data">Privacy</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">Feedback</a>
</p>

<h2 align="center">Press ⌥ Space. Give your Mac a task.</h2>

<p align="center">
  Type in a small panel at the top of your screen. Watch your apps respond.<br>
  Change the instructions mid-task or stop and take over.
</p>

<p align="center">
  <img src="assets/panel.svg" width="540" alt="The macOS panel takes a request, asks for Calculator access and shows the answer, 456.">
  <br>
  <sub>Actual panel screenshots, illustrative timing　·　<a href="assets/ready.png">Ready</a> → <a href="assets/prompt.png">Ask</a> → <a href="assets/approval.png">Allow</a> → <a href="assets/answer.png">Result</a></sub>
</p>

Deepfall is an independent community plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness). Use the native macOS panel to give instructions and read replies without switching to a chat tab. From the 0.11.0 source build on, Deepfall runs in its own background DSH process and no longer needs an open DSH Web page. The 0.8.4 download is still a plugin inside DSH Web. This is an **experimental release**. The panel labels and local command shortcuts are currently in Chinese.

## Try it

| Task | Instruction |
| --- | --- |
| Watch Calculator work | 用计算器算 38 × 12，读回结果，不看历史。 |
| Switch dictionaries | In Dictionary, select the English–Chinese dictionary, look up “lighthouse” and leave the result on screen. |
| Stop before creating anything | In Grapher’s New Graph window, switch to 3D, select Spherical System and stop before creating the graph. |

The first example asks Calculator to multiply 38 by 12 and read the display. It clears the current value. Use standard mode with unit conversion off. For the other examples, enable the dictionary or open the New Graph window first. Start with a window that contains no private data.

**Change your mind**　Click **改口** or press the shortcut again while a task runs. Wait for the previous task to pause, then give new instructions. **停止** stops the task. Esc dismisses the editor. Stopping does not undo completed actions.

## Install

Use macOS 15.4 or later, [Node.js](https://nodejs.org/) 24.22.3 through 24.x or 26.13.1 and above, and pnpm. The 0.8.4 download also needs DSH Web. The panel includes both Apple Silicon and Intel binaries. Desktop operation has been tested on Apple Silicon only.

The four steps below install the **0.8.4 download**, which requires DSH `0.3.0-rc.2`. The **0.11.0 source build** runs as its own process with its own DSH `0.3.0-rc.3` and leaves your global DSH untouched. See [Source build 0.11.0](#source-build-0110-standalone-process) below.

**1. Set up DSH**　Skip this step if you already have the matching CLI and pnpm.

```sh
npm install --global @deepseek-ai/dsh@0.3.0-rc.2 pnpm@11.25.0
```

**2. Download, verify and install**　Quit any running DSH Web instance first. Keep the downloaded archive in place. DSH references the local file.

```sh
dir="$HOME/.local/share/deepfall"
pkg="dsh-flash-control-0.8.4.tgz"
url="https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.8.4"
mkdir -p "$dir" && (
  cd "$dir" &&
  curl -fL "$url/$pkg" -o "$pkg" &&
  echo "dc05e481cd23dbaef89e2dce0e2e915c75cb5c6549fd5998b206ecf331699f12  $pkg" | shasum -a 256 -c - &&
  dsh plugin --profile web add "$PWD/$pkg"
) && dsh web
```

**3. Enable Computer Use**　Configure an official DeepSeek account or API key in DSH Web. Flash must accept image input. Enable Computer Use (自动电脑操作) in Plugins. In Deepfall settings, click **检查权限** to request Accessibility and Screen Recording, then **重新检查** to refresh.

**4. Open the panel**　Keep DSH Web running. Press <kbd>⌥</kbd> + <kbd>Space</kbd> or click Deepfall at the top of the screen. Return sends, Shift + Return inserts a line break. If the shortcut is taken, try Control + Option + Space or **唤出 Deepfall** in settings.

<details>
<summary><strong>Troubleshooting and removal for the 0.8.4 download</strong></summary>

- **Missing panel**　Run `dsh plugin --profile web list --depth 0` and look for `dsh-flash-control`. Confirm DSH Web is running on your Mac.
- **Model configuration**　Use the official endpoint. Leave session titles and summaries on the current model. Third-party gateways are unsupported.
- **Permissions**　Restart the component macOS names if prompted, then recheck permissions. The panel is ad hoc signed and has not been notarized by Apple. If macOS blocks the prebuilt panel, you can build from source.

To uninstall, end the panel session, quit DSH Web and run this command.

```sh
dsh plugin --profile web remove dsh-flash-control
```

</details>

### Source build 0.11.0 (standalone process)

Deepfall runs in its own background DSH process with its own data directory, separate from your everyday DSH. You need pnpm and an Xcode toolchain with a macOS 15.4 or newer SDK. Run these commands from the source directory and keep the resulting archive in place.

```sh
app="$HOME/Library/Application Support/Deepfall"
npm ci &&
npm run build &&
npm pack &&
npm install --prefix "$app/host" @deepseek-ai/dsh@0.3.0-rc.3 &&
DSH_HOME="$app/home" "$app/host/node_modules/.bin/dsh" plugin --profile deepfall add "$PWD/dsh-flash-control-0.11.0.tgz" &&
bin/deepfall start
```

- **Start and stop**　`bin/deepfall start` starts it, `bin/deepfall stop` stops it and `bin/deepfall status` shows whether it is running. Then press <kbd>⌥</kbd> + <kbd>Space</kbd> to open the panel. **退出 Deepfall** in the panel menu also stops the background process.
- **Model account**　By default Deepfall reuses the sign-in or key your everyday DSH has saved (`~/.dsh`), so sign in to an official DeepSeek account or enter an API key there first. You can also keep the key in the keychain and name the keychain item in `DEEPFALL_KEYCHAIN_SERVICE` before starting.
- **System permissions**　Choose **检查系统授权** in the panel menu and grant Accessibility and Screen Recording in System Settings when asked. The source build no longer shows the first-use notice or per-app access prompts.
- **Other paths**　`DEEPFALL_HOME`, `DEEPFALL_HOST`, `DAILY_DSH_HOME` and `DEEPFALL_NODE_DIR` override the data directory, the host directory, the everyday DSH directory and the directory that holds node.
- **Start at login (optional)**　Follow the notes at the top of [`packaging/app.deepfall.host.plist`](packaging/app.deepfall.host.plist): fill in its two paths and place it in `~/Library/LaunchAgents`. It starts once per login and is not restarted after a crash.

> While Deepfall is working, do not run computer-use tasks in your everyday DSH at the same time. Both share one keyboard and mouse and would interfere with each other.

**Migrating from the old web plugin**　End the panel session, quit DSH Web and run `dsh plugin --profile web remove dsh-flash-control` to remove the old plugin, then follow the steps above. The plugin settings page is gone. Permission checks and the block list live in the panel menu. The block list is not carried over, so add your apps again.

**Uninstall**　Run `bin/deepfall stop`. If you set up start at login, also run `launchctl bootout gui/$(id -u)/app.deepfall.host` and delete `~/Library/LaunchAgents/app.deepfall.host.plist`. Finally delete `~/Library/Application Support/Deepfall`.

## Permissions and data

- The source build has a single consent mode. Once macOS grants Accessibility and Screen Recording, Deepfall may read and control any app and use system input without asking app by app. The 0.8.4 download still asks for each app.
- To keep Deepfall away from an app, add it to the **block list** (禁止名单). In the panel's settings menu, pick a running app or choose one from the Applications folder. The 0.8.4 download can also add apps in the plugin settings page. The list starts empty, is saved in your local profile and survives restarts. Changes apply immediately, including to apps the current session already uses. Deepfall never operates its own panel.
- The panel runs its own private session. It assembles only the official DSH parts needed for computer use, without the prompts, presets, rules files or skill folders of regular DSH chats, and does not read the AGENTS.md of your projects.
- DSH handles model requests. Instructions, text from app controls and screenshots of target windows may be sent to DeepSeek. Keep passwords and verification codes out of the panel. For consequential actions, ask Deepfall to stop before saving, sending or deleting.

## Under the hood

Some calculator and app-launch requests have [local shortcuts](src/instant.ts). Everything else is carried out step by step by Flash through the [controller](src/control.ts). After a program takes a screenshot, the panel runs a quick local scan of that image with Apple's native text recognition and gives the model pixel coordinates of clickable targets. If the scan times out or fails, the original result is used as is. When a program fails, the plugin strips local install paths from the error before the model sees it.

For batch edits to a named docx, xlsx or pptx, set up a separate office Python environment at `~/.local/share/deepfall/office-venv` with python-docx, openpyxl, python-pptx and lxml. Flash then edits the file directly in one pass. Without it, Deepfall works in the app window. Set `DEEPFALL_OFFICE_PYTHON` to use another Python.

Flash can group actions in a short [native DSH Computer Use program](https://api-docs.deepseek.com/guides/computer_use/). The plugin checks window focus and can flag revisited control states. Batching is opportunistic. Deepfall does not automatically search the web for instructions.

**Hands-on results for the 0.8.4 download**　On one Mac, Deepfall reached the requested end state in Automator, Dictionary, Grapher and LibreOffice Writer. In a separate three-word lookup, Back failed to return to the second word. Deepfall reported the failure. Background clicks, window changes and response times can still be inconsistent.

## Share a task

[Show us where it got stuck](https://github.com/kingcharleslzy-ai/deepfall/issues/new). A useful report includes the exact instruction, app and version, starting screen, expected result and where the task actually stopped. Remove private content from screenshots.

Deepfall is independent of DeepSeek and OpenAI. Thanks to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) for the plugin and Computer Use infrastructure, and [Freefall](https://github.com/walidboulanouar/freefall) for ideas on shortcuts and repeated-action feedback. The [DSH](third-party/LICENSE.DSH) and [Freefall](third-party/LICENSE.Freefall) notices apply to their respective upstream materials.
