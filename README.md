<p align="center">
  <img src="assets/deepfall.png" width="100%" alt="Deepfall — Computer use with DeepSeek Flash for macOS">
</p>

<p align="center">
  <a href="README.en.md"><strong>English</strong></a>　·　<a href="#安装">安装</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0">下载 0.13.0</a>　·　<a href="#权限和数据">权限</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">反馈</a>
</p>

<h2 align="center">说一句，看看你的 Mac 怎么做。</h2>

<p align="center">
  <kbd>⌥</kbd> + <kbd>空格</kbd> 唤醒语音　·　点小鲸鱼切换打字　·　握住鼠标随时接手
</p>

> “用浏览器找一张海边日落的照片，右键另存。回到 WPS，做三页周末旅行计划，把照片放在封面。”

你可以看着浏览器打开搜索结果、图片落进下载文件夹、文稿一页页成形。临时想改目的地？说一句“换成青岛，保留这张图”。想自己调标题？动一下鼠标，等你停手 3 秒，Deepfall 会重新看一遍窗口再接着做。

**Deepfall** 把 [DeepSeek Flash 和 Computer Use](https://api-docs.deepseek.com/zh-cn/guides/computer_use/) 放进 Mac 顶部的小窗。这是为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 开发的独立社区 **DSH 插件**，灵感来自 OpenAI Skydive。它有自己的后台进程，和你日常使用的 DSH 分开运行。**新 Mac 也能直接安装。**

## 先试这三句话

| 想试什么 | 可以直接说 |
| --- | --- |
| 在应用之间传递结果 | 用计算器算 128 × 17 + 36，把算式和结果写进文本编辑的新文稿，先别保存。 |
| 操作真实网页 | 在浏览器打开 example.com，点进页面上的链接，告诉我最后的网页标题和地址。 |
| 让它自己核对 | 在下载文件夹里新建“周末旅行”，下面分“原片”和“精选”。已有的不要覆盖，最后打开给我看。 |

目前为**实验版**。长任务可能要几分钟，复杂布局和窗口切换仍可能出错。请先在无隐私内容的窗口里试用，重要操作要求它停在确认前。桌面结果可见时优先自己核对。

## 安装

支持 macOS 15.4 及以上，Apple Silicon 和 Intel 双架构。日常任务实测使用 Apple Silicon。无需管理员权限，无需先安装 DSH、Homebrew 或 Node.js。

**1. 在终端粘贴这一行**

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh
```

安装器校验发布包，按需补齐独立的 Node.js，安装专用 DSH 宿主（0.3.0-rc.3）和插件，把 `Deepfall.app` 放到 `~/Applications` 后启动。需要能访问 GitHub、npm、DeepSeek，缺少 Node 时还需访问 nodejs.org。同一命令可重新安装此版本。

**2. 连上 DeepSeek**

已有日常 DSH 官方登录或密钥时可直接复用。没有账号配置时，从 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 获取自己的 API Key，在安装提示中选 y，按提示粘贴到系统钥匙串，输入不会回显。使用 API 可能产生费用。不要把密钥填进悬浮窗的任务框。跳过或更换密钥可运行下面的命令。

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh -s -- --setup-key
```

**3. 给电脑操作助手授权**

在 Mac 顶部菜单栏选择「检查系统授权」，为 **DSH Computer Use** 依次开启「辅助功能」和「屏幕录制」，再回来检查。麦克风由 **Deepfall** 单独申请，只打字可以不给。DSH 助手沿用官方签名，Deepfall 小窗目前为本地签名，升级后可能要重新授权。

<details>
<summary><strong>手动安装、从源码构建、换路径</strong></summary>

- **手动下载发布包**　从 [v0.13.0 发布页](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0) 下载 `install.sh`、`SHA256SUMS` 和 `dsh-flash-control-0.13.0.tgz` 到同一个目录，运行 `sh install.sh --tgz dsh-flash-control-0.13.0.tgz`。脚本会先按 `SHA256SUMS` 校验安装包。
- **指定版本**　`DEEPFALL_VERSION=x.y.z sh install.sh` 安装某一个发布版本；不指定时安装最新发布版本。
- **从源码构建**　需要支持 macOS 15.4 的 Xcode 工具链。在源码目录运行 `npm ci && npm run build && npm pack`，再运行 `sh packaging/install.sh --tgz dsh-flash-control-0.13.0.tgz`。
- **换路径**　`DEEPFALL_HOME`、`DEEPFALL_HOST`、`DAILY_DSH_HOME`、`DEEPFALL_NODE_DIR` 可分别覆盖数据目录、宿主目录、日常 DSH 目录和 node 所在目录。
- **签名**　悬浮窗只做了本地签名，未通过 Apple 公证。若系统阻止运行，可以在本机从源码构建。

</details>

### 日常使用

- **后台托管**　Deepfall 的后台进程由系统（`launchd`）托管：登录后自动启动，关掉终端也不会退出；崩溃后不会自动重启，在顶部菜单栏点「退出 Deepfall」就是真的退出。下文的 `deepfall` 指 `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`：`start` 启动，`stop` 停止，`status` 查看状态，`install` 和 `uninstall` 安装或移除开机自启，`run` 是给系统托管用的前台运行。
- **唤醒快捷键**　默认 <kbd>⌥</kbd> + <kbd>空格</kbd>。和别的工具冲突时，在顶部菜单栏的「唤醒快捷键」里选一个预设，或点「录制新快捷键…」按下自己的组合；立即生效，组合已被占用时保留原来的。
- **语音和打字**　快捷键唤醒后持续听，停顿约 1.5 秒自动分段，交给 DeepSeek 转写并执行。点击小鲸鱼可切换打字，回车发送，⇧ 回车换行。再次按快捷键或点击悬停时出现的左上角 × 会收起并关麦。收起后任务仍能继续，点「停止」才会中止任务。
- **极简小窗**　菜单里可以「查看最近回复」「复制最近回复」，也可以随时开关「光标飞行动画」（关掉更快，打开更直观），不用重启。只是点一下、输一段这类纯操作，做完只给一个简短回执。

> Deepfall 干活时请不要同时在日常 DSH 里执行电脑操作，避免共用键鼠互相干扰。

**从旧网页插件迁移**　0.8.4 及更早版本是 DSH Web 里的插件。先结束悬浮窗对话、退出 DSH Web，运行 `dsh plugin --profile web remove dsh-flash-control` 卸掉旧插件，再按上面的步骤安装。旧的插件设置页已取消，授权检查和禁止名单都在顶部菜单栏里；禁止名单不会自动带过来，请重新添加。

**卸载**　依次运行 `deepfall stop` 和 `deepfall uninstall`，再删除 `~/Applications/Deepfall.app` 和 `~/Library/Application Support/Deepfall`。

## 权限和数据

- 只有一种授权方式：在 macOS 中允许辅助功能和屏幕录制后，Deepfall 默认可直接查看和操作所有应用，也可使用系统键鼠，不再逐个询问。语音输入另需麦克风权限，不用语音可以不给。
- 不想让它碰的应用，加入**禁止名单**：在顶部菜单栏的「禁止名单」里点正在运行的应用，或从应用程序文件夹选择。名单默认为空，保存在本机配置中，重启后仍有效。加入后立即生效，当前对话里已在操作的应用也会被拦下；移除后立即恢复。Deepfall 始终不操作自己的悬浮窗。
- 小窗用的是独立的私密会话：只装配电脑操作所需的 DSH 官方部件，不带 DSH 普通聊天的提示、预设、规则文件和技能目录，也不读你项目里的 AGENTS.md。
- 模型请求由 DSH 发出。你的指令、应用控件文字和目标窗口截图可能会发送给 DeepSeek；使用语音输入时，录音也会发送给 DeepSeek 转成文字，本机的录音文件识别后即删除。请勿在小窗里输入密码或验证码。涉及保存、发送或删除的操作，建议先让它停在确认前。

## 它怎么做决定

明确的计算和启动应用可以走[本机快捷路径](src/instant.ts)，其余任务交给 Flash 在[控制器](src/control.ts)里一步步完成。程序截图后，悬浮窗会用苹果原生文字识别在本机快速扫一遍这张图，把可点目标的像素坐标附给模型；扫描超时或失败时照常使用原结果。程序报错时，插件会去掉报错里的本机安装路径再交给模型。

点名的 docx、xlsx、pptx 要批量修改时，如果你在本机准备了独立的办公 Python 环境 `~/.local/share/deepfall/office-venv`（装好 python-docx、openpyxl、python-pptx、lxml），Flash 会直接在文件层一次改完；没有这个环境时，仍在应用界面里操作。也可用环境变量 `DEEPFALL_OFFICE_PYTHON` 指向别的 Python。

Flash 可以在一段 [DSH 原生电脑操作程序](https://api-docs.deepseek.com/zh-cn/guides/computer_use/)中串行执行多个动作。插件会检查窗口焦点，并在反复回到相同控件状态时提醒模型核对进度。当前还不能保证每次都能合批，也可能在复杂界面上反复尝试。

**早期版本 0.8.4 的实测范围**　在一台 Mac 上，自动操作选择文稿类型、词典切换词库、Grapher 选中模板、LibreOffice 分行输入并加粗，四项都达到了目标界面。另一次连续查三个词后，后退没有回到第二个词，插件报告了失败。后台点击、跨窗口定位和响应速度仍会波动。

## 一起试试

欢迎[告诉我们哪一步卡住了](https://github.com/kingcharleslzy-ai/deepfall/issues/new)。最有帮助的是一条能重试的指令、应用名称与版本、起始页面、预期结果和实际停留的位置。发截图前请遮住私人内容。

Deepfall 由社区独立维护，与 DeepSeek 和 OpenAI 无官方隶属关系。感谢 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供插件框架与电脑操作能力，以及 [Freefall](https://github.com/walidboulanouar/freefall) 在快捷操作和重复动作反馈方面的启发。保留的上游许可分别见 [DSH](third-party/LICENSE.DSH) 和 [Freefall](third-party/LICENSE.Freefall)，仅适用于各自的上游内容。
