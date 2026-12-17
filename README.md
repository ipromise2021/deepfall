<h1 align="center">Deepfall</h1>

<h3 align="center">专为 DeepSeek 专门优化的开源版 macOS Skydive</h3>

<p align="center">
  按一下 <kbd>⌥</kbd> + <kbd>空格</kbd>，说句话。DeepSeek Flash 看着你的屏幕，跨应用替你把事做完。
</p>

<p align="center">
  <a href="README.en.md"><strong>English</strong></a>　·　<a href="#安装">安装</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0">下载 0.13.0</a>　·　<a href="#权限和隐私">隐私</a>　·　<a href="#常见问题">常见问题</a>　·　<a href="https://github.com/kingcharleslzy-ai/deepfall/issues/new">反馈</a>
</p>

<p align="center">
  <img src="assets/09-hero-workspace.png" width="100%" alt="Deepfall 实拍：屏幕顶部的小窗显示“执行中”和红色“停止”按钮，下方浏览器正在自动搜索资料">
</p>

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh
```

- **说人话就行。** 按快捷键直接开口，或点一下小窗打字。Chrome、WPS、Finder 和其他桌面应用，它自己点、自己输、自己核对。
- **不跟你抢鼠标。** 它干活时你一碰键盘鼠标，它立刻暂停把手让给你，等你停手 3 秒，重新看一遍窗口再接着做。
- **装它不动你的环境。** 独立后台、独立数据目录、零监听端口。不用先装 Node、Homebrew 或 DSH，日常 DSH 里的插件、钩子和补丁它一概不加载。

> 目前是**实验版**。长任务可能要几分钟，复杂界面仍可能出错。先在没有隐私内容的窗口里试，重要操作让它停在确认前。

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

## 悬浮小窗与设置全状态实拍

小窗只有一条，停在屏幕顶部正中，不抢焦点、不挡窗口。设置全在顶部菜单栏的 Deepfall 图标里。

| 状态 | 实拍 | 这时候在干嘛 |
| --- | --- | --- |
| **待机**（188×34） | <img src="assets/01-panel-idle-standby.png" width="400" alt="待机小窗：蓝鲸图标、Deepfall、点击打字和右侧麦克风"> | 小窗展开、没在收音时的样子。点“点击打字”切到打字；点右侧麦克风开始收音，直接说，停顿约 1.5 秒自动成句并开始执行，可以一句接一句。 |
| **打字**（232×34） | <img src="assets/02-panel-typing.png" width="400" alt="打字态：输入框里写着“算一下 19 乘 23”，右侧是发送按钮和麦克风"> | 点一下小窗就切到打字。回车或点蓝色箭头发送，<kbd>⇧</kbd> + 回车换行，<kbd>Esc</kbd> 退出。 |
| **悬停收起** | <img src="assets/03-panel-hover-fold.png" width="400" alt="鼠标悬停时小窗左上角出现 × 按钮"> | 鼠标移上去，左上角出现 ×。点它或再按一次快捷键：收起并关麦，**正在做的任务不受影响**。 |
| **执行中与一键停止** | <img src="assets/04-panel-running.png" width="400" alt="执行中：小窗左侧是跳动的声波和“执行中”，右侧是麦克风和红色“停止”按钮"> | 任务在跑的时候，左边声波跳动并显示“执行中”。想叫停就点右边红色的“停止”，或直接说“停”“停下”“取消”；中途改主意也可以直接说新要求。 |
| **简洁回复气泡** | <img src="assets/05-panel-reply-bubble.png" width="400" alt="小窗下方展开回复气泡：19 乘 23 等于 437。"> | 问它一句，答案就展开在小窗下面，一句话说清，不占地方。图里是“算一下 19 乘 23”的回复。 |
| **顶栏菜单** | <img src="assets/06-panel-menu-settings.png" width="400" alt="顶部菜单栏里展开的 Deepfall 菜单，左侧是小窗"> | 收起并关麦（或唤醒语音）、输入指令、唤醒快捷键、查看和复制最近回复、禁止名单、光标飞行动画、检查系统授权、结束对话、退出 Deepfall。 |
| **换快捷键** | <img src="assets/07-panel-hotkey-submenu.png" width="400" alt="唤醒快捷键子菜单：五个预设、录制新快捷键和恢复默认"> | 五个预设任选，或“录制新快捷键…”按下自己的组合。立即生效，不用重启。 |
| **回复气泡与授权检查** | <img src="assets/08-panel-perms-check.png" width="400" alt="小窗下方展开回复气泡：辅助功能和屏幕录制已开启。语音另需麦克风权限。"> | 答案和提示展开在小窗下面，24 秒后自动收起。图里是点了“检查系统授权”的结果，直接告诉你哪些已开启、还差哪一项。纯操作类任务不弹气泡，只亮 2 秒“已完成”。 |
| **禁止名单** | <img src="assets/08b-panel-blocklist-submenu.png" width="400" alt="禁止名单子菜单：当前为空，默认允许所有应用；添加正在运行的应用；从应用程序文件夹选择"> | 默认为空，允许所有应用。不想让它碰的应用，从“添加正在运行的应用”或“从应用程序文件夹选择…”加进来，立刻生效。 |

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

支持 macOS 15.4 及以上，Apple Silicon 和 Intel 双架构（日常实测用 Apple Silicon）。无需管理员权限，无需先安装 DSH、Homebrew 或 Node.js。

**1. 在终端粘贴这一行**

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh
```

