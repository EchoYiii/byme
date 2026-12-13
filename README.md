<div align="center">
  <img src="./kingfisher-icon.png" width="96" alt="ByMe" />
  <h1>ByMe · 灵感停靠站</h1>
  <p>一个常驻桌面的 Electron 工作伴侣：待办、便签、提醒、日历回顾、AI 日报，外加一只会在桌面上陪你的小翠鸟。</p>
  <p>
    <img alt="Electron" src="https://img.shields.io/badge/Electron-28-47848F?logo=electron&logoColor=white" />
    <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
    <img alt="Vite" src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" />
    <img alt="Platform" src="https://img.shields.io/badge/Platform-Windows-0078D4" />
    <img alt="License" src="https://img.shields.io/badge/License-MIT-green" />
  </p>
</div>

---

## 这是什么

ByMe 是一个 Windows 桌面端（Electron）应用，把「今天要做什么」和「今天做了什么」收在同一个轻量面板里：

- **主窗口**只有 380×580，是一个不打断工作的小侧栏，四页切换：ToDo / 便签 / 提醒 / 日历。
- **桌面小挂件**可以把 ToDo、便签、提醒单独拆成独立小窗，钉在桌面任意位置，位置会被记住。
- **桌面宠物**是一只可拖动的小翠鸟（kingfisher），点击唤出主窗口，到点会冒气泡提醒，也可以主动「吐槽」你的工作状态。
- **AI 日报**读取当天的活动记录（应用使用、完成的任务、便签变更），生成一段当日回顾，并可写入 Obsidian 的每日日志。

## 功能特性

### 1. ToDo 清单
- 低 / 中 / 高三档优先级，完成状态与完成时间各自留痕。
- 支持关联到当天日历回顾，完成后计入日报。
- 可拆成独立桌面小挂件，随手勾掉。

### 2. 便签（Sticky Notes）
- 12 种配色（麦穗黄、青瓷绿、海盐蓝……），支持标签、置顶、自由拖拽定位。
- 便签坐标随窗口保存，下次打开还在原处。
- 内容变更会写入编辑历史，可回溯。

### 3. 提醒
- 三种类型：**自定义提醒**、**专注倒计时**（25 / 45 / 60 / 90 分钟预设）、**会议提醒**。
- 到点走系统原生通知，不依赖窗口是否可见；主窗口关闭时仍会触发。
- 便签气泡提醒可单独开关，关闭后当前气泡立即收起。

### 4. 日历 / 今日回顾
- 按月查看历史回顾记录，每天一条 `DailySummary`。
- 汇总当天：完成的任务、便签变动、工作时间分布、心情与氛围标签。
- 支持按时段（上午 / 下午 / 傍晚 / 深夜）自动归档。

### 5. AI 日报与 Obsidian 同步
- 用本地或自建模型端点生成当日总结（OpenAI 兼容协议，`/v1` 接口即可）。
- API Key 通过 `electron-store` 加密存储在用户数据目录，**不写入代码、不进入仓库**。
- 输出可直接追加写入 Obsidian 每日日志的指定文件夹，文件名支持 `{{date}}` 模板。

### 6. 活动与隐私
- 可选的应用使用统计：按开发 / 设计 / 会议 / 沟通 / 浏览 / 文档归类工作时间分布。
- 支持屏蔽指定应用、屏蔽指定时间段、一键关闭记录，以及「让宠物看到什么」的可见性开关。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 桌面容器 | Electron 28（多窗口：主窗 / 宠物窗 / 气泡窗 / 桌面挂件窗）、Tray、原生通知 |
| 渲染层 | React 18 + TypeScript 5 |
| 构建 | Vite 5（renderer）+ tsc（main）+ electron-builder 24（NSIS 安装包） |
| 状态管理 | Zustand（`persist` 落 localStorage，跨窗口通过 `storage` 事件同步） |
| 其它 | framer-motion（动效）、marked + DOMPurify（Markdown 渲染与净化）、lunar-javascript（农历/节气）、electron-store（本地配置与密钥） |

