/**
 * 目录读写逻辑的自动化测试（Node + jsdom 模拟 DOM）
 * 运行：node tools/run-toc-test.mjs
 */
import fs from 'node:fs';
import { EpubBook } from '../src/core/epub';
import {
  countToc,
  flattenToc,
  indentAt,
  moveWithin,
  outdentAt,
  readToc,
  removeAt,
  renameAt,
  tocFromHeadings,
  writeToc,
} from '../src/core/toc';

let failures = 0;

function check(condition: unknown, message: string): void {
  if (condition) {
    console.log('  ok   ' + message);
  } else {
    failures += 1;
    console.log('  FAIL ' + message);
  }
}

export async function run(): Promise<void> {
  console.log('\n[1] 解析示例书的目录');
  const original = new Uint8Array(fs.readFileSync('sample/shanhai.epub'));
  const book = await EpubBook.open(original, 'shanhai.epub');
  check(book.chapters.length === 3, `读到 3 章（实际 ${book.chapters.length}）`);
  check(!!book.navPath, `navPath = ${book.navPath}`);
  check(!!book.ncxPath, `ncxPath = ${book.ncxPath}`);

  const toc = readToc(book);
  check(toc.length === 3, `一级 3 项（实际 ${toc.length}）`);
  check(toc[0].children.length === 2, `第一章 2 个子项（实际 ${toc[0].children.length}）`);
  check(toc[1].children[0].fragment === 's3', `锚点解析 = ${toc[1].children[0].fragment}`);
  check(countToc(toc) === 8, `共 8 项（实际 ${countToc(toc)}）`);
  check(flattenToc(toc, new Set())[1].depth === 1, '展开后第二行 depth=1');

  console.log('\n[2] 树编辑');
  let tree = renameAt(toc, [0, 0], '一、邮戳（改名）');
  check(tree[0].children[0].label === '一、邮戳（改名）', '改名生效');

  tree = moveWithin(tree, [1], -1);
  check(tree[0].label.startsWith('第二章'), `上移后第一项 = ${tree[0].label}`);

  tree = indentAt(tree, [1]);
  check(tree[0].children.length === 3, `降级后第一项子项 = ${tree[0].children.length}`);

  check(tree[0].children[2].label.startsWith('第一章'), '降级后的节点确实挂到了末尾');

  tree = outdentAt(tree, [0, 2]);
  check(tree[1].label.startsWith('第一章'), `升级后第二项 = ${tree[1].label}`);
  check(tree[0].children.length === 2, `父节点子项回到 2（实际 ${tree[0].children.length}）`);

  tree = removeAt(tree, [2]);
  check(countToc(tree) === 6, `删除整章后 6 项（实际 ${countToc(tree)}）`);

  console.log('\n[3] 写回 nav + ncx');
  writeToc(book, tree);
  const nav = book.text(book.navPath!);
  check(nav.includes('一、邮戳（改名）'), 'nav 里有新标题');
  check(/<ol>[\s\S]*<li>[\s\S]*<ol>/.test(nav), 'nav 保留了嵌套结构');
  check(nav.includes('xmlns="http://www.w3.org/1999/xhtml"'), 'nav 保留 XHTML 命名空间');
  check(!nav.includes('（无标题）'), '没有出现占位标题');

  const ncx = book.ncxPath ? book.text(book.ncxPath) : '';
  check(ncx.includes('一、邮戳（改名）'), 'ncx 同步更新');
  check(/playOrder="1"/.test(ncx) && /navPoint-6/.test(ncx), 'ncx playOrder 重排');
  check(!/navPoint-7/.test(ncx), 'ncx 中多余 navPoint 已移除');

  console.log('\n[4] 重新读取一致');
  const reread = readToc(book);
  check(countToc(reread) === countToc(tree), '读回条目数一致');
  check(reread[0].label === tree[0].label, '读回标题一致');
  check(reread[0].children.length === tree[0].children.length, '读回层级一致');

  console.log('\n[5] 按正文标题生成（会自动补锚点）');
  const fromHeadings = tocFromHeadings(book);
  check(fromHeadings.length === 3, `3 个一级标题（实际 ${fromHeadings.length}）`);
  check(countToc(fromHeadings) === 8, `共 8 项（实际 ${countToc(fromHeadings)}）`);
  check(fromHeadings[0].fragment !== '', 'h1 自动获得锚点');
  const chapter1 = book.text('OEBPS/Text/chapter-1.xhtml');
  check(/<h1[^>]*id="sec-\d+"/.test(chapter1), '章节源码里已写入 id');

  writeToc(book, fromHeadings);

  console.log('\n[6] 导出后重新打开');
  const bytes = await book.toBytes();
  const reopened = await EpubBook.open(bytes, 'out.epub');
  const finalToc = readToc(reopened);
  check(countToc(finalToc) === 8, `导出再打开仍 8 项（实际 ${countToc(finalToc)}）`);
  check(finalToc[0].children.length === 2, '层级保持');
  check(bytes[30] === 'm'.charCodeAt(0), 'mimetype 仍是第一个条目');

  console.log(failures === 0 ? '\n全部通过 ✓\n' : `\n有 ${failures} 项失败 ✗\n`);
  if (failures > 0) process.exitCode = 1;
}
