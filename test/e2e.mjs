// 端到端：用打包好的 skill 跑一遍 agent 改稿、用户在浏览器里批注、回复、拒绝、标为已解决、定版，agent 再读 status。
// 用法：npm run build && npm test [样本.docx]。要有 Playwright 与 Chromium。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'docx-collab-e2e-'));
const env = { ...process.env, DOCX_COLLAB_HOME: path.join(work, 'home') };
const sample = process.argv[2] || path.join(root, 'test', 'fixtures', 'sample.docx');
const doc = path.join(work, '取证单.docx');
fs.copyFileSync(sample, doc);

const cli = path.join(root, 'skill', 'docx-collab', 'scripts', 'docx-collab.mjs');
const run = (...args) => {
  try { return JSON.parse(execFileSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' })); } catch (e) { return JSON.parse(e.stdout); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };

// agent：打开、改一处、加批注
const opened = run('open', doc);
check('open 返回链接', /^http:\/\/127\.0\.0\.1:\d+\/d\//.test(opened.url));
const amb = run('edit', '--find', '单位1', '--to', 'X');
check('原文不唯一时报 AMBIGUOUS', amb.error === 'AMBIGUOUS' && amb.matches.length > 1);
const e1 = run('edit', '--find', '单位1异地新建项目', '--to', '单位1异地新建业务系统项目');
const e2 = run('edit', '--find', '单位10以2638万元中标', '--to', '单位10以2,638万元中标');
check('edit 记成修订', e1.ok && e2.ok && e1.trackedChanges > 0);
const c1 = run('comment', '--find', '采购项目情况', '--text', '【AI】建议补充采购金额');
check('comment', c1.ok);

// 用户：打开页面
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(opened.url);
await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
await sleep(1500);
check('页面显示 agent 的修订', await page.evaluate(() => window.sd.activeEditor.doc.trackChanges.list({}).total) >= 2);
check('页面显示 agent 的批注', await page.evaluate((id) => window.sd.commentsStore.commentsList.some((c) => c.commentId === id && c.commentText), c1.commentId));
check('顶栏', (await page.textContent('#doc-name')) === '取证单.docx' && (await page.textContent('#saved')).startsWith('保存时间'));

// 用户：拒绝第二处修改、加一条批注、回复 agent 的批注
await page.evaluate(() => {
  const d = window.sd.activeEditor.doc;
  const t = d.trackChanges.list({}).items.filter((x) => (x.insertedText || x.excerpt || '').includes(','));
  for (const x of t) d.trackChanges.decide({ decision: 'reject', target: { id: x.id } });
  const m = d.query.match({ select: { type: 'text', pattern: '项目名称' }, require: 'first' });
  d.comments.create({ text: '项目名称和立项批复对一下', target: m.items[0].target });
});
await page.evaluate((id) => window.sd.activeEditor.doc.comments.create({ text: '金额见合同第 3 页', parentCommentId: id }), c1.commentId);
// 选区上报
await page.evaluate(() => {
  const ed = window.sd.activeEditor; let from = 0, to = 0;
  ed.state.doc.descendants((n, pos) => { if (!from && n.isText && n.text.includes('评审综合评分')) { from = pos + n.text.indexOf('评审综合评分'); to = from + 6; } });
  ed.commands.setTextSelection({ from, to });
});
await sleep(2500);
await page.screenshot({ path: path.join(root, 'test', 'screenshot.png') });

// agent：读 status
const st = run('status');
check('status：用户新批注待处理', st.pendingComments.some((t) => t.messages[0].text.includes('立项批复')));
check('status：用户回复了 AI 的批注，回到待处理', st.pendingComments.some((t) => t.commentId === c1.commentId && t.messages.at(-1).text.includes('合同')));
check('status：看得出用户拒绝了哪处', st.userDecisions.some((x) => x.editId === e2.editId && x.result === 'rejected'), JSON.stringify(st.userDecisions));
check('status：选区', st.selection?.text === '评审综合评分');

// agent：处理批注，回复
const pending = st.pendingComments.find((t) => t.messages[0].text.includes('立项批复'));
check('reply', run('reply', pending.commentId, '--text', '已核对，与立项批复一致').ok);
await sleep(1200);
check('页面看到 AI 的回复', await page.evaluate(() => window.sd.commentsStore.commentsList.some((c) => (c.commentText || '').includes('已核对'))));

// 用户：标为已解决、定版
await page.evaluate((id) => { const c = window.sd.commentsStore.commentsList.find((x) => x.commentId === id); c.resolveComment({ email: 'user@docx-collab.local', name: '用户', superdoc: window.sd }); }, pending.commentId);
await page.click('#release');
await page.fill('#vd-name', '初稿');
await page.fill('#vd-note', '第一轮修改');
await page.click('#vd-ok');
await sleep(1500);
check('页面顶栏显示版本', (await page.textContent('#version')).includes('v1 初稿'));
const st2 = run('status');
check('status：新定版', st2.newVersions.some((v) => v.name === '初稿'));
check('status：已解决的不再待处理', !st2.pendingComments.some((t) => t.commentId === pending.commentId));
check('status：同一次接受拒绝不重复报', st2.userDecisions.length === 0);
const vfile = fs.readdirSync(path.join(work, '取证单.collab', 'versions'));
check('定版文件', vfile.some((f) => f.startsWith('v1-初稿')));

// 版本管理：agent 定一版，用户在面板里改名、改备注、删除；agent 从 status 看到
const v2 = run('release', '送审稿', '--note', 'AI 改完批注');
check('agent 定版', v2.n === 2 && v2.note === 'AI 改完批注');
await sleep(3500);
await page.click('#versions-btn');
check('版本面板列出两版', (await page.$$eval('#vlist li[data-n]', (els) => els.length)) === 2);
check('版本面板显示备注', (await page.textContent('#vlist')).includes('第一轮修改'));
await page.click('#vlist li[data-n="1"] button[data-act="edit"]');
await page.fill('#vd-name', '初稿-修订');
await page.fill('#vd-note', '用户改了备注');
await page.click('#vd-ok');
await sleep(800);
await page.click('#vlist li[data-n="2"] button[data-act="delete"]');
await page.click('#vd-ok');
await sleep(800);
const vs = run('versions').versions;
check('用户改名、改备注', vs.length === 1 && vs[0].name === '初稿-修订' && vs[0].note === '用户改了备注', JSON.stringify(vs));
const vdir = fs.readdirSync(path.join(work, '取证单.collab', 'versions'));
check('改名后文件跟着改、删掉的文件没了', vdir.length === 1 && vdir[0].startsWith('v1-初稿-修订'), vdir.join());
const st3 = run('status');
check('status：报改名与删除', st3.versionChanges.some((e) => e.type === 'updated' && e.n === 1) && st3.versionChanges.some((e) => e.type === 'deleted' && e.n === 2), JSON.stringify(st3.versionChanges));
const v3 = run('release', '终稿');
check('删掉的版本号不复用', v3.n === 3);
check('agent 改备注', run('version-update', '3', '--note', '定稿').note === '定稿');
check('删除不存在的版本报错', run('version-delete', '9').error === 'NOT_FOUND');

// 中文包：批注框、时间等 SuperDoc 界面是中文
const ui = await page.evaluate(() => document.querySelector('.superdoc').innerText);
check('中文包：界面没有常见英文', !/Reply or add others|Add a comment|\d+:\d+(AM|PM)/.test(ui), (ui.match(/[A-Za-z][A-Za-z ]{3,}/g) || []).slice(0, 8).join(' | '));
check('中文包：批注时间是中文', /\d+月\d+日 \d\d:\d\d/.test(ui));

// 关了再开：从 current.docx 接着来，批注都在
run('close');
const re = run('open', doc);
const th = run('comments');
check('关了再开，批注链还在', re.url && th.threads.length >= 2, `threads=${th.threads.length}`);
check('页面没有报错', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
run('stop');
console.log(failed ? `\n${failed} 项没过` : '\n全部通过', `\n工作目录 ${work}`);
process.exit(failed ? 1 : 0);
