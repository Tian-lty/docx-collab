#!/usr/bin/env node
// docx-collab 命令行：agent 用它改 docx，结果一律是 JSON。守护进程没起就自动起。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stateDir, daemonFile, cliFile } from './paths.mjs';

// 源码里与打包后，daemon.mjs 都和本文件在同一目录
const HERE = path.dirname(fileURLToPath(import.meta.url));

const HELP = `docx-collab：和用户一起改 Word。agent 改的一律记成修订，用户在网页上看、批注、接受或拒绝、定版。

  open <文件.docx>                       打开，返回给用户的链接 url
  status [--peek]                        待处理批注、用户的接受或拒绝、用户的修改建议、新定版、当前选区
  read [--format text|markdown|blocks]   读全文
  search <文字>                          查找，返回各处的上下文与 ref
  edit --find <原文> --to <新文>         改一处，记成修订；原文不唯一时报 AMBIGUOUS，加长上下文或给 --nth
       [--nth N] [--ref R] [--expect-revision N] [--dry-run] [--reason 说明]
  comment --find <原文> --text <内容>    在一段文字上加批注
  reply <批注编号> --text <内容>         回复批注（处理完用户的批注后用它说明改了什么）
  comments                               全部批注链与状态
  tracked                                全部未处理的修订
  accept <修订编号|all> / reject <修订编号|all>
  context                                用户在网页上选中的文字
  release [版本名] [--note 备注]          定版，另存一份
  versions                               全部版本
  version-update <版本号> [--name 新名] [--note 新备注]   改版本名或备注
  version-delete <版本号>                删掉一个版本（只在用户明确要求时用）
  save | close | url | stop

  --doc <编号或文件>  指定文档，默认是最近一次 open 的`;

function parseArgs(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opt[k] = true; else { opt[k] = next; i++; }
    } else pos.push(a);
  }
  return { pos, opt };
}

const out = (x) => process.stdout.write(JSON.stringify(x, null, 2) + '\n');
const fail = (error, message, extra = {}) => { out({ error, message, ...extra }); process.exit(1); };

async function ping(d) {
  try {
    const r = await fetch(`${d.base}/api/ping`, { headers: { 'x-token': d.token }, signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch { return false; }
}

async function ensureDaemon() {
  if (fs.existsSync(daemonFile)) {
    const d = JSON.parse(fs.readFileSync(daemonFile, 'utf8'));
    if (await ping(d)) return d;
    fs.rmSync(daemonFile, { force: true });
  }
  fs.mkdirSync(stateDir, { recursive: true });
  const log = fs.openSync(path.join(stateDir, 'daemon.log'), 'a');
  spawn(process.execPath, [path.join(HERE, 'daemon.mjs')], { detached: true, stdio: ['ignore', log, log], env: process.env }).unref();
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 150));
    if (fs.existsSync(daemonFile)) {
      const d = JSON.parse(fs.readFileSync(daemonFile, 'utf8'));
      if (await ping(d)) return d;
    }
  }
  fail('DAEMON_FAILED', `守护进程没起来，看日志 ${path.join(stateDir, 'daemon.log')}`);
}

