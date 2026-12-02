# answer-paper

把 AI / 老师出的题渲染成一张可作答的纸，作答自动落盘，出题方拿回结构化结果。

- 与学科无关：英语、数据结构、数学、任何能写成题的内容。
- 与对话系统解耦：题目是一个 JSON 文件，结果也是一个 JSON 文件。
- 只在本机跑：无账号、无云端、无网络请求（除 `127.0.0.1`）。

> 仓库叫 answer-paper，命令行叫 `study`。

## 它解决什么问题

直接在聊天窗口里答题，会有几个绕不过去的麻烦：

1. **作文没地方写。** 100 词以上的答案塞进输入框，写两行就开始滚动，看不到开头；一误触发送就断在半截。
2. **答案会丢。** 刷新页面、切换会话、网络抖动，刚写的几段就没了。
3. **题目和答案混在消息流里。** 十几道题翻上翻下，回头找第 3 题要滚半天。
4. **出题方拿不到干净的作答。** 它只能让你把答案再贴一遍，或者从聊天记录里猜哪段是答案、哪段是吐槽。

answer-paper 把这些拆开：题目只负责渲染成纸，纸只负责收答案，答案落成文件再由出题方读走。整个过程是一个独立窗口，不占聊天输入框，也不依赖会话是否还活着。

## 工作方式

```
出题方（agent / 你）
   │  写 round.json
   ▼
study inject ──► 本地服务 ──► Chrome app 窗口（一张纸）
                                   │ 边写边自动保存
                                   ▼
                             result.json（含判分）
                                   ▲
用户说「做完了」──► study done ─────┘   读回 + 关窗 + 删除该轮
```

服务只监听 `127.0.0.1` 的随机端口，窗口用独立的 Chrome profile，不碰你日常浏览器的数据。

> 如果你是 AI agent：完整协议在 [`skill/SKILL.md`](skill/SKILL.md)，先读它；人类文档可以只看「AI agent 接入」一节。

## 环境要求

| 依赖 | 说明 |
|---|---|
| Linux 桌面 | X11 或 Wayland 均可 |
| Python 3.8+ | 只用标准库，无需 pip 安装 |
| Chrome / Chromium / Edge | 用于 `--app` 无边框窗口。没有也能用任意浏览器打开页面，只是不居中、不带窗口管理 |
| `xrandr`（可选） | 用于把窗口摆到屏幕正中；读不到就退回系统默认位置 |

## 安装

```bash
git clone https://github.com/desert98/answer-paper.git
cd answer-paper
./install.sh
```

安装脚本是幂等的，会做五件事：

1. 把 `bin/study` 和 `app/` 拷到 `~/.local/lib/study/`；
2. 建命令入口 `~/.local/bin/study`；
3. 装对话侧 skill 到 `~/.dsh/skills/study-rounds/`（让 DSH agent 知道怎么出题、怎么收答案）；
4. 装登录自启 `~/.config/autostart/study-service.desktop`；
5. 立刻启动一次服务。

检查装好了：

```bash
study status
```

