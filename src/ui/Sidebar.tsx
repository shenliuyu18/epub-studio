import { useEffect, useRef, useState } from 'react';
import type { BookMeta, EditMode, EpubBook } from '../core/epub';
import { basename, dirname, extname, formatBytes } from '../core/paths';
import type { TocNode } from '../core/toc';
import {
  appendRoot,
  countToc,
  flattenToc,
  indentAt,
  insertAfter,
  moveWithin,
  outdentAt,
  readToc,
  removeAt,
  renameAt,
  tocFromHeadings,
} from '../core/toc';
import { Icon, fileIcon } from './icons';

export type SidebarTab = 'chapters' | 'toc' | 'files' | 'meta';

interface Props {
  book: EpubBook;
  path: string;
  fragment: string | null;
  mode: EditMode;
  tab: SidebarTab;
  rev: number;
  onTab: (tab: SidebarTab) => void;
  onSelect: (path: string) => void;
  onJump: (path: string, fragment: string) => void;
  onAddChapter: () => void;
  onDeleteChapter: (path: string) => void;
  onMoveChapter: (path: string, delta: number) => void;
  /** 拖拽排序：把 path 放到第 index 行（原始行序） */
  onReorderChapter: (path: string, index: number) => void;
  /** 重命名章节文件（只改文件名） */
  onRenameChapter: (path: string, name: string) => void;
  /** 删除非章节资源（图片 / 字体等） */
  onDeleteEntry: (path: string) => void;
  /** 上传并设为封面 */
  onSetCover: (file: File) => void;
  onSyncToc: () => void;
  onApplyMeta: (patch: Partial<BookMeta>) => void;
  onTocChange: (nodes: TocNode[]) => void;
  onNotify: (message: string, kind?: 'ok' | 'error') => void;
}

const TABS: { key: SidebarTab; label: string }[] = [
  { key: 'chapters', label: '章节' },
  { key: 'toc', label: '目录' },
  { key: 'files', label: '文件' },
  { key: 'meta', label: '信息' },
];

