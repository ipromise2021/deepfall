# AGENTS.md — Deepfall 工程规范

给所有贡献者和编码代理（coding agents）看的工程约定。动手前先读完本文件，再读 `README.md`。
This file is the engineering contract for contributors and coding agents. Read it before changing anything.

## 1. 定位与核心原则

- **是什么**：Deepfall 是面向 macOS 的原生桌面控制应用（`Deepfall.app`）。它跑在一个独立、无界面的 DSH（DeepSeek Harness）进程里，用 DeepSeek Flash 操作用户眼前的应用，目标是接近实时桌面代理的速度和尽量简洁的体验。
- **先复用，后自写**：优先使用 DSH 官方内置能力（`dsh-base`、`dsh-cua`、`dsh-speech-to-text-deepseek`、`dsh-config-editor`、`dsh-tool-document` 等）和 macOS 原生框架。DSH 或系统已经提供的能力，不在本仓重造。
- **不打单应用补丁**：不为某一个应用写特例分支。问题出在通用环节（读窗口、定位、输入、核对）就在通用环节修一次。
- **授权模型**：默认且唯一的一次总授权，加一份由用户手动维护的禁止名单（`src/blocklist.ts`）。没有逐应用确认弹窗，不要加回来。Deepfall 自己的窗口永远排除在可操作范围之外。
- **系统级权限归属**：辅助功能、屏幕录制归 DSH 共享辅助程序；麦克风归 `Deepfall.app`。不要让别的进程去申请这些权限，也不要新增权限种类。
- **隐私**：实验日志只记数字、工具名和方法名，不记提示词、回复、控件文字、窗口标题或文件路径。新增日志字段时遵守同一条线。

## 2. 目录与关键模块

| 路径 | 作用 |
| --- | --- |
| `src/index.ts` | 插件入口，装配各模块，接入 DSH 会话与首次使用确认 |
| `src/control.ts` | 任务主循环：规划、执行、改口、停止、截图与上下文管理 |
| `src/desktop.ts` | 桌面读写的本地程序片段（窗口发现、无障碍树读取、点击与输入） |
| `src/session.ts` | 独立会话的创建、恢复与日志检查 |
| `src/panel.ts` | 与原生小窗通信，拉起并托管 `Deepfall.app` |
| `src/blocklist.ts` | 用户禁止名单的存储与匹配 |
| `src/voice.ts` | 按住说话：只处理小窗自己录的临时音频，交给 DSH 语音转写 |
| `src/dfoffice.py` | Word 文档原地编辑的辅助函数，补 `python-docx` 的两处缺口（只供导入） |
| `src/coord-probe.ts` | 只做度量：坐标点击能否改用角色和名称寻址 |
| `src/model.ts` | 模型选择（固定 DeepSeek Flash）与账号来源 |
| `src/instant.ts` | 整句匹配的本地快捷指令，匹配不上就交给规划器 |
| `src/exp-log.ts` | 基准测试统计记录，默认关闭 |
| `native/main.swift`、`native/Info.plist` | 原生小窗。编译成 `arm64` + `x86_64` 双架构，签名后打包到 `lib/panel-bundle`（不带 `.app` 后缀，避免聚焦里出现第二个 Deepfall；安装时拷成 `Deepfall.app`） |
| `cua.patch.yml`、`cordis.patch.yml` | 对 DSH 配置的声明式补丁，随包分发 |
| `bin/deepfall` | 命令行入口（`run`、`install`、`start`、`stop`、`status`、`uninstall`） |
| `packaging/install.sh` | 一键安装与升级脚本，按 `SHA256SUMS` 校验发布包 |

`lib/` 是构建产物，不进版本库，不要手改。

## 3. 构建、签名与发版

**构建会改变签名。** `npm run build` 会先删掉 `lib/`，重新编译并重新签名 `lib/panel-bundle`。二进制哈希一变，系统会要求用户重新允许麦克风。所以：

- 发版验证通过后直接 `npm pack`，不要为了“保险”再重建一次；
- 只改文档时不需要构建。

**改了代码必须全部通过：**

1. `npm run build`
2. `lipo -info lib/panel-bundle/Contents/MacOS/Deepfall`（必须同时含 `arm64` 和 `x86_64`）
3. `codesign -v lib/panel-bundle`
4. `tsc --noEmit --strict`（0 错）
5. `sh -n bin/deepfall packaging/install.sh`
6. 用宿主的 `--dump-config` 导出合并后的配置（0 警告）

**发版：**

- 版本号、`README.md` / `README.en.md` 里的下载链接、安装命令三处保持一致；
- 必须同步创建 GitHub Release，并附三件资产：`dsh-flash-control-<ver>.tgz`、`install.sh`、`SHA256SUMS`；
- 已发布的标签和资产不改、不重传。有问题就发下一个补丁版本。

## 4. 已实测证伪的做法（请勿重复踩）

下面每一条都实际试过并且失败了。除非你带来新的实测数据，否则不要再提。

**模型与上下文**

- 不要引入本地 4B–7B 视觉或定位模型：16GB 机型上内存和延迟都吃紧。
- 不要把 `temperature` 压到 0.2：Flash 会陷入长时间空输出循环。
- 不要在一个任务内早于 24 张截图就激进卸图：会击穿前缀 KV 缓存，反而更慢更贵。
- DeepSeek Flash 每张图约 1024 词元是服务端硬上限，不存在额外的高清 `detail` 开关，别去找。

**定位与操作**

- 不要用 macOS 27 的 `GenerateIterativeSegmentationRequest` 给扁平 UI 图标做点位吸附：容易把整块背景吞进去。
- 不要设计自定义的 JSON 操作 DSL。
- 不要让模型自己写 JSON `verify` 核对清单。
- 不要把办公文件复制到 `/tmp` 再编辑：原地处理。

**小窗与输入**

- 不要给小窗挂 `.listenOnly` 的 `CGEventTap`：会带来系统“输入监控”权限风险。要监测用户的物理操作，改用零权限的硬件输入空闲时间接口。

## 5. 提交与协作

- 一次改动只做一件事，保持最小、可回退。顺手发现的其他问题开议题，不混进同一次提交。
- 提交说明写清楚用户可见的变化，而不是罗列改了哪些文件。
- 提交、议题和文档里不要出现个人路径、账号、密钥或任何本机环境信息。
- 路线图和待办以本仓的 GitHub 议题为准。
