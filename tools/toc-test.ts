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

  console.log('\n[7] 新建空白书的结构完整性');
  const fresh = EpubBook.createEmpty('测试之书', '某作者');
  check(fresh.chapters.length === 1, `只有 1 个可读章节（实际 ${fresh.chapters.length}）`);
  check(fresh.navPath === 'OEBPS/nav.xhtml', `navPath = ${fresh.navPath}`);
  check(fresh.ncxPath === 'OEBPS/toc.ncx', `ncxPath = ${fresh.ncxPath}`);
  check(fresh.meta.title === '测试之书', '书名写入 OPF');
  check(fresh.meta.creators.includes('某作者'), '作者写入 OPF');
  check(!!fresh.meta.date, `出版日期已写（${fresh.meta.date}）`);
  const opfText = fresh.text(fresh.opfPath);
  check(opfText.includes('cover-image'), 'manifest 标记了 cover-image');
  check(opfText.includes('<guide>'), '包含 EPUB2 guide');
  check(opfText.includes('toc="ncx"'), 'spine 关联了 NCX');
  check(!!fresh.meta.coverPath && fresh.text(fresh.meta.coverPath).includes('<svg'), '生成了 SVG 封面');
  check(fresh.text('OEBPS/nav.xhtml').includes('epub:type="landmarks"'), 'nav 含 landmarks');
  check(fresh.text('OEBPS/toc.ncx').includes('<navMap>'), 'NCX 含 navMap');
  check(fresh.text('OEBPS/Text/cover.xhtml').includes('class="cover"'), '有封面页');
  check(fresh.chapters.length === 1 && fresh.spine.length === 1, '封面页不在阅读顺序里');

  console.log('\n[8] 上传封面 / 删除资源');
  fresh.setCoverImage('cover.png', new Uint8Array([137, 80, 78, 71]));
  check(!!fresh.meta.coverPath && fresh.meta.coverPath.endsWith('cover.png'), `封面换成 ${fresh.meta.coverPath}`);
  check(fresh.text(fresh.opfPath).includes('media-type="image/png"'), 'PNG 已登记进 manifest');
  check(fresh.manifest.some((m) => m.path.endsWith('cover.png')), '封面条目可被解析');
  fresh.removeEntry('OEBPS/Images/cover.svg');
  check(!fresh.entries.has('OEBPS/Images/cover.svg'), '原 SVG 已从书里移除');
  check(!fresh.manifest.some((m) => m.path.endsWith('cover.svg')), 'manifest 同步移除了旧封面');

  console.log('\n[9] 章节新增 / 重命名 / 拖拽排序 / 删除同步目录');
  const second = fresh.addChapter('第二章');
  check(fresh.chapters.length === 2, `新增后 2 章（实际 ${fresh.chapters.length}）`);
  check(readToc(fresh).some((node) => node.path === second), '新章节自动进入目录');
  const renamed = fresh.renameChapterFile(second, 'chapter-two');
  check(renamed.endsWith('chapter-two.xhtml'), `重命名结果 = ${renamed}`);
  check(fresh.entries.has(renamed) && !fresh.entries.has(second), '文件条目已改名');
  check(fresh.spine.includes(renamed), 'spine 指向新文件名');
  check(readToc(fresh).some((node) => node.path === renamed), '目录引用已同步到新文件名');
  check(!fresh.text(fresh.opfPath).includes('chapter-2.xhtml'), 'OPF 中旧 href 已替换');
  fresh.moveChapterTo(renamed, 0);
  check(fresh.spine[0] === renamed, '拖拽后章节排到第一位');
  const keep = fresh.chapters[1].path;
  fresh.removeChapter(renamed);
  check(fresh.chapters.length === 1 && fresh.chapters[0].path === keep, '删除章节后保留另一章');
  check(!readToc(fresh).some((node) => node.path === renamed), '删除章节后目录条目已清理');

  console.log('\n[10] 元数据扩展与导出往返');
  fresh.updateMeta({ publisher: '测试出版社', date: '2026-01-02', subjects: ['小说', '测试'] });
  check(fresh.meta.publisher === '测试出版社', '出版方写入');
  check(fresh.meta.date === '2026-01-02', `日期写入（${fresh.meta.date}）`);
  check(fresh.meta.subjects.length === 2, `主题 2 个（实际 ${fresh.meta.subjects.length}）`);
  const freshBytes = await fresh.toBytes();
  const freshReopened = await EpubBook.open(freshBytes, 'fresh.epub');
  check(freshReopened.chapters.length === 1, '导出再打开章节数不变');
  check(freshReopened.ncxPath === 'OEBPS/toc.ncx', '导出后 NCX 仍可解析');
  check(freshReopened.meta.subjects.join(',') === '小说,测试', '导出后主题保持一致');
  check(freshBytes[30] === 'm'.charCodeAt(0), '新书 mimetype 仍是第一个条目');

  console.log(failures === 0 ? '\n全部通过 ✓\n' : `\n有 ${failures} 项失败 ✗\n`);
  if (failures > 0) process.exitCode = 1;
}
