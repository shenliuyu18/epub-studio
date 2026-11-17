/**
 * 目录（TOC）读写：
 *  - EPUB3 读 `nav.xhtml` 里 epub:type="toc" 的嵌套 <ol>
 *  - EPUB2 读 `toc.ncx` 的 navMap
 *  - 写回时两份同时更新（存在才写 NCX），并保留 nav 文件里的 head / landmarks 等其它内容
 */
import type { EpubBook } from './epub';
import { dirname, relativePath, resolveHref, xmlEscape } from './paths';
import { parseHTML } from './xhtml';

const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const OPS_NS = 'http://www.idpf.org/2007/ops';

/** 缺 nav 时用的最小导航文档骨架 */
export function navSkeleton(lang: string): string {
  const l = xmlEscape(lang || 'zh-CN');
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="${XHTML_NS}" xmlns:epub="${OPS_NS}" lang="${l}" xml:lang="${l}">
  <head>
    <meta charset="utf-8"/>
    <title>目录</title>
  </head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>目录</h1>
      <ol>
      </ol>
    </nav>
  </body>
</html>
`;
}

export interface TocNode {
  label: string;
  /** 目标文件的条目路径，空串表示纯分组标题 */
  path: string;
  /** 锚点 id */
  fragment: string;
  children: TocNode[];
}

export interface TocRow {
  node: TocNode;
  indexPath: number[];
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
}

/* ---------------------------------------------------------------- *
 * 解析
 * ---------------------------------------------------------------- */

function parseXml(src: string): Document | null {
  if (!src) return null;
  try {
    const doc = new DOMParser().parseFromString(src, 'application/xml');
    return doc.getElementsByTagName('parsererror').length ? null : doc;
  } catch {
    return null;
  }
}

function findTocNav(doc: Document): Element | null {
  const navs = Array.from(doc.getElementsByTagNameNS('*', 'nav'));
  const isToc = (nav: Element) => {
    const type = nav.getAttribute('epub:type') || nav.getAttributeNS(OPS_NS, 'type') || '';
    return type.split(/\s+/).includes('toc');
  };
  return navs.find(isToc) ?? navs[0] ?? null;
}

function parseNavList(ol: Element, navPath: string): TocNode[] {
  const nodes: TocNode[] = [];
  for (const li of Array.from(ol.children)) {
    if (li.localName !== 'li') continue;
    const link = Array.from(li.children).find((c) => c.localName === 'a' || c.localName === 'span');
    const sub = Array.from(li.children).find((c) => c.localName === 'ol');
    const href = link?.getAttribute('href') || '';
    const target = href ? resolveHref(navPath, href) : null;
    nodes.push({
      label: (link?.textContent || '').replace(/\s+/g, ' ').trim() || '（无标题）',
      path: target?.path || '',
      fragment: target?.fragment || '',
      children: sub ? parseNavList(sub, navPath) : [],
    });
  }
  return nodes;
}

function parseNav(book: EpubBook, navPath: string): TocNode[] {
  const doc = parseXml(book.text(navPath));
  if (!doc) return [];
  const nav = findTocNav(doc);
  if (!nav) return [];
  const list =
    Array.from(nav.children).find((c) => c.localName === 'ol') ?? nav.getElementsByTagNameNS('*', 'ol')[0];
  return list ? parseNavList(list, navPath) : [];
}

function parseNcxPoints(parent: Element, ncxPath: string): TocNode[] {
  const nodes: TocNode[] = [];
  for (const point of Array.from(parent.children)) {
    if (point.localName !== 'navPoint') continue;
    const label = point.getElementsByTagNameNS('*', 'text')[0]?.textContent || '';
    const src = point.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src') || '';
    const target = src ? resolveHref(ncxPath, src) : null;
    nodes.push({
      label: label.replace(/\s+/g, ' ').trim() || '（无标题）',
      path: target?.path || '',
      fragment: target?.fragment || '',
      children: parseNcxPoints(point, ncxPath),
    });
  }
  return nodes;
}

function parseNcx(book: EpubBook, ncxPath: string): TocNode[] {
  const doc = parseXml(book.text(ncxPath));
  if (!doc) return [];
  const navMap = doc.getElementsByTagNameNS('*', 'navMap')[0];
  return navMap ? parseNcxPoints(navMap, ncxPath) : [];
}

export function tocFromSpineTitles(book: EpubBook): TocNode[] {
  return book.chapters.map((chapter) => ({
    label: chapter.title || '未命名章节',
    path: chapter.path,
    fragment: '',
    children: [],
  }));
}

/** 优先读 nav，其次 ncx，都没有就按章节标题给一份 */
export function readToc(book: EpubBook): TocNode[] {
  if (book.navPath && book.entries.has(book.navPath)) {
    const nodes = parseNav(book, book.navPath);
    if (nodes.length) return nodes;
  }
  if (book.ncxPath && book.entries.has(book.ncxPath)) {
    const nodes = parseNcx(book, book.ncxPath);
    if (nodes.length) return nodes;
  }
  return tocFromSpineTitles(book);
}

/* ---------------------------------------------------------------- *
 * 写回
 * ---------------------------------------------------------------- */

function hrefOf(baseDir: string, node: TocNode): string {
  const rel = relativePath(baseDir, node.path);
  return node.fragment ? `${rel}#${node.fragment}` : rel;
}

