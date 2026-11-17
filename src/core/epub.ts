import JSZip from 'jszip';
import {
  basename,
  countWords,
  decodeText,
  dedupeName,
  dirname,
  encodeText,
  extname,
  isTextPath,
  joinPath,
  mediaTypeOf,
  relativePath,
  resolveHref,
  stripExt,
  stripTags,
  xmlEscape,
} from './paths';
import { extractBodyInner, firstHeading, getDocTitle, setDocTitle } from './xhtml';
import { navSkeleton, tocFromSpineTitles, writeToc } from './toc';

const OPF_NS = 'http://www.idpf.org/2007/opf';
const DC_NS = 'http://purl.org/dc/elements/1.1/';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const OPS_NS = 'http://www.idpf.org/2007/ops';

export type EditMode = 'quick' | 'pro';

export interface ManifestItem {
  id: string;
  href: string;
  path: string;
  mediaType: string;
  properties: string;
}

export interface BookMeta {
  title: string;
  creators: string[];
  language: string;
  publisher: string;
  description: string;
  identifier: string;
  coverPath: string | null;
}

export interface ChapterRef {
  path: string;
  title: string;
  index: number;
}

function emptyMeta(): BookMeta {
  return {
    title: '',
    creators: [],
    language: 'zh-CN',
    publisher: '',
    description: '',
    identifier: '',
    coverPath: null,
  };
}

function firstEl(root: Document | Element, localName: string): Element | null {
  const list = root.getElementsByTagNameNS('*', localName);
  return list.length ? list[0] : null;
}

function allEl(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', localName));
}

export class EpubBook {
  /** 文件名（不含目录） */
  fileName: string;
  entries = new Map<string, Uint8Array>();
  changed = new Set<string>();

  opfPath = '';
  opfText = '';

  manifest: ManifestItem[] = [];
  spine: string[] = [];
  meta: BookMeta = emptyMeta();

  navPath: string | null = null;
  ncxPath: string | null = null;

  private textCache = new Map<string, string>();
  private urlCache = new Map<string, string>();
  private titleCache = new Map<string, string>();

  constructor(fileName: string) {
    this.fileName = fileName;
  }

  /* ------------------------------------------------------------ *
   * 打开 / 新建
   * ------------------------------------------------------------ */