`running` 为 `true` 即可用。如果提示 `study: command not found`，把 `~/.local/bin` 加进 `PATH` 后重开终端：

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
```

> 安装会写 `~/.local`、`~/.dsh`、`~/.config`。如果你是在 AI 的沙箱里跑，后台服务会在命令结束时被回收——**在自己的终端里跑安装**，或装完后手动跑一次 `study serve`。

## 怎么用

### 有 AI agent 时（推荐）

装好 skill 后，直接说：

> 给我出 8 道数据结构题，包含一道需要展开写的。

agent 会写 `round.json`、调 `study inject`，窗口自己弹出来。你在纸上作答，写一句「做完了」，agent 用 `study done` 取回结果并逐题评价。你不需要碰命令行。

### 手动用

```bash
study inject examples/round-r01.json   # 注入一轮，弹出窗口
study read   2026-12-01-r01            # 只读查看当前作答（可反复看）
study done   2026-12-01-r01            # 读回结果 + 关窗 + 删除该轮
```

`inject` 成功会打印一个 `url`；窗口没起来时，用浏览器打开它也能作答。

## AI agent 接入

这个仓库同时是一个 skill 项目：`skill/SKILL.md` 是对话侧 agent 的完整协议，`install.sh` 会把它装到
`~/.dsh/skills/study-rounds/SKILL.md`。agent 不需要读本 README 的实现细节，按下面的顺序做即可：

| 步骤 | 动作 | 判断 |
|---|---|---|
| 1. 发现工具 | `command -v study` | 不存在 → 请用户在自己的终端跑本仓库的 `./install.sh`，不要代跑 |
| 2. 检查服务 | `study status` | `running: false` → 让用户在自己的终端跑 `study serve` |
| 3. 出题 | 写 `round.json` → `study inject <file>` | 退出码 0 → 告诉用户「题目在窗口里，做完说一声」，然后停下 |
| 4. 收答案 | 用户说完成后 `study done <round_id>` | stdout 是结果 JSON，stderr 是回收说明，两者都要看 |

**硬约束**（违反会丢数据或破坏体验）：

- 不要在对话里直接贴题让用户作答——这是本项目的存在理由。
- 用户没说完之前不要轮询 `read` / `done`。系统里没有「提交」事件，这是设计。
- 注入新轮前先 `done` 上一轮，否则 `inject` 的 `pruned` 会把未交付的作答删掉。
- 一轮最多 13 题，至少 1 题需要用户自己组织语言；题量建议 6–10。
- `inject` 非 0 退出时降级为对话出题，不要把流程卡死；降级时说明窗口没起来。
- 如果服务跑在 agent 沙箱里会随调用被回收，窗口一闪而过属预期，见「常见问题」。

**给 agent 的提示词片段**（接入其它框架时可整段放进 system prompt）：

```text
你有本地答题工具 study（外部 CLI，不在本对话内）。
先读 ~/.dsh/skills/study-rounds/SKILL.md 并遵守；先跑 `study status`。
出题：按契约写 round.json，`study inject` 拉起白纸窗口后停下，不要直接把题贴在对话里。
收答案：用户说「做完了」再 `study done <round_id>`，stdout 是 JSON，用 your_answer + key 逐题归因。
```

**为机器解析设计的地方**：`study status`、`study inject` 的 stdout 都是稳定字段的 JSON
（`running` / `port` / `current_round` / `windows`，`round_id` / `url` / `pruned`）；错误只走 stderr 和退出码，
不会混进结果。`study read` / `study done` 的 stdout 就是完整的 `result.json`，可以直接 `json.loads`。

**复盘输出也有固定形状**：`skill/SKILL.md` 要求每轮结束先给结论，再按「变化 → 错处（最多 5 条）→
当前状态 → 下一轮练什么 → 最后一个动作」输出，并限制客套、旁支和长篇列表。这样用户不必从一大段
分析里自己找重点，也符合短时工作记忆和「先做起来」的学习节奏。

接入不带 skill 机制的 agent 时，把 `skill/SKILL.md` 作为工具说明或 system prompt 喂进去即可，工具本身不依赖 DSH。

## round.json

出题方唯一要产出的文件。最小示例：

```json
{
  "contract": 1,
  "round_id": "2026-12-01-r01",
  "title": "第 1 轮 · do/make 与 used to",
  "items": [
    {
      "id": "q1",
      "type": "choice",
      "prompt": "We need to ___ a decision about the budget by Friday.",
      "options": ["make", "do", "give"],
      "key": "make"
    },
    {
      "id": "q2",
      "type": "fill",
      "prompt": "I ___ live in Osaka, but I moved back last year.",
      "key": "used to",
      "accept": ["Used to"]
    },
    {
      "id": "q3",
      "type": "sentence",
      "prompt": "用 **make a decision** 加 **because** 写一句你的真实经历。",
      "target": "make a decision + because"
    },
    {
      "id": "q4",
      "type": "essay",
      "prompt": "写一次你不得不改变计划的事，100–140 词。",
      "min_words": 100
    }
  ]
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `contract` | 是 | 契约版本，当前为 `1`。比工具新时拒绝渲染（exit 2） |
| `round_id` | 是 | `[a-z0-9-]+`，每轮不同；重复 id 会覆盖旧轮 |
| `title` | 否 | 显示在纸面上方 |
| `items` | 是 | 题目数组，一轮最多 **13** 题 |
| `items[].id` | 是 | 轮内唯一 |
| `items[].type` | 是 | `choice` / `fill` / `sentence` / `essay` |
| `items[].prompt` | 是 | 题干，支持行内 Markdown：`**粗体**`、`*斜体*`、`` `代码` `` |
| `items[].options` | choice | 非空字符串数组 |
| `items[].key` | choice / fill | 标准答案；choice 的 key 必须是 options 里的一项 |
| `items[].accept` | 否 | fill 的其它可接受写法 |
| `items[].target` | 否 | sentence 的要求提示 |
| `items[].min_words` | 否 | essay 的下限提示，只计数、不阻断 |

两个和渲染有关的细节：

- `fill` 的题干里写 `____`（两个以上下划线），它会在原位变成可编辑横线；答案长了自动换行，不会横向滚走。
- `min_words` 只显示词数，不做校验，也不会因为你没写够就不让交。

写坏了不要紧，`inject` 会拒绝并指出具体位置：

```
study: round.json: items[2].key: 'making' 不在 options ['make', 'do'] 中
```

退出码：`0` 成功，`1` 文件/作答不存在，`2` 契约版本过新，`3` 校验失败，`4` 服务或窗口起不来。

## result.json

`study done` 输出到 stdout（回收说明在 stderr）：

```json
{
  "contract": 1,
  "round_id": "2026-12-01-r01",
  "updated_at": "2026-12-01T06:10:40-08:00",
  "items": [
    {
      "id": "q1",
      "type": "choice",
      "your_answer": "make",
      "correct": true,
      "key": "make"
    },
    {
      "id": "q4",
      "type": "essay",
      "your_answer": "…",
      "correct": null
    }
  ]
}
```

- `choice`：与 `key` 完全一致才算对（不做大小写/空格归一化）。
- `fill`：忽略首尾与连续空白、大小写、弯引号、句末 `. ! ?` 后，与 `key` 或 `accept` 中任一项比较。
- `sentence` / `essay`：`correct` 恒为 `null`，只回原文，由出题方自己评。
- `your_answer` 为空字符串表示没答。工具不提示、不拦截；要不要追问由出题方决定。

## 命令

| 命令 | 作用 |
|---|---|
| `study inject <round.json>` | 校验 → 落盘 → 确保服务在跑 → 拉起窗口 |
| `study read <round_id>` | 打印当前 `result.json`，只读，可反复读 |
| `study done <round_id>` | 打印结果 + 关窗 + 删除该轮目录 |
| `study close <round_id>` | 只关窗，不删数据 |
| `study status` | 服务端口、当前轮次、窗口状态 |
| `study serve` | 前台常驻服务（登录自启用的就是它） |
| `study stop` | 停服务（会关窗口） |

`done` 是推荐收尾方式：一次拿到全文并清掉文件。只想先看一眼、稍后再评，用 `read`，最后再用 `done` 收尾。

## 数据在哪，什么时候删

按 XDG 规范程序、数据、缓存分开存放，升级只替换程序，答案不受影响：

| 内容 | 默认路径 |
|---|---|
| 程序 | `~/.local/lib/study/` |
| 答案 `rounds/<id>/{round.json,result.json}` | `~/.local/share/study/` |
| 运行状态 `state.json` | `~/.local/share/study/` |
| 日志 `server.log`、`install.log` | `~/.local/state/study/` |
| Chrome profile | `~/.cache/study/chrome-profile/` |

生命周期是「交付即回收」：

- `done`：先交出结果，再删目录——不存在「还没读就没了」。
- `inject` 新轮：清掉其它轮目录（不并存多轮），输出里的 `pruned` 会列出删了哪些。**上一轮如果还没 `done`，作答会一起没**。
- 答完就删，磁盘上通常只留当前这一轮。
- 数据目录可用 `STUDY_HOME` 覆盖。

## 隐私与安全

- **不出本机。** 服务只绑 `127.0.0.1` 的随机端口，没有遥测、没有外部请求、没有账号。
- **答案明文存在本地**，`done` 后删除。删除前，系统的备份/同步工具（TimeShift、Syncthing、云盘同步）仍可能抓到副本。
- **独立浏览器 profile。** 窗口用 `~/.cache/study/chrome-profile`，不读取也不写入你日常 Chrome 的 Cookie、历史、密码。
- **本机其它进程可以访问接口。** 服务没有鉴权，端口写在 `state.json` 里；同机上的程序能读题目、写答案。单人桌面没问题，多用户共享机器请勿把 `~/.local/share/study` 设为全局可读。
- 页面不加载任何外部资源，没有 CDN、字体、统计脚本。

## 常见问题

**窗口一闪而过。**
后台服务被当前 shell 回收了（常见于 AI 沙箱、`bwrap --die-with-parent`）。在你自己的终端里跑一次 `study serve`，再 `inject`。

**提示找不到 Chrome。**
装 `google-chrome` / `chromium` / `microsoft-edge` 任一即可。临时办法：`inject` 返回的 `url` 直接用 Firefox 打开（`firefox --kiosk <url>`）。

**窗口不在屏幕中间。**
Wayland 下客户端无权摆窗，程序改走 XWayland（`--ozone-platform=x11`）并用 `xrandr` 算坐标。读不到屏幕尺寸时退回系统默认摆放，属预期行为。

**窗口尺寸改了没生效。**
Chrome 会把窗口矩形记在 profile 里，第二次启动悄悄覆盖 `--window-size`。程序每次开窗前都会清掉这个记录，正常情况下不会遇到。

**页面提示「这一轮题目不存在」。**
服务重启过，或注入的新轮把旧轮清掉了。重新 `inject` 一次。

**`study` 找不到。**
`~/.local/bin` 不在 `PATH`。见「安装」末尾。

## 升级与卸载

```bash
./install.sh                        # 升级：只替换程序，答案保留
./install.sh --uninstall            # 卸载程序、入口、skill、自启；保留答案
./install.sh --uninstall --purge    # 连答案、状态、缓存一起删
```

## 目录结构

```
answer-paper/
├── bin/study                  # 单文件 Python：CLI + 本地 HTTP 服务
├── app/                       # 手写 HTML/CSS/JS，无构建
├── examples/                  # 可直接 inject 的示例题目
├── skill/SKILL.md             # 对话侧协议（agent 怎么出题、怎么收答案）
├── deploy/                    # 登录自启模板
├── install.sh
└── DEVELOPMENT.md             # 设计取舍、已知坑、实测记录
```

## 开发

测试与踩坑记录见 [DEVELOPMENT.md](DEVELOPMENT.md)。改完代码先跑一遍隔离环境的端到端自测，不要用真实答案目录做实验：

```bash
STUDY_HOME=/tmp/study-test ./bin/study serve
STUDY_HOME=/tmp/study-test ./bin/study inject examples/round-r01.json
```

## License

MIT