function buildNavList(doc: Document, nodes: TocNode[], baseDir: string): Element {
  const ol = doc.createElementNS(XHTML_NS, 'ol');
  for (const node of nodes) {
    const li = doc.createElementNS(XHTML_NS, 'li');
    if (node.path) {
      const a = doc.createElementNS(XHTML_NS, 'a');
      a.setAttribute('href', hrefOf(baseDir, node));
      a.textContent = node.label;
      li.appendChild(a);
    } else {
      const span = doc.createElementNS(XHTML_NS, 'span');
      span.textContent = node.label;
      li.appendChild(span);
    }
    if (node.children.length) li.appendChild(buildNavList(doc, node.children, baseDir));
    ol.appendChild(li);
  }
  return ol;
}

function serializeXmlDocument(doc: Document): string {
  let xml = new XMLSerializer().serializeToString(doc);
  if (!/^<\?xml/.test(xml)) xml = `<?xml version="1.0" encoding="utf-8"?>\n${xml}`;
  if (!/<!DOCTYPE/i.test(xml)) xml = xml.replace(/(<\?xml[^>]*\?>\s*)/, '$1<!DOCTYPE html>\n');
  return xml.endsWith('\n') ? xml : `${xml}\n`;
}

function writeNav(book: EpubBook, navPath: string, nodes: TocNode[]): void {
  let doc = parseXml(book.text(navPath));
  if (!doc) {
    // 文件坏了：用骨架重建，至少保证目录可用
    book.writeText(navPath, navSkeleton(book.meta.language || 'zh-CN'));
    doc = parseXml(book.text(navPath));
  }
  if (!doc) return;

  let nav = findTocNav(doc);
  if (!nav) {
    const body = doc.getElementsByTagNameNS('*', 'body')[0];
    if (!body) return;
    nav = doc.createElementNS(XHTML_NS, 'nav');
    nav.setAttribute('epub:type', 'toc');
    nav.setAttribute('id', 'toc');
    const heading = doc.createElementNS(XHTML_NS, 'h1');
    heading.textContent = '目录';
    nav.appendChild(heading);
    body.appendChild(nav);
  }

  Array.from(nav.children)
    .filter((child) => child.localName === 'ol')
    .forEach((child) => child.remove());
  nav.appendChild(buildNavList(doc, nodes, dirname(navPath)));

  book.writeText(navPath, serializeXmlDocument(doc));
}

