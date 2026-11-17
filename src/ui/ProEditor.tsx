import { useEffect, useRef, useState } from 'react';
import { basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { css as cssLang } from '@codemirror/lang-css';
import { html as htmlLang } from '@codemirror/lang-html';
import { xml as xmlLang } from '@codemirror/lang-xml';
import { oneDark } from '@codemirror/theme-one-dark';
import type { EpubBook } from '../core/epub';
import { extname } from '../core/paths';
import { Icon } from './icons';

interface Props {
  book: EpubBook;
  path: string;
  docKey: string;
  onChange: () => void;
  onReloadStructure: () => void;
}

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: '#0f1117' },
  '.cm-scroller': {
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Consolas, "Courier New", monospace',
    lineHeight: '1.65',
  },
  '.cm-content': { paddingBottom: '45vh', caretColor: '#7ea2ff' },
  '.cm-gutters': { backgroundColor: '#0c0e13', borderRight: '1px solid #1d222c', color: '#495164' },
  '.cm-activeLineGutter': { backgroundColor: '#161b25', color: '#8b95a8' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#24304a !important' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 12px' },
});

export function ProEditor({ book, path, docKey, onChange, onReloadStructure }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [stats, setStats] = useState({ lines: 0, chars: 0 });
  const isOpf = path === book.opfPath;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const text = book.text(path);
    const ext = extname(path);
    const language = ext === 'css' ? cssLang() : ext === 'xhtml' || ext === 'html' || ext === 'htm' ? htmlLang() : xmlLang();

    setStats({ lines: text.split('\n').length, chars: text.length });

    const view = new EditorView({
      state: EditorState.create({
        doc: text,
        extensions: [
          basicSetup,
          language,
          oneDark,
          theme,
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const value = update.state.doc.toString();
            if (value === book.text(path)) return;
            book.writeText(path, value);
            onChange();
            setStats({ lines: update.state.doc.lines, chars: value.length });
          }),
        ],
      }),
      parent: host,
    });

    return () => view.destroy();
  }, [path, docKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="pro-editor">
      <div className="editor-bar">
        <span className="file-path mono">
          <Icon name="code" size={13} />
          {path}
        </span>
        <span className="spacer" />
        {isOpf && (
          <button className="btn ghost sm" onClick={onReloadStructure} title="手工改完 OPF 后，重新读取目录结构">
            <Icon name="refresh" size={13} />
            重新加载结构
          </button>
        )}
        <span className="muted sm">{stats.lines} 行</span>
        <span className="muted sm">{stats.chars.toLocaleString()} 字符</span>
      </div>
      <div className="code-host" ref={hostRef} />
      <div className="editor-hint">
        {isOpf
          ? 'OPF 是这本书的“目录清单”，改完 manifest / spine 后点右上角「重新加载结构」。'
          : '直接编辑源码，保存时会按 XHTML 规则写回 EPUB。改坏了可用 Ctrl+Z 撤销。'}
      </div>
    </div>
  );
}
