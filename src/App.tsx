import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BookMeta, EditMode, EpubBook } from './core/epub';
import { EpubBook as Book } from './core/epub';
import { basename } from './core/paths';
import { writeToc } from './core/toc';
import type { TocNode } from './core/toc';
import { QuickEditor } from './ui/QuickEditor';
import { ProEditor } from './ui/ProEditor';
import { AssetPreview } from './ui/AssetPreview';
import { Sidebar } from './ui/Sidebar';
import type { SidebarTab } from './ui/Sidebar';
import { TitleBar } from './ui/TitleBar';
import { Icon } from './ui/icons';
import {
  isDesktop,
  onDesktopCloseRequest,
  onDesktopOpenFile,
  openEpubFile,
  quitApp,
  saveEpubFile,
  setDirtyState,
  setWindowTitle,
} from './platform/bridge';
import type { OpenResult } from './platform/bridge';

const isHtmlPath = (p: string) => /\.(xhtml|html|htm)$/i.test(p);

interface ToastState {
  id: number;
  text: string;
  kind: 'ok' | 'error';
}

export default function App() {
  const [book, setBook] = useState<EpubBook | null>(null);
  const [bookSeq, setBookSeq] = useState(0);
  const [path, setPath] = useState('');
  /** 桌面端打开时的原文件绝对路径；没有它就只能「另存为」 */
  const [filePath, setFilePath] = useState<string | null>(null);
  /** 正在全屏预览的二进制资源 */
  const [preview, setPreview] = useState<string | null>(null);
  const [fragment, setFragment] = useState<string | null>(null);
  const [mode, setMode] = useState<EditMode>('quick');
  const [tab, setTab] = useState<SidebarTab>('chapters');
  const [dirty, setDirty] = useState(false);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [drawer, setDrawer] = useState(false);

  const bookRef = useRef<EpubBook | null>(null);
  const pathRef = useRef('');
  const seqRef = useRef(0);
  const dirtyTimer = useRef<number | null>(null);

  useEffect(() => {
    bookRef.current = book;
  }, [book]);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  /** 调试/自动化测试用的只读入口 */
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__epubStudio = {
      getBook: () => bookRef.current,
      getPath: () => pathRef.current,
      setMode: (next: EditMode) => setMode(next),
    };
  }, []);

  const notify = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ id: Date.now(), text, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /** 编辑发生后：延迟打脏标记，避免每个按键都重绘侧栏 */
  const markDirty = useCallback(() => {
    // 立即同步给 Go：避免刚编辑就关窗时，300ms 防抖还没把 dirty 传过去
    setDirtyState(true);
    const seq = seqRef.current;
    if (dirtyTimer.current) window.clearTimeout(dirtyTimer.current);
    dirtyTimer.current = window.setTimeout(() => {
      if (seq !== seqRef.current) return;
      setDirty(true);
      setRev((r) => r + 1);
    }, 300);
  }, []);

  const openFrom = useCallback(
    async (res: OpenResult | null) => {
      if (!res) return;
      setBusy('正在解析 EPUB…');
      try {
        const loaded = await Book.open(res.data, res.name);
        if (!loaded.chapters.length) throw new Error('这本书里没有可编辑的章节');
        seqRef.current += 1;
        setBookSeq((s) => s + 1);
        setBook(loaded);
        setPath(loaded.chapters[0].path);
        setFilePath(res.path ?? null);
        setPreview(null);
        setFragment(null);
        setMode('quick');
        setTab('chapters');
        setDirty(false);
        setRev((r) => r + 1);
        setWindowTitle(`EPUB Studio — ${loaded.meta.title || res.name}`);
        notify(`已打开《${loaded.meta.title || res.name}》`);
      } catch (err) {
        notify((err as Error).message || '打开失败', 'error');
      } finally {
        setBusy(null);
      }
    },
    [notify],
  );

  const handleOpen = useCallback(async () => {
    try {
      const res = await openEpubFile();
      await openFrom(res);
    } catch (err) {
      notify(`打开失败：${(err as Error).message}`, 'error');
    }
  }, [openFrom, notify]);

  const handleNew = useCallback(() => {
    const fresh = Book.createEmpty('未命名书籍', '');
    seqRef.current += 1;
    setBookSeq((s) => s + 1);
    setBook(fresh);
    setPath(fresh.chapters[0]?.path ?? '');
    setFilePath(null);
    setPreview(null);
    setFragment(null);
    setMode('quick');
    setTab('meta');
    setDirty(false);
    setRev((r) => r + 1);
    setWindowTitle('EPUB Studio — 新建书籍');
    notify('已新建空白书，先填书名和作者再动笔');
  }, [notify]);

  const persist = useCallback(
    async (targetPath: string | null, label: string) => {
      const current = bookRef.current;
      if (!current) return;
      setBusy('正在打包 EPUB…');
      try {
        const bytes = await current.toBytes();
        setBusy('正在保存…');
        const res = await saveEpubFile(current.suggestedFileName(), bytes, targetPath);
        if (res.ok) {
          setDirty(false);
          if (res.path) {
            setFilePath(res.path);
            current.fileName = basename(res.path);
            setWindowTitle(`EPUB Studio — ${current.meta.title || current.fileName}`);
          }
          notify(res.message);
        } else if (res.message !== '已取消保存') {
          notify(res.message, 'error');
        }
      } catch (err) {
        notify(`${label}失败：${(err as Error).message}`, 'error');
      } finally {
        setBusy(null);
      }
    },
    [notify],
  );

  /** 保存：有原文件就直接覆盖，没有就退化为另存为 */
  const handleSave = useCallback(() => {
    void persist(filePath, '保存');
  }, [persist, filePath]);

  const handleSaveAs = useCallback(() => {
    void persist(null, '另存为');
  }, [persist]);

  const switchMode = useCallback((next: EditMode) => {
    const current = bookRef.current;
    if (!current) return;
    if (next === 'quick' && !isHtmlPath(pathRef.current)) {
      const first = current.chapters[0];
      if (first) setPath(first.path);
    }
    setMode(next);
  }, []);

  const selectFile = useCallback(
    (target: string, anchor?: string) => {
      const current = bookRef.current;
      if (!current) return;
      if (!current.isText(target)) {
        setPreview(target);
        setDrawer(false);
        return;
      }
      setPreview(null);
      setPath(target);
      setFragment(anchor || null);
      if (!isHtmlPath(target) && mode === 'quick') setMode('pro');
      setDrawer(false);
    },
    [mode],
  );

  const handleAddChapter = useCallback(() => {
    const current = bookRef.current;
    if (!current) return;
    try {
      const created = current.addChapter('新章节');
      setPath(created);
      setMode('quick');
      setDirty(true);
      setRev((r) => r + 1);
      notify('已添加新章节');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [notify]);

  const handleDeleteChapter = useCallback(
    (target: string) => {
      const current = bookRef.current;
      if (!current) return;
      const title = current.chapterTitle(target);
      if (!window.confirm(`确定删除《${title}》这一章？\n删除后需要重新打开原文件才能找回。`)) return;
      try {
        const next = current.removeChapter(target);
        if (target === pathRef.current) setPath(next);
        setDirty(true);
        setRev((r) => r + 1);
        notify(`已删除《${title}》`);
      } catch (err) {
        notify((err as Error).message, 'error');
      }
    },
    [notify],
  );

  const handleMoveChapter = useCallback((target: string, delta: number) => {
    const current = bookRef.current;
    if (!current) return;
    current.moveChapter(target, delta);
    setDirty(true);
    setRev((r) => r + 1);
  }, []);

  const handleReorderChapter = useCallback((target: string, index: number) => {
    const current = bookRef.current;
    if (!current) return;
    const from = current.spine.indexOf(target);
    if (from < 0) return;
    // 拖拽时 index 是“放到第几行”，向前拖要减 1（删除自身后目标行会左移）
    const to = from < index ? index - 1 : index;
    current.moveChapterTo(target, to);
    setDirty(true);
    setRev((r) => r + 1);
  }, []);

  const handleRenameChapter = useCallback(
    (target: string, name: string) => {
      const current = bookRef.current;
      if (!current) return;
      const next = current.renameChapterFile(target, name);
      if (target === pathRef.current) setPath(next);
      setDirty(true);
      setRev((r) => r + 1);
      notify(`已重命名为 ${basename(next)}`);
    },
    [notify],
  );

  const handleDeleteEntry = useCallback(
    (target: string) => {
      const current = bookRef.current;
      if (!current) return;
      if (!window.confirm(`确定从书中删除 ${basename(target)}？\n引用了这个资源的页面可能显示空白。`)) return;
      try {
        current.removeEntry(target);
        setPreview((value) => (value === target ? null : value));
        if (target === pathRef.current) {
          const first = current.chapters[0];
          if (first) setPath(first.path);
        }
        setDirty(true);
        setRev((r) => r + 1);
        notify(`已删除 ${basename(target)}`);
      } catch (err) {
        notify((err as Error).message, 'error');
      }
    },
    [notify],
  );

  const handleSetCover = useCallback(
    async (file: File) => {
      const current = bookRef.current;
      if (!current) return;
      setBusy('正在写入封面…');
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        current.setCoverImage(file.name, bytes);
        setDirty(true);
        setRev((r) => r + 1);
        notify('封面已更新');
      } catch (err) {
        notify(`封面写入失败：${(err as Error).message}`, 'error');
      } finally {
        setBusy(null);
      }
    },
    [notify],
  );

  const handleSyncToc = useCallback(() => {
    const current = bookRef.current;
    if (!current) return;
    try {
      current.syncToc();
      setDirty(true);
      setRev((r) => r + 1);
      notify('目录已按当前章节顺序重建');
    } catch (err) {
      notify(`重建目录失败：${(err as Error).message}`, 'error');
    }
  }, [notify]);

  const handleTocChange = useCallback(
    (nodes: TocNode[]) => {
      const current = bookRef.current;
      if (!current) return;
      try {
        writeToc(current, nodes);
        setDirty(true);
        setRev((r) => r + 1);
      } catch (err) {
        notify(`目录写入失败：${(err as Error).message}`, 'error');
      }
    },
    [notify],
  );

  const handleApplyMeta = useCallback(
    (patch: Partial<BookMeta>) => {
      const current = bookRef.current;
      if (!current) return;
      try {
        current.updateMeta(patch);
        setDirty(true);
        setRev((r) => r + 1);
        setWindowTitle(`EPUB Studio — ${current.meta.title || current.fileName}`);
        notify('书籍信息已写入');
      } catch (err) {
        notify(`写入失败：${(err as Error).message}`, 'error');
      }
    },
    [notify],
  );

  const handleReloadStructure = useCallback(() => {
    const current = bookRef.current;
    if (!current) return;
    try {
      current.reload();
      setRev((r) => r + 1);
      notify('已重新读取 OPF 结构');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [notify]);

  /* 快捷键 */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === 'o') {
        event.preventDefault();
        void handleOpen();
      } else if (key === 's') {
        event.preventDefault();
        if (event.shiftKey) handleSaveAs();
        else handleSave();
      } else if (key === 'n') {
        event.preventDefault();
        handleNew();
      } else if (key === '1') {
        event.preventDefault();
        switchMode('quick');
      } else if (key === '2') {
        event.preventDefault();
        switchMode('pro');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleOpen, handleSave, handleSaveAs, handleNew, switchMode]);

  /* 把未保存状态同步给桌面端，关闭窗口时 Go 侧会据此拦截 */
  useEffect(() => {
    setDirtyState(dirty);
  }, [dirty]);

  /* 桌面端点了关闭且存在未保存改动：这里弹确认，确认后才真正退出 */
  useEffect(() => {
    onDesktopCloseRequest(() => {
      if (window.confirm('有未保存的修改，确定要关闭吗？\n选择「取消」可以回到编辑器继续修改。')) {
        quitApp();
      }
    });
  }, []);

  /* 拖拽打开 */
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      if (!/\.epub$/i.test(file.name)) {
        notify('只支持拖入 .epub 文件', 'error');
        return;
      }
      void file.arrayBuffer().then((data) => openFrom({ name: file.name, data }));
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [openFrom, notify]);

  /* 桌面端：从文件关联打开 */
  useEffect(() => {
    onDesktopOpenFile((file) => void openFrom(file));
  }, [openFrom]);

  const currentChapter = book && isHtmlPath(path) ? book.chapterTitle(path) : '';
  const totalWords = useMemo(() => (book ? book.wordCount() : 0), [book, rev]);

  return (
    <div className="app">
      <TitleBar
        book={book}
        dirty={dirty}
        mode={mode}
        busy={busy}
        onMode={switchMode}
        onOpen={() => void handleOpen()}
        onNew={handleNew}
        onSave={() => void handleSave()}
        onSaveAs={() => void handleSaveAs()}
        onToggleSidebar={() => setDrawer((v) => !v)}
      />

      <div className="body">
        {book && (
          <div className={`sidebar-shell ${drawer ? 'open' : ''}`}>
            <Sidebar
              book={book}
              path={path}
              fragment={fragment}
              mode={mode}
              tab={tab}
              rev={rev}
              onTab={setTab}
              onSelect={selectFile}
              onJump={selectFile}
              onAddChapter={handleAddChapter}
              onDeleteChapter={handleDeleteChapter}
              onMoveChapter={handleMoveChapter}
              onReorderChapter={handleReorderChapter}
              onRenameChapter={handleRenameChapter}
              onDeleteEntry={handleDeleteEntry}
              onSetCover={handleSetCover}
              onSyncToc={handleSyncToc}
              onApplyMeta={handleApplyMeta}
              onTocChange={handleTocChange}
              onNotify={notify}
            />
          </div>
        )}
        {drawer && <div className="drawer-mask" onClick={() => setDrawer(false)} />}

        <main className="main">
          {!book ? (
            <EmptyState onOpen={() => void handleOpen()} onNew={handleNew} />
          ) : preview ? (
            <AssetPreview
              book={book}
              path={preview}
              onDelete={handleDeleteEntry}
              onBack={() => setPreview(null)}
            />
          ) : mode === 'quick' ? (
            <QuickEditor
              book={book}
              path={path}
              fragment={fragment}
              docKey={`${bookSeq}:${path}#${fragment ?? ''}`}
              onChange={markDirty}
              onNavigate={selectFile}
              onSave={() => void handleSave()}
            />
          ) : (
            <ProEditor
              book={book}
              path={path}
              docKey={`${bookSeq}:${path}`}
              onChange={markDirty}
              onReloadStructure={handleReloadStructure}
            />
          )}

          {book && (
            <footer className="statusbar">
              <span className="status-item">
                <Icon name="book" size={12} />
                {book.chapters.length} 章 · {totalWords.toLocaleString()} 字
              </span>
              {currentChapter && <span className="status-item">{currentChapter}</span>}
              <span className="status-item mono ellipsis">{preview ?? path}</span>
              <span className="spacer" />
              <span className="status-item">{mode === 'quick' ? '快速模式 · 直接改文字' : '专业模式 · 直接改代码'}</span>
              {dirty && <span className="status-item warn">未保存</span>}
            </footer>
          )}
        </main>
      </div>

      {busy && (
        <div className="busy-mask">
          <div className="busy-card">
            <span className="spinner" />
            <span>{busy}</span>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.kind}`}>
          <Icon name={toast.kind === 'ok' ? 'checkCircle' : 'alert'} size={15} />
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

function EmptyState({ onOpen, onNew }: { onOpen: () => void; onNew: () => void }) {
  return (
    <div className="empty">
      <div className="empty-inner">
        <div className="empty-badge">
          <Icon name="book" size={26} />
        </div>
        <h1>EPUB Studio</h1>
        <p className="empty-sub">
          两种模式，同一本书：<b>快速模式</b>直接改文字，排版和代码自动跟着变；
          <b>专业模式</b>直接改 XHTML / CSS / OPF。
        </p>

        <div className="empty-actions">
          <button className="btn primary lg" onClick={onOpen}>
            <Icon name="upload" size={16} />
            打开 EPUB
          </button>
          <button className="btn ghost lg" onClick={onNew}>
            <Icon name="plus" size={16} />
            新建空白书
          </button>
        </div>

        <p className="empty-drop">也可以把 .epub 文件直接拖到这里</p>

        <div className="empty-features">
          <div>
            <Icon name="edit" size={15} />
            <b>快速模式</b>
            <span>像写文档一样改正文，加粗、标题、插图都是点按钮</span>
          </div>
          <div>
            <Icon name="code" size={15} />
            <b>专业模式</b>
            <span>源码级编辑，语法高亮、行号、任意文件</span>
          </div>
          <div>
            <Icon name="list" size={15} />
            <b>结构管理</b>
            <span>章节增删排序、元数据、目录重建、一键导出</span>
          </div>
        </div>

        {isDesktop() && <p className="empty-tip">快捷键：Ctrl+O 打开 · Ctrl+S 保存 · Ctrl+Shift+S 另存为 · Ctrl+1/2 切换模式</p>}
      </div>
    </div>
  );
}
