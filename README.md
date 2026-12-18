<h1 align="center">Deepfall</h1>

<h3 align="center">专为 DeepSeek 专门优化的开源版 macOS Skydive</h3>

<p align="center">
  按一下 <kbd>⌥</kbd> + <kbd>空格</kbd>，说句话。DeepSeek Flash 看着你的屏幕，跨应用替你把事做完。
</p>

<p align="center">
  <a href="README.en.md"><strong>English</strong></a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.14.1/Deepfall-0.14.1.dmg"><strong>下载 Deepfall-0.14.1.dmg</strong></a>　·　<a href="#安装">安装</a>　·　<a href="#权限和隐私">隐私</a>　·　<a href="#常见问题">常见问题</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">反馈</a>
</p>

<p align="center">
  <img src="assets/09-hero-workspace.png" width="100%" alt="Deepfall 实拍：屏幕顶部的小窗显示“执行中”和红色“停止”按钮，下方浏览器正在自动搜索资料">
</p>

- **说人话就行。** 按快捷键直接开口，或点一下小窗打字。Chrome、WPS、Finder 和其他桌面应用，它自己点、自己输、自己核对。
- **不跟你抢鼠标。** 它干活时你一碰键盘鼠标，它立刻暂停把手让给你，等你停手 3 秒，重新看一遍窗口再接着做。
- **下载即用，不动你的环境。** 一个约 2.0 MB 的 `.dmg`，拖进“应用程序”双击打开，新手引导自动装好后台。独立后台、独立数据目录、零监听端口，日常 DSH 里的插件、钩子和补丁它一概不加载。

> 目前是**实验版**。长任务可能要几分钟，复杂界面仍可能出错。先在没有隐私内容的窗口里试，重要操作让它停在确认前。

## 0.14.1 体验升级

- **正式蓝鲸图标。** 程序坞、启动台和“应用程序”里都换上了深蓝底亮蓝鲸鱼的正式图标。
- **聚焦搜索只出现一个 Deepfall。** 插件里自带的小窗不再被当成第二个应用，聚焦和启动台里只剩你装好的那一个。
- **2～3 行极简代码条。** 执行中小窗下方只露最新的 1～3 整行步骤和代码，不再盖住半个屏幕；代码条**不拦鼠标**，被它盖住的按钮照样点得中。
- **4 档思考等级。** 设置 › 体验里可选“关闭／低／中／高”。默认关闭，最快；复杂的跨软件任务可以按需调高，切换后自动开启新对话。
- **闲置 10 分钟自动开新对话。** 隔了一阵再说新指令，会从干净的新对话开始，不被之前的上下文带偏。
- **退出应用不再被重新打开。** 让它“关闭 Safari 浏览器”这类整个退出的指令，会走应用自己的“退出”菜单，退出后不会被自动拉起来。

## 0.14.0 新亮点

### 1. 5 步原生新手引导：零终端自动装环境，权限实时亮绿灯

第一次打开 `Deepfall.app`，按“欢迎 → 连接 → 权限 → 唤醒 → 试跑”五步走完就能用。新电脑没装过 DSH 或 Node.js 也没关系，引导会联网自动装好专用后台（通常 1～2 分钟），不碰你的日常 DSH。权限页在系统设置里一打开就自动变绿，不用重启。

<p align="center">
  <img src="assets/v014-onboarding-welcome.png" width="32%" alt="新手引导第一步“欢迎”：蓝鲸图标、Deepfall 和三条要点说明">
  <img src="assets/v014-onboarding-permissions.png" width="32%" alt="新手引导“权限”页：辅助功能、屏幕录制已允许并亮绿灯，麦克风待允许">
  <img src="assets/v014-onboarding-wake.png" width="32%" alt="新手引导“唤醒”页：大号显示当前快捷键 ⌥ 空格，下方五个预设和三张说明卡片">
</p>

