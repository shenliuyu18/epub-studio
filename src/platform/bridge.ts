/**
 * 平台桥接：
 *  - 桌面端（Wails / Go）：走绑定方法，原生文件对话框由 Go 侧弹出
 *  - 安卓端（Capacitor）：走文件系统 + 分享
 *  - 纯浏览器：退化为 input[type=file] 与下载
 */

export interface OpenResult {
  name: string;
  path?: string;
  data: ArrayBuffer;
}

export interface SaveResult {
  ok: boolean;
  message: string;
  /** 桌面端保存成功后的绝对路径 */
  path?: string;
}

/* ---------------- Wails 注入的类型 ---------------- */

interface WailsFilePayload {
  name: string;
  path: string;
  data: string; // base64
}

interface WailsBindings {
  OpenEpub(): Promise<WailsFilePayload | null>;
  SaveEpub(fileName: string, dataBase64: string): Promise<{ ok: boolean; path: string; message: string }>;
  SaveEpubTo(path: string, dataBase64: string): Promise<{ ok: boolean; path: string; message: string }>;
  SetDirty(dirty: boolean): Promise<void>;
  QuitApp(): Promise<void>;
  TakePendingFile(): Promise<WailsFilePayload | null>;
  Platform(): Promise<string>;
}

interface WailsRuntime {
  WindowMinimise(): void;
  WindowToggleMaximise(): void;
  WindowIsMaximised(): Promise<boolean>;
  WindowSetTitle(title: string): void;
  BrowserOpenURL(url: string): void;
  Quit(): void;
  EventsOn(name: string, cb: (data?: unknown) => void): void;
}

declare global {
  interface Window {
    go?: { main?: { App?: WailsBindings } };
    runtime?: WailsRuntime;
  }
}

const wailsApp = (): WailsBindings | null => window.go?.main?.App ?? null;
const wailsRuntime = (): WailsRuntime | null => window.runtime ?? null;

export const isWails = (): boolean => !!wailsApp();
export const isDesktop = (): boolean => isWails();

export const desktopPlatform = (): string => {
  if (!isWails()) return 'web';
  return /Mac/i.test(navigator.userAgent) ? 'darwin' : /Linux/i.test(navigator.userAgent) ? 'linux' : 'windows';
};

function isNative(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

export const isAndroid = (): boolean => isNative() && /android/i.test(navigator.userAgent);

export function appVersionLabel(): string {
  if (isWails()) return '桌面版';
  if (isNative()) return '安卓版';
  return '网页版';
}

/* ---------------- base64 互转 ---------------- */

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/* ---------------- 文件打开 / 保存 ---------------- */

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.epub,application/epub+zip';
    input.style.display = 'none';
    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
      input.remove();
    };
    // 用户取消时不会有 change 事件，靠窗口重新聚焦兜底清理
    window.addEventListener(
      'focus',
      () => {
        setTimeout(() => {
          if (!input.files?.length) resolve(null);
          input.remove();
        }, 1200);
      },
      { once: true },
    );
    document.body.appendChild(input);
    input.click();
  });
}

export async function openEpubFile(): Promise<OpenResult | null> {
  const desktop = wailsApp();
  if (desktop) {
    const payload = await desktop.OpenEpub();
    if (!payload) return null;
    return { name: payload.name, path: payload.path, data: base64ToArrayBuffer(payload.data) };
  }
  const file = await pickFile();
  if (!file) return null;
  const data = await file.arrayBuffer();
  return { name: file.name, data };
}

/**
 * 保存 EPUB。
 * - 传了 targetPath（桌面端原文件路径）就直接覆盖写回，不弹对话框
 * - 不传则弹「另存为」；安卓走分享面板，浏览器走下载
 */
export async function saveEpubFile(
  fileName: string,
  bytes: Uint8Array,
  targetPath?: string | null,
): Promise<SaveResult> {
  const desktop = wailsApp();
  if (desktop) {
    if (targetPath) {
      const result = await desktop.SaveEpubTo(targetPath, bytesToBase64(bytes));
      if (!result.ok) return { ok: false, message: result.message || '保存失败' };
      return { ok: true, path: result.path, message: `已保存到 ${result.path}` };
    }
    const result = await desktop.SaveEpub(fileName, bytesToBase64(bytes));
    if (!result.ok) return { ok: false, message: result.message || '保存失败' };
    return { ok: true, path: result.path, message: `已保存到 ${result.path}` };
  }

  if (isNative()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const data = bytesToBase64(bytes);
      const written = await Filesystem.writeFile({
        path: fileName,
        data,
        directory: Directory.Cache,
        recursive: true,
      });
      try {
        const { Share } = await import('@capacitor/share');
        await Share.share({
          title: fileName,
          text: '由 EPUB Studio 导出',
          url: written.uri,
          dialogTitle: '保存或分享 EPUB',
        });
        return { ok: true, message: '已导出，请在分享面板中选择保存位置' };
      } catch {
        return { ok: true, message: `已导出到 ${written.uri}` };
      }
    } catch (err) {
      return { ok: false, message: `导出失败：${(err as Error).message}` };
    }
  }

  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/epub+zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { ok: true, message: '已开始下载' };
}

export function openExternal(url: string): void {
  const rt = wailsRuntime();
  if (rt) {
    rt.BrowserOpenURL(url);
    return;
  }
  window.open(url, '_blank', 'noopener');
}

export function setWindowTitle(title: string): void {
  document.title = title;
  wailsRuntime()?.WindowSetTitle(title);
}

/** 桌面端：命令行 / 文件关联 / 二次启动时打开 epub */
export function onDesktopOpenFile(cb: (file: OpenResult) => void): void {
  const rt = wailsRuntime();
  const app = wailsApp();
  if (!rt || !app) return;

  const convert = (payload: WailsFilePayload | null | undefined): OpenResult | null =>
    payload ? { name: payload.name, path: payload.path, data: base64ToArrayBuffer(payload.data) } : null;

  rt.EventsOn('file:open', (payload) => {
    const file = convert(payload as WailsFilePayload);
    if (file) cb(file);
  });

  // 启动时带的文件：等前端就绪后主动来取，避免事件早于监听注册
  void app
    .TakePendingFile()
    .then((payload) => {
      const file = convert(payload);
      if (file) cb(file);
    })
    .catch(() => {});
}

/* ---------------- 窗口控制（无边框窗口用） ---------------- */

export function windowMinimise(): void {
  wailsRuntime()?.WindowMinimise();
}

export function windowToggleMaximise(): void {
  wailsRuntime()?.WindowToggleMaximise();
}

export function windowClose(): void {
  wailsRuntime()?.Quit();
}

/** 把未保存状态同步给 Go 侧，窗口关闭时可据此拦截 */
export function setDirtyState(dirty: boolean): void {
  void wailsApp()
    ?.SetDirty(dirty)
    ?.catch(() => {});
}

/** 用户确认丢弃改动后真正退出 */
export function quitApp(): void {
  const app = wailsApp();
  if (app) {
    void app.QuitApp().catch(() => {});
    return;
  }
  window.close();
}

/** 桌面端点关闭按钮且有未保存改动时，Go 侧会拦下并广播这个事件 */
export function onDesktopCloseRequest(cb: () => void): void {
  wailsRuntime()?.EventsOn('app:close-request', () => cb());
}

export async function windowIsMaximised(): Promise<boolean> {
  const rt = wailsRuntime();
  if (!rt) return false;
  try {
    return await rt.WindowIsMaximised();
  } catch {
    return false;
  }
}
