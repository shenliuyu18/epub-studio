/**
 * 生成应用图标与启动图（纯代码绘制 PNG，无需外部依赖）。
 * 输出：build/icon.png（桌面）、assets/icon-only.png、assets/splash.png（安卓）
 */
import zlib from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(size, pixel) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * stride + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- 形状工具（以 0..1 归一化坐标描述） ---------- */

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function roundRectCov(x, y, x0, y0, x1, y1, r) {
  // 点 (x,y) 在圆角矩形内的覆盖率（带 1px 过渡）
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  const dx = x - cx;
  const dy = y - cy;
  const inside = x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const d = Math.hypot(dx, dy);
  if (d <= r - 1) return inside ? 1 : 0;
  if (d >= r + 1) return 0;
  return clamp01((r + 1 - d) / 2);
}

/** 生成图标像素函数（size 为像素宽高） */
function makeIcon(size, { transparent = false } = {}) {
  const s = size;
  const scale = s / 1024;
  const rr = { x0: 0, y0: 0, x1: s, y1: s, r: 224 * scale };

  const leftPage = { x0: 250 * scale, y0: 306 * scale, x1: 494 * scale, y1: 718 * scale, r: 26 * scale };
  const rightPage = { x0: 530 * scale, y0: 306 * scale, x1: 774 * scale, y1: 718 * scale, r: 26 * scale };
  const fold = { x0: 494 * scale, y0: 306 * scale, x1: 530 * scale, y1: 718 * scale, r: 0 };

  const lines = [];
  for (const [i, pageY] of [408, 486, 564].entries()) {
    lines.push({ x0: 300 * scale, y0: pageY * scale, x1: 452 * scale, y1: (pageY + 26) * scale, r: 13 * scale });
    lines.push({ x0: 572 * scale, y0: pageY * scale, x1: (i === 2 ? 660 : 724) * scale, y1: (pageY + 26) * scale, r: 13 * scale });
  }
  lines.push({ x0: 572 * scale, y0: 642 * scale, x1: 690 * scale, y1: 668 * scale, r: 13 * scale });

  return (x, y) => {
    const mask = roundRectCov(x, y, rr.x0 + 0.5, rr.y0 + 0.5, rr.x1 - 0.5, rr.y1 - 0.5, rr.r);
    if (mask <= 0) return [0, 0, 0, 0];

    // 背景渐变
    const t = (x / s) * 0.35 + (y / s) * 0.65;
    const bg = [
      Math.round(126 - 52 * t),
      Math.round(151 - 63 * t),
      Math.round(255 - 48 * t),
    ];

    let r = bg[0];
    let g = bg[1];
    let b = bg[2];

    const pageCov = Math.max(
      roundRectCov(x, y, leftPage.x0, leftPage.y0, leftPage.x1, leftPage.y1, leftPage.r),
      roundRectCov(x, y, rightPage.x0, rightPage.y0, rightPage.x1, rightPage.y1, rightPage.r),
    );
    const foldCov = x >= fold.x0 && x <= fold.x1 && y >= fold.y0 && y <= fold.y1 ? 0.55 : 0;

    // 书页
    r = r * (1 - pageCov) + 255 * pageCov;
    g = g * (1 - pageCov) + 255 * pageCov;
    b = b * (1 - pageCov) + 255 * pageCov;

    // 书脊阴影
    r = r * (1 - foldCov) + 58 * foldCov;
    g = g * (1 - foldCov) + 74 * foldCov;
    b = b * (1 - foldCov) + 168 * foldCov;

    // 文字线
    let lineCov = 0;
    for (const ln of lines) {
      lineCov = Math.max(lineCov, roundRectCov(x, y, ln.x0, ln.y0, ln.x1, ln.y1, ln.r));
    }
    if (lineCov > 0) {
      r = r * (1 - lineCov) + 96 * lineCov;
      g = g * (1 - lineCov) + 118 * lineCov;
      b = b * (1 - lineCov) + 214 * lineCov;
    }

    if (transparent) return [r, g, b, Math.round(mask * 255)];
    return [r, g, b, Math.round(mask * 255)];
  };
}

/* ---------- 输出 ---------- */

mkdirSync('build', { recursive: true });
mkdirSync('assets', { recursive: true });

const icon1024 = encodePng(1024, makeIcon(1024));
writeFileSync('build/icon.png', icon1024);
writeFileSync('assets/icon-only.png', icon1024);
writeFileSync('build/icon-512.png', encodePng(512, makeIcon(512)));

const SPLASH = 2732;
const logoSpan = 0.34; // 图标占屏幕比例
const logoOffset = (SPLASH - SPLASH * logoSpan) / 2;
const logoSrc = encodePngSync(1024, makeIcon(1024));
const splash = encodePng(SPLASH, (x, y) => {
  const bg = [11, 13, 18];
  const inside = x >= logoOffset && x <= logoOffset + SPLASH * logoSpan && y >= logoOffset && y <= logoOffset + SPLASH * logoSpan;
  if (!inside) return [...bg, 255];
  const sx = Math.round(((x - logoOffset) / (SPLASH * logoSpan)) * 1023);
  const sy = Math.round(((y - logoOffset) / (SPLASH * logoSpan)) * 1023);
  const idx = (sy * 1024 + sx) * 4;
  const a = logoSrc[idx + 3] / 255;
  return [
    Math.round(logoSrc[idx] * a + bg[0] * (1 - a)),
    Math.round(logoSrc[idx + 1] * a + bg[1] * (1 - a)),
    Math.round(logoSrc[idx + 2] * a + bg[2] * (1 - a)),
    255,
  ];
});
writeFileSync('assets/splash.png', splash);

function encodePngSync(size, pixel) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * stride + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

console.log('build/icon.png, build/icon-512.png, assets/icon-only.png, assets/splash.png 已生成');
