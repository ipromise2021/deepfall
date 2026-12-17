<p align="center">
  <img src="assets/deepfall.png" width="100%" alt="Deepfall — Computer use with DeepSeek Flash for macOS">
</p>

<p align="center">
  <a href="README.en.md"><strong>English</strong></a>　·　<a href="#安装">安装</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.12.0">下载 0.12.0</a>　·　<a href="#权限和数据">权限</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">反馈</a>
</p>

<h2 align="center">按下 ⌥ 空格，把下一步交给 Mac。</h2>

<p align="center">
  在屏幕顶部的小窗里打字，Deepfall 帮你操作眼前的应用。<br>
  也可以按住快捷键直接说。想换个做法，点「改口」。想自己来，点「停止」。
</p>

<p align="center">
  <img src="assets/panel.svg" width="540" alt="Deepfall 的真实悬浮窗。输入计算指令，允许本次操作计算器，读回 456。">
  <br>
  <sub>真实窗口截图轮播，非实时录像　·　<a href="assets/ready.png">待机</a> → <a href="assets/prompt.png">输入</a> → <a href="assets/approval.png">授权</a> → <a href="assets/answer.png">回复</a></sub>
</p>

Deepfall 是 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 的独立社区插件。日常操作从 macOS 原生悬浮窗发起，结果也显示在这里。Deepfall 跑在自己的后台 DSH 进程里，由系统在后台托管，不需要打开 DSH 网页，也不带你日常 DSH 里的插件、钩子和补丁。当前是 **实验版**，界面和本机快捷指令以中文为主。

## 先试这三句话

| 想做什么 | 可以直接复制的指令 |
| --- | --- |
| 看它操作真实应用 | 用计算器算 38 × 12，读回结果，不看历史。 |
| 跨窗口查词 | 我想用词典查一下 lighthouse，帮我选英汉・汉英词典，再把这个英文词输进去，停在结果页。 |
| 让它操作到一半等你 | 在 Grapher 的新建图形窗口切到 3D 图形，接下来帮我选中球坐标系模板，停在这里，不要创建。 |

计算器示例会清空当前读数，请用标准模式并关闭单位换算。后两例需要提前启用对应词库、打开对应窗口。第一次试用时，建议从不含私人内容的窗口开始。

**中途改口**　执行中点「改口」，也可以再次按快捷键，等旧任务停稳后输入新要求，例如「不用创建，把选中的模板名称告诉我就好」。已做的操作不会自动撤销。按 Esc 只收起输入框，紧急停止请点红色「停止」。

## 安装

