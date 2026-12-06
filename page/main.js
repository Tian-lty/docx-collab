// 审阅页面：显示 agent 改的文档，用户在这里批注、接受或拒绝修订、定版、下载。
// 不放聊天：对话留在 agent 那边，用户的意见靠批注传给 agent。
import { SuperDoc } from 'superdoc';
import 'superdoc/style.css';
import './app.css';
import * as Y from 'yjs';
import { installZh } from './i18n-zh.js';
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

// 工具栏：SuperDoc 自带（AGPL，1.x 开源部分），这里只换中文提示和中文字体
const TOOLBAR_TEXTS = {
  bold: '加粗', italic: '倾斜', underline: '下划线', strikethrough: '删除线',
  fontFamily: '字体', fontSize: '字号', color: '文字颜色', highlight: '突出显示',
  search: '查找', link: '链接', image: '图片', table: '插入表格', tableActions: '表格操作',
  addRowBefore: '在上方插入行', addRowAfter: '在下方插入行', addColumnBefore: '在左侧插入列', addColumnAfter: '在右侧插入列',
  deleteRow: '删除行', deleteColumn: '删除列', deleteTable: '删除表格', removeBorders: '去掉边框',
  mergeCells: '合并单元格', splitCell: '拆分单元格', fixTables: '修复表格',
  textAlign: '对齐', bulletList: '项目符号', numberedList: '编号', indentLeft: '减少缩进', indentRight: '增加缩进',
  zoom: '缩放', undo: '撤销', redo: '重做',
  trackChanges: '修订', trackChangesAccept: '接受选中处的修订', trackChangesReject: '拒绝选中处的修订',
  trackChangesOriginal: '显示原稿', trackChangesFinal: '显示终稿',
  clearFormatting: '清除格式', copyFormat: '格式刷', lineHeight: '行距', formatText: '样式', linkedStyles: '样式',
  ruler: '显示或隐藏标尺', formattingMarks: '显示或隐藏编辑标记', pageBreak: '插入分页符',
  documentEditingMode: '编辑', documentSuggestingMode: '建议', documentViewingMode: '查看',
  documentEditingModeDescription: '直接改，不记修订',
  documentSuggestingModeDescription: '改动记成修订，AI 能看到',
  documentViewingModeDescription: '只看，显示接受全部修订后的样子',
};
// label 是写进文档的字体名，key 的第一个字体要和它一致；后面是本机没装时的替代
const font = (label, ...fallback) => ({ label, key: [label, ...fallback].join(', ') });
const TOOLBAR_FONTS = [
  font('仿宋_GB2312', '仿宋', 'FangSong', 'STFangsong', 'serif'),
  font('宋体', 'SimSun', 'Songti SC', 'serif'),
  font('黑体', 'SimHei', 'Heiti SC', 'sans-serif'),
  font('楷体_GB2312', '楷体', 'KaiTi', 'STKaiti', 'serif'),
  font('方正小标宋简体', 'FZXiaoBiaoSong-B05S', '宋体', 'serif'),
  font('微软雅黑', 'Microsoft YaHei', 'PingFang SC', 'sans-serif'),
  font('Times New Roman', 'serif'),
  font('Arial', 'sans-serif'),
];

installZh();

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
    modules: {
      collaboration: { ydoc, provider },
      comments: {},
      toolbar: {
        selector: '#toolbar',
        texts: TOOLBAR_TEXTS,
        fonts: TOOLBAR_FONTS,
        responsiveToContainer: true,
        // 审阅稿里用不上：插图、超链接、目录
        excludeItems: ['image', 'link', 'tableOfContents'],
      },
    },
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

const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byLabel = { user: '用户', ai: 'AI' };

let versions = [];
let versionsKey = '';

async function refresh() {
  const info = await api('info');
  if (info.error) return;
  $('#doc-name').textContent = info.name;
  document.title = info.name;
  $('#saved').textContent = `保存时间：${hhmm(info.savedAt)}`;
  const v = info.versions.at(-1);
  $('#version').textContent = v ? `版本：v${v.n} ${v.name}` : '版本：未定版';
  $('#versions-btn').textContent = info.versions.length ? `版本（${info.versions.length}）` : '版本';
  $('#pending').hidden = !info.pendingComments;
  $('#pending').textContent = `${info.pendingComments} 条批注待 AI 处理`;
  const key = JSON.stringify(info.versions);
  if (key !== versionsKey) { versionsKey = key; versions = info.versions; renderVersions(); }
}
refresh();
setInterval(refresh, 3000);