async function call(d, method, p, body) {
  const r = await fetch(`${d.base}${p}`, {
    method, headers: { 'x-token': d.token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) { out(j); process.exit(1); }
  return j;
}

function rememberDoc(info) {
  fs.mkdirSync(stateDir, { recursive: true });
  const c = fs.existsSync(cliFile) ? JSON.parse(fs.readFileSync(cliFile, 'utf8')) : { docs: {} };
  c.current = info.id; c.docs[info.id] = info.file;
  fs.writeFileSync(cliFile, JSON.stringify(c, null, 2));
}

async function docId(d, opt) {
  const c = fs.existsSync(cliFile) ? JSON.parse(fs.readFileSync(cliFile, 'utf8')) : { docs: {} };
  let id = opt.doc && c.docs[opt.doc] ? opt.doc : null;
  if (!id && opt.doc) id = Object.entries(c.docs).find(([, f]) => path.resolve(f) === path.resolve(opt.doc))?.[0];
  id ||= c.current;
  if (!id) fail('NO_SESSION', '还没有打开文档，先 docx-collab open <文件.docx>');
  // 守护进程重启过：照记下的路径重新打开
  const { sessions } = await call(d, 'GET', '/api/ping');
  if (!sessions.some((s) => s.id === id)) {
    if (!c.docs[id]) fail('NO_SESSION', '这份文档没打开，先 open');
    await call(d, 'POST', '/api/open', { file: c.docs[id] });
  }
  return id;
}

const { pos: [cmd, ...args], opt } = parseArgs(process.argv.slice(2));
if (!cmd || cmd === 'help' || opt.help) { console.log(HELP); process.exit(0); }

const d = await ensureDaemon();
const S = async (method, op, body) => call(d, method, `/api/s/${await docId(d, opt)}/${op}`, body);
const q = (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined)).toString();

switch (cmd) {
  case 'open': {
    if (!args[0]) fail('BAD_INPUT', '用法：docx-collab open <文件.docx>');
    const file = path.resolve(args[0]);
    const r = await call(d, 'POST', '/api/open', { file });
    rememberDoc({ id: r.id, file });
    out({ ...r, tellUser: `打开这个链接看文档，可以批注、接受或拒绝修改、定版：${r.url}` });
    break;
  }
  case 'url': { const { sessions } = await call(d, 'GET', '/api/ping'); const id = await docId(d, opt); out({ url: sessions.find((s) => s.id === id)?.url }); break; }
  case 'status': out(await S('GET', 'status' + q({ peek: opt.peek ? '1' : undefined }))); break;
  case 'read': out(await S('GET', 'read' + q({ format: opt.format }))); break;
  case 'search': out(await S('POST', 'search', { pattern: args[0] ?? opt.find, limit: opt.limit })); break;
  case 'edit':
    out(await S('POST', 'edit', {
      find: opt.find, ref: opt.ref, nth: opt.nth ? Number(opt.nth) : undefined, to: opt.to === true ? '' : opt.to,
      expectRevision: opt.expectRevision, dryRun: !!opt.dryRun, reason: opt.reason,
    }));
    break;
  case 'comment': out(await S('POST', 'comment', { find: opt.find, ref: opt.ref, nth: opt.nth ? Number(opt.nth) : undefined, text: opt.text })); break;
  case 'reply': out(await S('POST', 'reply', { commentId: args[0], text: opt.text })); break;
  case 'comments': out(await S('GET', 'comments')); break;
  case 'tracked': out(await S('GET', 'tracked')); break;
  case 'accept': case 'reject':
    if (!args[0]) fail('BAD_INPUT', `用法：docx-collab ${cmd} <修订编号|all>`);
    out(await S('POST', 'decide', { decision: cmd, id: args[0] }));
    break;
  case 'context': out(await S('GET', 'context')); break;
  case 'release': out(await S('POST', 'release', { name: args[0] ?? opt.name, note: opt.note === true ? '' : opt.note, by: 'ai' })); break;
  case 'versions': out(await S('GET', 'versions')); break;
  case 'version-update':
    if (!args[0] || (opt.name === undefined && opt.note === undefined)) fail('BAD_INPUT', '用法：docx-collab version-update <版本号> [--name 新名] [--note 新备注]');
    out(await S('POST', 'version-update', { n: Number(args[0]), name: opt.name === true ? '' : opt.name, note: opt.note === true ? '' : opt.note, by: 'ai' }));
    break;
  case 'version-delete':
    if (!args[0]) fail('BAD_INPUT', '用法：docx-collab version-delete <版本号>');
    out(await S('POST', 'version-delete', { n: Number(args[0]), by: 'ai' }));
    break;
  case 'save': out(await S('POST', 'save')); break;
  case 'close': out(await S('POST', 'close')); break;
  case 'stop': out(await call(d, 'POST', '/api/stop')); break;
  default: fail('BAD_INPUT', `不认识的命令 ${cmd}，看 docx-collab help`);
}