### 2. 6 组原生设置窗口（<kbd>⌘</kbd> + <kbd>,</kbd>）

顶部菜单栏 Deepfall 图标 › “设置…”（<kbd>⌘</kbd> + <kbd>,</kbd>）。六组设置一目了然：**常规与唤醒**（快捷键、登录时自动启动、重新运行引导）、**DeepSeek 账号**、**系统权限**、**应用禁止名单**、**体验**（光标动画、代码条、无麦提示、思考等级）、**关于与卸载**（运行状态、复制诊断信息、一键完全卸载）。

<p align="center">
  <img src="assets/v014-settings-general.png" width="32%" alt="设置窗“常规与唤醒”：当前快捷键、五个预设、录制新快捷键和登录时自动启动开关">
  <img src="assets/v014-settings-experience.png" width="32%" alt="设置窗“体验”：光标飞行动画、默认展开实时操作与代码抽屉、没有麦克风时提示改用打字三个开关，下方思考等级“关闭／低／中／高”四档，默认选中关闭">
  <img src="assets/v014-settings-about.png" width="32%" alt="设置窗“关于与卸载”：版本 0.14.1，后台宿主、悬浮小窗、电脑操作辅助程序都在运行中，登录时自动启动已开启">
</p>

### 3. 实时一句话进度＋2～3 行代码条（鼠标直接穿透）

执行中小窗用一句话告诉你它在干嘛：“正在看屏幕…”“正在写操作代码…”“正在点击…”。点小箭头展开下方的深色代码条，只显示最新的 1～3 整行步骤和操作代码。代码条在执行中**不拦鼠标**，它要点的东西就算被代码条盖住也照样点得中；做完后可以滚动回看、选中复制。

<p align="center">
  <img src="assets/v014-live-code-drawer.png" width="70%" alt="执行中的小窗：顶部写着“正在点击…”和红色停止按钮，下方深色代码条里是 3 整行步骤和操作代码，底下画布上的 9 号圆透过代码条可见">
</p>

### 4. 更快更稳

同一台 Mac 实测：网页画布按顺序点 12 个圆最快 **11.7 秒、0 次错点**；类后台的网页台账改数量、改状态、汇总金额 **20.6 秒**完成；跨软件办公全程 **0 个系统弹窗**。

## 它能帮你干哪些真活

把下面任意一句原样说给它，或贴进小窗：

| 想干什么 | 直接说 |
| --- | --- |
| **跨软件搜图做 PPT** | 用浏览器找一张海边日落的照片，右键另存。回到 WPS，做三页周末旅行计划，把照片放在封面。 |
| **算账填表** | 用计算器算 128 × 17 + 36，把算式和结果写进文本编辑的新文稿，先别保存。 |
| **网页上连点操作** | 在浏览器打开 example.com，点进页面上的链接，告诉我最后的网页标题和地址。 |
| **整理文件** | 在下载文件夹里新建“周末旅行”，下面分“原片”和“精选”。已有的不要覆盖，最后打开给我看。 |
| **读屏问答** | 看一下我眼前这个窗口，告诉我表格里金额最大的是哪一行。 |

做到一半想改主意？直接再说一句“换成青岛，保留这张图”，它会停稳、重新看窗口，按新要求接着做。说“停”“停下”“取消”就是叫停。

## 悬浮小窗与顶栏菜单

小窗只有一条，停在屏幕顶部正中，不抢焦点、不挡窗口。