// ───── 版本面板：增（定版）、删、改（名字与备注）、下载 ─────
function renderVersions() {
  const list = $('#vlist');
  if (!versions.length) { list.innerHTML = '<li class="empty">还没有定版。改到满意时点「定版当前稿」存一版。</li>'; return; }
  list.innerHTML = versions.slice().reverse().map((v) => `
    <li data-n="${v.n}">
      <div class="v-row"><span class="v-n">v${v.n}</span><span class="v-name">${esc(v.name)}</span></div>
      <div class="v-meta">${fmtTime(v.at)} · ${byLabel[v.by] ?? esc(v.by)}定版${v.updatedAt ? ` · ${fmtTime(v.updatedAt)}改过` : ''}</div>
      ${v.note ? `<div class="v-note">${esc(v.note)}</div>` : ''}
      <div class="v-actions">
        <button data-act="download">下载</button><button data-act="edit">改名、备注</button><button data-act="delete" class="danger">删除</button>
      </div>
    </li>`).join('');
}

const download = (n) => { location.href = `/api/s/${id}/download?t=${encodeURIComponent(token)}${n ? `&v=${n}` : ''}`; };

/** 打开版本对话框。mode：new 定版、edit 改名备注、delete 删除确认。确定后返回 { name, note }，取消返回 null。 */
function versionDialog(mode, v = {}) {
  const dlg = $('#vdialog');
  const title = { new: '定版当前稿', edit: `修改 v${v.n}`, delete: `删除 v${v.n} ${v.name}？` }[mode];
  $('#vd-title').textContent = title;
  dlg.classList.toggle('is-delete', mode === 'delete');
  $('#vd-name').value = mode === 'new' ? '' : (v.name ?? '');
  $('#vd-note').value = mode === 'new' ? '' : (v.note ?? '');
  $('#vd-msg').textContent = mode === 'delete' ? '版本文件会一起删掉，删了找不回来。当前稿不受影响。' : '';
  $('#vd-ok').textContent = mode === 'delete' ? '删除' : '确定';
  $('#vd-ok').classList.toggle('danger', mode === 'delete');
  dlg.returnValue = '';
  dlg.showModal();
  if (mode !== 'delete') setTimeout(() => $('#vd-name').focus(), 0);
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? { name: $('#vd-name').value.trim(), note: $('#vd-note').value.trim() } : null), { once: true });
  });
}

async function newVersion() {
  const r0 = await versionDialog('new');
  if (!r0) return;
  const r = await api('release', { name: r0.name || undefined, note: r0.note, by: 'user' });
  if (r.error) return toast(r.message);
  toast(`已定版 v${r.n} ${r.name}`);
  refresh();
}

$('#release').onclick = newVersion;
$('#vp-new').onclick = newVersion;
$('#download').onclick = () => download();
// 面板从工具栏下面开始，不挡工具栏
const placePanel = () => { $('#vpanel').style.top = `${$('#editor').getBoundingClientRect().top}px`; };
window.addEventListener('resize', placePanel);
$('#versions-btn').onclick = () => { placePanel(); $('#vpanel').hidden = !$('#vpanel').hidden; };
$('#vp-close').onclick = () => { $('#vpanel').hidden = true; };

$('#vlist').onclick = async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const n = Number(btn.closest('li').dataset.n);
  const v = versions.find((x) => x.n === n);
  if (!v) return;
  if (btn.dataset.act === 'download') return download(n);
  if (btn.dataset.act === 'edit') {
    const r0 = await versionDialog('edit', v);
    if (!r0) return;
    if (!r0.name) return toast('版本名不能为空');
    const r = await api('version-update', { n, name: r0.name, note: r0.note, by: 'user' });
    if (r.error) return toast(r.message);
    toast(`已修改 v${n}`);
  } else if (btn.dataset.act === 'delete') {
    if (!(await versionDialog('delete', v))) return;
    const r = await api('version-delete', { n, by: 'user' });
    if (r.error) return toast(r.message);
    toast(`已删除 v${n} ${v.name}`);
  }
  refresh();
};
