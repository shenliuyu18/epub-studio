/**
 * XHTML 读写：把 <body> 内容安全地取出给可视化编辑器，
 * 再把编辑结果序列化回良构（well-formed）的 XHTML 片段。
 * 只替换 body 内部，因此 <head>、命名空间声明、body 上的 class/style 都不会被破坏。
 */

const XHTML_NS = 'http://www.w3.org/1999/xhtml';

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dt', 'dd', 'figcaption', 'figure',
  'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p',
  'pre', 'section', 'table', 'tr', 'ul',
]);

export function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&#160;');
}

export function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\u00a0/g, '&#160;');
}

export function parseHTML(src: string): Document {
  return new DOMParser().parseFromString(src, 'text/html');
}

export function extractBodyInner(src: string): string {
  const doc = parseHTML(src);
  return doc.body ? doc.body.innerHTML : '';
}

/** 用新的 body 内容替换原文，保留 body 属性与 head */
export function replaceBodyInner(src: string, inner: string): string {
  const open = /<body\b[^>]*>/i.exec(src);
  if (!open) return src;
  const start = open.index + open[0].length;
  const closeIdx = src.toLowerCase().lastIndexOf('</body>');
  const end = closeIdx > start ? closeIdx : src.length;
  return `${src.slice(0, start)}\n${inner}\n${src.slice(end)}`;
}

export function getDocTitle(src: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(src);
  if (m) return m[1].replace(/\s+/g, ' ').trim();
  const doc = parseHTML(src);
  return (doc.title || '').trim();
}

export function setDocTitle(src: string, title: string): string {
  const safe = escapeText(title);
  if (/<title[^>]*>[\s\S]*?<\/title>/i.test(src)) {
    return src.replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => `<title>${safe}</title>`);
  }
  if (/<head[^>]*>/i.test(src)) return src.replace(/<head[^>]*>/i, (m) => `${m}\n    <title>${safe}</title>`);
  return src;
}

/** 取第一章里的首个标题文字，用作无 <title> 时的兜底章节名 */
export function firstHeading(src: string): string {
  const doc = parseHTML(src);
  const h = doc.querySelector('h1, h2, h3, h4, h5, h6');
  return h ? (h.textContent || '').replace(/\s+/g, ' ').trim() : '';
}

/* ---------------------------------------------------------------- *
 * 序列化：DOM -> 良构 XHTML
 * ---------------------------------------------------------------- */

/** 这些容器里的纯空白文本节点只是排版残留，丢掉以免出现双空行 */
const BLOCK_CONTAINERS = new Set([
  'body', 'div', 'section', 'article', 'blockquote', 'li', 'ul', 'ol', 'dl', 'dd', 'dt',
  'td', 'th', 'figure', 'figcaption', 'header', 'footer', 'nav', 'main', 'aside', 'table', 'tr',
]);

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((child) => BLOCK_TAGS.has((child.localName || child.tagName).toLowerCase()));
}

function serializeNode(node: Node, out: string[], depth: number): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const value = node.nodeValue || '';
    if (!value.trim()) {
      const parentTag = ((node.parentNode as Element | null)?.localName || '').toLowerCase();
      if (BLOCK_CONTAINERS.has(parentTag)) return;
      if (!value.includes('\n')) {
        out.push(value);
        return;
      }
    }
    out.push(escapeText(value));
    return;
  }
  if (node.nodeType === Node.COMMENT_NODE) {
    out.push(`<!--${node.nodeValue ?? ''}-->`);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  const el = node as Element;
  const tag = (el.localName || el.tagName).toLowerCase();
  if (tag === 'script' || tag === 'noscript') return;

  // svg / math 等外来命名空间交给原生序列化器，避免破坏结构
  if (el.namespaceURI && el.namespaceURI !== XHTML_NS) {
    try {
      out.push(new XMLSerializer().serializeToString(el));
    } catch {
      /* ignore */
    }
    return;
  }

  const attrParts: string[] = [];
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name;
    if (name === 'contenteditable' || name === 'spellcheck') continue;
    if (name.startsWith('on')) continue;
    if (name.startsWith('data-epub-')) continue;
    if (name === 'class' && !attr.value.trim()) continue;
    if (name === 'style' && !attr.value.trim()) continue;
    let value = attr.value;
    const original = el.getAttribute('data-epub-src');
    if (original && (name === 'src' || name === 'xlink:href')) value = original;
    attrParts.push(` ${name}="${escapeAttr(value)}"`);
  }
  const attrs = attrParts.join('');
  const block = BLOCK_TAGS.has(tag);
  const pad = block ? `\n${'  '.repeat(depth)}` : '';

  if (VOID_TAGS.has(tag)) {
    out.push(`${pad}<${tag}${attrs}/>`);
    return;
  }

  out.push(`${pad}<${tag}${attrs}>`);
  const nested = block && hasBlockChild(el);
  for (const child of Array.from(el.childNodes)) serializeNode(child, out, nested ? depth + 1 : depth);
  if (nested) out.push(`\n${'  '.repeat(depth)}`);
  out.push(`</${tag}>`);
}

export function serializeNodeToXhtml(node: Node): string {
  const out: string[] = [];
  serializeNode(node, out, 1);
  return out.join('').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
}

export function serializeChildrenToXhtml(parent: Node): string {
  const out: string[] = [];
  for (const child of Array.from(parent.childNodes)) serializeNode(child, out, 1);
  return out
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/* ---------------------------------------------------------------- *
 * URL 处理：编辑器内用 blob:，保存时还原为相对路径
 * ---------------------------------------------------------------- */

/** 把 body 内的图片地址换成本地 blob，便于预览 */
export function toEditorBody(
  bodyHtml: string,
  resolve: (ref: string) => string | null,
): string {
  const doc = parseHTML(`<!doctype html><html><body>${bodyHtml}</body></html>`);
  doc.querySelectorAll('script').forEach((s) => s.remove());
  doc.querySelectorAll('img,image').forEach((el) => {
    const src = el.getAttribute('src') || el.getAttribute('xlink:href') || '';
    if (!src) return;
    const resolved = resolve(src);
    el.setAttribute('data-epub-src', src);
    if (resolved) {
      if (el.hasAttribute('src')) el.setAttribute('src', resolved);
      else el.setAttribute('xlink:href', resolved);
    } else {
      el.removeAttribute('src');
      el.removeAttribute('xlink:href');
    }
  });
  return doc.body.innerHTML;
}

/** CSS 里的 url(...) 换成本地 blob（图片、字体） */
export function toEditorCss(css: string, resolve: (ref: string) => string | null): string {
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g, (whole, _q, ref: string) => {
    if (/^(data:|blob:|https?:|\/\/)/i.test(ref.trim())) return whole;
    const resolved = resolve(ref.trim());
    return resolved ? `url("${resolved}")` : whole;
  });
}

/** 编辑器产出的富文本做一次轻量清洗：去掉脚本、内联事件、危险协议 */
export function sanitizeEditorHtml(html: string): string {
  const doc = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  doc.querySelectorAll('script, iframe, object, embed, form, input, button').forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.startsWith('on')) el.removeAttribute(attr.name);
      if ((attr.name === 'href' || attr.name === 'src') && /^\s*javascript:/i.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return serializeChildrenToXhtml(doc.body);
}