| 状态 | 实拍 | 这时候在干嘛 |
| --- | --- | --- |
| **待机** | <img src="assets/01-panel-idle-standby.png" width="400" alt="待机小窗：蓝鲸图标、Deepfall、点击打字和右侧麦克风"> | 点“点击打字”切到打字；点右侧麦克风开始收音，直接说，停顿约 1.5 秒自动成句并开始执行，可以一句接一句。 |
| **打字** | <img src="assets/02-panel-typing.png" width="400" alt="打字态：输入框里写着“算一下 19 乘 23”，右侧是发送按钮和麦克风"> | 回车或点蓝色箭头发送，<kbd>⇧</kbd> + 回车换行，<kbd>Esc</kbd> 退出。 |
| **悬停收起** | <img src="assets/03-panel-hover-fold.png" width="400" alt="鼠标悬停时小窗左上角出现 × 按钮"> | 鼠标移上去，左上角出现 ×。点它或再按一次快捷键：收起并关麦，**正在做的任务不受影响**。 |
| **简洁回复气泡** | <img src="assets/05-panel-reply-bubble.png" width="400" alt="小窗下方展开回复气泡：19 乘 23 等于 437。"> | 答案展开在小窗下面，一句话说清。纯操作类任务不弹气泡，只亮 2 秒“已完成”。 |
| **顶栏菜单** | <img src="assets/01-tray-menu.png" width="260" alt="顶部菜单栏的 Deepfall 菜单：唤醒语音、输入指令、实时查看操作与代码、设置…、检查系统授权、结束对话、退出 Deepfall"> | 唤醒语音、输入指令、实时查看操作与代码、设置…（<kbd>⌘</kbd> + <kbd>,</kbd>）、检查系统授权、结束对话、退出 Deepfall。有回复时还会多出“查看最近回复”“复制最近回复”。 |

## 为什么不只是套壳

把模型接上截图和鼠标，谁都能做。难的是让 DeepSeek Flash 点得准、跑得快、不添乱。Deepfall 为此做了这几件事：

**1. 用苹果原生视觉先把屏幕“标好坐标”**
每截一张图，小窗会在本机用苹果自带的文字识别扫一遍，把屏幕上能点的文字和色块连同像素坐标整理成一张表交给 Flash。Flash 不用自己猜位置，自绘界面、网页画布这类没有标准控件的地方也能点准。扫描有时间上限，超时或失败就照常用原图，不拖慢任务。

**2. 提速：能后台点就不抢前台，能一次做完就不来回问**
优先按控件编号在后台点击和输入，不把应用拽到前台。默认关闭光标飞行动画，点击不用等光标飞过去。同一画面上的一组动作合成一段程序一次做完，末尾只核对一次。明确的计算和打开应用走本机快捷路径，不等模型。你一呼出小窗，会话就在后台预热。

**3. 独立进程，和你日常的 DSH 隔离**
Deepfall 自带一个无界面的专用 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 后台：独立进程、独立数据目录、独立插件清单，由系统托管。它只装配电脑操作需要的官方部件，不加载你日常 DSH 里的插件、全局钩子、规则文件、技能和补丁，也不读你项目里的 AGENTS.md。你那边怎么折腾都不影响它，它也不动你那边的任何文件。

**4. 你一动，它就停**
小窗用系统的硬件输入空闲计时判断你有没有在动键鼠，不需要“输入监控”权限，也不读你按了什么键。发现你在操作，它在下一个动作发出前停稳并松开键鼠。你停手 3 秒后，它必须先重新读一遍目标窗口才能继续，不会沿用旧坐标，也不重放已经做过的输入。

**5. 隐私与零本机端口**
小窗和后台之间只用一对私有管道通信，**不开任何监听端口**。小窗会话只在内存里，不写会话文件。语音先在本机判断是不是人声，只有说话片段才发给 DeepSeek 转写，本机录音文件识别完即删。程序报错里的本机安装路径会先去掉再交给模型。

## 安装

支持 macOS 15.4 及以上，Apple Silicon 和 Intel 双架构。无需管理员权限，无需先安装 DSH、Homebrew 或 Node.js。

### 方式一（推荐，零终端）：下载 `.dmg`