需要 macOS 15.4 或更新版本和 [Node.js](https://nodejs.org/)（26.13.1 及以上，或 24.22.3 以上的 24.x）。不需要管理员权限，也不改动你全局安装的 DSH。安装包包含 Apple Silicon 和 Intel 两种架构，实机操作仅在 Apple Silicon 上验证过。

**1. 准备 Node**　已有符合版本的 Node 可跳过。

```sh
brew install node@26
```

**2. 一键安装**

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.12.0/install.sh | sh
```

脚本会下载并校验发布包，装好 Deepfall 专用的 DSH 宿主（`0.3.0-rc.3`）和插件，把 `Deepfall.app` 放进 `~/Applications`，再交给系统在后台托管并启动。重跑一次即为升级。

**3. 呼出小窗并检查授权**　按 <kbd>⌥</kbd> + <kbd>空格</kbd>，或双击“应用程序”里的 `Deepfall.app`。在小窗菜单点「检查系统授权」，按提示在系统设置中允许辅助功能和屏幕录制。回车发送，⇧ 回车换行。

**模型账号**　默认沿用日常 DSH 已保存的登录或密钥（`~/.dsh`），所以请先在日常 DSH 里登录过官方 DeepSeek 账号或填过 API 密钥。也可以把密钥存进钥匙串，安装前用环境变量 `DEEPFALL_KEYCHAIN_SERVICE` 指明钥匙串条目名称；Deepfall 只记这个名称，不保存密钥本身。第三方模型网关目前不支持。

<details>
<summary><strong>手动安装、从源码构建、换路径</strong></summary>

- **手动下载发布包**　从 [v0.12.0 发布页](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.12.0) 下载 `install.sh`、`SHA256SUMS` 和 `dsh-flash-control-0.12.0.tgz` 到同一个目录，运行 `sh install.sh --tgz dsh-flash-control-0.12.0.tgz`。脚本会先按 `SHA256SUMS` 校验安装包。
- **指定版本**　`DEEPFALL_VERSION=x.y.z sh install.sh` 安装某一个发布版本；不指定时安装最新发布版本。
- **从源码构建**　需要支持 macOS 15.4 的 Xcode 工具链。在源码目录运行 `npm ci && npm run build && npm pack`，再运行 `sh packaging/install.sh --tgz dsh-flash-control-0.12.0.tgz`。
- **换路径**　`DEEPFALL_HOME`、`DEEPFALL_HOST`、`DAILY_DSH_HOME`、`DEEPFALL_NODE_DIR` 可分别覆盖数据目录、宿主目录、日常 DSH 目录和 node 所在目录。
- **签名**　悬浮窗只做了本地签名，未通过 Apple 公证。若系统阻止运行，可以在本机从源码构建。

</details>

### 日常使用

- **后台托管**　Deepfall 的后台进程由系统（`launchd`）托管：登录后自动启动，关掉终端也不会退出；崩溃后不会自动重启，在小窗菜单点「退出 Deepfall」就是真的退出。下文的 `deepfall` 指 `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`：`start` 启动，`stop` 停止，`status` 查看状态，`install` 和 `uninstall` 安装或移除开机自启，`run` 是给系统托管用的前台运行。
- **唤醒快捷键**　默认 <kbd>⌥</kbd> + <kbd>空格</kbd>。和别的工具冲突时，在小窗菜单的「唤醒快捷键」里选一个预设，或点「录制新快捷键…」按下自己的组合；立即生效，组合已被占用时保留原来的。
- **语音输入**　点小窗上的麦克风说话，再点一次发送；或按住唤醒快捷键超过 0.35 秒说话，松手后自动转成文字并执行。录音发给 DeepSeek 官方云端识别，本机不装语音模型，也不开任何监听端口；单次最长 120 秒。第一次使用需要允许 macOS 的麦克风权限；因为只做了本地签名，升级后需要重新允许一次。
- **极简小窗**　菜单里可以「查看最近回复」「复制最近回复」，也可以随时开关「光标飞行动画」（关掉更快，打开更直观），不用重启。只是点一下、输一段这类纯操作，做完只给一个简短回执。

> Deepfall 干活时请不要同时在日常 DSH 里执行电脑操作，避免共用键鼠互相干扰。

**从旧网页插件迁移**　0.8.4 及更早版本是 DSH Web 里的插件。先结束悬浮窗对话、退出 DSH Web，运行 `dsh plugin --profile web remove dsh-flash-control` 卸掉旧插件，再按上面的步骤安装。旧的插件设置页已取消，授权检查和禁止名单都在小窗菜单里；禁止名单不会自动带过来，请重新添加。

**卸载**　依次运行 `deepfall stop` 和 `deepfall uninstall`，再删除 `~/Applications/Deepfall.app` 和 `~/Library/Application Support/Deepfall`。

## 权限和数据

- 只有一种授权方式：在 macOS 中允许辅助功能和屏幕录制后，Deepfall 默认可直接查看和操作所有应用，也可使用系统键鼠，不再逐个询问。语音输入另需麦克风权限，不用语音可以不给。
- 不想让它碰的应用，加入**禁止名单**：在小窗设置菜单的「禁止名单」里点正在运行的应用，或从应用程序文件夹选择。名单默认为空，保存在本机配置中，重启后仍有效。加入后立即生效，当前对话里已在操作的应用也会被拦下；移除后立即恢复。Deepfall 始终不操作自己的悬浮窗。
- 小窗用的是独立的私密会话：只装配电脑操作所需的 DSH 官方部件，不带 DSH 普通聊天的提示、预设、规则文件和技能目录，也不读你项目里的 AGENTS.md。
- 模型请求由 DSH 发出。你的指令、应用控件文字和目标窗口截图可能会发送给 DeepSeek；使用语音输入时，录音也会发送给 DeepSeek 转成文字，本机的录音文件识别后即删除。请勿在小窗里输入密码或验证码。涉及保存、发送或删除的操作，建议先让它停在确认前。

## 它怎么做决定

明确的计算和启动应用可以走[本机快捷路径](src/instant.ts)，其余任务交给 Flash 在[控制器](src/control.ts)里一步步完成。程序截图后，悬浮窗会用苹果原生文字识别在本机快速扫一遍这张图，把可点目标的像素坐标附给模型；扫描超时或失败时照常使用原结果。程序报错时，插件会去掉报错里的本机安装路径再交给模型。

点名的 docx、xlsx、pptx 要批量修改时，如果你在本机准备了独立的办公 Python 环境 `~/.local/share/deepfall/office-venv`（装好 python-docx、openpyxl、python-pptx、lxml），Flash 会直接在文件层一次改完；没有这个环境时，仍在应用界面里操作。也可用环境变量 `DEEPFALL_OFFICE_PYTHON` 指向别的 Python。

Flash 可以在一段 [DSH 原生电脑操作程序](https://api-docs.deepseek.com/zh-cn/guides/computer_use/)中串行执行多个动作。插件会检查窗口焦点，并在反复回到相同控件状态时提醒模型核对进度。当前还不能保证每次都能合批，也没有自动联网搜索攻略。

**早期版本 0.8.4 的实测范围**　在一台 Mac 上，自动操作选择文稿类型、词典切换词库、Grapher 选中模板、LibreOffice 分行输入并加粗，四项都达到了目标界面。另一次连续查三个词后，后退没有回到第二个词，插件报告了失败。后台点击、跨窗口定位和响应速度仍会波动。

## 一起试试

欢迎[告诉我们哪一步卡住了](https://github.com/kingcharleslzy-ai/deepfall/issues/new)。最有帮助的是一条能重试的指令、应用名称与版本、起始页面、预期结果和实际停留的位置。发截图前请遮住私人内容。

Deepfall 由社区独立维护，与 DeepSeek 和 OpenAI 无官方隶属关系。感谢 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供插件框架与电脑操作能力，以及 [Freefall](https://github.com/walidboulanouar/freefall) 在快捷操作和重复动作反馈方面的启发。保留的上游许可分别见 [DSH](third-party/LICENSE.DSH) 和 [Freefall](third-party/LICENSE.Freefall)，仅适用于各自的上游内容。
