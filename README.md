# EPUB Studio

一个跨平台的 EPUB 编辑器：**桌面端（Windows，Wails）+ 安卓端（Capacitor）**，同一套前端代码、两种编辑模式。

- **快速模式**：像写文档一样改正文。不碰代码，工具栏点按钮就能改标题、加粗、插图、调对齐，排版按书本身的 CSS 实时渲染。
- **专业模式**：直接改 XHTML / CSS / OPF / NCX 源码，语法高亮、行号、任意文件可编辑。

两种模式共享同一份数据模型，随时切换，改动不会丢。

| 快速模式 | 专业模式 | 目录编辑 |
| --- | --- | --- |
| ![快速模式](docs/screenshot-quick.png) | ![专业模式](docs/screenshot-pro.png) | ![目录编辑](docs/screenshot-toc.png) |

---

## 一、桌面壳为什么用 Wails

桌面端早期版本用的是 Electron，现已整体换成 [Wails v2](https://github.com/wailsapp/wails)（Go + 系统 WebView2）：

| | Electron | Wails（当前） |
| --- | --- | --- |
| 运行时 | 自带一份 Chromium + Node | 复用系统 WebView2 |
| 产物体积 | 约 180 MB（解压后） | **12 MB 单文件 exe** |
| 内存占用 | 较高 | 明显更低 |
| 原生能力 | 通过 Node | 直接 Go（`os`、`encoding/base64`、Win32） |

改造后的分层很清楚：**Go 负责所有 I/O 与原生窗口，前端只负责界面和 EPUB 逻辑**。

| 能力 | 采用的开源项目 |
| --- | --- |
| 桌面壳（窗口、原生对话框、单实例、文件关联） | [Wails v2](https://github.com/wailsapp/wails) + Go |
| EPUB 解包 / 打包（zip 读写，mimetype 必须首个且不压缩） | [JSZip](https://github.com/Stuk/jszip) |
| 源码编辑器（高亮、行号、撤销栈） | [CodeMirror 6](https://github.com/codemirror/dev) |
| 界面 | [React](https://github.com/facebook/react) |
| 安卓壳（WebView、文件系统、分享） | [Capacitor](https://github.com/ionic-team/capacitor) |

交互模型沿用 [Sigil](https://github.com/Sigil-Ebook/Sigil) 的双视图范式（Book View / Code View）：左侧结构树、中间编辑区、双模式切换、章节即 spine 项。
没有直接 fork Sigil，因为它的 C++/Qt 代码无法复用到安卓；复用的是设计，代码是一套可跨端的 TypeScript。

---

## 二、功能

**文件**
- 打开 `.epub`（桌面端走 Go 原生对话框；也可拖拽、命令行传参、二次启动打开）
- 新建空白书（自动生成完整结构：mimetype、container.xml、OPF、nav、CSS、首章）
- 导出 `.epub`（严格保证 `mimetype` 为第一个条目且 STORE 不压缩；只写新文件，不覆盖原书）
- 安卓端导出走系统分享面板，可存到本地或发给其他应用

**快速模式**
- 正文所见即所得：直接渲染书里的 CSS（图片、字体都通过 blob URL 真实加载）
- 段落样式（正文 / H1-H3 / 引用）、加粗、斜体、下划线、删除线、有序无序列表、左中右对齐、链接、插图、清除格式、撤销重做
- 粘贴自动转纯文本，避免从 Word 带入一堆脏标签
- 点章节内的内部链接可直接跳转；外部链接用系统浏览器打开
- 顶部可直接改章节标题（同步写入 `<title>`）
- 本章字数统计、当前章节内查找

**专业模式**
- 任意文本文件可编辑，按扩展名自动切换 XHTML / CSS / XML 高亮
- 编辑 OPF 后可点「重新加载结构」让侧栏重新读取 manifest / spine

**目录编辑**
- 目录树直接改：单击跳转到对应位置、双击改名、↑↓ 排序、→ 降级成上一项的子项、← 升级、删除
- 两种生成方式：**按正文标题**（H1-H6）生成多级目录，或**按章节标题**重建一级目录
- 从标题生成时，正文里没有 `id` 的标题会自动补锚点（`sec-1`、`sec-2`…），保证阅读器能精确跳转
- 双向同步：EPUB3 的 `nav.xhtml` 与 EPUB2 的 `toc.ncx` 同时更新，NCX 的 `playOrder` 按文档顺序重排
- 写回时只替换目录 nav 里的 `<ol>`，文件其余内容（head、landmarks 等其它 nav）原样保留

**结构管理**
- 章节增删、上移下移（直接改 spine 顺序）
- 元数据编辑：书名、作者（多作者）、语言、出版方、标识符、简介、封面
- 点击目录条目会跳到快速模式里对应的锚点位置

---

## 三、目录结构

```
epub-studio/
├─ main.go              # Wails 入口：窗口参数、资源嵌入、单实例
├─ app.go               # Go 后端：打开/保存对话框、命令行传参、文件读写
├─ wails.json           # Wails 配置（前端目录、产物名、文件关联）
├─ src/                 # 前端（React + TS）
│  ├─ core/
│  │  ├─ epub.ts        # EpubBook：解包、OPF 解析、章节增删、元数据、打包
│  │  ├─ xhtml.ts       # body 提取/回写、DOM→良构 XHTML 序列化、URL 改写
│  │  └─ paths.ts       # 路径解析、编码、字数统计等纯函数
│  ├─ platform/bridge.ts # 三套 IO：Wails 绑定 / Capacitor / 浏览器
│  ├─ ui/
│  │  ├─ QuickEditor.tsx # 快速模式：iframe + contenteditable + 工具栏
│  │  ├─ ProEditor.tsx   # 专业模式：CodeMirror 6
│  │  ├─ Sidebar.tsx     # 章节 / 文件 / 书籍信息
│  │  └─ TitleBar.tsx    # 无边框窗口自绘标题栏与窗口按钮
│  ├─ App.tsx
│  └─ styles.css
├─ build/               # 应用图标、Windows 资源、NSIS 脚本
├─ android/             # Capacitor 生成的原生工程（可导入 Android Studio）
├─ tools/               # 示例书生成、图标生成、截图/自动化测试脚本
├─ docs/                # 界面截图
└─ sample/shanhai.epub  # 自测用示例书
```

### 三个关键实现细节

1. **回写不破坏文件**：快速模式只替换 `<body>` 内部字符串，`<head>`、根元素的 `xmlns`、`body` 上的 class/style 全部原样保留。序列化时自建 XHTML 输出器，保证 `&nbsp;`→`&#160;`、void 元素自闭合、属性转义，避免生成非良构 XML。
2. **图片地址双向映射**：编辑器里 `<img src="blob:...">` 便于渲染，同时用 `data-epub-src` 记住原始相对路径，保存时还原，绝不把 blob 地址写进书里。
3. **前后端数据通道**：EPUB 是二进制，走 JSON 绑定不合适，所以统一用 base64 传输（JS `btoa` ↔ Go `base64.StdEncoding`），Go 侧解码后直接 `os.WriteFile`。

---

## 四、开发与构建

环境要求：Node 18+、Go 1.21+、[Wails CLI v2](https://wails.io/docs/gettingstarted/installation)、JDK 21 + Android SDK（Platform 35 / Build-Tools 35，仅安卓端需要）。

```bash
npm install
go install github.com/wailsapp/wails/v2/cmd/wails@latest

# 桌面端调试（热重载）
npm run desktop:dev

# 桌面端构建 -> build/bin/EPUB Studio.exe（单文件，可直接分发）
npm run desktop:build

# 端到端构建（含 NSIS 安装包，需要本机已安装 NSIS）
npm run desktop:installer

# 安卓：同步前端产物并构建 debug APK
npm run android:sync
npm run android:apk          # 产物：android/app/build/outputs/apk/debug/app-debug.apk
```

示例书（自测用）：`node tools/make-sample.mjs`

目录读写的自动化测试（Node + jsdom，覆盖解析 / 树编辑 / 写回 / 往返）：

```bash
npm install --no-save jsdom
node tools/run-toc-test.mjs
```

---

## 五、已构建产物

| 平台 | 文件 | 体积 | 说明 |
| --- | --- | --- | --- |
| Windows | `release/EPUB-Studio-1.0.0-win-x64.exe` | 12 MB | **单文件绿色版**，双击即用，无需安装 |
| Android | `release/EPUB-Studio-1.0.0-debug.apk` | 4.9 MB | 调试签名 APK，需允许"未知来源" |

`wails.json` 里已经声明了 `.epub` 文件关联（`fileAssociations`）。这条关联只有在打 NSIS 安装包并安装后才会写进注册表；
单文件 exe 形态下，仍可通过「打开方式」或把文件拖到 exe 上打开。

---

## 六、已知限制

- 快速模式不支持编辑 SVG 内部结构与 `epub:type` 语义标注（请在专业模式改）。
- 目录重建为单层结构（按章节顺序），不保留原有多级层级。
- 未内置 EPUB 规范校验（EpubCheck 需要 Java 运行时，后续可作为 Go 侧子进程接入）。
- 图片目前作为资源插入，不提供裁剪/压缩；超大图片会原样写入。
- 快速模式会移除章节内的 `<script>`（安全考虑），脚本型交互书请在专业模式维护。

---

## 七、数据安全

- 打开书只读入内存，**不会修改原文件**。
- 导出走「另存为」对话框，文件名默认沿用原文件名。
- 桌面端关闭窗口前若有未保存改动，会通过标题栏的橙点提示（不做强制拦截，避免误伤）。

---

## 八、发布与签名

### 版本号位置
- 桌面端：`wails.json` 的 `info.productVersion`（写进 exe 的资源信息）
- 安卓端：`android/app/build.gradle` 的 `versionCode` / `versionName`

### 安卓正式版签名
发布密钥库是 `android/app/epub-studio-release.jks`，口令在 `android/keystore.properties`，两者都已加入 `.gitignore`。

```bash
cd android && gradlew.bat assembleRelease
# 产物：android/app/build/outputs/apk/release/app-release.apk（已签名 + 已对齐）
```

没有 `keystore.properties` 时 release 构建不签名，方便别人克隆后直接调试。
**密钥库丢失就再也发不出同一应用的更新包**，务必离线备份。

### 发布到 GitHub

```bash
npm run release:github -- -Token ghp_xxx
```

等价于 `pwsh -File tools/publish-github.ps1 -Token <token>`。脚本依次完成：建仓库（已存在则复用）→ 推送 `main` 与 `v1.0.0` → 按 `release/RELEASE-NOTES.md` 建 Release → 上传 exe 与 apk。

