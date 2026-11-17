/**
 * 生成一本用于自测的示例 EPUB：3 章中文正文 + 封面图 + 样式表。
 * 运行：node tools/make-sample.mjs
 */
import JSZip from 'jszip';
import zlib from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

/* ---------------- 极简 PNG 编码器（生成封面与插图） ---------------- */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width, height, pixel) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * stride + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const cover = encodePng(600, 800, (x, y) => {
  const t = y / 800;
  const base = [
    Math.round(26 + t * 34),
    Math.round(34 + t * 24),
    Math.round(56 + t * 18),
  ];
  const dx = x - 300;
  const dy = y - 330;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > 150 && d < 156) return [201, 176, 132, 255];
  if (d < 148) {
    const k = 1 - d / 148;
    return [base[0] + 30 * k, base[1] + 26 * k, base[2] + 22 * k, 255];
  }
  if (Math.abs(y - 560) < 2 && x > 150 && x < 450) return [201, 176, 132, 255];
  if (Math.abs(y - 610) < 1 && x > 210 && x < 390) return [150, 140, 122, 255];
  return [...base, 255];
});

const illustration = encodePng(720, 420, (x, y) => {
  const t = y / 420;
  const r = Math.round(210 - t * 60 + 20 * Math.sin(x / 60));
  const g = Math.round(196 - t * 52 + 18 * Math.sin(x / 72));
  const b = Math.round(176 - t * 40 + 14 * Math.sin(x / 90));
  const ridge = 300 + 40 * Math.sin(x / 90) + 18 * Math.sin(x / 37);
  if (y > ridge) return [Math.round(96 - t * 26), Math.round(102 - t * 24), Math.round(110 - t * 20), 255];
  return [r, g, b, 255];
});

/* ---------------- 章节内容 ---------------- */

const css = `@charset "utf-8";

body {
  margin: 0 6%;
  font-family: "Songti SC", "Source Han Serif SC", "Noto Serif CJK SC", serif;
  font-size: 1em;
  line-height: 1.85;
  color: #2c2a26;
  text-align: justify;
}

h1 {
  font-size: 1.5em;
  text-align: center;
  margin: 2.6em 0 1.4em;
  letter-spacing: 0.12em;
  font-weight: 600;
}

h2 {
  font-size: 1.15em;
  margin: 2em 0 1em;
  font-weight: 600;
}

p {
  margin: 0 0 0.9em;
  text-indent: 2em;
}

p.no-indent {
  text-indent: 0;
}

p.center {
  text-indent: 0;
  text-align: center;
  color: #6b6459;
  font-size: 0.92em;
  margin: 2em 0;
}

blockquote {
  margin: 1.6em 1.6em;
  padding-left: 1em;
  border-left: 3px solid #c9b99a;
  color: #5a5347;
  font-style: italic;
}

blockquote p {
  text-indent: 0;
}

figure {
  margin: 1.8em 0;
  text-align: center;
}

figure img {
  max-width: 100%;
  border-radius: 2px;
}

figcaption {
  font-size: 0.85em;
  color: #7a7266;
  margin-top: 0.6em;
  text-indent: 0;
}

.small {
  font-size: 0.85em;
  color: #7a7266;
}
`;

function chapter(title, body) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-CN" xml:lang="zh-CN">
  <head>
    <meta charset="utf-8"/>
    <title>${title}</title>
    <link rel="stylesheet" type="text/css" href="../Styles/main.css"/>
  </head>
  <body>
    <h1>${title}</h1>
${body}
  </body>
