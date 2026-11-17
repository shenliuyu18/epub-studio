/**
 * 给 toc-test 提供 DOM 环境（Node 里没有 DOMParser）。
 * 用法：node tools/run-toc-test.mjs
 */
import { JSDOM } from 'jsdom';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const bundle = 'tools/.toc-test.mjs';
if (!existsSync(bundle)) {
  console.log('先打包测试入口…');
  execFileSync('npx', ['esbuild', 'tools/toc-test.ts', '--bundle', '--format=esm', '--platform=node', `--outfile=${bundle}`], {
    stdio: 'inherit',
    shell: true,
  });
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://wails.localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.DOMParser = dom.window.DOMParser;
globalThis.XMLSerializer = dom.window.XMLSerializer;
globalThis.Node = dom.window.Node;
globalThis.Blob = dom.window.Blob;
globalThis.HTMLElement = dom.window.HTMLElement;

const mod = await import('./.toc-test.mjs');
await mod.run();