安装器会校验发布包，缺 Node.js 时装一份只给 Deepfall 用的独立运行时，装好专用 DSH 宿主（0.3.0-rc.3）和插件，把 `Deepfall.app` 放进 `~/Applications` 并启动。需要能访问 GitHub、npm 和 DeepSeek，缺 Node 时还要访问 nodejs.org。重跑同一条命令就是重装。

**2. 连上 DeepSeek**

日常 DSH 里已有官方登录或密钥的，直接复用，什么都不用做。没有的话，到 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 拿一个 API Key，安装器问“存入本机钥匙串？”时选 y 并粘贴，输入不回显。以后要设置或更换：

```sh
curl -fsSL https://github.com/kingcharleslzy-ai/deepfall/releases/download/v0.13.0/install.sh | sh -s -- --setup-key
```

Deepfall 本身免费开源，调用 DeepSeek API 可能产生费用。不要把密钥填进小窗的输入框。

**3. 给系统授权**

点顶部菜单栏的 Deepfall 图标，选“检查系统授权”，按提示为 **DSH Computer Use** 依次打开“辅助功能”和“屏幕录制”，再检查一次。麦克风由 **Deepfall** 单独申请，只打字可以不给。

<details>
<summary><strong>手动安装、从源码构建、换路径</strong></summary>

