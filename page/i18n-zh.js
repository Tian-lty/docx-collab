// SuperDoc 中文包。
//
// SuperDoc 1.47.2 没有多语言接口：工具栏能经 modules.toolbar.texts 换字（见 main.js），
// 批注框、修订气泡、右键菜单、查找替换、链接框等的英文写死在它的界面组件里。
// 这里在页面上把这些界面文字换成中文：只换 SuperDoc 的界面，不碰文档正文（.superdoc-layout 与可编辑区）。
// 不改 SuperDoc 的代码，升级时只要补词条。缺的词条照英文显示，不影响功能。

/** 整句对照。键是界面上的英文（去掉首尾空白），值是中文。 */
export const DICT = {
  // ── 批注 ──
  'Add a comment': '添加批注',
  'Reply or add others with @': '回复，或用 @ 提及他人',
  'Reply': '回复', 'Comment': '批注', 'Comments': '批注', 'Post': '发送', 'Submit': '提交', 'Save': '保存',
  'Cancel': '取消', 'Edit': '编辑', 'Delete': '删除', 'Close': '关闭', 'Open': '打开',
  'Resolve': '标为已解决', 'Mark as resolved': '标为已解决', 'Reopen': '重新打开',
  'Resolved': '已解决', 'Accepted': '已接受', 'Rejected': '已拒绝',
  'Accept': '接受', 'Reject': '拒绝', 'Accept change': '接受修订', 'Reject change': '拒绝修订',
  'Internal': '内部', 'External': '外部', 'All': '全部', 'Anonymous': '匿名', 'Default SuperDoc user': '用户',
  'Show more': '展开', 'Show less': '收起',
  // ── 修订气泡 ──
  'Added': '插入', 'Deleted': '删除', 'Replaced': '替换', 'with': '为', 'Format:': '格式：', 'Change': '修改',
  'Added hyperlink': '添加超链接', 'Changed hyperlink to': '超链接改为', 'Added new line': '插入换行',
  'Added table': '插入表格', 'Deleted table': '删除表格',
  // ── 查找替换 ──
  'Find': '查找', 'Find text': '查找内容', 'Replace': '替换', 'Replace text': '替换为', 'Replace all': '全部替换',
  'Match case': '区分大小写', 'Ignore diacritics': '忽略变音符号', 'No results': '无结果',
  'Next match': '下一处', 'Next match (Enter)': '下一处（Enter）',
  'Previous match': '上一处', 'Previous match (Shift+Enter)': '上一处（Shift+Enter）',
  'Close (Escape)': '关闭（Esc）', 'Close find and replace': '关闭查找替换', 'Toggle replace': '展开或收起替换',
  'Search': '查找', 'Type search string': '输入要查找的文字', 'Searching:': '查找：',
  // ── 右键菜单、快捷菜单 ──
  'Insert text': '插入文字', 'Insert link': '插入链接', 'Insert table': '插入表格', 'Edit table': '编辑表格',
  'Cut': '剪切', 'Copy': '复制', 'Paste': '粘贴',
  'Remove section': '删除节', 'Create section': '新建节', 'Cell background': '单元格底纹',
  'Update table of contents': '更新目录', 'Restart numbering': '重新编号', 'Continue numbering': '继续编号',
  'Decrease indent': '减少缩进', 'Increase indent': '增加缩进',
  'No matching commands': '没有匹配的命令', 'Type something...': '输入内容…',
  // ── 表格 ──
  'Insert row above': '在上方插入行', 'Insert row below': '在下方插入行',
  'Insert column left': '在左侧插入列', 'Insert column right': '在右侧插入列',
  'Add row before': '在上方插入行', 'Add row after': '在下方插入行',
  'Add column before': '在左侧插入列', 'Add column after': '在右侧插入列',
  'Delete row': '删除行', 'Delete column': '删除列', 'Delete table': '删除表格',
  'Remove borders': '去掉边框', 'Delete cell and table borders': '去掉单元格与表格边框',
  'Merge cells': '合并单元格', 'Split cell': '拆分单元格', 'Split cells': '拆分单元格', 'Fix tables': '修复表格',
  'Table': '表格', 'Table actions': '表格操作',
  // ── 链接 ──
  'Type or paste a link': '输入或粘贴链接', 'Apply': '应用', 'Remove': '删除', 'Go to': '打开链接', 'Text': '文字', 'Link': '链接',
  'Link dropdown': '链接',
  // ── 工具栏无障碍标签（读屏用）与下拉选项 ──
  'Toolbar': '工具栏', 'Toolbar separator': '分隔线', 'Overflow items': '更多',
  'Undo': '撤销', 'Redo': '重做', 'Zoom': '缩放', 'Bold': '加粗', 'Italic': '倾斜', 'Underline': '下划线', 'Strikethrough': '删除线',
  'Font family': '字体', 'Font family options': '字体选项', 'Font size': '字号', 'Font size options': '字号选项',
  'Color': '文字颜色', 'Highlight': '突出显示', 'Clear color selection': '无颜色', 'Custom colors': '自定义颜色', 'None': '无',
  'Text align': '对齐', 'Align left': '左对齐', 'Align center': '居中', 'Align right': '右对齐', 'Justify': '两端对齐',
  'Bullet list': '项目符号', 'Bullet list options': '项目符号样式', 'Numbered list': '编号', 'Numbered list options': '编号样式',
  'Left indent': '减少缩进', 'Right indent': '增加缩进', 'Line height': '行距',
  'Linked styles': '样式', 'Ruler': '标尺', 'Formatting marks': '编辑标记', 'Copy formatting': '格式刷', 'Clear formatting': '清除格式',
  'Document mode': '模式', 'Accept tracked changes': '接受修订', 'Reject tracked changes': '拒绝修订',
  'Image': '图片', 'Table of contents': '目录', 'Table of Contents': '目录',
  'Opaque circle': '实心圆', 'Outline circle': '空心圆', 'Opaque square': '实心方块',
  // ── 打开受密码保护的文档 ──
  'Password Required': '需要密码', 'Document password': '文档密码', 'Enter password': '输入密码',
  'This document is password protected. Enter the password to open it.': '这份文档有密码保护，输入密码才能打开。',
  'Incorrect Password': '密码不对', 'Incorrect password. Please try again.': '密码不对，请再试一次。',
  'Decrypting…': '正在解密…', 'Unable to decrypt this document.': '没能解密这份文档。',
  'Timed out while decrypting. Please try again.': '解密超时，请再试一次。',
  'Error loading document': '文档没能打开',
  // ── 读屏播报 ──
  'Cursor moved.': '光标已移动。',
  // ── 颜色名（读屏用） ──
  black: '黑色', white: '白色', red: '红色', green: '绿色', blue: '蓝色', yellow: '黄色', orange: '橙色', purple: '紫色',
  cyan: '青色', violet: '紫罗兰', indigo: '靛蓝', olive: '橄榄绿', maroon: '栗色', mint: '薄荷绿', peach: '桃色',
  lavender: '薰衣草紫', orchid: '兰花紫', 'dark gray': '深灰', 'medium gray': '中灰', 'light gray': '浅灰', 'very light gray': '极浅灰',
  'dark red': '深红', 'light red': '浅红', 'coral red': '珊瑚红', 'red-orange': '橙红', 'burnt orange': '焦橙',
  'dark purple': '深紫', 'deep purple': '暗紫', 'light purple': '浅紫', 'neon purple': '亮紫', 'light lilac': '浅丁香紫',
  'transparent lilac': '透明丁香紫', 'lavender pink': '薰衣草粉', 'pale pink': '浅粉', 'bright pink': '亮粉', 'neon pink': '荧光粉',
  'transparent pink': '透明粉', 'forest green': '森林绿', 'medium green': '中绿', 'light green': '浅绿', 'transparent mint': '透明薄荷绿',
  'bright teal': '亮青', 'navy blue': '藏青', 'cornflower blue': '矢车菊蓝', 'sky blue': '天蓝', 'light blue': '浅蓝', 'very light blue': '极浅蓝',
  'mustard yellow': '芥末黄', 'neon yellow': '荧光黄', 'light yellow': '浅黄', 'very pale yellow': '极浅黄', 'transparent yellow': '透明黄',
  'pale peach': '浅桃色', 'transparent peach': '透明桃色', 'transparent gray': '透明灰',
};

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** 带变量的句子。按顺序试，第一个匹配的生效。 */
export const PATTERNS = [
  // 批注时间：8:50AM Dec 6、8:50 PM Dec 6, 2025
  [/^(\d{1,2}):(\d{2})\s*(AM|PM)\s+([A-Z][a-z]{2})\s+(\d{1,2})(?:,\s*(\d{4}))?$/, (m, h, min, ap, mon, d, y) => {
    let H = Number(h) % 12; if (ap === 'PM') H += 12;
    return `${y ? y + '年' : ''}${MONTHS[mon] ?? mon}月${d}日 ${pad(H)}:${min}`;
  }],
  [/^(\d+) more repl(?:y|ies)$/, (m, n) => `还有 ${n} 条回复`],
  [/^(\d+) repl(?:y|ies)$/, (m, n) => `${n} 条回复`],
  [/^(\d+) of (\d+)$/, (m, a, b) => `第 ${a} 处，共 ${b} 处`],
  [/^Selected: (.*)$/s, (m, t) => `已选中：${t}`],
  // 工具栏无障碍标签：「Zoom - 100%」「Font family - 宋体」「Bold unset」
  [/^(.+?) - (.+)$/, (m, a, b) => (a in DICT ? `${DICT[a]} - ${b === 'undefined' ? '' : (DICT[b] ?? b)}`.replace(/ - $/, '') : null)],
  [/^(.+) unset$/, (m, a) => (a in DICT ? DICT[a] : null)],
];