function writeNcx(book: EpubBook, nodes: TocNode[]): void {
  const ncxPath = book.ncxPath;
  if (!ncxPath || !book.entries.has(ncxPath)) return;

  const doc = parseXml(book.text(ncxPath));
  if (!doc) return;
  const navMap = doc.getElementsByTagNameNS('*', 'navMap')[0];
  if (!navMap) return;

  const ns = navMap.namespaceURI || doc.documentElement.namespaceURI || '';
  while (navMap.firstChild) navMap.removeChild(navMap.firstChild);

  let order = 0;
  const build = (list: TocNode[], parent: Element) => {
    for (const node of list) {
      order += 1;
      const point = doc.createElementNS(ns, 'navPoint');
      point.setAttribute('id', `navPoint-${order}`);
      point.setAttribute('playOrder', String(order));

      const label = doc.createElementNS(ns, 'navLabel');
      const text = doc.createElementNS(ns, 'text');
      text.textContent = node.label;
      label.appendChild(text);

      const content = doc.createElementNS(ns, 'content');
      content.setAttribute('src', node.path ? hrefOf(dirname(ncxPath), node) : '');

      point.appendChild(label);
      if (node.path) point.appendChild(content);
      parent.appendChild(point);
      if (node.children.length) build(node.children, point);
    }
  };
  build(nodes, navMap);

  book.writeText(ncxPath, serializeXmlDocument(doc));
}

export function writeToc(book: EpubBook, nodes: TocNode[]): void {
  const navPath = book.ensureNav();
  writeNav(book, navPath, nodes);
  writeNcx(book, nodes);
}

/* ---------------------------------------------------------------- *
 * 从正文标题生成
 * ---------------------------------------------------------------- */

interface Heading {
  level: number;
  text: string;
  id: string;
}

/** 读取章节里的 h1-h6；缺 id 的自动补锚点（只改这些标签，其余原样保留） */
function chapterHeadings(book: EpubBook, path: string): Heading[] {
  const src = book.text(path);
  if (!src) return [];

  const doc = parseHTML(src);
  const elements = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  if (!elements.length) return [];

  const result: Heading[] = elements.map((el) => ({
    level: Number(el.tagName[1]) || 1,
    text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
    id: el.getAttribute('id') || '',
  }));
  if (result.every((item) => item.id)) return result;

  const used = new Set(Array.from(doc.querySelectorAll('[id]')).map((el) => el.getAttribute('id') || ''));
  let index = 0;
  let changed = false;
  const next = src.replace(/<h([1-6])(\s[^>]*)?>/gi, (whole, level: string, attrs: string | undefined) => {
    const i = index++;
    const item = result[i];
    if (!item || item.id) return whole;
    let id = `sec-${i + 1}`;
    let suffix = 1;
    while (used.has(id)) {
      suffix += 1;
      id = `sec-${i + 1}-${suffix}`;
    }
    used.add(id);
    item.id = id;
    changed = true;
    return `<h${level}${attrs ?? ''} id="${id}">`;
  });

  if (changed) book.writeText(path, next);
  return result;
}

/** 按正文标题层级生成多级目录 */
export function tocFromHeadings(book: EpubBook): TocNode[] {
  const roots: TocNode[] = [];
  const stack: { level: number; node: TocNode }[] = [];

  for (const chapter of book.chapters) {
    for (const heading of chapterHeadings(book, chapter.path)) {
      const node: TocNode = {
        label: heading.text || '（无标题）',
        path: chapter.path,
        fragment: heading.id,
        children: [],
      };
      while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
      if (stack.length) stack[stack.length - 1].node.children.push(node);
      else roots.push(node);
      stack.push({ level: heading.level, node });
    }
  }
  return roots;
}

/* ---------------------------------------------------------------- *
 * 树操作（全部返回新树，方便 React 更新）
 * ---------------------------------------------------------------- */

