# docx-collab

给各种 agent 用的 Word 协作 skill。用户交一份 docx，agent 回一个链接；用户在本地网页里看 agent 的修改（全部记成修订），
加批注、接受或拒绝、定版。用户的意见留在批注里，agent 下一轮读到接着改。对话仍在 agent 那边，网页上不放聊天。

## 装到 agent 上

把 [`skill/docx-collab/`](skill/docx-collab/) 整个目录拷进 agent 的 skills 目录，比如 Claude Code 的 `~/.claude/skills/`。
目录里是 `SKILL.md` 和打包好的脚本，不用 `npm install`，机器上有 Node 20 以上就行。

agent 照 `SKILL.md` 跑 `node scripts/docx-collab.mjs ...`。第一次调用时，后台进程自动拉起；闲置 30 分钟（`DOCX_COLLAB_IDLE_MINUTES`）后，存盘并自动退出。

## 怎么工作

```
agent ── docx-collab.mjs（命令行，JSON 进出）──HTTP──┐
                                                       ├─ daemon.mjs（只绑 127.0.0.1，带令牌）
用户浏览器 ── 审阅页面（SuperDoc）──WebSocket（Yjs）──┘     ├─ Hocuspocus 房间：一份文档一个
                                                             └─ 无头 SuperDoc：agent 的身份，在房间里改
```

- 文档状态在 Yjs 房间里。agent 的改动由后台进程里的无头 SuperDoc 执行，网页是另一个协作方，所以两边实时一致。网页关着 agent 也能改。
- 原件不动。改的是旁边的 `<名字>.collab/current.docx`，自动存盘。定版存到 `versions/`。原件里本来有的批注记在 `meta.json`，不当成给 AI 的指令。
- 网页是建议模式：用户手改的字也记成修订，署名用户。
- 判断用户接受还是拒绝了 agent 的某处修改，看修订消失后文中留下的是新字还是旧字。

## 开发

```bash
npm install
npm run build          # 打包页面与 skill/docx-collab/scripts/
npm test               # 端到端：打包好的 skill 加 Playwright，跑 agent 改稿、用户批注、拒绝、定版
node src/cli.mjs help  # 源码直接跑，页面用 page/dist/
```

`DOCX_COLLAB_HOME` 改后台进程的端口、令牌、日志放哪，默认 `~/.docx-collab/`。测试样本由 `test/fixtures/make-sample.py` 生成，内容是编的。

改了 `src/` 或 `page/` 以后要重新 `npm run build`，把 `skill/docx-collab/scripts/` 一起提交，用户拷走的是它。

## SuperDoc 版本与许可证

- 编辑器用 SuperDoc **1.47.2**，钉死版本，**不升 2.x**。2.x 依赖专有的 `@superdoc/docx-engine`，它的许可证禁止拿它做同类产品，也禁止用 AI 分析它。
- 本仓库按 SuperDoc 的许可证用 **AGPL-3.0**，见 [LICENSE](LICENSE)。
- 有几处用的是 SuperDoc 的内部格式，升级 SuperDoc 前要先跑 `npm test`：
  - 无头编辑器建的批注，元数据要自己写进房间的 `comments` 数组，见 `src/session.mjs` 的 `metaEntry`；
  - 页面上「已解决」要走批注 store 的 `resolveComment`；
  - SuperDoc 只认 styleId 为 `Normal` 的正文样式。中文版 Word、WPS 存的文件是 `a`，不处理的话导出会多一个空的默认样式、正文被写死成宋体。所以打开前先由 `src/normalize.mjs` 把默认样式的 styleId 改成标准名，`test/styles.mjs` 回归。
- 遥测已关（`telemetry: { enabled: false }`）。

## 还没做

- 存盘没经过三方合并：SuperDoc 导出时会按它的理解重写格式。原件格式要完全保住，得把智能审计 docform 的 `merge` 移植过来，并让它保留批注。
- 右栏只有 SuperDoc 自带的批注气泡，还没做「审阅」列表；版本能增删改、下载，还不能对比、不能恢复到某一版。
- 中文包（`page/i18n-zh.js`）是在页面上替换 SuperDoc 的界面文字，SuperDoc 加了新界面要补词条。
- 字段（内容控件）没接。
- 只在 Linux 上测过，macOS、Windows 待测。