1. 从 [GitHub Releases](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.14.1) 下载 **[`Deepfall-0.14.1.dmg`](https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.14.1/Deepfall-0.14.1.dmg)**（约 2.0 MB，Apple Silicon 与 Intel 通用）。安装包带 Apple Developer ID 签名并通过苹果官方公证，双击打开不会被系统拦截。
2. 打开 `.dmg`，把 `Deepfall` 拖进“应用程序”，再双击打开。
3. 跟着 5 步新手引导走完：引导会联网自动装好专用后台（新电脑没装过 DSH 或 Node.js 也会自动装好，通常 1～2 分钟，不碰你的日常 DSH），帮你连上 DeepSeek、打开系统权限、选好唤醒快捷键，最后试跑一句。

### 方式二：命令行安装

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.14.1/install.sh | sh
```

安装器会校验发布包，缺 Node.js 时装一份只给 Deepfall 用的独立运行时，装好专用 DSH 宿主（0.3.0-rc.3）和插件，把 `Deepfall.app` 放进 `~/Applications` 并启动。需要能访问 GitHub、npm 和 DeepSeek，缺 Node 时还要访问 nodejs.org。重跑同一条命令就是重装。

### 连上 DeepSeek

日常 DSH 里已有官方登录或密钥的，在引导的“连接”一步或设置窗“DeepSeek 账号”里一键复用。没有的话，到 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 拿一个 API Key 粘贴进去，验证通过后才存进本机钥匙串。命令行安装也可以加 `--setup-key`：

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.14.1/install.sh | sh -s -- --setup-key
```

Deepfall 本身免费开源，调用 DeepSeek API 可能产生费用。不要把密钥填进小窗的输入框。

### 系统授权

引导的“权限”一步会带你为 **DSH Computer Use** 打开“辅助功能”和“屏幕录制”，打开后自动变绿。麦克风由 **Deepfall** 单独申请，只打字可以不给。以后随时可以在设置窗“系统权限”里查看。

<details>
<summary><strong>手动安装、从源码构建、换路径</strong></summary>

- **手动下载发布包**　从 [v0.14.1 发布页](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.14.1) 下载 `install.sh`、`SHA256SUMS` 和 `dsh-flash-control-0.14.1.tgz` 到同一个目录，运行 `sh install.sh --tgz dsh-flash-control-0.14.1.tgz`。脚本会先按 `SHA256SUMS` 校验安装包。
- **指定版本**　`DEEPFALL_VERSION=x.y.z sh install.sh` 安装某一个发布版本；不指定时安装最新发布版本。
- **从源码构建**　需要支持 macOS 15.4 的 Xcode 工具链。在源码目录运行 `npm ci && npm run build && npm pack`，再运行 `sh packaging/install.sh --tgz dsh-flash-control-0.14.1.tgz`。自己打 `.dmg` 用 `sh packaging/build-dmg.sh`。
- **换路径**　`DEEPFALL_HOME`、`DEEPFALL_HOST`、`DAILY_DSH_HOME`、`DEEPFALL_NODE_DIR` 可分别覆盖数据目录、宿主目录、日常 DSH 目录和 node 所在目录。

</details>

## 日常控制

| 你想 | 这样做 |
| --- | --- |
| 开口下指令 | 按 <kbd>⌥</kbd> + <kbd>空格</kbd>，直接说。停顿约 1.5 秒自动成句。 |
| 打字下指令 | 点一下小窗，或在菜单里选“输入指令”，也可以双击“应用程序”里的 Deepfall。 |
| 中途改主意 | 再说一句或再发一条。原任务不取消，它按改动接着做。 |
| 自己接手一下 | 直接动键盘鼠标。它暂停，你停手 3 秒后它重新看窗口再继续。 |
| 彻底叫停 | 点小窗上的“停止”，或说“停”“停下”“取消”。 |
| 看它正在写的代码 | 点小窗上的小箭头展开代码条，或在菜单里勾选“实时查看操作与代码”。 |
| 收起小窗、关掉麦克风 | 再按一次快捷键，或点悬停时左上角的 ×。任务继续。 |
| 只关麦不收起 | 点小窗右侧的麦克风图标，或在“正在听”时按 <kbd>Esc</kbd>。 |
| 再看一眼刚才的回答 | 菜单里“查看最近回复”“复制最近回复”。 |
| 清空上下文重新开始 | 菜单里“结束对话”。 |
| 改设置 | 菜单里“设置…”（<kbd>⌘</kbd> + <kbd>,</kbd>）。 |
| 完全退出 | 菜单里“退出 Deepfall”。后台一起退出，不会偷偷重启。 |

