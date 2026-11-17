/** 路径 / 编码 / 文本工具（不依赖 DOM，渲染进程与 Node 都可复用） */

const TEXT_EXT = new Set([
  'xhtml', 'html', 'htm', 'xml', 'opf', 'ncx', 'css', 'svg', 'txt', 'smil', 'js', 'json',
]);

const MEDIA_TYPES: Record<string, string> = {
  xhtml: 'application/xhtml+xml',
  html: 'application/xhtml+xml',
  htm: 'application/xhtml+xml',
  xml: 'application/xml',
  opf: 'application/oebps-package+xml',
  ncx: 'application/x-dtbncx+xml',
  css: 'text/css',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  woff: 'font/woff',
  woff2: 'font/woff2',
  otf: 'font/otf',
  ttf: 'font/ttf',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  js: 'application/javascript',
  txt: 'text/plain',
  smil: 'application/smil+xml',
};

export function extname(p: string): string {
  const clean = p.split('#')[0].split('?')[0];
  const m = /\.([A-Za-z0-9]+)$/.exec(clean);
  return m ? m[1].toLowerCase() : '';
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/');
  return i < 0 ? p : p.slice(i + 1);
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

export function stripExt(p: string): string {
  return p.replace(/\.[A-Za-z0-9]+$/, '');
}

export function joinPath(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return a.endsWith('/') ? a + b : `${a}/${b}`;
}

export function isTextPath(p: string): boolean {
  return TEXT_EXT.has(extname(p));
}

export function mediaTypeOf(p: string): string {
  return MEDIA_TYPES[extname(p)] || 'application/octet-stream';
}

/** 以 fromFile 所在目录为基准解析 href，返回绝对条目路径 + 锚点 */
export function resolveHref(fromFile: string, href: string): { path: string; fragment: string } | null {
  if (!href) return null;
  let h = href.trim();
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(h) || h.startsWith('//')) return null; // http: data: mailto: ...
  let fragment = '';
  const hash = h.indexOf('#');
  if (hash >= 0) {
    fragment = h.slice(hash + 1);
    h = h.slice(0, hash);
  }
  const q = h.indexOf('?');
  if (q >= 0) h = h.slice(0, q);
  if (!h) return { path: fromFile, fragment };
  try {
    h = decodeURIComponent(h);
  } catch {
    /* 保留原始值 */
  }
  const raw = h.startsWith('/') ? h.slice(1) : joinPath(dirname(fromFile), h);
  const out: string[] = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return { path: out.join('/'), fragment };
}

/** target 相对 fromDir 的相对路径（用于生成 href） */
export function relativePath(fromDir: string, target: string): string {
  const a = fromDir ? fromDir.split('/').filter(Boolean) : [];
  const b = target.split('/').filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const up = new Array(a.length - i).fill('..');
  return [...up, ...b.slice(i)].join('/');
}

export function decodeText(bytes: Uint8Array): string {
  let u = bytes;
  if (u.length >= 3 && u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) u = u.subarray(3);
  return new TextDecoder('utf-8', { fatal: false }).decode(u);
}

export function encodeText(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function stripTags(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;

/** 中文按字计数，西文按词计数 */
export function countWords(text: string): number {
  const cjk = (text.match(CJK) || []).length;
  const rest = text.replace(CJK, ' ');
  const latin = rest.split(/[^\p{L}\p{N}'’-]+/u).filter((w) => w.length > 1).length;
  return cjk + latin;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function dedupeName(exists: (p: string) => boolean, dir: string, base: string, ext: string): string {
  let i = 1;
  let p = joinPath(dir, `${base}.${ext}`);
  while (exists(p)) {
    i += 1;
    p = joinPath(dir, `${base}-${i}.${ext}`);
  }
  return p;
}