- **手动下载发布包**　从 [v0.13.0 发布页](https://github.com/kingcharleslzy-ai/deepfall/releases/tag/v0.13.0) 下载 `install.sh`、`SHA256SUMS` 和 `dsh-flash-control-0.13.0.tgz` 到同一个目录，运行 `sh install.sh --tgz dsh-flash-control-0.13.0.tgz`。脚本会先按 `SHA256SUMS` 校验安装包。
- **指定版本**　`DEEPFALL_VERSION=x.y.z sh install.sh` 安装某一个发布版本；不指定时安装最新发布版本。
- **从源码构建**　需要支持 macOS 15.4 的 Xcode 工具链。在源码目录运行 `npm ci && npm run build && npm pack`，再运行 `sh packaging/install.sh --tgz dsh-flash-control-0.13.0.tgz`。
- **换路径**　`DEEPFALL_HOME`、`DEEPFALL_HOST`、`DAILY_DSH_HOME`、`DEEPFALL_NODE_DIR` 可分别覆盖数据目录、宿主目录、日常 DSH 目录和 node 所在目录。
- **签名**　小窗只做了本地签名，未通过 Apple 公证。若系统阻止运行，可以在本机从源码构建。升级后系统可能要求重新允许麦克风。

</details>

## 日常控制

| 你想 | 这样做 |
| --- | --- |
| 开口下指令 | 按 <kbd>⌥</kbd> + <kbd>空格</kbd>，直接说。停顿约 1.5 秒自动成句。 |
| 打字下指令 | 点一下小窗，或在菜单里选“输入指令”，也可以双击“应用程序”里的 Deepfall。 |
| 中途改主意 | 再说一句或再发一条。原任务不取消，它按改动接着做。 |
| 自己接手一下 | 直接动键盘鼠标。它暂停，你停手 3 秒后它重新看窗口再继续。 |
| 彻底叫停 | 点小窗上的“停止”，或说“停”“停下”“取消”。 |
| 收起小窗、关掉麦克风 | 再按一次快捷键，或点悬停时左上角的 ×。任务继续。 |
| 只关麦不收起 | 点小窗右侧的麦克风图标，或在“正在听”时按 <kbd>Esc</kbd>。 |
| 再看一眼刚才的回答 | 菜单里“查看最近回复”“复制最近回复”。 |
| 清空上下文重新开始 | 菜单里“结束对话”。 |
| 完全退出 | 菜单里“退出 Deepfall”。后台一起退出，不会偷偷重启。 |

### 自定义唤醒快捷键

菜单“唤醒快捷键”里有五个预设：<kbd>⌥</kbd> 空格（默认）、<kbd>⌃</kbd><kbd>⌥</kbd> 空格、<kbd>⌘</kbd><kbd>⇧</kbd> 空格、<kbd>⌃</kbd><kbd>⌘</kbd> 空格、<kbd>⌥</kbd> D。也可以选“录制新快捷键…”，按下自己的组合（需含 ⌘、⌃、⌥ 之一，<kbd>Esc</kbd> 取消）。新组合被别的应用占用时会保留原来的。“恢复默认”一键改回。

### 禁止名单

不想让它碰的应用（比如网银、聊天软件），在菜单“禁止名单”里从“添加正在运行的应用”点选，或“从应用程序文件夹选择…”。加入后立即生效，当前任务里已经在操作的应用也会被拦下，绕道命令行也不行；点一下名单里的应用即可移除。名单默认为空，保存在本机，重启后仍有效。Deepfall 永远不操作自己的小窗。

### 语音说明

- 只有小窗展开并显示“正在听”时才收音。收起小窗、点麦克风图标或锁屏，麦克风立即关闭。
- 本机先判断是不是人声，只把说话片段发给 DeepSeek 转成文字，随后当作你打的字执行。单段最长约两分钟。
- 任务进行中说话等于改口。长任务不想被环境人声打断，就把小窗收起来，任务照常跑。

### 光标飞行动画

菜单里的“光标飞行动画”默认关闭，速度最快。想看清它点了哪里就打开，立即生效，不用重启。

### 后台服务与命令行

Deepfall 的后台由系统（`launchd`）托管：登录后自动启动，关掉终端也不会退出；崩溃后不会自动重启。命令行入口在 `~/Library/Application Support/Deepfall/home/profiles/deepfall/node_modules/dsh-flash-control/bin/deepfall`：

| 命令 | 作用 |
| --- | --- |
| `deepfall status` | 看后台、小窗、电脑操作辅助进程是否在运行 |
| `deepfall start` / `deepfall stop` | 启动、停止后台 |
| `deepfall install` / `deepfall uninstall` | 安装、移除开机自启 |

**卸载**　依次运行 `deepfall stop` 和 `deepfall uninstall`，再删除 `~/Applications/Deepfall.app` 和 `~/Library/Application Support/Deepfall`。

**批量改办公文件（可选）**　要批量改点名的 docx、xlsx、pptx 时，如果本机准备了独立的办公 Python 环境 `~/.local/share/deepfall/office-venv`（装好 python-docx、openpyxl、python-pptx、lxml），Flash 会直接在文件层一次改完；没有就在应用界面里操作。也可用 `DEEPFALL_OFFICE_PYTHON` 指向别的 Python。

## 权限和隐私

- **一次授权。** 在 macOS 里允许辅助功能和屏幕录制后，Deepfall 可以查看和操作所有应用，不再逐个询问。不想让它碰的应用放进禁止名单。
- **发给 DeepSeek 的内容。** 你的指令、应用控件上的文字、目标窗口的截图；用语音时还有说话片段的录音。请不要在小窗里输入密码或验证码。
- **它不会替你做的事。** 密码、验证码、登录和系统权限弹窗只能你本人处理。删除、付款、发送、安装这类动作，你原话明确说了才做。
- **和日常 DSH 的两处交集。** 一是登录：没有单独设置密钥时，Deepfall 读取日常 DSH 已保存的登录来连 DeepSeek，用 `--setup-key` 设置后就完全用自己的。二是系统授权：辅助功能和屏幕录制授给官方的 DSH Computer Use 辅助程序。除此之外互不相干。

> Deepfall 干活时，不要同时让日常 DSH 也执行电脑操作。一台电脑只有一套键鼠，两边会互相干扰。

## 常见问题

**要钱吗？**
Deepfall 免费开源。模型调用走你自己的 DeepSeek 账号或 API Key，可能产生费用。

**要先装 DSH 或别的插件吗？**
不用。一行命令会装好它自己需要的一切，新 Mac 也能直接装。

**会和我日常 DSH 里的插件、补丁冲突吗？**
不会。它是另一个进程、另一个数据目录，不加载你那边的任何插件、钩子和补丁。

**它会一直偷听吗？**
不会。只有小窗展开并显示“正在听”时才收音，收起即关麦。非人声在本机就被丢掉，不会上传。

**为什么我一碰键盘鼠标它就停了？**
这是礼让：它不跟你抢。停手 3 秒它会重新看一遍窗口再继续。按快捷键收起小窗那一下也算一次按键，所以它会先停一下再接着做。想彻底停就点“停止”。

**锁屏或屏幕休眠后任务怎么没了？**
锁屏、屏幕休眠时它会停下并关麦，解锁后不会自动续跑，请重新下指令。长任务期间请保持屏幕常亮。

**快捷键和别的软件冲突？**
在菜单“唤醒快捷键”里换一个预设，或录制自己的组合。

**系统提示无法打开，或升级后又要麦克风授权？**
小窗目前是本地签名、未经 Apple 公证。可以从源码构建；升级后按提示重新允许麦克风即可。

**界面是中文的吗？**
是，目前界面以中文为主。英文指令可以正常理解。

**从 0.8.4 及更早的网页插件升级？**
先结束对话、退出 DSH Web，运行 `dsh plugin --profile web remove dsh-flash-control` 卸掉旧插件，再按上面的步骤安装。禁止名单不会自动带过来，请重新添加。

## 一起把它变好

[告诉我们哪一步卡住了](https://github.com/kingcharleslzy-ai/deepfall/issues/new)。最有用的是：一条能重试的指令、应用名称与版本、起始页面、预期结果和实际停在哪。发截图前请遮住私人内容。贡献代码前请先读 [AGENTS.md](AGENTS.md)。

Deepfall 由社区独立维护，与 DeepSeek 和 OpenAI 无官方隶属关系，灵感来自 OpenAI Skydive。感谢 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供插件框架与[电脑操作能力](https://api-docs.deepseek.com/zh-cn/guides/computer_use/)，以及 [Freefall](https://github.com/walidboulanouar/freefall) 在快捷操作和重复动作反馈方面的启发。保留的上游许可见 [DSH](third-party/LICENSE.DSH) 和 [Freefall](third-party/LICENSE.Freefall)，仅适用于各自的上游内容。