### 自定义唤醒快捷键

设置窗“常规与唤醒”里有五个预设：<kbd>⌥</kbd> 空格（默认）、<kbd>⌃</kbd><kbd>⌥</kbd> 空格、<kbd>⌘</kbd><kbd>⇧</kbd> 空格、<kbd>⌃</kbd><kbd>⌘</kbd> 空格、<kbd>⌥</kbd> D。也可以点“录制新快捷键…”，按下自己的组合（需含 ⌘、⌃、⌥ 之一，<kbd>Esc</kbd> 取消）。新组合被别的应用占用时会保留原来的。“恢复默认”一键改回。

### 应用禁止名单

不想让它碰的应用（比如网银、聊天软件），在设置窗“应用禁止名单”里添加。加入后立即生效，当前任务里已经在操作的应用也会被拦下，绕道命令行也不行。名单默认为空，保存在本机，重启后仍有效。Deepfall 永远不操作自己的小窗。

### 语音说明

- 只有小窗展开并显示“正在听”时才收音。收起小窗、点麦克风图标或锁屏，麦克风立即关闭。
- 本机先判断是不是人声，只把说话片段发给 DeepSeek 转成文字，随后当作你打的字执行。单段最长约两分钟。
- 任务进行中说话等于改口。长任务不想被环境人声打断，就把小窗收起来，任务照常跑。

### 后台服务与命令行

Deepfall 的后台由系统（`launchd`）托管：登录后自动启动，关掉终端也不会退出；崩溃后不会自动重启。是否随登录启动可以在设置窗“常规与唤醒”里开关。命令行入口在 `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`：

| 命令 | 作用 |
| --- | --- |
| `deepfall status` | 看后台、小窗、电脑操作辅助进程是否在运行 |
| `deepfall start` / `deepfall stop` | 启动、停止后台 |
| `deepfall uninstall` | 移除开机自启 |
| `deepfall uninstall --all` | 完全卸载：停后台、移除开机自启，删掉 Deepfall 的数据目录和专用钥匙串条目，日常 DSH 不动 |

**卸载**　最省事的是设置窗“关于与卸载” › “一键完全卸载…”：停后台、移登录项、删 Deepfall 数据和专用钥匙串条目，再把应用移到废纸篓。命令行用 `deepfall uninstall --all`，再把 `Deepfall.app` 拖进废纸篓。

**批量改办公文件（可选）**　要批量改点名的 docx、xlsx、pptx 时，如果本机准备了独立的办公 Python 环境 `~/.local/share/deepfall/office-venv`（装好 python-docx、openpyxl、python-pptx、lxml），Flash 会直接在文件层一次改完；没有就在应用界面里操作。也可用 `DEEPFALL_OFFICE_PYTHON` 指向别的 Python。

## 权限和隐私

- **一次授权。** 在 macOS 里允许辅助功能和屏幕录制后，Deepfall 可以查看和操作所有应用，不再逐个询问。不想让它碰的应用放进禁止名单。
- **发给 DeepSeek 的内容。** 你的指令、应用控件上的文字、目标窗口的截图；用语音时还有说话片段的录音。请不要在小窗里输入密码或验证码。
- **它不会替你做的事。** 密码、验证码、登录和系统权限弹窗只能你本人处理。删除、付款、发送、安装这类动作，你原话明确说了才做。
- **和日常 DSH 的两处交集。** 一是登录：选择复用日常 DSH 登录时，Deepfall 读取日常 DSH 已保存的登录来连 DeepSeek；存了专用 API Key 后就完全用自己的。二是系统授权：辅助功能和屏幕录制授给官方的 DSH Computer Use 辅助程序。除此之外互不相干。
- **诊断信息不带隐私。** 设置窗里“复制诊断信息”只含版本、架构和运行状态，不含密钥、用户名或文件路径。