</html>
`;
}

const ch1 = chapter(
  '第一章 山中来信',
  `    <p class="no-indent">雨下到第三天的时候，邮差把一封没有寄件地址的信塞进了门缝。</p>
    <p>信封是旧的，边角起了毛，像是被人反复摸过。我把它捡起来，指尖触到纸面上一小块凸起——那里盖着一枚早已模糊的邮戳，日期停在二十年前。</p>
    <h2 id="s1">一、邮戳</h2>
    <p>拆开的时候，一股很轻的樟木味散出来。里面只有一张薄纸，字迹瘦而硬，像被风吹了太久的竹子。</p>
    <blockquote>
      <p>“见字如面。山里的梨树今年开了两次花，你若得空，回来看看。”</p>
    </blockquote>
    <h2 id="s2">二、落款</h2>
    <p>落款处没有名字，只画了一道蜿蜒的线，像一条河，也像一条路。</p>
    <p>我在窗前站了很久。楼下车流不息，玻璃上倒映着自己的脸，忽然觉得陌生。那张薄纸被我捏在手里，一点点变得温热。</p>`,
);

const ch2 = chapter(
  '第二章 旧地图',
  `    <p class="no-indent">第二天清晨，我把地图铺在桌上。</p>
    <p>那是我十六岁那年画的，用的是买练习本时附赠的软铅。纸已经发黄，可山脊的走向、溪水的弯折、村口那棵歪脖子松的位置，全都清清楚楚。</p>
    <figure>
      <img src="../Images/illustration.png" alt="山脊与溪流"/>
      <figcaption>那年画下的山脊，宽度不到一厘米，却走了一整个夏天。</figcaption>
    </figure>
    <h2 id="s3">一、那条溪</h2>
    <p>溪水从北边的石缝里出来，绕过三块青石，在低处积成一小片安静的水。夏天我们会把西瓜吊在那里，用绳子系在柳树上，等上两个钟头。</p>
    <p>后来上游修了路，溪就瘦了。再后来，连瘦的影子也不见了。</p>
    <h2 id="s4">二、那棵树</h2>
    <p>松树还在。树皮上有我用小刀刻下的名字，刻得很浅，二十年过去，字迹被树身推着长高了一些，像一句被岁月念慢了的咒语。</p>
    <blockquote>
      <p>“你走的时候，树只有这么粗。”老人伸出两只手比了一个圈，“现在，抱不过来了。”</p>
    </blockquote>
    <p class="center">—— 图与文字，都留在了那一页</p>`,
);

const ch3 = chapter(
  '第三章 归途',
  `    <p class="no-indent">回程的车是下午四点。</p>
    <h2 id="s5">四点的车</h2>
    <p>站台上只有三个人。风从山口灌进来，把站牌吹得哐当作响。我把那封信重新折好，放回信封，又觉得不妥，拿出来夹进了地图册的第一页。</p>
    <p>山路绕了十七个弯，每一个弯都能看见不同的云。司机把收音机开得很小，放一段旧戏，唱到一半忽然没了声音，他也不去调，就这么安静地开。</p>
    <p>我靠着车窗，想起梨树开两次花这件事。植物学上说，那是气候错乱，是秋天太暖，让树误把季节认成了春天。</p>
    <p>可我还是愿意相信，它是在等一个人回来。</p>
    <p class="small">（全书示例内容，用于演示 EPUB Studio 的编辑流程。）</p>`,
);

const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-CN" xml:lang="zh-CN">
  <head>
    <meta charset="utf-8"/>
    <title>目录</title>
    <link rel="stylesheet" type="text/css" href="Styles/main.css"/>
  </head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>目录</h1>
      <ol>
        <li><a href="Text/chapter-1.xhtml">第一章 山中来信</a>
          <ol>
            <li><a href="Text/chapter-1.xhtml#s1">一、邮戳</a></li>
            <li><a href="Text/chapter-1.xhtml#s2">二、落款</a></li>
          </ol>
        </li>
        <li><a href="Text/chapter-2.xhtml">第二章 旧地图</a>
          <ol>
            <li><a href="Text/chapter-2.xhtml#s3">一、那条溪</a></li>
            <li><a href="Text/chapter-2.xhtml#s4">二、那棵树</a></li>
          </ol>
        </li>
        <li><a href="Text/chapter-3.xhtml">第三章 归途</a>
          <ol>
            <li><a href="Text/chapter-3.xhtml#s5">四点的车</a></li>
          </ol>
        </li>
      </ol>
    </nav>
  </body>
</html>
`;

