import { useEffect, useMemo, useRef, useState } from 'react';
import type { EpubBook } from '../core/epub';
import { basename, countWords, dirname, extname, relativePath, resolveHref } from '../core/paths';
import { extractBodyInner, replaceBodyInner, serializeChildrenToXhtml, toEditorBody, toEditorCss } from '../core/xhtml';
import { openExternal } from '../platform/bridge';
import { Icon } from './icons';

const BASE_CSS = `
  :root { color-scheme: light; }
  html { background: #ffffff; }
  body {
    margin: 0;
    padding-bottom: 14vh;
    box-sizing: border-box;
    min-height: 100vh;
    outline: none;
    caret-color: #1c2230;
    -webkit-font-smoothing: antialiased;
  }
  /* 书里没写页边距时给个安全边距，避免文字贴边 */
  body.flush-margin { padding-left: 6%; padding-right: 6%; }
  body:empty::before { content: '点击这里开始输入正文…'; color: #b9c0cc; }
  img { max-width: 100%; height: auto; }
  ::selection { background: rgba(111, 140, 255, 0.26); }
  a { cursor: pointer; }
  a[href]:hover { text-decoration: underline; }
  ::-webkit-scrollbar { width: 11px; height: 11px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: rgba(20, 26, 38, 0.16);
    border: 3px solid transparent;
    background-clip: content-box;
    border-radius: 8px;
  }
  ::-webkit-scrollbar-thumb:hover { background: rgba(20, 26, 38, 0.3); background-clip: content-box; }
`;

function buildEditorDoc(book: EpubBook, path: string): string {
  const src = book.text(path);
  const body = toEditorBody(extractBodyInner(src), (ref) => book.urlFor(path, ref));

  const styles: string[] = [];
  for (const item of book.manifest) {
    if (item.mediaType !== 'text/css') continue;
    if (!book.entries.has(item.path)) continue;
    styles.push(toEditorCss(book.text(item.path), (ref) => book.urlFor(item.path, ref)));
  }
  for (const block of src.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []) {
    const css = block.replace(/^<style[^>]*>/i, '').replace(/<\/style>$/i, '');
    styles.push(toEditorCss(css, (ref) => book.urlFor(path, ref)));
  }

  const bodyClass = /<body[^>]*class=["']([^"']+)["']/i.exec(src)?.[1] || '';
  return `<!doctype html>
<html lang="${(book.meta.language || 'zh-CN').replace(/"/g, '')}">
<head><meta charset="utf-8"/><style>${BASE_CSS}</style>
${styles.map((css) => `<style>${css}</style>`).join('\n')}
</head>
<body class="${bodyClass}">${body}</body>
</html>`;
}

interface Props {
  book: EpubBook;
  path: string;
  /** 需要滚动到的锚点（目录跳转用） */
  fragment: string | null;
  docKey: string;
  onChange: () => void;
  onNavigate: (path: string, fragment?: string) => void;
  onSave: () => void;
}