## 目录结构

```
byme/
├── electron/
│   ├── main.ts                 # 主进程：窗口管理、托盘、IPC、通知、模型调用、Obsidian 写入
│   ├── preload.ts              # contextBridge 暴露的 IPC 白名单
│   └── services/
│       ├── appUsageService.ts  # 应用使用时长采集与分类
│       └── historyService.ts   # 编辑历史 / 操作历史（jsonl 追加）
├── src/
│   ├── App.tsx                 # 主窗口外壳与页签路由
│   ├── components/
│   │   ├── TodoPanel.tsx       # ToDo 清单
│   │   ├── NotesPanel.tsx      # 便签墙
│   │   ├── RemindersPanel.tsx  # 提醒
│   │   ├── CalendarPanel.tsx   # 日历视图
│   │   ├── SummaryPanel.tsx    # 今日回顾 / AI 日报
│   │   ├── SettingsPanel.tsx   # 设置（外观、隐私、模型、Obsidian）
│   │   ├── PetWindow.tsx       # 宠物窗口与气泡
│   │   ├── SpiritCharacter.tsx # 宠物形象与状态动画
│   │   ├── DesktopWidgetWindow.tsx # 桌面挂件容器
│   │   └── common/             # OptionButton、DesktopWidgetLauncher
│   ├── store/lingxiStore.ts    # Zustand store（业务数据 + 持久化）
│   ├── constants/app.ts        # 页签、配色、文案等常量
│   ├── types/                  # 领域类型与 window.electronAPI 声明
│   └── utils/                  # 日期、Markdown、历史、Obsidian、气泡调度
├── build-release.ps1           # 一键发布：patch NSIS → typecheck → build → 打包
└── patch-electron-builder-nsis.js
```

## 快速开始

要求：**Node.js ≥ 18**、Windows 10/11。

```bash
# 1. 安装依赖
npm install

# 2. 开发模式（Vite dev server + Electron 热更新）
npm run electron:dev

# 3. 仅前端调试
npm run dev

# 4. 类型检查
npm run typecheck
```

## 构建安装包

```bash
# 方式一：走发布脚本（推荐，含 NSIS 补丁与国内镜像）
npm run build:release

# 方式二：直接构建
npm run build
```

产物：`release/ByMe Setup <version>.exe`（NSIS，支持自选安装目录、桌面与开始菜单快捷方式）。

> `build-release.ps1` 会把 electron-builder 缓存指向项目内 `electron-builder-cache/`，并使用华为云镜像下载二进制，国内网络更稳。

## 数据存放位置

| 内容 | 路径 |
| --- | --- |
| 业务数据（待办、便签、提醒、回顾） | 渲染进程 `localStorage`，key 前缀 `byme-storage-*` |
| 本地配置、模型 API Key | `electron-store`（用户数据目录下的 `config.json`） |
| 编辑 / 操作历史 | 用户数据目录 `data/history/*.jsonl` |
| 应用使用统计 | 用户数据目录 `data/app-usage/` |
| Obsidian 同步文件 | 用户在设置中指定的文件夹 |

`data/` 目录属于本机运行态数据，已在 `.gitignore` 中排除，不会被提交。

## 隐私说明

- 所有数据默认**只存在本机**，不上传任何服务器。
- 模型调用直连你在设置里填写的 Base URL；Key 保存在 `electron-store`，代码中不硬编码。
- 应用使用统计默认关闭，需手动开启；可随时屏蔽应用与时间段。

## 说明与限制

- 目前仅针对 **Windows** 适配（窗口吸附、托盘、NSIS 打包、应用使用采集均为 Win32 实现）。
- 主窗口与宠物窗是两个独立 `BrowserWindow`，内存中的 Zustand 实例互不共享，跨窗口状态依赖 `localStorage` + `storage` 事件。
- 若本机开着 HTTP 代理而访问 GitHub / 模型端点异常，可临时绕过代理直连：

```powershell
$env:HTTP_PROXY=''; $env:HTTPS_PROXY=''
```

## License

[MIT](./LICENSE)
