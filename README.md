<p align="center">
  <img src="assets/deepfall.png" width="100%" alt="Deepfall — Computer use with DeepSeek Flash for macOS">
</p>

<p align="center">
  <a href="README.en.md"><strong>English</strong></a>　·　<a href="#安装">安装</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.8.4">下载 0.8.4</a>　·　<a href="#权限和数据">权限</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">反馈</a>
</p>

<h2 align="center">按下 ⌥ 空格，把下一步交给 Mac。</h2>

<p align="center">
  在屏幕顶部的小窗里打字，Deepfall 帮你操作眼前的应用。<br>
  想换个做法，点「改口」。想自己来，点「停止」。
</p>

<p align="center">
  <img src="assets/panel.svg" width="540" alt="Deepfall 的真实悬浮窗。输入计算指令，允许本次操作计算器，读回 456。">
  <br>
  <sub>真实窗口截图轮播，非实时录像　·　<a href="assets/ready.png">待机</a> → <a href="assets/prompt.png">输入</a> → <a href="assets/approval.png">授权</a> → <a href="assets/answer.png">回复</a></sub>
</p>

Deepfall 是 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 的独立社区插件。日常操作从 macOS 原生悬浮窗发起，结果也显示在这里。源码版 0.11.0 起 Deepfall 跑在自己的后台 DSH 进程里，不再依赖打开着的 DSH Web 网页；下载版 0.8.4 仍是 DSH Web 里的插件。当前是 **实验版**，界面和本机快捷指令以中文为主。

## 先试这三句话

| 想做什么 | 可以直接复制的指令 |
| --- | --- |
| 看它操作真实应用 | 用计算器算 38 × 12，读回结果，不看历史。 |
| 跨窗口查词 | 我想用词典查一下 lighthouse，帮我选英汉・汉英词典，再把这个英文词输进去，停在结果页。 |
| 让它操作到一半等你 | 在 Grapher 的新建图形窗口切到 3D 图形，接下来帮我选中球坐标系模板，停在这里，不要创建。 |

计算器示例会清空当前读数，请用标准模式并关闭单位换算。后两例需要提前启用对应词库、打开对应窗口。第一次试用时，建议从不含私人内容的窗口开始。

**中途改口**　执行中点「改口」，也可以再次按快捷键，等旧任务停稳后输入新要求，例如「不用创建，把选中的模板名称告诉我就好」。已做的操作不会自动撤销。按 Esc 只收起输入框，紧急停止请点红色「停止」。

## 安装