export function QuickEditor({ book, path, fragment, docKey, onChange, onNavigate, onSave }: Props) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const docRef = useRef<Document | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [words, setWords] = useState(0);
  const [chapterTitle, setChapterTitle] = useState(() => book.chapterTitle(path));
  const [showFind, setShowFind] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const savedRange = useRef<Range | null>(null);

  const html = useMemo(() => buildEditorDoc(book, path), [docKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setChapterTitle(book.chapterTitle(path));
  }, [book, path, docKey]);

  const commit = () => {
    const doc = docRef.current;
    if (!doc) return;
    const bodyHtml = serializeChildrenToXhtml(doc.body);
    const src = book.text(path);
    const next = replaceBodyInner(src, bodyHtml);
    setWords(countWords(doc.body.textContent || ''));
    if (next === src) return;
    book.writeText(path, next);
    onChange();
  };

  const exec = (command: string, value?: string) => {
    const doc = docRef.current;
    if (!doc) return;
    doc.body.focus();
    try {
      doc.execCommand(command, false, value);
    } catch {
      /* 某些命令在个别 WebView 上不支持，忽略 */
    }
    commit();
  };

  const handleLoad = () => {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!doc || !doc.body) return;
    docRef.current = doc;
    doc.body.setAttribute('contenteditable', 'true');
    doc.body.setAttribute('spellcheck', 'false');
    doc.body.setAttribute('autocapitalize', 'off');

    // 书上没定义左右页边距时，补一个安全边距
    const style = doc.defaultView?.getComputedStyle(doc.body);
    if (style) {
      const inset = parseFloat(style.marginLeft) + parseFloat(style.paddingLeft);
      if (!(inset > 10)) doc.body.classList.add('flush-margin');
    }

    doc.addEventListener('input', commit);
    doc.addEventListener('blur', commit);
    doc.addEventListener('paste', (event) => {
      const e = event as ClipboardEvent;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text) return;
      e.preventDefault();
      doc.execCommand('insertText', false, text);
      commit();
    });
    doc.addEventListener('click', (event) => {
      const anchor = (event.target as HTMLElement | null)?.closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      event.preventDefault();
      if (!href || href.startsWith('#')) return;
      if (/^(https?:|mailto:)/i.test(href)) {
        openExternal(href);
        return;
      }
      const resolved = resolveHref(path, href);
      if (!resolved) return;
      if (resolved.path === path) {
        if (resolved.fragment) doc.getElementById(resolved.fragment)?.scrollIntoView({ block: 'start' });
        return;
      }
      if (book.entries.has(resolved.path)) onNavigate(resolved.path, resolved.fragment);
    });
    doc.addEventListener('keydown', (event) => {
      const e = event as KeyboardEvent;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        commit();
        onSave();
      } else if (key === 'b') {
        e.preventDefault();
        exec('bold');
      } else if (key === 'i') {
        e.preventDefault();
        exec('italic');
      } else if (key === 'u') {
        e.preventDefault();
        exec('underline');
      }
    });

    setWords(countWords(doc.body.textContent || ''));

    if (fragment) {
      const scrollToAnchor = () => doc.getElementById(fragment)?.scrollIntoView({ block: 'start' });
      scrollToAnchor();
      window.setTimeout(scrollToAnchor, 120);
    }
  };

  const insertImage = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const imagePath = book.addImage(file.name, bytes);
    const url = book.assetUrl(imagePath);
    const doc = docRef.current;
    if (!doc || !url) return;

    const img = doc.createElement('img');
    img.setAttribute('src', url);
    img.setAttribute('data-epub-src', relativePath(dirname(path), imagePath));

    const selection = doc.getSelection();
    let range: Range | null = null;
    if (selection && selection.rangeCount && doc.body.contains(selection.anchorNode)) {
      range = selection.getRangeAt(0);
    }
    if (range) {
      range.deleteContents();
      range.insertNode(img);
    } else {
      doc.body.appendChild(img);
    }
    const paragraph = doc.createElement('p');
    paragraph.innerHTML = '<br/>';
    img.after(paragraph);
    if (selection) {
      const caret = doc.createRange();
      caret.setStart(paragraph, 0);
      caret.collapse(true);
      selection.removeAllRanges();
      selection.addRange(caret);
    }
    commit();
  };

  const openLinkBar = () => {
    const doc = docRef.current;
    const selection = doc?.getSelection();
    savedRange.current = selection && selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    setShowLink(true);
  };

  const applyLink = (url: string) => {
    const doc = docRef.current;
    setShowLink(false);
    if (!doc) return;
    doc.body.focus();
    const selection = doc.getSelection();
    if (selection && savedRange.current) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
    doc.execCommand('createLink', false, url);
    commit();
  };

  const pickImage = () => fileRef.current?.click();

  const blockOptions = [
    { label: '正文', value: '<p>' },
    { label: 'H1', value: '<h1>' },
    { label: 'H2', value: '<h2>' },
    { label: 'H3', value: '<h3>' },
    { label: '引用', value: '<blockquote>' },
  ];

  return (
    <div className="quick-editor">
      <div className="toolbar" onMouseDown={(e) => e.preventDefault()}>
        <div className="tool-group">
          <button className="tool" onClick={() => exec('undo')} title="撤销 (Ctrl+Z)">
            <Icon name="undo" />
          </button>
          <button className="tool" onClick={() => exec('redo')} title="重做 (Ctrl+Shift+Z)">
            <Icon name="redo" />
          </button>
        </div>

        <div className="tool-group">
          {blockOptions.map((b) => (
            <button
              key={b.value}
              className={`tool text-tool ${b.label.length > 2 ? 'wide' : ''}`}
              onClick={() => exec('formatBlock', b.value)}
              title={`段落样式：${b.label}`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="tool-group">
          <button className="tool text-tool bold" onClick={() => exec('bold')} title="加粗 (Ctrl+B)">
            B
          </button>
          <button className="tool text-tool italic" onClick={() => exec('italic')} title="斜体 (Ctrl+I)">
            I
          </button>
          <button className="tool text-tool underline" onClick={() => exec('underline')} title="下划线 (Ctrl+U)">
            U
          </button>
          <button
            className="tool text-tool strike"
            onClick={() => exec('strikeThrough')}
            title="删除线"
          >
            S
          </button>
        </div>

        <div className="tool-group">
          <button className="tool" onClick={() => exec('insertUnorderedList')} title="无序列表">
            <Icon name="list" />
          </button>
          <button className="tool" onClick={() => exec('insertOrderedList')} title="有序列表">
            <Icon name="listOrdered" />
          </button>
        </div>

        <div className="tool-group">
          <button className="tool" onClick={() => exec('justifyLeft')} title="左对齐">
            <Icon name="alignLeft" />
          </button>
          <button className="tool" onClick={() => exec('justifyCenter')} title="居中">
            <Icon name="alignCenter" />
          </button>
          <button className="tool" onClick={() => exec('justifyRight')} title="右对齐">
            <Icon name="alignRight" />
          </button>
        </div>

        <div className="tool-group">
          <button className="tool" onClick={openLinkBar} title="插入链接">
            <Icon name="link" />
          </button>
          <button className="tool" onClick={pickImage} title="插入图片">
            <Icon name="picture" />
          </button>
          <button className="tool" onClick={() => exec('removeFormat')} title="清除格式">
            <Icon name="refresh" />
          </button>
        </div>

        <div className="spacer" />
        <div className="tool-group">
          <button className="tool text-tool wide" onClick={() => setShowFind((v) => !v)} title="查找文字">
            查找
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void insertImage(file);
          }}
        />
      </div>

      {showFind && (
        <FindReplaceBar
          frame={frameRef}
          onCommit={commit}
          onDone={() => setShowFind(false)}
        />
      )}
      {showLink && <LinkBar onCancel={() => setShowLink(false)} onApply={applyLink} />}

      <div className="chapter-bar">
        <input
          className="chapter-title-input"
          value={chapterTitle}
          placeholder="章节标题"
          onChange={(e) => {
            setChapterTitle(e.target.value);
            book.setChapterTitle(path, e.target.value);
            onChange();
          }}
          onBlur={() => book.setChapterTitle(path, chapterTitle, true)}
        />
        <span className="meta-chip">{words.toLocaleString()} 字</span>
        <span className="meta-chip mono">{basename(path)}</span>
      </div>

      <div className="paper-wrap">
        <div className="paper">
          <iframe
            key={docKey}
            ref={frameRef}
            className="editor-frame"
            title="所见即所得编辑器"
            srcDoc={html}
            onLoad={handleLoad}
          />
        </div>
      </div>
    </div>
  );
}

/** 链接输入条（WebView 里 window.prompt 不可靠，这里用内联输入） */
function LinkBar({ onApply, onCancel }: { onApply: (url: string) => void; onCancel: () => void }) {
  const [url, setUrl] = useState('https://');
  return (
    <div className="find-bar">
      <span className="muted sm">链接地址</span>
      <input
        autoFocus
        value={url}
        placeholder="https://example.com 或 chapter-2.xhtml#sec1"
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && url.trim()) onApply(url.trim());
          if (e.key === 'Escape') onCancel();
        }}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button className="btn primary sm" onClick={() => url.trim() && onApply(url.trim())}>
        插入
      </button>
      <button className="icon-btn" onClick={onCancel}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** 简易查找条：在 iframe 内高亮并滚动到匹配处 */
