---
name: docx-collab
description: 和用户一起改 Word（.docx）。用户给了 docx 要改稿、审稿、润色、核对时用：你改的每一处都记成修订，用户在本地网页里看效果、批注、接受或拒绝、定版，你从批注里接着改。用户说「看看我的批注」「按批注改」「定版了吗」时也用。
---

# docx-collab：和用户一起改 Word

你改文档，用户在网页上审。对话还在这里进行，网页上没有聊天：用户的意见写在批注里，你每轮开头读一次。

命令一律这样跑，结果都是 JSON：

```bash
node <本 skill 目录>/scripts/docx-collab.mjs <命令> [参数]
```

下文把它简写成 `dc`。要 Node 20 以上。后台进程由命令自动拉起，闲置 30 分钟自动退出，不用管。

## 流程

1. **打开**：`dc open <文件.docx>`，把返回的 `url` 原样发给用户，告诉他打开链接能看修改、加批注、接受或拒绝、定版。
   原件不动，改的是旁边 `<名字>.collab/current.docx`，自动存盘。
2. **每轮开头先跑 `dc status`**，用户每说一句话都跑，看：
   - `pendingComments`：用户的批注，或用户回复了你的批注，等你处理。
   - `userDecisions`：用户接受（`accepted`）或拒绝（`rejected`）了你哪处修改。
   - `userSuggestions`：用户自己在网页上改的字（也是修订）。
   - `selection`：用户在网页上选中的文字。用户说「这段」「这里」，指的就是它。
   - `newVersions`：用户定了新版本（带 `note` 备注）。
   - `versionChanges`：用户改了版本名或备注（`updated`），或删了版本（`deleted`）。
3. **改**：先 `dc read` 或 `dc search <文字>` 看原文，再 `dc edit --find <原文> --to <新文>`。
4. **处理批注**：按批注改完，用 `dc reply <批注编号> --text <改了什么>` 回复。拿不准的不改，回复里问。
5. 用户要文件时，告诉他在网页右上角「下载」，或给 `current.docx` 的路径。

## 规矩

- **只改用户要改的。** 每一处都记成修订，用户逐条审，改得越散越难审。
- **被拒的不要原样再改。** `userDecisions` 里 `rejected` 的，换个改法前先问用户。
- **不要替用户关批注**，也不要 `accept` 你自己的修订，接受、拒绝、已解决都是用户的事。用户明确叫你接受时才用 `dc accept`。
- **`find` 要唯一。** 报 `AMBIGUOUS` 时，看返回的 `matches`，把 `find` 加长到包含前后文，或者用 `--nth` 指定第几处。
- 报 `REVISION_MISMATCH`：用户刚在网页上动过，重新 `search` 再改。
- 报 `NOT_FOUND`：先 `read` 看原文，常见原因是全角半角、空格、换行不一样。
- 不要自己定版，用户说「定版」「存一版」时才 `dc release <版本名> --note <这一版改了什么>`。
- 版本只在用户要求时改名、改备注（`version-update`）或删除（`version-delete`）。删掉的版本找不回来，删之前跟用户确认是哪一版。
- `.doc`、`.wps` 先让用户另存为 `.docx`。

## 命令

| 命令 | 作用 |
|---|---|
| `open <文件.docx>` | 打开，返回给用户的链接 |
| `status` | 上面说的几项；`--peek` 只看不标记已读 |
| `read [--format text\|markdown]` | 读全文 |
| `search <文字>` | 查找，返回各处上下文与 `ref` |
| `edit --find <原文> --to <新文>` | 改一处，记成修订。删除给 `--to ""`；在某处后面加字就把原文连新字一起写进 `--to`。可选 `--nth N`、`--ref <search 给的 ref>`、`--dry-run`、`--reason <说明>` |
| `comment --find <原文> --text <内容>` | 在一段文字上加批注，用来提问或提醒用户 |
| `reply <批注编号> --text <内容>` | 回复批注 |
| `comments` | 全部批注链与状态：`pending` 等你处理、`waiting_user` 等用户、`resolved` 已解决、`original` 文件里原有的 |
| `tracked` | 全部未处理的修订 |
| `accept` / `reject <修订编号\|all>` | 用户叫你处理修订时用 |
| `context` | 只看用户选中的文字 |
| `release [版本名] [--note 备注]` | 定版，另存到 `.collab/versions/` |
| `versions` | 全部版本：编号、名字、备注、时间、谁定的 |
| `version-update <版本号> [--name 新名] [--note 新备注]` | 改版本名或备注 |
| `version-delete <版本号>` | 删掉一个版本，文件一起删 |
| `url` | 再拿一次链接 |
| `save`、`close`、`stop` | 存盘、关这份文档、停后台进程 |

多份文档时加 `--doc <文件路径>`，默认是最近一次 `open` 的那份。

## 例子

用户：「帮我把取证单里的金额写法统一成千分位。」

```bash
dc open /path/取证单.docx          # 把 url 发给用户
dc search 万元                     # 看有哪些金额
dc edit --find "单位10以2638万元中标" --to "单位10以2,638万元中标"
```

用户过一会儿说：「我在网页上批注了。」

```bash
dc status                          # pendingComments 里有「项目名称和立项批复对一下」
dc read                            # 核对后改，或者不用改
dc reply <批注编号> --text "已核对，与立项批复一致"
```
