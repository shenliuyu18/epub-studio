# EPUB Studio

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)

**跨平台 EPUB 编辑器：快速模式改文字，专业模式改代码。** 桌面端（Windows，Wails）+ 安卓端（Capacitor）共用同一套前端代码，两种模式共享同一份数据模型，随时切换，改动不会丢。

- **快速模式**：像写文档一样改正文。不碰代码，工具栏点按钮就能改标题、加粗、插图、调对齐，排版按书本身的 CSS 实时渲染。
- **专业模式**：直接改 XHTML / CSS / OPF / NCX 源码，语法高亮、行号、任意文件可编辑。

| 快速模式 | 专业模式 | 目录编辑 |
| --- | --- | --- |
| ![快速模式](docs/screenshot-quick.png) | ![专业模式](docs/screenshot-pro.png) | ![目录编辑](docs/screenshot-toc.png) |

## 功能特性

**文件**

- 打开 `.epub`（桌面端走 Go 原生对话框；也可拖拽、命令行传参、二次启动打开）
- 保存（`Ctrl+S`）直接写回原文件，另存为（`Ctrl+Shift+S`）另存新文件；没有原文件时保存会自动弹对话框
- 新建空白书（自动生成完整结构：mimetype、container.xml、OPF、nav、toc.ncx、封面页与 SVG 封面、CSS、首章）
- 导出 `.epub`（严格保证 `mimetype` 为第一个条目且 STORE 不压缩；只写新文件，不覆盖原书）
- 桌面端关闭窗口时若有未保存改动会先弹确认，避免误丢改动
- 安卓端导出走系统分享面板，可存到本地或发给其他应用

**快速模式**

- 正文所见即所得：直接渲染书里的 CSS（图片、字体都通过 blob URL 真实加载）
- 段落样式（正文 / H1-H3 / 引用）、加粗、斜体、下划线、删除线、有序无序列表、左中右对齐、链接、插图、清除格式、撤销重做
- 粘贴自动转纯文本，避免从 Word 带入一堆脏标签
- 点章节内的内部链接可直接跳转；外部链接用系统浏览器打开
- 顶部可直接改章节标题（同步写入 `<title>`，失焦时同步更新目录里对应的一级条目）
- 本章字数统计、全书字数统计、当前章节内查找与替换（区分大小写、逐个替换 / 全部替换）

**专业模式**

- 任意文本文件可编辑，按扩展名自动切换 XHTML / CSS / XML 高亮
- 编辑 OPF 后可点「重新加载结构」让侧栏重新读取 manifest / spine

**目录编辑**

- 目录树直接改：单击跳转到对应位置、双击改名、↑↓ 排序、→ 降级成上一项的子项、← 升级、删除
- 两种生成方式：**按正文标题**（H1-H6）生成多级目录，或**按章节标题**重建一级目录
- 从标题生成时，正文里没有 `id` 的标题会自动补锚点（`sec-1`、`sec-2`…），保证阅读器能精确跳转
- 双向同步：EPUB3 的 `nav.xhtml` 与 EPUB2 的 `toc.ncx` 同时更新，NCX 的 `playOrder` 按文档顺序重排
- 增删章节、修改章节标题时目录会自动跟进；删除章节会一并清理目录中指向它的节点及其子项
- 写回时只替换目录 nav 里的 `<ol>`，文件其余内容（head、landmarks 等其它 nav）原样保留

**结构管理**

- 章节增删、上移下移、拖拽排序（直接改 spine 顺序）；双击章节名或点铅笔按钮可重命名章节文件
- 增删章节会自动同步目录条目；删除章节时目录里指向它的节点（含子项）一并清理
- 图片 / 字体等资源可在「文件」里点击预览，支持直接删除（同步从 OPF manifest 移除）
- 元数据编辑：书名、作者（多作者）、语言、出版方、出版日期、主题标签、标识符、简介、封面
- 封面既可以从书里已有图片中选，也可以直接上传图片（自动写入 `cover-image` 属性与 EPUB2 `meta cover`）
- 点击目录条目会跳到快速模式里对应的锚点位置

## 快速开始

