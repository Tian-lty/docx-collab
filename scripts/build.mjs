// 打出可分发的 skill 目录 skill/docx-collab/：SKILL.md 加 scripts/ 下打包好的单文件，用户机器只要有 Node 20+，不用 npm install。
//   scripts/docx-collab.mjs   命令行
//   scripts/daemon.mjs        本地进程（命令行自动拉起，闲置自动退出）
//   scripts/page/             审阅页面
// 源码运行时页面在 page/dist/，同一份打包配置。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const skillScripts = path.join(root, 'skill', 'docx-collab', 'scripts');
const onlyPage = process.argv.includes('--page');

async function buildPage(out) {
  fs.rmSync(out, { recursive: true, force: true });
  await build({
    entryPoints: [path.join(root, 'page', 'main.js')],
    bundle: true, format: 'esm', minify: true, outdir: out, publicPath: '/assets',
    loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.svg': 'file', '.png': 'file' },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });
  fs.copyFileSync(path.join(root, 'page', 'index.html'), path.join(out, 'index.html'));
}

await buildPage(path.join(root, 'page', 'dist'));
console.log('页面 → page/dist');
if (onlyPage) process.exit(0);

fs.rmSync(skillScripts, { recursive: true, force: true });
await buildPage(path.join(skillScripts, 'page'));

// ws 等是 CommonJS，打进 ESM 时要补 require、__dirname
const banner = `import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path';
const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);`;
for (const [entry, name] of [['cli.mjs', 'docx-collab.mjs'], ['daemon.mjs', 'daemon.mjs']]) {
  await build({
    entryPoints: [path.join(root, 'src', entry)],
    outfile: path.join(skillScripts, name),
    bundle: true, platform: 'node', format: 'esm', target: 'node20', minify: true,
    // bufferutil、utf-8-validate 是 ws 的可选加速，没装时 ws 自己跳过
    external: ['bufferutil', 'utf-8-validate'],
    banner: { js: banner },
    loader: { '.css': 'empty', '.woff2': 'empty', '.woff': 'empty', '.ttf': 'empty', '.svg': 'empty', '.png': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });
}
fs.chmodSync(path.join(skillScripts, 'docx-collab.mjs'), 0o755);
const size = (d) => fs.readdirSync(d, { recursive: true }).reduce((n, f) => { const p = path.join(d, f); return n + (fs.statSync(p).isFile() ? fs.statSync(p).size : 0); }, 0);
console.log(`skill → skill/docx-collab/scripts（${(size(skillScripts) / 1e6).toFixed(1)} MB）`);