export function Sidebar(props: Props) {
  const { book, tab, onTab, rev } = props;
  void rev;

  return (
    <aside className="sidebar">
      <div className="tabs">
        {TABS.map((item) => (
          <button
            key={item.key}
            className={`tab ${tab === item.key ? 'active' : ''}`}
            onClick={() => onTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="sidebar-body">
        {tab === 'chapters' && <ChapterList {...props} />}
        {tab === 'toc' && <TocPanel {...props} />}
        {tab === 'files' && <FileList {...props} />}
        {tab === 'meta' && (
          <MetaPanel
            key={`${book.fileName}:${book.opfPath}`}
            book={book}
            onApply={props.onApplyMeta}
            onSetCover={props.onSetCover}
          />
        )}
      </div>

      <div className="sidebar-foot">
        <span>{book.chapters.length} 章</span>
        <span>·</span>
        <span>{book.entries.size} 个文件</span>
      </div>
    </aside>
  );
}

function ChapterList({
  book,
  path,
  onSelect,
  onAddChapter,
  onDeleteChapter,
  onMoveChapter,
  onReorderChapter,
  onRenameChapter,
  onNotify,
}: Props) {
  const chapters = book.chapters;
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ path: string; value: string } | null>(null);

  const submitRename = () => {
    if (!editing) return;
    const value = editing.value.trim();
    const current = editing.path;
    setEditing(null);
    if (!value) return;
    try {
      onRenameChapter(current, value);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">阅读顺序</span>
        <div className="panel-tools">
          <button className="icon-btn" onClick={onAddChapter} title="添加章节">
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>

      <div className="chapter-list">
        {chapters.map((c, i) => (
          <div
            key={c.path}
            className={`chapter-row ${c.path === path ? 'active' : ''} ${
              dragPath === c.path ? 'dragging' : ''
            } ${dropIndex === i ? 'drop-target' : ''}`}
            draggable={!editing}
            onDragStart={(e) => {
              setDragPath(c.path);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', c.path);
            }}
            onDragEnd={() => {
              setDragPath(null);
              setDropIndex(null);
            }}
            onDragOver={(e) => {
              if (!dragPath || dragPath === c.path) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setDropIndex(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragPath;
              setDragPath(null);
              setDropIndex(null);
              if (from && from !== c.path) onReorderChapter(from, i);
            }}
            onClick={() => onSelect(c.path)}
          >
            <span className="chapter-index">{String(i + 1).padStart(2, '0')}</span>
            {editing?.path === c.path ? (
              <input
                className="chapter-name-input"
                autoFocus
                value={editing.value}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setEditing({ path: c.path, value: e.target.value })}
                onBlur={submitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <span className="chapter-name" title={`${c.path}\n双击可重命名文件`} onDoubleClick={() => setEditing({ path: c.path, value: basename(c.path).replace(/\.[^.]+$/, '') })}>
                {c.title || '未命名章节'}
              </span>
            )}
            <span className="chapter-actions" onClick={(e) => e.stopPropagation()}>
              <button
                className="icon-btn xs"
                onClick={() => setEditing({ path: c.path, value: basename(c.path).replace(/\.[^.]+$/, '') })}
                title="重命名章节文件"
              >
                <Icon name="edit" size={12} />
              </button>
              <button
                className="icon-btn xs"
                disabled={i === 0}
                onClick={() => onMoveChapter(c.path, -1)}
                title="上移"
              >
                <Icon name="up" size={12} />
              </button>
              <button
                className="icon-btn xs"
                disabled={i === chapters.length - 1}
                onClick={() => onMoveChapter(c.path, 1)}
                title="下移"
              >
                <Icon name="down" size={12} />
              </button>
              <button className="icon-btn xs danger" onClick={() => onDeleteChapter(c.path)} title="删除章节">
                <Icon name="trash" size={12} />
              </button>
            </span>
          </div>
        ))}
      </div>
      <p className="panel-tip">
        点击切换章节；拖动行可调整阅读顺序；双击章节名可重命名文件。导出后目录顺序随之改变。
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- *
 * 目录编辑器
 * ---------------------------------------------------------------- */

function TocPanel({ book, path, fragment, rev, onJump, onSyncToc, onTocChange, onNotify }: Props) {
  const [toc, setToc] = useState<TocNode[]>(() => readToc(book));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ key: string; value: string } | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    setToc(readToc(book));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, rev]);

  const rows = flattenToc(toc, collapsed);

  const commit = (next: TocNode[]) => {
    setToc(next);
    onTocChange(next);
  };

  const toggle = (key: string) => {
    const next = new Set(collapsed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCollapsed(next);
  };

  const finishEdit = (indexPath: number[], value: string) => {
    setEditing(null);
    const label = value.trim();
    if (!label) return;
    commit(renameAt(toc, indexPath, label));
  };

  const generateFromHeadings = () => {
    if (
      !window.confirm(
        '按每章正文标题（H1-H6）重新生成多级目录？\n当前目录结构会被覆盖；没有 id 的标题会自动补上锚点。',
      )
    ) {
      return;
    }
    const next = tocFromHeadings(book);
    if (!next.length) {
      onNotify('正文里没有找到标题（H1～H6），可以改用「按章节重建」', 'error');
      return;
    }
    commit(next);
    onNotify(`已按标题生成 ${countToc(next)} 个目录项`);
  };

  const addEntry = () => {
    const target = book.chapters.find((c) => c.path === path) ?? book.chapters[0];
    const node: TocNode = {
      label: target ? book.chapterTitle(target.path) : '新条目',
      path: target?.path ?? '',
      fragment: '',
      children: [],
    };
    const lastRow = rows[rows.length - 1];
    commit(lastRow ? insertAfter(toc, lastRow.indexPath, node) : appendRoot(toc, node));
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">目录（{countToc(toc)}）</span>
        <div className="panel-tools">
          <button className="icon-btn" onClick={generateFromHeadings} title="按正文标题生成多级目录">
            <Icon name="sparkles" size={14} />
          </button>
          <button className="icon-btn" onClick={onSyncToc} title="按章节标题重建（一级目录）">
            <Icon name="refresh" size={14} />
          </button>
          <button className="icon-btn" onClick={addEntry} title="添加条目">
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>

      <div className="toc-list">
        {rows.map((row) => {
          const key = row.indexPath.join('.');
          const isEditing = editing?.key === key;
          const isCurrent =
            !!row.node.path && row.node.path === path && row.node.fragment === (fragment ?? '');
          return (
            <div
              key={key}
              className={`toc-row ${isCurrent ? 'current' : ''}`}
              style={{ paddingLeft: 2 + row.depth * 13 }}
            >
              {row.hasChildren ? (
                <button className="toc-toggle" onClick={() => toggle(key)} title="展开/收起">
                  <Icon name={row.collapsed ? 'chevronRight' : 'chevronDown'} size={11} />
                </button>
              ) : (
                <span className="toc-toggle" />
              )}

              {isEditing ? (
                <input
                  className="toc-input"
                  autoFocus
                  value={editing.value}
                  onChange={(e) => setEditing({ key, value: e.target.value })}
                  onBlur={() => {
                    if (cancelled.current) {
                      cancelled.current = false;
                      setEditing(null);
                      return;
                    }
                    finishEdit(row.indexPath, editing.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      cancelled.current = true;
                      e.currentTarget.blur();
                    }
                  }}
                />
              ) : (
                <span
                  className={`toc-label ${row.node.path ? '' : 'group'}`}
                  title={
                    row.node.path
                      ? `${row.node.path}${row.node.fragment ? `#${row.node.fragment}` : ''}\n单击跳转，双击改名`
                      : '分组标题（无跳转目标）\n双击改名'
                  }
                  onClick={() => {
                    if (!row.node.path) {
                      setEditing({ key, value: row.node.label });
                      return;
                    }
                    onJump(row.node.path, row.node.fragment);
                  }}
                  onDoubleClick={() => setEditing({ key, value: row.node.label })}
                >
                  {row.node.label}
                </span>
              )}

              {!isEditing && (
                <span className="toc-actions" onClick={(e) => e.stopPropagation()}>
                  <button title="上移" onClick={() => commit(moveWithin(toc, row.indexPath, -1))}>
                    <Icon name="up" size={11} />
                  </button>
                  <button title="下移" onClick={() => commit(moveWithin(toc, row.indexPath, 1))}>
                    <Icon name="down" size={11} />
                  </button>
                  <button
                    title="降级（成为上一项的子项）"
                    onClick={() => commit(indentAt(toc, row.indexPath))}
                  >
                    <Icon name="indent" size={11} />
                  </button>
                  <button title="升级" onClick={() => commit(outdentAt(toc, row.indexPath))}>
                    <Icon name="outdent" size={11} />
                  </button>
                  <button className="danger" title="删除" onClick={() => commit(removeAt(toc, row.indexPath))}>
                    <Icon name="trash" size={11} />
                  </button>
                </span>
              )}
            </div>
          );
        })}

        {!rows.length && (
          <div className="toc-empty">
            <p>这本书还没有目录条目。</p>
            <button className="btn ghost sm" onClick={generateFromHeadings}>
              按正文标题生成
            </button>
            <button className="btn ghost sm" onClick={onSyncToc}>
              按章节重建
            </button>
          </div>
        )}
      </div>

      <p className="panel-tip">
        单击跳转 · 双击改名 · ↑↓ 排序 · → 降级 / ← 升级。改动会同时写回 nav.xhtml 与 toc.ncx。
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- */

function FileList({ book, path, mode, onSelect, onDeleteEntry }: Props) {
  const groups = new Map<string, string[]>();
  for (const p of book.entries.keys()) {
    if (p === 'mimetype') continue;
    const dir = dirname(p);
    const list = groups.get(dir) || [];
    list.push(p);
    groups.set(dir, list);
  }
  const folders = [...groups.keys()].sort((a, b) => {
    if (a === '') return -1;
    if (b === '') return 1;
    return a.localeCompare(b);
  });

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">书籍文件</span>
        <span className="muted sm">{mode === 'quick' ? '点 CSS 自动切专业模式' : '全部可编辑'}</span>
      </div>
      {folders.map((folder) => (
        <div key={folder || '__root'} className="file-group">
          <div className="file-group-head">
            <Icon name="folder" size={13} />
            <span>{folder || '根目录'}</span>
            <span className="muted sm">{groups.get(folder)!.length}</span>
          </div>
          {groups
            .get(folder)!
            .sort((a, b) => a.localeCompare(b))
            .map((p) => {
              const size = book.entries.get(p)?.byteLength ?? 0;
              const ext = extname(p);
              const isText = book.isText(p);
              return (
                <div
                  key={p}
                  className={`file-row ${p === path ? 'active' : ''} ${isText ? '' : 'asset'}`}
                  onClick={() => onSelect(p)}
                  title={isText ? p : `${p}\n点击预览，右侧按钮可删除`}
                >
                  <Icon name={fileIcon(p)} size={13} />
                  <span className="file-name">{basename(p)}</span>
                  {book.changed.has(p) && <span className="changed-dot" title="已修改" />}
                  <span className="file-size">{ext === 'xhtml' || ext === 'css' ? '' : formatBytes(size)}</span>
                  {!isText && (
                    <button
                      className="file-del"
                      title="从书中删除这个资源"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEntry(p);
                      }}
                    >
                      <Icon name="trash" size={11} />
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      ))}
    </div>
  );
}

function MetaPanel({
  book,
  onApply,
  onSetCover,
}: {
  book: EpubBook;
  onApply: (patch: Partial<BookMeta>) => void;
  onSetCover: (file: File) => void;
}) {
  const [title, setTitle] = useState(book.meta.title);
  const [creators, setCreators] = useState(book.meta.creators.join('、'));
  const [language, setLanguage] = useState(book.meta.language || 'zh-CN');
  const [publisher, setPublisher] = useState(book.meta.publisher);
  const [identifier, setIdentifier] = useState(book.meta.identifier);
  const [description, setDescription] = useState(book.meta.description);
  const [date, setDate] = useState((book.meta.date || '').slice(0, 10));
  const [subjects, setSubjects] = useState(book.meta.subjects.join('、'));
  const [coverPath, setCoverPath] = useState(book.meta.coverPath || '');
  const coverInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCoverPath(book.meta.coverPath || '');
  }, [book.meta.coverPath]);

  const images = [...book.entries.keys()].filter((p) =>
    /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(p),
  );

  const submit = () => {
    onApply({
      title,
      creators: creators
        .split(/[,，、;；]/)
        .map((s) => s.trim())
        .filter(Boolean),
      language,
      publisher,
      identifier,
      description,
      date,
      subjects: subjects
        .split(/[,，、;；]/)
        .map((s) => s.trim())
        .filter(Boolean),
      coverPath: coverPath || null,
    });
  };

  return (
    <div className="panel meta-panel">
      <div className="panel-head">
        <span className="panel-title">书籍信息</span>
      </div>

      <label className="field">
        <span>书名</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：山海旧事" />
      </label>

      <label className="field">
        <span>作者</span>
        <input
          value={creators}
          onChange={(e) => setCreators(e.target.value)}
          placeholder="多位作者用顿号或逗号分隔"
        />
      </label>

      <div className="field-row">
        <label className="field">
          <span>语言</span>
          <input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="zh-CN" />
        </label>
        <label className="field">
          <span>出版方</span>
          <input value={publisher} onChange={(e) => setPublisher(e.target.value)} placeholder="可选" />
        </label>
      </div>

      <div className="field-row">
        <label className="field">
          <span>出版日期</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>主题 / 标签</span>
          <input
            value={subjects}
            onChange={(e) => setSubjects(e.target.value)}
            placeholder="用顿号分隔"
          />
        </label>
      </div>

      <label className="field">
        <span>标识符（ISBN / UUID）</span>
        <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="可选" />
      </label>

      <label className="field">
        <span>简介</span>
        <textarea
          value={description}
          rows={3}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="一句话介绍这本书"
        />
      </label>

      <label className="field">
        <span>封面</span>
        <select value={coverPath} onChange={(e) => setCoverPath(e.target.value)}>
          <option value="">（不设置）</option>
          {images.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>

      <div className="cover-actions">
        <button className="btn ghost sm" onClick={() => coverInput.current?.click()}>
          <Icon name="picture" size={13} />
          上传封面图片
        </button>
        {coverPath && (
          <button className="btn ghost sm" onClick={() => setCoverPath('')}>
            清除封面
          </button>
        )}
        <input
          ref={coverInput}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onSetCover(file);
          }}
        />
      </div>

      {coverPath && book.assetUrl(coverPath) && (
        <div className="cover-preview">
          <img src={book.assetUrl(coverPath)!} alt="封面预览" />
        </div>
      )}

      <button className="btn primary block" onClick={submit}>
        <Icon name="check" size={15} />
        写入书籍信息
      </button>
      <p className="panel-tip">
        信息会写入 content.opf，导出后阅读器可见。上传封面会立即写入，其余字段点按钮保存。
      </p>
    </div>
  );
}
