import { useEffect, useState } from 'react';
import type { EditMode, EpubBook } from '../core/epub';
import {
  appVersionLabel,
  isDesktop,
  windowClose,
  windowIsMaximised,
  windowMinimise,
  windowToggleMaximise,
} from '../platform/bridge';
import { Icon } from './icons';

interface Props {
  book: EpubBook | null;
  dirty: boolean;
  mode: EditMode;
  busy: string | null;
  onMode: (mode: EditMode) => void;
  onOpen: () => void;
  onNew: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onToggleSidebar: () => void;
}

export function TitleBar({
  book,
  dirty,
  mode,
  busy,
  onMode,
  onOpen,
  onNew,
  onSave,
  onSaveAs,
  onToggleSidebar,
}: Props) {
  const title = book ? book.meta.title || book.fileName.replace(/\.epub$/i, '') : 'EPUB Studio';
  const desktop = isDesktop();

  return (
    <header className="titlebar">
      <button className="icon-btn menu-btn" onClick={onToggleSidebar} title="目录与文件">
        <Icon name="menu" />
      </button>

      <div className="brand">
        <span className="brand-mark">
          <Icon name="book" size={15} />
        </span>
        <span className="brand-name">EPUB Studio</span>
      </div>

      {book && (
        <div className="doc-title" title={book.fileName}>
          <span className="doc-name">{title}</span>
          {dirty && <span className="dirty-dot" title="有未保存的修改" />}
        </div>
      )}

      {/* 无边框窗口的拖动区域：这块留白可以拖动窗口 */}
      <div className="spacer drag-region" />

      <div className="mode-switch" role="group" aria-label="编辑模式" style={{ display: book ? undefined : 'none' }}>
        <button
          className={`mode-btn ${mode === 'quick' ? 'active' : ''}`}
          onClick={() => onMode('quick')}
          title="快速模式：直接改文字，不碰代码"
        >
          <Icon name="edit" size={14} />
          <span>快速</span>
        </button>
        <button
          className={`mode-btn ${mode === 'pro' ? 'active' : ''}`}
          onClick={() => onMode('pro')}
          title="专业模式：直接编辑 XHTML / CSS / OPF 源码"
        >
          <Icon name="code" size={14} />
          <span>专业</span>
        </button>
      </div>

      <div className="actions">
        <button className="btn ghost" onClick={onNew} title="新建空白书（Ctrl+N）">
          <Icon name="plus" size={15} />
          <span className="label">新建</span>
        </button>
        <button className="btn ghost" onClick={onOpen} title="打开 EPUB（Ctrl+O）">
          <Icon name="upload" size={15} />
          <span className="label">打开</span>
        </button>
        <button
          className={`btn primary ${dirty ? 'dirty' : ''}`}
          onClick={onSave}
          disabled={!book || !!busy}
          title="保存到原文件；没有原文件时会弹出保存对话框（Ctrl+S）"
        >
          <Icon name="save" size={15} />
          <span className="label">{busy ? '处理中' : '保存'}</span>
        </button>
        <button
          className="btn ghost"
          onClick={onSaveAs}
          disabled={!book || !!busy}
          title="另存为新文件（Ctrl+Shift+S）"
        >
          <Icon name="export" size={15} />
          <span className="label">另存为</span>
        </button>
      </div>

      {!desktop && <span className="platform-tag">{appVersionLabel()}</span>}
      {desktop && <WindowControls />}
    </header>
  );
}

/** 无边框窗口的自绘最小化 / 最大化 / 关闭 */
function WindowControls() {
  const [maximised, setMaximised] = useState(false);

  useEffect(() => {
    let alive = true;
    void windowIsMaximised().then((value) => {
      if (alive) setMaximised(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const toggle = () => {
    windowToggleMaximise();
    window.setTimeout(() => {
      void windowIsMaximised().then(setMaximised);
    }, 120);
  };

  return (
    <div className="window-controls">
      <button className="wc-btn" onClick={windowMinimise} title="最小化" aria-label="最小化">
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5h10" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
      <button className="wc-btn" onClick={toggle} title={maximised ? '还原' : '最大化'} aria-label="最大化">
        {maximised ? (
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor">
            <path d="M2.5 3.5h5v5h-5z" />
            <path d="M0.5 7.5v-6h6" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor">
            <rect x="0.5" y="0.5" width="9" height="9" />
          </svg>
        )}
      </button>
      <button className="wc-btn close" onClick={windowClose} title="关闭" aria-label="关闭">
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 0l10 10M10 0L0 10" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
    </div>
  );
}