需要 macOS 15.4 或更新版本、[Node.js](https://nodejs.org/)（24.22.3 至 24.x 或 26.13.1 及以上）和 pnpm；下载版 0.8.4 还需要 DSH Web。安装包包含 Apple Silicon 和 Intel 两种架构，实机操作仅在 Apple Silicon 上验证过。

以下四步适用于**下载版 0.8.4**，需要 DSH `0.3.0-rc.2`。**当前源码 0.11.0** 是独立进程形态，自带 DSH `0.3.0-rc.3`，不动你全局安装的 DSH，见下方「[源码版 0.11.0](#源码版-0110独立进程)」。

**1. 准备 DSH**　已有匹配版本和 pnpm 的用户直接跳到第二步。首次安装可运行以下命令。

```sh
npm install --global @deepseek-ai/dsh@0.3.0-rc.2 pnpm@11.25.0
```

**2. 下载、校验并安装插件**　先退出正在运行的 DSH Web，再执行以下命令。DSH 会引用本地安装包，请保留下载目录。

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

**3. 开启电脑操作**　在 DSH Web 中配置官方 DeepSeek 账号或 API 密钥，确认 Flash 支持图像输入。进入「插件」，开启「自动电脑操作」。在 Deepfall 的「检查权限」中按提示申请辅助功能和屏幕录制，再点「重新检查」。

**4. 唤出小窗**　保持 DSH Web 运行，按 <kbd>⌥</kbd> + <kbd>空格</kbd>，或点屏幕顶部的 Deepfall。回车发送，⇧ 回车换行。如果快捷键已被占用，试试 ⌃ ⌥ 空格，或在插件设置里点「唤出 Deepfall」。

<details>
<summary><strong>下载版 0.8.4 的启动排查和卸载</strong></summary>

- **没有看到小窗**　确认安装到了 Web 配置。运行 `dsh plugin --profile web list --depth 0`，查找 `dsh-flash-control`。再检查 DSH Web 是否正在本机运行。
- **模型配置不匹配**　使用官方服务地址，让会话标题和摘要跟随当前模型。第三方模型网关目前不支持。
- **权限仍未生效**　按 macOS 的提示重启对应组件，再重新检查权限。预编译的悬浮窗只做了本地签名，未通过 Apple 公证。若系统阻止运行，可以在本机从源码构建。

卸载前先结束悬浮窗对话并退出 DSH Web，再执行以下命令。

```sh
dsh plugin --profile web remove dsh-flash-control
```

</details>

### 源码版 0.11.0（独立进程）

Deepfall 跑在自己的后台 DSH 进程里，有自己的数据目录，和你日常用的 DSH 互不影响。准备好 pnpm 和支持 macOS 15.4 的 Xcode 工具链，在源码目录执行以下命令。请保留生成的安装包。

```sh
app="$HOME/Library/Application Support/Deepfall"
npm ci &&
npm run build &&
npm pack &&
npm install --prefix "$app/host" @deepseek-ai/dsh@0.3.0-rc.3 &&
DSH_HOME="$app/home" "$app/host/node_modules/.bin/dsh" plugin --profile deepfall add "$PWD/dsh-flash-control-0.11.0.tgz" &&
bin/deepfall start
```

- **启动和停止**　`bin/deepfall start` 启动，`bin/deepfall stop` 停止，`bin/deepfall status` 查看是否在运行。启动后按 <kbd>⌥</kbd> + <kbd>空格</kbd> 呼出小窗；在小窗菜单里点「退出 Deepfall」也会一并停掉后台进程。
- **模型账号**　默认沿用日常 DSH 已保存的登录或密钥（`~/.dsh`），所以请先在日常 DSH 里登录过官方 DeepSeek 账号或填过 API 密钥。也可以把密钥存进钥匙串，启动前用环境变量 `DEEPFALL_KEYCHAIN_SERVICE` 指明钥匙串条目名称。
- **系统权限**　在小窗菜单里点「检查系统授权」，按提示在系统设置中允许辅助功能和屏幕录制。源码版不再弹出首次使用说明和逐个应用授权。
- **换路径**　`DEEPFALL_HOME`、`DEEPFALL_HOST`、`DAILY_DSH_HOME`、`DEEPFALL_NODE_DIR` 可分别覆盖数据目录、宿主目录、日常 DSH 目录和 node 所在目录。
- **开机自启（可选）**　按 [`packaging/app.deepfall.host.plist`](packaging/app.deepfall.host.plist) 开头的说明，填好两处路径后放进 `~/Library/LaunchAgents`。它每次登录启动一次，崩溃后不会自动重启。

> Deepfall 干活时请不要同时在日常 DSH 里执行电脑操作，避免共用键鼠互相干扰。

**从旧网页插件迁移**　先结束悬浮窗对话、退出 DSH Web，运行 `dsh plugin --profile web remove dsh-flash-control` 卸掉旧插件，再按上面的步骤安装。旧的插件设置页已取消，授权检查和禁止名单都在小窗菜单里；禁止名单不会自动带过来，请重新添加。

**卸载**　运行 `bin/deepfall stop`；装过开机自启的，再运行 `launchctl bootout gui/$(id -u)/app.deepfall.host` 并删除 `~/Library/LaunchAgents/app.deepfall.host.plist`；最后删除 `~/Library/Application Support/Deepfall`。

## 权限和数据

- 源码版只有一种授权方式：在 macOS 中允许辅助功能和屏幕录制后，Deepfall 默认可直接查看和操作所有应用，也可使用系统键鼠，不再逐个询问。0.8.4 下载版仍按原有的逐个询问处理。
- 不想让它碰的应用，加入**禁止名单**：在小窗设置菜单的「禁止名单」里点正在运行的应用，或从应用程序文件夹选择（0.8.4 下载版也可在插件设置页添加）。名单默认为空，保存在本机配置中，重启后仍有效。加入后立即生效，当前对话里已在操作的应用也会被拦下；移除后立即恢复。Deepfall 始终不操作自己的悬浮窗。
- 小窗用的是独立的私密会话：只装配电脑操作所需的 DSH 官方部件，不带 DSH 普通聊天的提示、预设、规则文件和技能目录，也不读你项目里的 AGENTS.md。
- 模型请求由 DSH 发出。你的指令、应用控件文字和目标窗口截图可能会发送给 DeepSeek。请勿在小窗里输入密码或验证码。涉及保存、发送或删除的操作，建议先让它停在确认前。

## 它怎么做决定

明确的计算和启动应用可以走[本机快捷路径](src/instant.ts)，其余任务交给 Flash 在[控制器](src/control.ts)里一步步完成。程序截图后，悬浮窗会用苹果原生文字识别在本机快速扫一遍这张图，把可点目标的像素坐标附给模型；扫描超时或失败时照常使用原结果。程序报错时，插件会去掉报错里的本机安装路径再交给模型。

点名的 docx、xlsx、pptx 要批量修改时，如果你在本机准备了独立的办公 Python 环境 `~/.local/share/deepfall/office-venv`（装好 python-docx、openpyxl、python-pptx、lxml），Flash 会直接在文件层一次改完；没有这个环境时，仍在应用界面里操作。也可用环境变量 `DEEPFALL_OFFICE_PYTHON` 指向别的 Python。

Flash 可以在一段 [DSH 原生电脑操作程序](https://api-docs.deepseek.com/zh-cn/guides/computer_use/)中串行执行多个动作。插件会检查窗口焦点，并在反复回到相同控件状态时提醒模型核对进度。当前还不能保证每次都能合批，也没有自动联网搜索攻略。

**下载版 0.8.4 的实测范围**　在一台 Mac 上，自动操作选择文稿类型、词典切换词库、Grapher 选中模板、LibreOffice 分行输入并加粗，四项都达到了目标界面。另一次连续查三个词后，后退没有回到第二个词，插件报告了失败。后台点击、跨窗口定位和响应速度仍会波动。

## 一起试试

欢迎[告诉我们哪一步卡住了](https://github.com/kingcharleslzy-ai/deepfall/issues/new)。最有帮助的是一条能重试的指令、应用名称与版本、起始页面、预期结果和实际停留的位置。发截图前请遮住私人内容。

Deepfall 由社区独立维护，与 DeepSeek 和 OpenAI 无官方隶属关系。感谢 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供插件框架与电脑操作能力，以及 [Freefall](https://github.com/walidboulanouar/freefall) 在快捷操作和重复动作反馈方面的启发。保留的上游许可分别见 [DSH](third-party/LICENSE.DSH) 和 [Freefall](third-party/LICENSE.Freefall)，仅适用于各自的上游内容。