/** 翻一句；翻不了返回 null。保留首尾空白（修订气泡里「Deleted 」后面接引号）。 */
export function translate(raw) {
  if (!raw || !/[A-Za-z]/.test(raw)) return null;
  const lead = raw.match(/^\s*/)[0];
  const tail = raw.slice(lead.length).match(/\s*$/)[0];
  const core = raw.slice(lead.length, raw.length - tail.length);
  if (!core) return null;
  let out = Object.prototype.hasOwnProperty.call(DICT, core) ? DICT[core] : null;
  if (out == null) {
    for (const [re, fn] of PATTERNS) {
      const m = core.match(re);
      if (m) { out = fn(...m); if (out != null) break; }
    }
  }
  return out == null ? null : lead + out + tail;
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'data-placeholder', 'data-tooltip', 'alt'];
// 不翻的：文档正文（分页渲染层、隐藏的 ProseMirror 编辑区）、批注正文、修订里的原文、署名，以及我们自己的页面部件
const SKIP = '.superdoc-layout, .ProseMirror, .comment-body .comment, .tracked-change-text, .user-name, #bar, #vpanel, #vdialog, #toast';

function translateAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v) { const t = translate(v); if (t != null && t !== v) el.setAttribute(a, t); }
  }
}

function translateNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const el = node.parentElement;
    if (!el || el.closest(SKIP) || el.isContentEditable || el.closest('script, style')) return;
    const t = translate(node.textContent);
    if (t != null && t !== node.textContent) node.textContent = t;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.closest(SKIP)) return;
  translateAttrs(node);
  // 输入框的值是用户打的字，不动；只看子节点
  const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  while (w.nextNode()) {
    const n = w.currentNode;
    if (n.nodeType === Node.TEXT_NODE) translateNode(n);
    else translateAttrs(n);
  }
}

/** 开始翻译：先翻一遍，之后界面有变化就跟着翻。 */
export function installZh(root = document.body) {
  translateNode(root);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') translateNode(r.target);
      else if (r.type === 'attributes') { if (!r.target.closest(SKIP)) translateAttrs(r.target); }
      else for (const n of r.addedNodes) translateNode(n);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
