// 审阅页面：显示 agent 改的文档，用户在这里批注、接受或拒绝修订、定版、下载。
// 不放聊天：对话留在 agent 那边，用户的意见靠批注传给 agent。
import { SuperDoc } from 'superdoc';
import 'superdoc/style.css';
import './app.css';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';

const id = location.pathname.split('/').filter(Boolean).pop();
const token = new URLSearchParams(location.search).get('t');
const api = (op, body) => fetch(`/api/s/${id}/${op}`, {
  method: body ? 'POST' : 'GET',
  headers: { 'x-token': token, 'content-type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
}).then((r) => r.json());

const $ = (s) => document.querySelector(s);
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2500); };
const hhmm = (iso) => iso ? new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';

const ydoc = new Y.Doc();
const provider = new HocuspocusProvider({ url: `ws://${location.host}/collab`, name: id, token, document: ydoc });
window.ydoc = ydoc;

provider.on('synced', () => {
  if (window.sd) return;
  window.sd = new SuperDoc({
    selector: '#editor',
    // 用户手改记成修订，署名用户，agent 在 status 里能看到。
    // 角色要用 editor：suggester 不能接受或拒绝别人（agent）的修订
    documentMode: 'suggesting',
    role: 'editor',
    telemetry: { enabled: false },
    user: { name: '用户', email: 'user@docx-collab.local' },
    modules: { collaboration: { ydoc, provider }, comments: {} },
    onReady: () => { window.ready = true; },
  });
});

// 选区上报：agent 用 context 读，用户说「这段」时它知道是哪段
let lastSel = '';
setInterval(() => {
  const ed = window.sd?.activeEditor;
  if (!ed) return;
  const { from, to } = ed.state.selection;
  const text = from === to ? '' : ed.state.doc.textBetween(from, to, '\n');
  if (text === lastSel) return;
  lastSel = text;
  api('selection', { text: text.slice(0, 2000) });
}, 800);

async function refresh() {
  const info = await api('info');
  if (info.error) return;
  $('#doc-name').textContent = info.name;
  document.title = info.name;
  $('#saved').textContent = `保存时间：${hhmm(info.savedAt)}`;
  const v = info.versions.at(-1);
  $('#version').textContent = v ? `版本：v${v.n} ${v.name}` : '版本：未定版';
  $('#pending').hidden = !info.pendingComments;
  $('#pending').textContent = `${info.pendingComments} 条批注待 AI 处理`;
  const sel = $('#download');
  const opts = [['', '下载'], ['current', '当前稿'], ...info.versions.slice().reverse().map((x) => [String(x.n), `v${x.n} ${x.name}`])];
  if (sel.options.length !== opts.length) sel.innerHTML = opts.map(([val, label]) => `<option value="${val}">${label}</option>`).join('');
}
refresh();
setInterval(refresh, 3000);

$('#release').onclick = async () => {
  const name = prompt('版本名', '');
  if (name === null) return;
  const r = await api('release', { name: name.trim() || undefined, by: 'user' });
  if (r.error) return toast(r.message);
  toast(`已定版 v${r.n} ${r.name}`);
  refresh();
};

$('#download').onchange = (e) => {
  const v = e.target.value;
  e.target.value = '';
  if (!v) return;
  location.href = `/api/s/${id}/download?t=${encodeURIComponent(token)}${v === 'current' ? '' : `&v=${v}`}`;
};
