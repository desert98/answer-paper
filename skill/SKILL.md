---
name: study-rounds
description: 出题与收作答。当用户要练题、测验、刷题、想让我出几道题（任何学科：英语、数据结构、算法、数学、阅读理解、编程题面）时使用。把题目写成 round.json，交给本地 study 工具在独立白纸窗口里作答，用户说「做完了」时读回 result.json 再评价。不要在对话里直接贴题目让用户作答。
---

# study-rounds · 对话侧使用协议

工具是外部的本地答题程序，不在本对话系统里。你只做三件事：**写 round.json、调 `study inject`、用户说做完后调 `study read`**。

```bash
study inject <round.json>   # 校验 → 交给本地服务落盘 → 拉起窗口
study read   <round_id>     # 只读查看 result.json（可反复读）
study done   <round_id>     # 读回 + 关窗 + 删除该轮文件（交付即回收）
study close  <round_id>     # 只关窗，不删数据
study status                # 服务 / 当前轮 / 窗口
study stop                  # 停止本地服务（会关窗口）
```

`study` 在 `~/.local/bin/study`（已在 PATH）。装在哪、数据在哪：

| 内容 | 路径 |
|---|---|
| 程序 | `~/.local/lib/study/` |
| 答案 | `~/.local/share/study/rounds/<round_id>/{round.json,result.json}` |
| 状态 | `~/.local/share/study/state.json` |
| 日志 | `~/.local/state/study/server.log` |

## 0. 自检（每次先做这三步）

1. `command -v study` —— 不存在 = 没装：向用户要来仓库位置，让**用户在自己的终端**运行其中的
   `install.sh`（幂等），再回到第 1 步。安装要写 `~/.local/…`、`~/.dsh/…`、`~/.config/…`，
   agent 的沙箱写不了；只有用户批准提权时才由你代跑。
2. `study status` —— `running: true` 就可以出题；`running: false` 先试 `study serve`（在你的终端里跑；沙箱会回收后台进程），不行就让用户在自己的终端跑一次。
3. 出题前确认 `round_id` 与上一轮不同。

## 1. 硬规则

1. **只写 round.json 并 inject。不得在对话里直接贴题目让用户作答。**
2. **不得主动轮询 `study read`。** 只有用户说「做完了 / 提交了 / 看结果」时才读。系统里没有「提交」事件，这是设计。
3. 注入下一轮之前，必须已经 `done` 了上一轮——`inject` 会清掉其它轮目录，
   未交付的作答会一起消失（输出里 `pruned` / stderr 警告会告诉你）。
4. 用户说做完后：**先 `study done <round_id>`**（一次拿到结果并回收该轮文件），再评产出题
   （sentence/essay）、归因错因（用 `your_answer` + `key`）、决定下一轮。
   `read` 只在需要重看时用；`done` 会把该轮从磁盘删掉，之后 `read` 就没有了。
5. 工具不可用（inject 非 0 退出）时，**降级为在对话里出题**，不许让流程卡死；降级时说一句「窗口没起来，先在这儿出题」。
6. 每轮**最多 13 题**（硬上限，超了 exit 3），建议 6–10 题；至少 1 题需要用户自己组织语言（sentence 或 essay）。
7. 命题只从**当前学习范围**里取，不超纲。

## 2. round.json

写在**当前工作区**即可（文件放哪都行，`inject` 只需要读它）：

```json
{
  "contract": 1,
  "round_id": "2026-12-01-r01",
  "title": "数据结构 · 第 1 轮 · 线性结构与树",
  "items": [
    { "id": "q1", "type": "choice", "prompt": "下列哪种结构遵循**后进先出**？",
      "options": ["栈", "队列", "哈希表"], "key": "栈" },
    { "id": "q2", "type": "fill", "prompt": "栈的插入和删除都发生在____（填一个词）。",
      "key": "栈顶", "accept": ["栈顶", "顶端"] },
    { "id": "q3", "type": "sentence", "prompt": "用**一句话**说明……", "target": "一句话" },
    { "id": "q4", "type": "essay", "prompt": "写一段 100–140 词的分析。", "min_words": 100 }
  ]
}
```

- `round_id`：`[a-z0-9-]+`，**每轮必须不同**；重复会覆盖旧轮。
- `choice.key` 必须是 `options` 里某一项原文，否则 inject 拒绝（exit 3）。
- `fill` 的题干里要留 `____`（两个以上下划线）：它会被渲染成题干中的横线，用户就地作答；答案长了自动折行。
- `prompt` 支持行内 Markdown：`**粗体**`、`*斜体*`、`` `代码` ``。
- 题型只有 `choice` / `fill` / `sentence` / `essay`。

## 3. 退出码

| 码 | 含义 | 你要做的 |
|---|---|---|
| 0 | 成功 | 告诉用户「题目已在窗口里，做完说一声」，然后**停下** |
| 1 | 文件不存在 / 该轮还没有作答数据 | 检查路径；read/done 时说明用户还没作答 |
| 2 | `contract` 版本过新 | 工具过旧，不要重试；告知用户 |
| 3 | round.json 校验失败 | 读 stderr 指出的 `items[i].字段`，**改完再 inject 一次** |
| 4 | 服务/窗口起不来 | 先 `$STUDY_BIN status`；服务没跑就让用户在自己的终端跑一次 `$STUDY_BIN serve`（或重启会话），然后降级到对话出题 |

## 4. 环境

- 本地服务通常常驻（登录自启）。`status` 返回 `running: true` 就说明可用。
- `inject` 把落盘交给服务，所以**即使当前会话写不了 study 目录也能用**（返回 `"written_by": "service"`）。
- 连续 inject 是允许的：旧窗口被关闭，新窗口打开，只保留当前一轮。
- `read` 返回**最后一次落盘快照**，不是完成态。用户关窗口不影响已落盘内容。

## 5. 收结果后怎么用

```bash
study done <round_id>      # 推荐：拿结果 + 回收
```

- 数据在 stdout（JSON），回收说明在 stderr。两者都要看。
- `done` 之后该轮目录被删；要看第二遍就再 `done` 会失败（exit 1），所以**第一次就拿全文**。
- 只想先看一眼、稍后再评：用 `read`（不删），最后再用 `done` 收尾。

- 客观题（`correct` 为 `true/false`）：每题都带 `your_answer` 与 `key`，**直接归因，不要反问用户答了什么**。
- 产出题（`correct` 为 `null`）：`your_answer` 是原文，自己评。
- `your_answer` 为空 = 没答。工具不提示、不阻断；是否追问由你决定。

## 6. 每轮结束必须输出

1. 本次评价（固定维度，逐条，一句话）
2. 具体错处：题号 + 用户的答案 + 正确答案 + 为什么错
3. 更新后的掌握度记录（由你维护，工具不存）
4. 下一轮训练点（1–3 条，可执行）

评价直言，不因「写了就夸」。

## 7. 出题原则

- 每轮覆盖 3–5 个知识点，不贪多。
- 客观题服务于**辨析**：容易混的东西，只能有一个对。
- 产出题服务于**使用**：指定结构造句，或一段有长度要求的成文。
- 出错的点，后续轮次必须复现。
- 保持学科无关：英语、数据结构、数学、编程都一样，只换题目内容，工具不动。
