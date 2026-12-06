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