当前版本 **1.0.0**。已构建产物（单文件 exe / debug APK）见仓库的 [Releases](https://github.com/shenliuyu18/epub-studio/releases) 页面（如有发布）；也可以按下面「开发与构建」从源码自行构建。

- **Windows**：单文件绿色版双击即用，无需安装。`wails.json` 已声明 `.epub` 文件关联（`fileAssociations`），但这条关联只有在打 NSIS 安装包并安装后才会写进注册表；单文件 exe 形态下，可通过「打开方式」或把文件拖到 exe 上打开。
- **Android**：调试签名 APK，需允许「未知来源」安装；导出走系统分享面板。

打开一本书后：快速模式改正文、专业模式改源码，`Ctrl+S` 保存回原文件，`Ctrl+Shift+S` 另存为。仓库自带示例书 `sample/shanhai.epub` 可用来试手。

## 数据安全

- 打开书只读入内存；只有点「保存」才写回原文件，点「另存为」只写新文件。
- 保存到原文件会直接覆盖，覆盖前请确认路径；另存为默认沿用原文件名。
- 桌面端关闭窗口前若有未保存改动，会拦截并弹确认，确认放弃后才退出。

## 已知限制

- 快速模式不支持编辑 SVG 内部结构与 `epub:type` 语义标注（请在专业模式改）。
- 一键「按章节重建」生成的是单层目录；需要多级目录时用「按正文标题生成」。
- 重命名章节文件会同步更新 OPF 与 nav/NCX 里的引用，但其它章节正文里指向旧文件名的链接不会自动改写，需要手工检查。
- 「关闭前拦截未保存」只在桌面端生效；网页 / 安卓端直接关闭页面仍可能丢失改动，请先保存。
- 未内置 EPUB 规范校验（EpubCheck 需要 Java 运行时，后续可作为 Go 侧子进程接入）。
- 图片目前作为资源插入，不提供裁剪/压缩；超大图片会原样写入。
- 快速模式会移除章节内的 `<script>`（安全考虑），脚本型交互书请在专业模式维护。

## 开发与构建

环境要求：Node 20.19+ / 22.12+（Vite 8 要求）、Go 1.27（以 `go.mod` 为准）、[Wails CLI v2](https://wails.io/docs/gettingstarted/installation)、JDK 21 + Android SDK（Platform 35 / Build-Tools 35，仅安卓端需要）。

技术栈：React 18 + TypeScript + Vite 8 前端，CodeMirror 6 源码编辑，JSZip 解包/打包；桌面端 Wails v2（`go.mod` 中为 v2.17.1），安卓端 Capacitor 7。

```bash
npm install
go install github.com/wailsapp/wails/v2/cmd/wails@latest

# 前端单独调试（浏览器，http://127.0.0.1:5273）
npm run dev
npm run typecheck        # tsc --noEmit
npm run build            # vite build -> dist/

# 桌面端调试（热重载）
npm run desktop:dev

# 桌面端构建 -> build/bin/EPUB Studio.exe（单文件，可直接分发）
npm run desktop:build

# 端到端构建（含 NSIS 安装包，需要本机已安装 NSIS）
npm run desktop:installer

# 安卓：同步前端产物并构建 APK
npm run android:sync
npm run android:apk          # debug，产物：android/app/build/outputs/apk/debug/app-debug.apk
npm run android:release      # release APK（需自行配置签名）
npm run android:open         # 用 Android Studio 打开 android/ 工程
```

示例书（自测用）：`node tools/make-sample.mjs`

### 测试

目录读写的自动化测试（Node + jsdom，覆盖目录解析 / 树编辑 / 写回 / 往返，以及新建书结构、封面、资源删除、章节重命名/排序、元数据）：

```bash
npm install --no-save jsdom
node tools/run-toc-test.mjs
```

CI（`.github/workflows/`）在推送与 PR 时跑前端 typecheck/build 与 Go vet/test。

### 发布

`npm run release:github` 调用 `tools/publish-github.ps1`（PowerShell）发布到 GitHub Releases。

## 项目结构

```
epub-studio/
├─ main.go               # Wails 入口：窗口参数、资源嵌入、单实例
├─ app.go                # Go 后端：打开/保存对话框、命令行传参、文件读写
├─ wails.json            # Wails 配置（前端目录、产物名、.epub 文件关联）
├─ capacitor.config.ts   # Capacitor 配置（appId: com.epubstudio.app，webDir: dist）
├─ index.html / vite.config.ts / tsconfig.json
├─ package.json          # 前端依赖与脚本（dev/build/typecheck/desktop:*/android:*）
├─ src/                  # 前端（React + TS）
│  ├─ main.tsx / App.tsx / styles.css
│  ├─ core/
│  │  ├─ epub.ts         # EpubBook：解包、OPF 解析、章节增删、元数据、打包
│  │  ├─ xhtml.ts        # body 提取/回写、DOM→良构 XHTML 序列化、URL 改写
│  │  └─ paths.ts        # 路径解析、编码、字数统计等纯函数
│  ├─ platform/bridge.ts # 三套 IO：Wails 绑定 / Capacitor / 浏览器
│  └─ ui/
│     ├─ QuickEditor.tsx # 快速模式：iframe + contenteditable + 工具栏
│     ├─ ProEditor.tsx   # 专业模式：CodeMirror 6
│     ├─ AssetPreview.tsx# 图片/音频/视频等资源的预览与删除
│     ├─ Sidebar.tsx     # 章节 / 目录 / 文件 / 书籍信息
│     └─ TitleBar.tsx    # 无边框窗口自绘标题栏与窗口按钮
├─ build/                # 应用图标、Windows 资源、NSIS 脚本
├─ assets/               # 应用图标等静态资源
├─ android/              # Capacitor 生成的原生工程（可导入 Android Studio）
├─ tools/                # 示例书生成、图标生成、截图/自动化测试、发布脚本
├─ docs/                 # 界面截图
└─ sample/shanhai.epub   # 自测用示例书
```

### 四个关键实现细节

1. **回写不破坏文件**：快速模式只替换 `<body>` 内部字符串，`<head>`、根元素的 `xmlns`、`body` 上的 class/style 全部原样保留。序列化时自建 XHTML 输出器，保证 `&nbsp;`→`&#160;`、void 元素自闭合、属性转义，避免生成非良构 XML。
2. **图片地址双向映射**：编辑器里 `<img src="blob:...">` 便于渲染，同时用 `data-epub-src` 记住原始相对路径，保存时还原，绝不把 blob 地址写进书里。
3. **前后端数据通道**：EPUB 是二进制，走 JSON 绑定不合适，所以统一用 base64 传输（JS `btoa` ↔ Go `base64.StdEncoding`），Go 侧解码后直接 `os.WriteFile`。
4. **保存与关闭保护**：桌面端打开时记住绝对路径，`Ctrl+S` 走 Go 的 `SaveEpubTo` 直接覆盖原文件；没有路径（新书 / 网页 / 安卓）时自动退化为另存为 / 下载 / 分享。关闭窗口由 Go 的 `OnBeforeClose` 拦截，再通过事件让前端确认，确认后才真正退出。

## 许可证

[MIT License](LICENSE) © 2026 shenliuyu18
