// 一份文档一个会话：服务端持有 Yjs 房间与一个无头编辑器（agent 的身份），浏览器作为另一个协作方加入同一房间。
//
// 文件布局（原件旁边建一个 <名字>.collab/ 目录，原件不动）：
//   current.docx   自动存盘的当前稿
//   versions/      定版，v1-初稿.docx、v2-送审稿.docx ……
//   meta.json      原有批注的编号、定版记录
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { SE, openEditor, AI_USER } from './headless.mjs';
import { normalizeDocx } from './normalize.mjs';

const SAVE_DELAY_MS = 1200;
const CTX = 12; // 判断修订被接受还是拒绝时，两边各带多少字上下文

export class DocError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const squash = (s) => s.replace(/\s+/g, '');
const SNIP = 30;
/** 命中处前后各取 SNIP 个字，命中的部分用【】括起来，给 agent 看够用、不占上下文。 */
const shortSnippet = (it) => {
  const { start, end } = it.highlightRange;
  const s = it.snippet;
  return (start > SNIP ? '…' : '') + s.slice(Math.max(0, start - SNIP), start) + '【' + s.slice(start, end) + '】' + s.slice(end, end + SNIP) + (s.length - end > SNIP ? '…' : '');
};

export class Session {
  static idFor(file) { return crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 10); }

  constructor(file, { wsUrl, token }) {
    this.file = path.resolve(file);
    this.id = Session.idFor(this.file);
    this.name = path.basename(this.file);
    this.dir = this.file.replace(/\.docx$/i, '') + '.collab';
    this.wsUrl = wsUrl;
    this.token = token;
    this.edits = [];          // agent 经 edit 做的每一处改动，用来判断用户接受还是拒绝了
    this.selection = null;    // 页面上报的选区
    this.savedAt = null;
    this.lastStatusAt = 0;
    this.syncedCommentIds = new Set();
  }

  get metaPath() { return path.join(this.dir, 'meta.json'); }
  get currentPath() { return path.join(this.dir, 'current.docx'); }

  async start() {
    fs.mkdirSync(path.join(this.dir, 'versions'), { recursive: true });
    const resume = fs.existsSync(this.currentPath);
    // 中文版 Word 的默认样式编号是 a、a0……，SuperDoc 认不出，先改成标准名，见 normalize.mjs
    const { buf } = normalizeDocx(fs.readFileSync(resume ? this.currentPath : this.file));
    this.meta = resume && fs.existsSync(this.metaPath)
      ? JSON.parse(fs.readFileSync(this.metaPath, 'utf8'))
      : { source: this.file, baselineComments: [], versions: [] };

    // 先用一个临时编辑器把文件种进房间，再以协作方身份接入
    const seed = await openEditor(buf);
    if (!resume) this.meta.baselineComments = seed.doc.comments.list({ includeResolved: true }).items.map((c) => c.id);
    this.ydoc = new Y.Doc();
    SE.seedEditorStateToYDoc(seed, this.ydoc);
    this.pushExistingCommentMeta(seed);
    seed.destroy?.();

    this.provider = new HocuspocusProvider({
      url: this.wsUrl, name: this.id, token: this.token, document: this.ydoc, WebSocketPolyfill: WebSocket,
    });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('连不上协作服务')), 10000);
      this.provider.on('synced', () => { clearTimeout(t); resolve(); });
    });
    this.ed = await openEditor(buf, { ydoc: this.ydoc, collaborationProvider: this.provider, collaborationIsReady: true });
    this.ydoc.on('update', () => this.scheduleSave());
    this.writeMeta();
    await this.save();
  }

  get d() { return this.ed.doc; }
  get comments() { return this.ydoc.getArray('comments'); }

  // ───── 批注元数据 ─────
  // 无头编辑器建批注只把锚点写进文档，正文、作者放在房间的 comments 数组里，浏览器靠它显示气泡。
  // 格式照浏览器端 SuperDoc 1.47.2 写入的样子，不是公开接口，升级 SuperDoc 时要重测。
  metaEntry({ commentId, text, parentCommentId = null, creator = AI_USER, createdTime = Date.now(), resolved = false }) {
    return {
      commentId, parentCommentId, fileId: null, mentions: [], creatorId: null,
      creatorEmail: creator.email, creatorName: creator.name, creatorImage: null, createdTime,
      importedAuthor: null, docxCommentJSON: null, isInternal: false, commentText: text,
      selection: { page: 1, selectionBounds: {} }, trackedChange: false,
      resolvedTime: resolved ? Date.now() : null, resolvedByEmail: null, resolvedByName: null,
    };
  }

  /** 文件里原有的批注，种房间时一并写进 comments 数组，浏览器才显示得出来。 */
  pushExistingCommentMeta(editor) {
    const tcIds = new Set(editor.doc.trackChanges.list({}).items.map((t) => t.id));
    const items = editor.doc.comments.list({ includeResolved: true }).items.filter((c) => !tcIds.has(c.id));
    if (!items.length) return;
    this.ydoc.transact(() => this.comments.push(items.map((c) => this.metaEntry({
      commentId: c.id, text: c.text ?? '', parentCommentId: c.parentCommentId ?? null,
      creator: { name: c.creatorName ?? '', email: c.creatorEmail ?? '' }, createdTime: c.createdTime ?? Date.now(),
      resolved: c.status === 'resolved',
    }))));
  }

  /** 把浏览器写进房间的批注元数据同步进无头编辑器，读批注、导出前都要调。 */
  syncComments() {
    SE.syncCommentEntitiesFromCollaboration(this.ed, this.comments.toJSON(), { previouslySynced: this.syncedCommentIds });
    this.syncedCommentIds = new Set(this.comments.toJSON().map((c) => c.commentId).filter(Boolean));
  }

  // ───── 存盘、定版 ─────
  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save().catch((e) => console.error('自动存盘失败', e)), SAVE_DELAY_MS);
  }

  async exportBuffer() {
    this.syncComments();
    return Buffer.from(await this.ed.exportDocx({ commentsType: 'external' }));
  }

  async save() {
    clearTimeout(this.saveTimer);
    const buf = await this.exportBuffer();
    const tmp = this.currentPath + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, this.currentPath);
    this.savedAt = new Date().toISOString();
    return { path: this.currentPath, savedAt: this.savedAt };
  }

  writeMeta() { fs.writeFileSync(this.metaPath, JSON.stringify(this.meta, null, 2)); }

  // ───── 版本：定版（增）、改名改备注（改）、删除（删）、列表与下载（查） ─────
  // meta.versions 每项 { n, name, note, at, by, file, updatedAt? }；n 只增不复用，删掉的号不再出现。
  // meta.versionLog 记改名与删除，status 里报给 agent。
  static versionLabel(name) { return String(name).trim().replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60); }

  getVersion(n) {
    const v = this.meta.versions.find((x) => x.n === Number(n));
    if (!v) throw new DocError('NOT_FOUND', `没有第 ${n} 版`);
    return v;
  }

  async release(name, by = 'user', note = '') {
    const n = Math.max(0, ...this.meta.versions.map((v) => v.n), this.meta.lastVersionN ?? 0) + 1;
    const label = Session.versionLabel(name || '') || `第${n}版`;
    const file = path.join(this.dir, 'versions', `v${n}-${label}.docx`);
    fs.writeFileSync(file, await this.exportBuffer());
    const v = { n, name: label, note: String(note || '').trim(), at: new Date().toISOString(), by, file };
    this.meta.versions.push(v);
    this.meta.lastVersionN = n;
    this.writeMeta();
    return Session.publicVersion(v);
  }

  updateVersion(n, { name, note } = {}, by = 'user') {
    const v = this.getVersion(n);
    const before = { name: v.name, note: v.note ?? '' };
    if (name !== undefined) {
      const label = Session.versionLabel(name);
      if (!label) throw new DocError('BAD_INPUT', '版本名不能为空');
      if (label !== v.name) {
        const file = path.join(this.dir, 'versions', `v${v.n}-${label}.docx`);
        if (fs.existsSync(v.file)) fs.renameSync(v.file, file);
        v.file = file; v.name = label;
      }
    }
    if (note !== undefined) v.note = String(note).trim();
    if (v.name === before.name && (v.note ?? '') === before.note) return Session.publicVersion(v);
    v.updatedAt = new Date().toISOString();
    this.logVersion({ type: 'updated', n: v.n, name: v.name, from: before, by });
    this.writeMeta();
    return Session.publicVersion(v);
  }

  deleteVersion(n, by = 'user') {
    const v = this.getVersion(n);
    fs.rmSync(v.file, { force: true });
    this.meta.versions = this.meta.versions.filter((x) => x !== v);
    this.logVersion({ type: 'deleted', n: v.n, name: v.name, by });
    this.writeMeta();
    return { ok: true, deleted: { n: v.n, name: v.name } };
  }

  logVersion(e) { (this.meta.versionLog ??= []).push({ ...e, at: new Date().toISOString() }); }

  listVersions() { return this.meta.versions.map(Session.publicVersion); }

  static publicVersion({ n, name, note = '', at, by, updatedAt }) { return { n, name, note, at, by, ...(updatedAt ? { updatedAt } : {}) }; }

  versionFile(n) { return this.meta.versions.find((v) => v.n === Number(n))?.file; }

  // ───── 读 ─────
  revision() { return this.d.info({}).revision; }

  read(format = 'text') {
    if (format === 'markdown') return this.d.getMarkdown({});
    if (format === 'blocks') {
      return this.d.blocks.list({}).items?.map((b) => ({ blockId: b.nodeId ?? b.blockId ?? b.id, type: b.nodeType, text: b.text ?? b.textPreview }));
    }
    return this.d.getText({});
  }

  search(pattern, limit = 20) {
    const m = this.d.query.match({ select: { type: 'text', pattern }, require: 'any' });
    return {
      revision: m.evaluatedRevision, total: m.total,
      matches: m.items.slice(0, limit).map((it, i) => ({ nth: i + 1, ref: it.handle.ref, snippet: shortSnippet(it) })),
    };
  }

  /** 按文字定位：默认要求唯一，多处时报错并列出各处，让 agent 加上下文或指定第几处。 */
  locate({ find, ref, nth }) {
    if (ref) return { ref };
    if (!find) throw new DocError('BAD_INPUT', '要么给 find（要找的原文），要么给 ref（search 返回的引用）');
    const m = this.d.query.match({ select: { type: 'text', pattern: find }, require: 'any' });
    if (m.total === 0) throw new DocError('NOT_FOUND', `文中找不到「${find}」。先 read 或 search 确认原文，注意全角半角与空格`);
    if (m.total > 1 && !nth) {
      throw new DocError('AMBIGUOUS', `「${find}」出现 ${m.total} 处，加长 find 的上下文让它唯一，或者用 nth 指定第几处`,
        { matches: m.items.slice(0, 10).map((it, i) => ({ nth: i + 1, snippet: shortSnippet(it) })) });
    }
    const it = m.items[(nth || 1) - 1];
    if (!it) throw new DocError('NOT_FOUND', `「${find}」只有 ${m.total} 处，没有第 ${nth} 处`);
    return { ref: it.handle.ref, item: it };
  }

  trackedIds() { return new Set(this.d.trackChanges.list({}).items.map((t) => t.id)); }

  // ───── 改 ─────
  edit({ find, ref, nth, to, expectRevision, dryRun = false, reason }) {
    if (typeof to !== 'string') throw new DocError('BAD_INPUT', '缺 to（改成什么）；删掉就给空字符串');
    const loc = this.locate({ find, ref, nth });
    const before = this.trackedIds();
    const opts = { changeMode: 'tracked', dryRun, ...(expectRevision != null ? { expectedRevision: String(expectRevision) } : {}) };
    const receipt = this.d.replace({ ref: loc.ref, text: to }, opts);
    if (!receipt.success) throw new DocError('EDIT_FAILED', '没改成', { receipt });
    if (dryRun) return { dryRun: true, ok: true };
    const tcIds = [...this.trackedIds()].filter((id) => !before.has(id));
    const it = loc.item;
    let ctx = null;
    if (it) {
      const { start, end } = it.highlightRange;
      ctx = { before: it.snippet.slice(Math.max(0, start - CTX), start), after: it.snippet.slice(end, end + CTX), old: it.snippet.slice(start, end) };
    }
    const e = { editId: `e${this.edits.length + 1}`, to, ctx, tcIds, reason: reason ?? null, at: Date.now(), state: 'pending', reportedState: 'pending' };
    this.edits.push(e);
    return { ok: true, editId: e.editId, trackedChanges: tcIds.length, revision: this.revision() };
  }

  /** 改动对应的修订都不在了，说明用户处理过了：看文中留下的是新字还是旧字。 */
  refreshEdits() {
    const live = this.trackedIds();
    const text = squash(this.d.getText({}));
    for (const e of this.edits) {
      if (e.state !== 'pending' || e.tcIds.some((id) => live.has(id))) continue;
      if (!e.ctx) { e.state = 'decided'; continue; }
      const acc = text.includes(squash(e.ctx.before + e.to + e.ctx.after));
      const rej = text.includes(squash(e.ctx.before + e.ctx.old + e.ctx.after));
      e.state = acc && !rej ? 'accepted' : rej && !acc ? 'rejected' : 'decided';
    }
  }

  // ───── 批注 ─────
  comment({ find, ref, nth, text }) {
    if (!text) throw new DocError('BAD_INPUT', '缺 text（批注内容）');
    const loc = this.locate({ find, ref, nth });
    const target = loc.item?.target ?? this.d.query.match({ select: { type: 'text', pattern: find }, require: 'first' }).items[0].target;
    const r = this.d.comments.create({ text, target });
    this.ydoc.transact(() => this.comments.push([this.metaEntry({ commentId: r.id, text })]));
    return { ok: true, commentId: r.id };
  }

  reply({ commentId, text }) {
    if (!commentId || !text) throw new DocError('BAD_INPUT', 'reply 要 commentId 和 text');
    if (!this.listComments().some((c) => c.id === commentId)) throw new DocError('NOT_FOUND', `没有编号为 ${commentId} 的批注`);
    const r = this.d.comments.create({ text, parentCommentId: commentId });
    this.ydoc.transact(() => this.comments.push([this.metaEntry({ commentId: r.id, text, parentCommentId: commentId })]));
    return { ok: true, commentId: r.id };
  }

  listComments() {
    this.syncComments();
    const tcIds = this.trackedIds();
    return this.d.comments.list({ includeResolved: true }).items.filter((c) => !tcIds.has(c.id));
  }

  /** 按批注链整理：给 AI 的、等 AI 处理的、等用户的、已解决的。 */
  threads() {
    const all = this.listComments();
    const byId = new Map(all.map((c) => [c.id, c]));
    const rootOf = (c) => { let x = c; while (x.parentCommentId && byId.get(x.parentCommentId)) x = byId.get(x.parentCommentId); return x; };
    const groups = new Map();
    for (const c of all) {
      const r = rootOf(c);
      if (!groups.has(r.id)) groups.set(r.id, []);
      groups.get(r.id).push(c);
    }
    const isAI = (c) => c.creatorEmail === AI_USER.email;
    const baseline = new Set(this.meta.baselineComments);
    return [...groups.entries()].map(([rootId, msgs]) => {
      msgs.sort((a, b) => (a.createdTime ?? 0) - (b.createdTime ?? 0));
      const root = byId.get(rootId);
      const last = msgs[msgs.length - 1];
      let state;
      if (root.status === 'resolved') state = 'resolved';
      else if (baseline.has(rootId) && msgs.every((m) => baseline.has(m.id))) state = 'original';
      else if (isAI(last)) state = 'waiting_user';
      else state = 'pending';
      return {
        commentId: rootId, state, anchoredText: root.anchoredText ?? null,
        messages: msgs.map((m) => ({ commentId: m.id, author: isAI(m) ? 'AI' : (m.creatorName || '用户'), text: m.text })),
      };
    });
  }

  // ───── 修订 ─────
  listTracked() {
    return this.d.trackChanges.list({}).items.map((t) => ({
      id: t.id, type: t.type, author: t.authorEmail === AI_USER.email ? 'AI' : (t.author || '用户'), excerpt: t.excerpt,
      inserted: t.insertedText ?? null, deleted: t.deletedText ?? null,
    }));
  }

  decide(decision, id) {
    const target = id === 'all' ? { kind: 'all' } : { id };
    const r = this.d.trackChanges.decide({ decision, target });
    if (!r.success) throw new DocError('DECIDE_FAILED', `没能${decision === 'accept' ? '接受' : '拒绝'}修订 ${id}`, { receipt: r });
    return { ok: true };
  }

  // ───── 状态 ─────
  status({ peek = false } = {}) {
    this.refreshEdits();
    const threads = this.threads();
    const decided = this.edits.filter((e) => e.state !== 'pending' && e.reportedState !== e.state);
    const since = this.lastStatusAt;
    const newVersions = this.meta.versions.filter((v) => Date.parse(v.at) > since);
    const tracked = this.listTracked();
    const out = {
      doc: this.name, revision: this.revision(), savedAt: this.savedAt,
      pendingComments: threads.filter((t) => t.state === 'pending'),
      waitingUser: threads.filter((t) => t.state === 'waiting_user').map((t) => ({ commentId: t.commentId, anchoredText: t.anchoredText })),
      userDecisions: decided.map((e) => ({ editId: e.editId, to: e.to, original: e.ctx?.old ?? null, result: e.state })),
      userSuggestions: tracked.filter((t) => t.author !== 'AI'),
      aiPendingChanges: tracked.filter((t) => t.author === 'AI').length,
      newVersions: newVersions.map(Session.publicVersion),
      versionChanges: (this.meta.versionLog ?? []).filter((e) => Date.parse(e.at) > since),
      latestVersion: this.meta.versions.at(-1) ? { n: this.meta.versions.at(-1).n, name: this.meta.versions.at(-1).name } : null,
      selection: this.selection,
    };
    if (!peek) {
      for (const e of decided) e.reportedState = e.state;
      this.lastStatusAt = Date.now();
    }
    return out;
  }

  info() {
    return {
      id: this.id, name: this.name, savedAt: this.savedAt, revision: this.revision(),
      versions: this.listVersions(),
      pendingComments: this.threads().filter((t) => t.state === 'pending').length,
    };
  }

  async close() {
    await this.save();
    clearTimeout(this.saveTimer);
    this.provider.destroy();
    this.ed.destroy?.();
  }
}
