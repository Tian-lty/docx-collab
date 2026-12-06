// 本地守护进程：一个端口同时提供审阅页面、CLI 用的接口与协作用的 WebSocket（Hocuspocus）。
// 只绑 127.0.0.1，所有请求都要带启动时生成的令牌，同机别的程序拿不到令牌就改不了文档。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Hocuspocus } from '@hocuspocus/server';
import { Session, DocError } from './session.mjs';
import { stateDir, daemonFile } from './paths.mjs';

// 打包后页面在 scripts/page/，源码运行时在 page/dist/
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE_DIR = fs.existsSync(path.join(HERE, 'page', 'index.html')) ? path.join(HERE, 'page') : path.join(HERE, '..', 'page', 'dist');
const IDLE_MS = Number(process.env.DOCX_COLLAB_IDLE_MINUTES || 30) * 60_000;
let lastActive = Date.now();
const token = crypto.randomBytes(18).toString('base64url');
const sessions = new Map();

const hocuspocus = new Hocuspocus({
  quiet: true,
  async onAuthenticate({ token: t, documentName }) {
    if (t !== token) throw new Error('令牌不对');
    if (!sessions.has(documentName)) throw new Error('没有这份文档');
  },
});

const server = http.createServer((req, res) => handle(req, res).catch((e) => send(res, 500, { error: 'INTERNAL', message: e.message })));
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/collab')) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => hocuspocus.handleConnection(ws, req));
});

let port;
await new Promise((resolve) => server.listen(Number(process.env.DOCX_COLLAB_PORT) || 0, '127.0.0.1', resolve));
port = server.address().port;
const base = `http://127.0.0.1:${port}`;
fs.mkdirSync(stateDir, { recursive: true });
fs.writeFileSync(daemonFile, JSON.stringify({ pid: process.pid, port, token, base }), { mode: 0o600 });
console.log(`docx-collab 守护进程已启动 ${base}`);

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function readBody(req) {
  let s = '';
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png' };

function pageUrl(s) { return `${base}/d/${s.id}?t=${token}`; }

async function handle(req, res) {
  lastActive = Date.now();
  const url = new URL(req.url, base);
  const p = url.pathname;

  // 静态页面：页面本身不带令牌也能取，接口与协作都要令牌
  if (p.startsWith('/d/')) return send(res, 200, fs.readFileSync(path.join(PAGE_DIR, 'index.html')), MIME['.html']);
  if (p.startsWith('/assets/')) {
    const f = path.join(PAGE_DIR, path.normalize(p.slice('/assets/'.length)));
    if (!f.startsWith(PAGE_DIR) || !fs.existsSync(f)) return send(res, 404, { error: 'NOT_FOUND' });
    return send(res, 200, fs.readFileSync(f), MIME[path.extname(f)] || 'application/octet-stream');
  }

  if (!p.startsWith('/api/')) return send(res, 404, { error: 'NOT_FOUND' });
  const t = req.headers['x-token'] || url.searchParams.get('t');
  if (t !== token) return send(res, 401, { error: 'UNAUTHORIZED', message: '令牌不对' });

  try {
    if (p === '/api/ping') return send(res, 200, { ok: true, pid: process.pid, sessions: [...sessions.values()].map((s) => ({ id: s.id, file: s.file, url: pageUrl(s) })) });
    if (p === '/api/stop' && req.method === 'POST') {
      send(res, 200, { ok: true });
      return setTimeout(shutdown, 50);
    }
    if (p === '/api/open' && req.method === 'POST') {
      const { file } = await readBody(req);
      if (!file || !fs.existsSync(file)) throw new DocError('NOT_FOUND', `找不到文件 ${file}`);
      if (!/\.docx$/i.test(file)) throw new DocError('BAD_INPUT', '只收 .docx；.doc、.wps 先另存为 docx');
      const id = Session.idFor(file);
      let s = sessions.get(id);
      if (!s) {
        s = new Session(file, { wsUrl: `ws://127.0.0.1:${port}/collab`, token });
        sessions.set(id, s);
        try { await s.start(); } catch (e) { sessions.delete(id); throw e; }
      }
      return send(res, 200, { id: s.id, doc: s.name, url: pageUrl(s), workDir: s.dir, current: s.currentPath });
    }

    const m = p.match(/^\/api\/s\/([^/]+)\/([a-z-]+)$/);
    if (!m) return send(res, 404, { error: 'NOT_FOUND' });
    const s = sessions.get(m[1]);
    if (!s) throw new DocError('NO_SESSION', '这份文档没打开，先 open');
    const op = m[2];
    const body = req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams);

    switch (op) {
      case 'info': return send(res, 200, s.info());
      case 'status': return send(res, 200, s.status({ peek: body.peek === true || body.peek === '1' }));
      case 'read': return send(res, 200, { revision: s.revision(), content: s.read(body.format) });
      case 'search': return send(res, 200, s.search(body.pattern, Number(body.limit) || 20));
      case 'edit': return send(res, 200, s.edit(body));
      case 'comment': return send(res, 200, s.comment(body));
      case 'reply': return send(res, 200, s.reply(body));
      case 'comments': return send(res, 200, { threads: s.threads() });
      case 'tracked': return send(res, 200, { changes: s.listTracked() });
      case 'decide': return send(res, 200, s.decide(body.decision, body.id));
      case 'save': return send(res, 200, await s.save());
      case 'release': return send(res, 200, await s.release(body.name, body.by || 'user', body.note));
      case 'versions': return send(res, 200, { versions: s.listVersions() });
      case 'version-update': return send(res, 200, s.updateVersion(body.n, { name: body.name, note: body.note }, body.by || 'user'));
      case 'version-delete': return send(res, 200, s.deleteVersion(body.n, body.by || 'user'));
      case 'selection': s.selection = body.text ? { ...body, at: new Date().toISOString() } : null; return send(res, 200, { ok: true });
      case 'context': return send(res, 200, { selection: s.selection });
      case 'download': {
        const f = body.v ? s.versionFile(body.v) : (await s.save(), s.currentPath);
        if (!f) throw new DocError('NOT_FOUND', `没有第 ${body.v} 版`);
        const fname = encodeURIComponent(body.v ? path.basename(f) : s.name);
        res.writeHead(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': `attachment; filename*=UTF-8''${fname}` });
        return res.end(fs.readFileSync(f));
      }
      case 'close': await s.close(); sessions.delete(s.id); return send(res, 200, { ok: true, current: s.currentPath });
      default: return send(res, 404, { error: 'NOT_FOUND' });
    }
  } catch (e) {
    if (e instanceof DocError) {
      const { code, message, ...extra } = e;
      return send(res, 400, { error: code, message, ...extra });
    }
    // SuperDoc 的 Document API 报错带 code，比如引用过期是 REVISION_MISMATCH
    if (e.code) return send(res, 409, { error: e.code, message: e.message });
    throw e;
  }
}

async function shutdown() {
  for (const s of sessions.values()) await s.close().catch(() => {});
  fs.rmSync(daemonFile, { force: true });
  process.exit(0);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, shutdown);

// 闲置自动退出：没有接口调用、浏览器也都关了，过 IDLE_MS 就存盘退出。下次 CLI 调用会再拉起来、重开文档
setInterval(() => {
  // 每个会话自己有一条 agent 的协作连接，超出的才是浏览器
  if (hocuspocus.getConnectionsCount() > sessions.size) lastActive = Date.now();
  if (Date.now() - lastActive > IDLE_MS) shutdown();
}, 30_000).unref();
