<p align="center">
  <img src="assets/deepfall.png" width="100%" alt="Deepfall — Computer use with DeepSeek Flash for macOS">
</p>

<p align="center">
  <a href="README.md"><strong>简体中文</strong></a>　·　<a href="#install">Install</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0">Download 0.13.0</a>　·　<a href="#permissions-and-data">Privacy</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">Feedback</a>
</p>

<h2 align="center">Tell your Mac what you want. Watch it get there.</h2>

<p align="center">
  <kbd>⌥</kbd> + <kbd>Space</kbd> to talk · Click the whale to type · Move the mouse to take over
</p>

> “Search the web for a seaside sunset. Right-click to save a photo, then put it on the cover of a three-slide weekend itinerary in WPS.”

Watch the search results open, the photo land in Downloads and the slides take shape. Change your mind midway? Say “Make it Qingdao and keep that photo.” Want to fix the title yourself? Take the mouse. After three idle seconds, Deepfall checks the window again before continuing.

**Deepfall** brings [DeepSeek Flash and Computer Use](https://api-docs.deepseek.com/guides/computer_use/) to a small native panel at the top of your Mac. Inspired by OpenAI Skydive, this independent community **DSH plugin** runs a dedicated [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) process alongside your usual setup. **You can install it on a Mac without DSH.**

## Try it

| Try | Say |
| --- | --- |
| Move a result between apps | Calculate 128 × 17 + 36 in Calculator. Put the expression and result in a new TextEdit document. Leave it unsaved. |
| Follow a real link | Visit example.com in the browser, follow the link and tell me the final page title and address. |
| Check the result | In Downloads, create a Weekend folder with Originals and Picks inside. Keep existing items and show me the folder when done. |

**Experimental.** The interface is primarily Chinese. Longer tasks can take several minutes. Complex layouts and window switches can trip up the agent. Start with non-private windows, check results and ask it to pause before consequential actions.

## Install

macOS 15.4 or newer, Apple Silicon or Intel. Hands-on desktop testing used Apple Silicon. No administrator privileges, existing DSH, Homebrew or Node.js installation required.

**1. Paste this in Terminal**

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh
```

The installer checks the package, adds a private Node.js runtime if needed, installs a dedicated DSH host (0.3.0-rc.3) and the plugin, then starts `~/Applications/Deepfall.app`. Allow network access to GitHub, npm, DeepSeek and, if Node is missing, nodejs.org. Rerun the same command to reinstall this version.

**2. Connect DeepSeek**

Deepfall can reuse an official account or API key saved by DSH. Otherwise, get a key from the [DeepSeek platform](https://platform.deepseek.com/api_keys), answer y at the installer prompt and enter the key at the hidden Keychain prompt. API usage may incur charges. Never paste a key into the task box. To set it later or replace it, run this command.

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh -s -- --setup-key
```

**3. Grant permissions**

Choose **检查系统授权** in the Mac menu bar. Grant **DSH Computer Use** Accessibility and Screen Recording, one at a time, then check again. **Deepfall** requests Microphone separately for voice. Typing works without it. The helper retains its official signature. The panel is ad hoc signed and may need fresh permission after an upgrade.

<details>
<summary><strong>Manual install, building from source and other paths</strong></summary>

- **Manual download**　From the [v0.13.0 release page](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0), download `install.sh`, `SHA256SUMS` and `dsh-flash-control-0.13.0.tgz` into one directory and run `sh install.sh --tgz dsh-flash-control-0.13.0.tgz`. The script checks the package against `SHA256SUMS` first.
- **A specific version**　`DEEPFALL_VERSION=x.y.z sh install.sh` installs one release. Without it, the latest release is installed.
- **Build from source**　You need an Xcode toolchain with a macOS 15.4 or newer SDK. In the source directory run `npm ci && npm run build && npm pack`, then `sh packaging/install.sh --tgz dsh-flash-control-0.13.0.tgz`.
- **Other paths**　`DEEPFALL_HOME`, `DEEPFALL_HOST`, `DAILY_DSH_HOME` and `DEEPFALL_NODE_DIR` override the data directory, the host directory, the everyday DSH directory and the directory that holds node.
- **Signing**　The panel is ad hoc signed and has not been notarized by Apple. If macOS blocks it, you can build from source.

</details>

### Everyday use

- **Background job**　macOS (`launchd`) keeps Deepfall's background process: it starts at login and survives closing the terminal. It is not restarted after a crash, and **退出 Deepfall** in the Mac menu bar really quits. Below, `deepfall` means `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`: `start`, `stop` and `status` do what they say, `install` and `uninstall` add or remove the login item, and `run` is the foreground mode the login item uses.
- **Wake shortcut**　The default is <kbd>⌥</kbd> + <kbd>Space</kbd>. If another tool uses it, open **唤醒快捷键** in the Mac menu bar and pick a preset, or choose **录制新快捷键…** and press your own combination. It switches at once and keeps the old shortcut when the new one is taken.
- **Voice and typing**　Listen continuously after wake. About 1.5 seconds of silence ends a phrase for DeepSeek to transcribe and execute. Click the whale to type, Return to send or Shift-Return for a line break. Press the shortcut again or hover and click × to hide the panel and turn off the mic. Active work continues until you click **停止** to stop it.
- **Minimal panel**　The menu offers **查看最近回复** and **复制最近回复** for the latest reply, and a live **光标飞行动画** switch for the pointer animation (off is faster, on is easier to follow) that needs no restart. A plain operation such as one click or one typed line ends with a short receipt.

> While Deepfall is working, do not run computer-use tasks in your everyday DSH at the same time. Both share one keyboard and mouse and would interfere with each other.

**Migrating from the old web plugin**　Versions up to 0.8.4 were a plugin inside DSH Web. End the panel session, quit DSH Web and run `dsh plugin --profile web remove dsh-flash-control` to remove the old plugin, then follow the steps above. The plugin settings page is gone. Permission checks and the block list live in the Mac menu bar. The block list is not carried over, so add your apps again.

**Uninstall**　Run `deepfall stop` and `deepfall uninstall`, then delete `~/Applications/Deepfall.app` and `~/Library/Application Support/Deepfall`.

## Permissions and data

- There is a single consent mode. Once macOS grants Accessibility and Screen Recording, Deepfall may read and control any app and use system input without asking app by app. Voice input also needs microphone access, which you can leave off if you do not use it.
- To keep Deepfall away from an app, add it to the **block list** (禁止名单). In the Mac menu bar, pick a running app or choose one from the Applications folder. The list starts empty, is saved in your local profile and survives restarts. Changes apply immediately, including to apps the current session already uses. Deepfall never operates its own panel.
- The panel runs its own private session. It assembles only the official DSH parts needed for computer use, without the prompts, presets, rules files or skill folders of regular DSH chats, and does not read the AGENTS.md of your projects.
- DSH handles model requests. Instructions, text from app controls and screenshots of target windows may be sent to DeepSeek. With voice input, the recording is also sent to DeepSeek for transcription and the local recording file is deleted right after. Keep passwords and verification codes out of the panel. For consequential actions, ask Deepfall to stop before saving, sending or deleting.

## Under the hood

Some calculator and app-launch requests have [local shortcuts](src/instant.ts). Everything else is carried out step by step by Flash through the [controller](src/control.ts). After a program takes a screenshot, the panel runs a quick local scan of that image with Apple's native text recognition and gives the model pixel coordinates of clickable targets. If the scan times out or fails, the original result is used as is. When a program fails, the plugin strips local install paths from the error before the model sees it.

For batch edits to a named docx, xlsx or pptx, set up a separate office Python environment at `~/.local/share/deepfall/office-venv` with python-docx, openpyxl, python-pptx and lxml. Flash then edits the file directly in one pass. Without it, Deepfall works in the app window. Set `DEEPFALL_OFFICE_PYTHON` to use another Python.

Flash can group actions in a short [native DSH Computer Use program](https://api-docs.deepseek.com/guides/computer_use/). The plugin checks window focus and can flag revisited control states. Batching is opportunistic. Complex interfaces can still lead to repeated attempts.

**Hands-on results for the earlier 0.8.4 release**　On one Mac, Deepfall reached the requested end state in Automator, Dictionary, Grapher and LibreOffice Writer. In a separate three-word lookup, Back failed to return to the second word. Deepfall reported the failure. Background clicks, window changes and response times can still be inconsistent.

## Share a task

[Show us where it got stuck](https://github.com/kingcharleslzy-ai/deepfall/issues/new). A useful report includes the exact instruction, app and version, starting screen, expected result and where the task actually stopped. Remove private content from screenshots.

Deepfall is independent of DeepSeek and OpenAI. Thanks to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) for the plugin and Computer Use infrastructure, and [Freefall](https://github.com/walidboulanouar/freefall) for ideas on shortcuts and repeated-action feedback. The [DSH](third-party/LICENSE.DSH) and [Freefall](third-party/LICENSE.Freefall) notices apply to their respective upstream materials.