export function cloneTree(nodes: TocNode[]): TocNode[] {
  return nodes.map((node) => ({ ...node, children: cloneTree(node.children) }));
}

export function getAt(nodes: TocNode[], indexPath: number[]): TocNode | null {
  let list = nodes;
  let current: TocNode | undefined;
  for (const index of indexPath) {
    current = list[index];
    if (!current) return null;
    list = current.children;
  }
  return current ?? null;
}

function mutateAt(
  nodes: TocNode[],
  indexPath: number[],
  fn: (siblings: TocNode[], index: number) => void,
): TocNode[] {
  const copy = cloneTree(nodes);
  let list = copy;
  for (let depth = 0; depth < indexPath.length - 1; depth += 1) {
    const next = list[indexPath[depth]];
    if (!next) return nodes;
    list = next.children;
  }
  fn(list, indexPath[indexPath.length - 1]);
  return copy;
}

export function renameAt(nodes: TocNode[], indexPath: number[], label: string): TocNode[] {
  return mutateAt(nodes, indexPath, (list, index) => {
    if (list[index]) list[index].label = label;
  });
}

export function removeAt(nodes: TocNode[], indexPath: number[]): TocNode[] {
  return mutateAt(nodes, indexPath, (list, index) => {
    list.splice(index, 1);
  });
}

export function moveWithin(nodes: TocNode[], indexPath: number[], delta: number): TocNode[] {
  return mutateAt(nodes, indexPath, (list, index) => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
  });
}

/** 变成上一个兄弟的子节点 */
export function indentAt(nodes: TocNode[], indexPath: number[]): TocNode[] {
  return mutateAt(nodes, indexPath, (list, index) => {
    if (index === 0) return;
    const [node] = list.splice(index, 1);
    list[index - 1].children.push(node);
  });
}

/** 上提一层，插到父节点之后 */
export function outdentAt(nodes: TocNode[], indexPath: number[]): TocNode[] {
  if (indexPath.length < 2) return nodes;
  const parentPath = indexPath.slice(0, -1);
  const index = indexPath[indexPath.length - 1];

  const copy = cloneTree(nodes);
  let list = copy;
  for (let depth = 0; depth < parentPath.length - 1; depth += 1) {
    const next = list[parentPath[depth]];
    if (!next) return nodes;
    list = next.children;
  }
  const parentIndex = parentPath[parentPath.length - 1];
  const parent = list[parentIndex];
  if (!parent || !parent.children[index]) return nodes;

  const [node] = parent.children.splice(index, 1);
  list.splice(parentIndex + 1, 0, node);
  return copy;
}

export function insertAfter(nodes: TocNode[], indexPath: number[], node: TocNode): TocNode[] {
  return mutateAt(nodes, indexPath, (list, index) => {
    list.splice(index + 1, 0, node);
  });
}

export function appendTo(nodes: TocNode[], indexPath: number[], node: TocNode): TocNode[] {
  return mutateAt(nodes, indexPath, (list, index) => {
    if (list[index]) list[index].children.push(node);
  });
}

export function appendRoot(nodes: TocNode[], node: TocNode): TocNode[] {
  return [...cloneTree(nodes), node];
}

export function flattenToc(nodes: TocNode[], collapsed: Set<string>): TocRow[] {
  const rows: TocRow[] = [];
  const walk = (list: TocNode[], depth: number, prefix: number[]) => {
    list.forEach((node, index) => {
      const indexPath = [...prefix, index];
      const key = indexPath.join('.');
      const isCollapsed = collapsed.has(key);
      rows.push({
        node,
        indexPath,
        depth,
        hasChildren: node.children.length > 0,
        collapsed: isCollapsed,
      });
      if (!isCollapsed) walk(node.children, depth + 1, indexPath);
    });
  };
  walk(nodes, 0, []);
  return rows;
}

export function countToc(nodes: TocNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countToc(node.children), 0);
}