const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="zh-CN">
  <head>
    <meta name="dtb:uid" content="urn:uuid:6b1f3a2c-9d4e-4f7a-8c1b-2e5d7a9f0c31"/>
    <meta name="dtb:depth" content="2"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>山海旧事</text></docTitle>
  <navMap>
    <navPoint id="navPoint-1" playOrder="1">
      <navLabel><text>第一章 山中来信</text></navLabel>
      <content src="Text/chapter-1.xhtml"/>
      <navPoint id="navPoint-2" playOrder="2">
        <navLabel><text>一、邮戳</text></navLabel>
        <content src="Text/chapter-1.xhtml#s1"/>
      </navPoint>
      <navPoint id="navPoint-3" playOrder="3">
        <navLabel><text>二、落款</text></navLabel>
        <content src="Text/chapter-1.xhtml#s2"/>
      </navPoint>
    </navPoint>
    <navPoint id="navPoint-4" playOrder="4">
      <navLabel><text>第二章 旧地图</text></navLabel>
      <content src="Text/chapter-2.xhtml"/>
      <navPoint id="navPoint-5" playOrder="5">
        <navLabel><text>一、那条溪</text></navLabel>
        <content src="Text/chapter-2.xhtml#s3"/>
      </navPoint>
      <navPoint id="navPoint-6" playOrder="6">
        <navLabel><text>二、那棵树</text></navLabel>
        <content src="Text/chapter-2.xhtml#s4"/>
      </navPoint>
    </navPoint>
    <navPoint id="navPoint-7" playOrder="7">
      <navLabel><text>第三章 归途</text></navLabel>
      <content src="Text/chapter-3.xhtml"/>
      <navPoint id="navPoint-8" playOrder="8">
        <navLabel><text>四点的车</text></navLabel>
        <content src="Text/chapter-3.xhtml#s5"/>
      </navPoint>
    </navPoint>
  </navMap>
</ncx>
`;

const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="zh-CN">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:identifier id="BookId">urn:uuid:6b1f3a2c-9d4e-4f7a-8c1b-2e5d7a9f0c31</dc:identifier>
    <dc:title>山海旧事</dc:title>
    <dc:creator>林见鹿</dc:creator>
    <dc:language>zh-CN</dc:language>
    <dc:publisher>云间书局</dc:publisher>
    <dc:description>一封迟到二十年的信，一张少年时画的地图，一段走不回去的山路。</dc:description>
    <dc:date>2024-09-01</dc:date>
    <meta property="dcterms:modified">2024-09-01T08:00:00Z</meta>
    <meta name="cover" content="cover-image"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="Styles/main.css" media-type="text/css"/>
    <item id="cover-image" href="Images/cover.png" media-type="image/png" properties="cover-image"/>
    <item id="illustration" href="Images/illustration.png" media-type="image/png"/>
    <item id="ch1" href="Text/chapter-1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="Text/chapter-2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="Text/chapter-3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>
`;

const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

const zip = new JSZip();
zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
zip.file('META-INF/container.xml', container);
zip.file('OEBPS/content.opf', opf);
zip.file('OEBPS/nav.xhtml', nav);
zip.file('OEBPS/toc.ncx', ncx);
zip.file('OEBPS/Styles/main.css', css);
zip.file('OEBPS/Text/chapter-1.xhtml', ch1);
zip.file('OEBPS/Text/chapter-2.xhtml', ch2);
zip.file('OEBPS/Text/chapter-3.xhtml', ch3);
zip.file('OEBPS/Images/cover.png', cover, { binary: true });
zip.file('OEBPS/Images/illustration.png', illustration, { binary: true });

const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
mkdirSync('sample', { recursive: true });
writeFileSync('sample/shanhai.epub', buffer);
console.log(`sample/shanhai.epub  ${(buffer.length / 1024).toFixed(1)} KB`);