> Deepfall 干活时，不要同时让日常 DSH 也执行电脑操作。一台电脑只有一套键鼠，两边会互相干扰。

## 常见问题

**要钱吗？**
Deepfall 免费开源。模型调用走你自己的 DeepSeek 账号或 API Key，可能产生费用。

**要先装 DSH、Node.js 或别的插件吗？**
不用。下载 `.dmg` 打开后，新手引导会装好它自己需要的一切，新 Mac 也能直接用。

**会和我日常 DSH 里的插件、补丁冲突吗？**
不会。它是另一个进程、另一个数据目录，不加载你那边的任何插件、钩子和补丁。

**它会一直偷听吗？**
不会。只有小窗展开并显示“正在听”时才收音，收起即关麦。非人声在本机就被丢掉，不会上传。

**为什么我一碰键盘鼠标它就停了？**
这是礼让：它不跟你抢。停手 3 秒它会重新看一遍窗口再继续。按快捷键收起小窗那一下也算一次按键，所以它会先停一下再接着做。想彻底停就点“停止”。

**锁屏或屏幕休眠后任务怎么没了？**
锁屏、屏幕休眠时它会停下并关麦，解锁后不会自动续跑，请重新下指令。长任务期间请保持屏幕常亮。

**快捷键和别的软件冲突？**
在设置窗“常规与唤醒”里换一个预设，或录制自己的组合。

**升级后又要麦克风授权？**
从 `.dmg` 安装的 0.14.0 起，应用带 Developer ID 签名并经苹果公证；从更早的本地签名版本升级上来时，系统可能会再问一次麦克风，按提示允许即可。

**界面是中文的吗？**
是，目前界面以中文为主。英文指令可以正常理解。

**从 0.8.4 及更早的网页插件升级？**
先结束对话、退出 DSH Web，运行 `dsh plugin --profile web remove dsh-flash-control` 卸掉旧插件，再按上面的步骤安装。禁止名单不会自动带过来，请重新添加。

## 一起把它变好

[告诉我们哪一步卡住了](https://github.com/kingcharleslzy-ai/deepfall/issues/new)。最有用的是：一条能重试的指令、应用名称与版本、起始页面、预期结果和实际停在哪。发截图前请遮住私人内容；设置窗“复制诊断信息”的内容可以直接贴。贡献代码前请先读 [AGENTS.md](AGENTS.md)。

## 致谢与许可

Deepfall 由社区独立维护，与 DeepSeek 和 OpenAI 无官方隶属关系，灵感来自 OpenAI Skydive。感谢这些项目，保留的上游 MIT 许可见 `third-party/`，仅适用于各自的上游内容：

| 项目 | 借鉴了什么 | 许可 |
| --- | --- | --- |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 插件框架与[电脑操作能力](https://api-docs.deepseek.com/zh-cn/guides/computer_use/) | [MIT](third-party/LICENSE.DSH) |
| [Freefall](https://github.com/walidboulanouar/freefall) | 快捷操作、重复动作反馈的思路，设置窗口的布局 | [MIT](third-party/LICENSE.Freefall) |
| [Peekaboo](https://github.com/steipete/Peekaboo) | 菜单直达、文件对话框按路径跳转、剪贴板临时写入后还原的做法 | [MIT](third-party/LICENSE.Peekaboo) |
| [Cua](https://github.com/trycua/cua) | 菜单栏直接调用、匹配不上就不动的做法 | [MIT](third-party/LICENSE.Cua) |