  static async open(data: ArrayBuffer | Uint8Array, fileName = 'book.epub'): Promise<EpubBook> {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(data);
    } catch {
      throw new Error('无法解压文件，请确认这是一个有效的 EPUB（本质是 zip 包）');
    }
    const book = new EpubBook(fileName);
    for (const name of Object.keys(zip.files)) {
      const file = zip.files[name];
      if (file.dir) continue;
      book.entries.set(name.replace(/\\/g, '/'), await file.async('uint8array'));
    }
    book.locateOpf();
    book.reload();
    return book;
  }

  static createEmpty(title = '未命名书籍', author = ''): EpubBook {
    const safeTitle = title.trim() || '未命名书籍';
    const book = new EpubBook(`${safeTitle}.epub`);
    const opfPath = 'OEBPS/content.opf';
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const uuid = `urn:uuid:${crypto.randomUUID()}`;

    const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="${OPF_NS}" version="3.0" unique-identifier="BookId" xmlns:dc="${DC_NS}">
  <metadata xmlns:opf="${OPF_NS}">
    <dc:identifier id="BookId">${uuid}</dc:identifier>
    <dc:title>${xmlEscape(safeTitle)}</dc:title>
    ${author ? `<dc:creator>${xmlEscape(author)}</dc:creator>` : ''}
    <dc:language>zh-CN</dc:language>
    <meta property="dcterms:modified">${now}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="css" href="Styles/style.css" media-type="text/css"/>
    <item id="ch1" href="Text/chapter-1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>
`;

    const css = `html { font-size: 100%; }
body {
  margin: 0 5%;
  line-height: 1.7;
  font-family: "Songti SC", "Source Han Serif SC", "Noto Serif CJK SC", serif;
  text-align: justify;
}
h1 { font-size: 1.6em; margin: 1.6em 0 0.8em; text-align: center; }
h2 { font-size: 1.3em; margin: 1.4em 0 0.6em; }
p { margin: 0 0 0.8em; text-indent: 2em; }
p.no-indent { text-indent: 0; }
blockquote { margin: 1em 2em; font-style: italic; }
img { max-width: 100%; }
`;

    const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="${XHTML_NS}" xmlns:epub="${OPS_NS}" lang="zh-CN" xml:lang="zh-CN">
  <head>
    <meta charset="utf-8"/>
    <title>目录</title>
    <link rel="stylesheet" type="text/css" href="Styles/style.css"/>
  </head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>目录</h1>
      <ol>
        <li><a href="Text/chapter-1.xhtml">第一章</a></li>
      </ol>
    </nav>
  </body>
</html>
`;

    const chapter = chapterTemplate('第一章', '../Styles/style.css');

    book.entries.set('mimetype', encodeText('application/epub+zip'));
    book.entries.set('META-INF/container.xml', encodeText(containerXml(opfPath)));
    book.entries.set(opfPath, encodeText(opf));
    book.entries.set('OEBPS/nav.xhtml', encodeText(nav));
    book.entries.set('OEBPS/Styles/style.css', encodeText(css));
    book.entries.set('OEBPS/Text/chapter-1.xhtml', encodeText(chapter));

    book.opfPath = opfPath;
    book.opfText = opf;
    book.reload();
    return book;
  }

  private locateOpf(): void {
    let opf = '';
    const container = this.entries.get('META-INF/container.xml');
    if (container) {
      const doc = new DOMParser().parseFromString(decodeText(container), 'application/xml');
      const rootfile = firstEl(doc, 'rootfile');
      opf = rootfile?.getAttribute('full-path') || '';
    }
    if (!opf || !this.entries.has(opf)) {
      opf = [...this.entries.keys()].find((k) => k.toLowerCase().endsWith('.opf')) || '';
    }
    if (!opf) throw new Error('EPUB 中没有找到 OPF 包文件，无法打开');
    this.opfPath = opf;
    this.opfText = this.text(opf);
  }

  /* ------------------------------------------------------------ *
   * 基础读写
   * ------------------------------------------------------------ */

  get opfDir(): string {
    return dirname(this.opfPath);
  }

  isText(path: string): boolean {
    return this.entries.has(path) && isTextPath(path);
  }

  text(path: string): string {
    const cached = this.textCache.get(path);
    if (cached !== undefined) return cached;
    const bytes = this.entries.get(path);
    if (!bytes) return '';
    const value = decodeText(bytes);
    this.textCache.set(path, value);
    return value;
  }

  writeText(path: string, value: string): void {
    this.textCache.set(path, value);
    this.entries.set(path, encodeText(value));
    this.titleCache.delete(path);
    this.changed.add(path);
  }

  setBinary(path: string, bytes: Uint8Array): void {
    const old = this.urlCache.get(path);
    if (old) {
      URL.revokeObjectURL(old);
      this.urlCache.delete(path);
    }
    this.entries.set(path, bytes);
    this.textCache.delete(path);
    this.changed.add(path);
  }

  /** 资源 -> blob URL，用于在编辑器里真实渲染图片/字体 */
  assetUrl(path: string): string | null {
    const cached = this.urlCache.get(path);
    if (cached) return cached;
    const bytes = this.entries.get(path);
    if (!bytes) return null;
    const type = this.mediaTypeOfPath(path);
    const blob = new Blob([bytes as unknown as BlobPart], {
      type: type.startsWith('text/') || type.includes('xml') ? `${type};charset=utf-8` : type,
    });
    const url = URL.createObjectURL(blob);
    this.urlCache.set(path, url);
    return url;
  }

  /** 以 ownerPath 为基准解析引用并换成 blob URL */
  urlFor(ownerPath: string, ref: string): string | null {
    if (!ref) return null;
    if (/^(data:|blob:|https?:|\/\/)/i.test(ref)) return ref;
    const resolved = resolveHref(ownerPath, ref);
    if (!resolved) return null;
    const url = this.assetUrl(resolved.path);
    if (!url) return null;
    return resolved.fragment ? `${url}#${resolved.fragment}` : url;
  }

  mediaTypeOfPath(path: string): string {
    const item = this.manifest.find((m) => m.path === path);
    return item?.mediaType || mediaTypeOf(path);
  }

  /* ------------------------------------------------------------ *
   * OPF 解析
   * ------------------------------------------------------------ */

  reload(): void {
    this.opfText = this.text(this.opfPath);
    const doc = new DOMParser().parseFromString(this.opfText, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) {
      throw new Error('OPF 文件格式错误，无法解析');
    }

    this.manifest = [];
    const manifestEl = firstEl(doc, 'manifest');
    if (manifestEl) {
      for (const el of Array.from(manifestEl.children)) {
        if (el.localName !== 'item') continue;
        const href = el.getAttribute('href') || '';
        const resolved = resolveHref(this.opfPath, href);
        if (!resolved) continue;
        this.manifest.push({
          id: el.getAttribute('id') || '',
          href,
          path: resolved.path,
          mediaType: el.getAttribute('media-type') || mediaTypeOf(resolved.path),
          properties: el.getAttribute('properties') || '',
        });
      }
    }

    this.spine = [];
    const spineEl = firstEl(doc, 'spine');
    if (spineEl) {
      for (const el of Array.from(spineEl.children)) {
        if (el.localName !== 'itemref') continue;
        const idref = el.getAttribute('idref') || '';
        const item = this.manifest.find((m) => m.id === idref);
        if (item) this.spine.push(item.path);
      }
    }
    if (!this.spine.length) {
      this.spine = this.manifest
        .filter((m) => /xhtml|html/.test(m.mediaType) && !m.properties.includes('nav'))
        .map((m) => m.path);
    }

    this.navPath = this.manifest.find((m) => m.properties.split(/\s+/).includes('nav'))?.path ?? null;
    this.ncxPath =
      this.manifest.find((m) => m.mediaType === 'application/x-dtbncx+xml')?.path ??
      (this.entries.has(joinPath(this.opfDir, 'toc.ncx')) ? joinPath(this.opfDir, 'toc.ncx') : null);

    this.meta = this.readMeta(doc);
  }

  private readMeta(doc: Document): BookMeta {
    const meta = emptyMeta();
    const md = firstEl(doc, 'metadata') || doc.documentElement;
    meta.title = (firstEl(md, 'title')?.textContent || '').trim();
    meta.creators = allEl(md, 'creator')
      .map((el) => (el.textContent || '').trim())
      .filter(Boolean);
    meta.language = (firstEl(md, 'language')?.textContent || '').trim();
    meta.publisher = (firstEl(md, 'publisher')?.textContent || '').trim();
    meta.description = (firstEl(md, 'description')?.textContent || '').trim();
    meta.identifier = (firstEl(md, 'identifier')?.textContent || '').trim();

    const coverMeta = allEl(md, 'meta').find((m) => m.getAttribute('name') === 'cover');
    const coverId = coverMeta?.getAttribute('content') || '';
    if (coverId) meta.coverPath = this.manifest.find((m) => m.id === coverId)?.path ?? null;
    if (!meta.coverPath) {
      meta.coverPath = this.manifest.find((m) => m.properties.includes('cover-image'))?.path ?? null;
    }
    return meta;
  }

  private editOpf(mutator: (ctx: { doc: Document; pkg: Element; metadata: Element; manifest: Element; spine: Element }) => void): void {
    const doc = new DOMParser().parseFromString(this.opfText, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('OPF 解析失败，无法写入改动');
    const pkg = doc.documentElement;
    if (!pkg.getAttribute('xmlns')) pkg.setAttribute('xmlns', OPF_NS);
    if (!pkg.getAttribute('xmlns:dc')) pkg.setAttribute('xmlns:dc', DC_NS);
    if (!pkg.getAttribute('xmlns:opf')) pkg.setAttribute('xmlns:opf', OPF_NS);

    const ensure = (name: string): Element => {
      let el = firstEl(pkg, name);
      if (!el) {
        el = doc.createElementNS(OPF_NS, name);
        pkg.appendChild(el);
      }
      return el;
    };
    const metadata = ensure('metadata');
    const manifest = ensure('manifest');
    const spine = ensure('spine');
    mutator({ doc, pkg, metadata, manifest, spine });

    const order = ['metadata', 'manifest', 'spine', 'guide', 'bindings', 'collection'];
    const kids = Array.from(pkg.children);
    kids.sort((a, b) => {
      const ia = order.indexOf(a.localName);
      const ib = order.indexOf(b.localName);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    kids.forEach((k) => pkg.appendChild(k));

    const xml = new XMLSerializer().serializeToString(pkg);
    this.writeText(this.opfPath, `<?xml version="1.0" encoding="utf-8"?>\n${xml}\n`);
    this.opfText = this.text(this.opfPath);
  }

  updateMeta(patch: Partial<BookMeta>): void {
    this.editOpf(({ doc, metadata }) => {
      const setDc = (name: string, value: string) => {
        const existing = allEl(metadata, name);
        let el = existing[0];
        if (!el) {
          el = doc.createElementNS(DC_NS, `dc:${name}`);
          metadata.appendChild(el);
        }
        el.textContent = value;
        existing.slice(1).forEach((extra) => extra.remove());
      };

      if (patch.title !== undefined) setDc('title', patch.title);
      if (patch.language !== undefined) setDc('language', patch.language || 'zh-CN');
      if (patch.publisher !== undefined) {
        if (patch.publisher) setDc('publisher', patch.publisher);
        else allEl(metadata, 'publisher').forEach((el) => el.remove());
      }
      if (patch.description !== undefined) {
        if (patch.description) setDc('description', patch.description);
        else allEl(metadata, 'description').forEach((el) => el.remove());
      }
      if (patch.identifier !== undefined && patch.identifier) setDc('identifier', patch.identifier);

      if (patch.creators) {
        allEl(metadata, 'creator').forEach((el) => el.remove());
        for (const name of patch.creators) {
          const clean = name.trim();
          if (!clean) continue;
          const el = doc.createElementNS(DC_NS, 'dc:creator');
          el.textContent = clean;
          metadata.appendChild(el);
        }
      }

      if (patch.coverPath !== undefined) {
        const item = this.manifest.find((m) => m.path === patch.coverPath);
        const metas = allEl(metadata, 'meta').filter((m) => m.getAttribute('name') === 'cover');
        if (item) {
          let coverMeta = metas[0];
          if (!coverMeta) {
            coverMeta = doc.createElementNS(OPF_NS, 'meta');
            coverMeta.setAttribute('name', 'cover');
            metadata.appendChild(coverMeta);
          }
          coverMeta.setAttribute('content', item.id);
        } else {
          metas.forEach((m) => m.remove());
        }
      }

      const modified = allEl(metadata, 'meta').find((m) => m.getAttribute('property') === 'dcterms:modified');
      if (modified) modified.textContent = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    });
    this.reload();
  }

  /* ------------------------------------------------------------ *
   * 章节
   * ------------------------------------------------------------ */

  get chapters(): ChapterRef[] {
    return this.spine
      .filter((p) => this.entries.has(p))
      .map((path, index) => ({ path, title: this.chapterTitle(path), index }));
  }

  chapterTitle(path: string): string {
    const cached = this.titleCache.get(path);
    if (cached !== undefined) return cached;
    const src = this.text(path);
    let title = getDocTitle(src) || firstHeading(src) || stripExt(basename(path));
    title = title.replace(/\s+/g, ' ').trim();
    this.titleCache.set(path, title);
    return title;
  }

  setChapterTitle(path: string, title: string): void {
    const src = this.text(path);
    if (!src) return;
    this.writeText(path, setDocTitle(src, title));
  }

  private uniqueId(prefix: string): string {
    let i = 1;
    while (this.manifest.some((m) => m.id === `${prefix}${i}`)) i += 1;
    return `${prefix}${i}`;
  }

  addChapter(title = '新章节'): string {
    const lastChapter = this.spine[this.spine.length - 1];
    const chapterDir = lastChapter ? dirname(lastChapter) : joinPath(this.opfDir, 'Text');
    const n = this.spine.length + 1;
    const path = dedupeName((p) => this.entries.has(p), chapterDir || 'Text', `chapter-${n}`, 'xhtml');
    const cssPath = this.manifest.find((m) => m.mediaType === 'text/css')?.path;
    const cssHref = cssPath ? relativePath(dirname(path), cssPath) : null;

    this.writeText(path, chapterTemplate(title, cssHref));

    const id = this.uniqueId('ch');
    const href = relativePath(this.opfDir, path);
    this.editOpf(({ doc, manifest, spine }) => {
      const item = doc.createElementNS(OPF_NS, 'item');
      item.setAttribute('id', id);
      item.setAttribute('href', href);
      item.setAttribute('media-type', 'application/xhtml+xml');
      manifest.appendChild(item);
      const ref = doc.createElementNS(OPF_NS, 'itemref');
      ref.setAttribute('idref', id);
      spine.appendChild(ref);
    });
    this.reload();
    return path;
  }

  removeChapter(path: string): string {
    if (this.spine.length <= 1) throw new Error('至少要保留一个章节');
    const item = this.manifest.find((m) => m.path === path);
    const idx = this.spine.indexOf(path);

    this.editOpf(({ doc, manifest, spine }) => {
      for (const el of Array.from(manifest.children)) {
        if (el.localName !== 'item') continue;
        const href = el.getAttribute('href');
        if (!href) continue;
        const resolved = resolveHref(this.opfPath, href);
        if (resolved?.path === path) el.remove();
      }
      for (const el of Array.from(spine.children)) {
        if (el.localName === 'itemref' && el.getAttribute('idref') === item?.id) el.remove();
      }
    });

    this.entries.delete(path);
    this.textCache.delete(path);
    this.titleCache.delete(path);
    this.changed.add(this.opfPath);
    this.reload();

    const remaining = this.chapters;
    const next = remaining[Math.min(idx, remaining.length - 1)];
    return next ? next.path : '';
  }

  moveChapter(path: string, delta: number): void {
    const i = this.spine.indexOf(path);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= this.spine.length) return;
    const order = [...this.spine];
    [order[i], order[j]] = [order[j], order[i]];

    const idByPath = new Map(this.manifest.map((m) => [m.path, m.id]));
    this.editOpf(({ spine }) => {
      const existing = new Map<string, Element>();
      for (const el of Array.from(spine.children)) {
        if (el.localName === 'itemref') existing.set(el.getAttribute('idref') || '', el);
      }
      for (const el of Array.from(spine.children)) {
        if (el.localName === 'itemref') el.remove();
      }
      for (const p of order) {
        const id = idByPath.get(p);
        const el = id ? existing.get(id) : null;
        if (el) spine.appendChild(el);
      }
    });
    this.reload();
  }

  /** 按 spine 顺序重建 nav.xhtml / toc.ncx */
  /** 按章节标题重建一级目录 */
  syncToc(): void {
    writeToc(this, tocFromSpineTitles(this));
  }

  /** 确保存在 EPUB3 导航文档；没有就创建并登记进 manifest */
  ensureNav(): string {
    if (this.navPath && this.entries.has(this.navPath)) return this.navPath;

    const navPath = this.navPath ?? joinPath(this.opfDir, 'nav.xhtml');
    if (!this.entries.has(navPath)) {
      this.writeText(navPath, navSkeleton(this.meta.language || 'zh-CN'));
    }
    if (!this.manifest.some((m) => m.path === navPath)) {
      const id = this.uniqueId('nav');
      const href = relativePath(this.opfDir, navPath);
      this.editOpf(({ doc, manifest }) => {
        const item = doc.createElementNS(OPF_NS, 'item');
        item.setAttribute('id', id);
        item.setAttribute('href', href);
        item.setAttribute('media-type', 'application/xhtml+xml');
        item.setAttribute('properties', 'nav');
        manifest.appendChild(item);
      });
      this.reload();
    }
    this.navPath = navPath;
    return navPath;
  }

  /* ------------------------------------------------------------ *
   * 资源
   * ------------------------------------------------------------ */

  /** 往书里加一张图片，返回条目路径 */
  addImage(fileName: string, bytes: Uint8Array): string {
    const dir = joinPath(this.opfDir, 'Images');
    const base = stripExt(fileName).replace(/[^\w\u4e00-\u9fff.-]+/g, '_').slice(0, 40) || 'image';
    const ext = extname(fileName) || 'png';
    const path = dedupeName((p) => this.entries.has(p), dir, base, ext);
    this.setBinary(path, bytes);

    const id = this.uniqueId('img');
    const href = relativePath(this.opfDir, path);
    this.editOpf(({ doc, manifest }) => {
      const item = doc.createElementNS(OPF_NS, 'item');
      item.setAttribute('id', id);
      item.setAttribute('href', href);
      item.setAttribute('media-type', mediaTypeOf(path));
      manifest.appendChild(item);
    });
    this.reload();
    return path;
  }

  wordCount(): number {
    let total = 0;
    for (const path of this.spine) {
      const src = this.text(path);
      if (!src) continue;
      total += countWords(stripTags(extractBodyInner(src)));
    }
    return total;
  }

  /* ------------------------------------------------------------ *
   * 导出
   * ------------------------------------------------------------ */

  async toBytes(): Promise<Uint8Array> {
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    if (!this.entries.has('META-INF/container.xml')) {
      zip.file('META-INF/container.xml', containerXml(this.opfPath), { compression: 'DEFLATE' });
    }
    for (const [path, data] of this.entries) {
      if (path === 'mimetype') continue;
      zip.file(path, data, { compression: 'DEFLATE', createFolders: false });
    }
    return zip.generateAsync({
      type: 'uint8array',
      mimeType: 'application/epub+zip',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      platform: 'UNIX',
    });
  }

  async toBlob(): Promise<Blob> {
    const bytes = await this.toBytes();
    return new Blob([bytes as unknown as BlobPart], { type: 'application/epub+zip' });
  }

  suggestedFileName(): string {
    const base = this.fileName.replace(/\.epub$/i, '');
    return `${base || this.meta.title || 'book'}.epub`;
  }
}

export function chapterTemplate(title: string, cssHref: string | null): string {
  const css = cssHref ? `\n    <link rel="stylesheet" type="text/css" href="${xmlEscape(cssHref)}"/>` : '';
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="${XHTML_NS}" lang="zh-CN" xml:lang="zh-CN">
  <head>
    <meta charset="utf-8"/>
    <title>${xmlEscape(title)}</title>${css}
  </head>
  <body>
    <h1>${xmlEscape(title)}</h1>
    <p class="no-indent">在这里开始写作。</p>
  </body>
</html>
`;
}

export function containerXml(opfPath: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="${xmlEscape(opfPath)}" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;
}