function FindReplaceBar({
  frame,
  onCommit,
  onDone,
}: {
  frame: React.RefObject<HTMLIFrameElement | null>;
  onCommit: () => void;
  onDone: () => void;
}) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const hitsRef = useRef<TextHit[]>([]);
  const indexRef = useRef(0);

  const docOf = () => frame.current?.contentDocument ?? null;

  const selectHit = (doc: Document, hit: TextHit) => {
    if (!doc.body.contains(hit.node)) return;
    const range = doc.createRange();
    range.setStart(hit.node, hit.start);
    range.setEnd(hit.node, hit.end);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    (hit.node.parentElement || doc.body).scrollIntoView({ block: 'center' });
  };

  const sync = (nextQuery: string, select: boolean, cs = caseSensitive, reset = true) => {
    const doc = docOf();
    if (!doc) return;
    if (!nextQuery.trim()) {
      hitsRef.current = [];
      indexRef.current = 0;
      setTotal(0);
      setIndex(0);
      setStatus('');
      return;
    }
    const list = collectMatches(doc.body, nextQuery, cs);
    hitsRef.current = list;
    if (reset) indexRef.current = 0;
    if (indexRef.current >= list.length) indexRef.current = 0;
    setTotal(list.length);
    setIndex(indexRef.current);
    setStatus(list.length ? '' : '未找到');
    if (select && list.length) selectHit(doc, list[indexRef.current]);
  };

  const step = (delta: number) => {
    const doc = docOf();
    if (!doc) return;
    const list = hitsRef.current;
    if (!list.length) {
      sync(query, true);
      return;
    }
    indexRef.current = (indexRef.current + delta + list.length) % list.length;
    setIndex(indexRef.current);
    setStatus('');
    selectHit(doc, list[indexRef.current]);
  };

  const replaceCurrent = () => {
    const doc = docOf();
    if (!doc || !query.trim()) return;
    if (!hitsRef.current.length) sync(query, true);
    const list = hitsRef.current;
    const hit = list[Math.min(indexRef.current, list.length - 1)];
    if (!hit) {
      setStatus('未找到');
      return;
    }
    const value = hit.node.nodeValue || '';
    hit.node.nodeValue = value.slice(0, hit.start) + replacement + value.slice(hit.end);
    onCommit();
    const next = collectMatches(doc.body, query, caseSensitive);
    hitsRef.current = next;
    if (indexRef.current >= next.length) indexRef.current = 0;
    setTotal(next.length);
    setIndex(indexRef.current);
    setStatus('已替换 1 处');
    if (next.length) selectHit(doc, next[indexRef.current]);
  };

  const replaceAll = () => {
    const doc = docOf();
    if (!doc || !query.trim()) return;
    const list = collectMatches(doc.body, query, caseSensitive);
    if (!list.length) {
      setStatus('未找到');
      return;
    }
    // 从后往前改文本节点，避免前面的替换让后面的偏移失效
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const hit = list[i];
      const value = hit.node.nodeValue || '';
      hit.node.nodeValue = value.slice(0, hit.start) + replacement + value.slice(hit.end);
    }
    onCommit();
    hitsRef.current = [];
    indexRef.current = 0;
    setTotal(0);
    setIndex(0);
    setStatus(`已替换 ${list.length} 处`);
  };

  const close = () => {
    docOf()?.getSelection()?.removeAllRanges();
    onDone();
  };

  return (
    <div className="find-bar replace-bar">
      <div className="find-row">
        <input
          autoFocus
          value={query}
          placeholder="在当前章节中查找…"
          onChange={(e) => {
            setQuery(e.target.value);
            sync(e.target.value, true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              step(e.shiftKey ? -1 : 1);
            }
            if (e.key === 'Escape') close();
          }}
        />
        <span className="muted sm find-count">
          {query.trim() ? (total ? `${index + 1} / ${total}` : '0 / 0') : ''}
        </span>
        <button className="icon-btn" onClick={() => step(-1)} title="上一个（Shift+Enter）">
          <Icon name="up" size={13} />
        </button>
        <button className="icon-btn" onClick={() => step(1)} title="下一个（Enter）">
          <Icon name="down" size={13} />
        </button>
        <label className="case-toggle" title="区分大小写">
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={(e) => {
              setCaseSensitive(e.target.checked);
              sync(query, true, e.target.checked);
            }}
          />
          Aa
        </label>
      </div>

      <div className="find-row">
        <input
          value={replacement}
          placeholder="替换为…"
          onChange={(e) => setReplacement(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              replaceCurrent();
            }
            if (e.key === 'Escape') close();
          }}
        />
        <button className="btn ghost sm" onClick={replaceCurrent} disabled={!query.trim()}>
          替换
        </button>
        <button className="btn ghost sm" onClick={replaceAll} disabled={!query.trim()}>
          全部替换
        </button>
        <span className="muted sm">{status}</span>
        <button className="icon-btn" onClick={close} title="关闭">
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  );
}

interface TextHit {
  node: Text;
  start: number;
  end: number;
}

/** 收集 body 里所有匹配（跳过 script / style） */
function collectMatches(root: Node, query: string, caseSensitive: boolean): TextHit[] {
  const doc = root.ownerDocument;
  if (!doc || !query) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const hits: TextHit[] = [];
  const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */, {
    acceptNode(node: Node): number {
      const tag = (node.parentElement?.tagName || '').toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'noscript') return 2; /* FILTER_REJECT */
      return 1; /* FILTER_ACCEPT */
    },
  });
  let node = walker.nextNode();
  while (node) {
    const text = node.nodeValue || '';
    const haystack = caseSensitive ? text : text.toLowerCase();
    let from = 0;
    while (from <= haystack.length - needle.length) {
      const at = haystack.indexOf(needle, from);
      if (at < 0) break;
      hits.push({ node: node as Text, start: at, end: at + needle.length });
      from = at + Math.max(needle.length, 1);
    }
    node = walker.nextNode();
  }
  return hits;
}
