# answer-paper · 通用答题系统（第一版）

把成批题目渲染成一张可作答的纸，把作答原样交回。与学科无关，与对话系统解耦。

> 仓库名 `answer-paper` 指用户面前那张纸；命令行仍叫 `study`。

- 开发依据：`study-system-design.md`（契约、边界、验收标准）
- 交付物 1：`bin/study`（Python 3 单文件，无第三方依赖）+ `app/`（手写 HTML/CSS/JS，无构建）
- 交付物 2：`skill/SKILL.md`（对话侧使用协议）

## 安装 / 卸载

```bash
./install.sh                 # 装：程序 + 命令入口 + skill + 登录自启 + 起服务（幂等）
./install.sh --uninstall     # 卸：程序、入口、skill、自启；保留答案数据
./install.sh --uninstall --purge   # 连数据、缓存一起删
```

安装要写工作区之外的路径，**用户在自己的终端跑，或经批准提权跑**。
装完 `study`（`~/.local/bin/study`）在任何目录、任何会话都能用。

### 落点（XDG，程序 / 数据 / 缓存分离）

| 内容 | 路径 |
|---|---|
| 程序 `bin/study` + `app/` | `~/.local/lib/study/` |
| 命令入口 | `~/.local/bin/study` → 程序目录（已在 PATH） |
| 答案 `rounds/<id>/{round.json,result.json}` | `${XDG_DATA_HOME:-~/.local/share}/study/` |
| 运行状态 `state.json` | 同上 |
| 日志 `server.log`、`install.log` | `${XDG_STATE_HOME:-~/.local/state}/study/` |
| Chrome profile（可删，自动重建） | `${XDG_CACHE_HOME:-~/.cache}/study/chrome-profile/` |
| skill | `~/.dsh/skills/study-rounds/SKILL.md` |
| 登录自启 | `~/.config/autostart/study-service.desktop` |

升级 = 重跑 `install.sh`：只替换 `~/.local/lib/study`，答案不受影响。
数据目录可用 `STUDY_HOME` 覆盖。

### 生命周期：交付即回收

- `study read <id>`：只读，可反复读。
- `study done <id>`：**读回 → 关窗 → 删 `rounds/<id>/`**，一次完成；结果是 stdout 的 JSON。
  删除永远发生在结果已经交出去之后，不存在「还没读就没了」。
- `study inject` 新轮时清掉其它轮目录（不做多轮并存），响应里带 `pruned`。
- 磁盘上理论上永远只有「当前这一轮」；答完就干净了。

## 快速开始

```bash
study serve                          # 常驻服务（登录自启会做；幂等）
study inject examples/round-r01.json # 注入一轮
study read   2026-12-01-r01          # 只读回看
study done   2026-12-01-r01          # 读回 + 关窗 + 删除该轮（交付即回收）
study status                         # 服务端口 / 当前轮 / 窗口
study stop                           # 停服务（会关窗口）
```

## 已知坑：Chrome 会记住窗口尺寸

Chrome 把每个 app URL 的窗口矩形写在 `.chrome-profile/Default/Preferences` 的
`browser.app_window_placement` 里。同一个 `round_id` 再次 inject 时，它会**恢复旧矩形**，
`--window-size` 静默失效（第一版就踩了：改了几次尺寸，实际一直是首次的 900×1000）。

现在每次拉窗口前都会删掉这个键（`reset_window_placement()`），并实测确认：

```bash
# 开调试端口量真实窗口，而不是看截图猜
STUDY_DEBUG_PORT=9229 ./bin/study serve
./bin/study inject examples/round-r01.json
# CDP Runtime.evaluate: window.outerWidth / outerHeight
```

实测：普通启动（无调试端口）关窗后 profile 记录的矩形为 `left 10 / right 917 / top 10 / bottom 714`
= **907×704**，与 `--window-size` 一致。

## 居中：必须走 XWayland

Wayland 下客户端无权摆放自己的窗口，`--window-position` 被合成器直接忽略（实测位置固定 0,0）。
所以窗口改为 `--ozone-platform=x11` 启动，再由 `xrandr --current` 读屏幕尺寸算出居中坐标。

实测（普通启动，关窗后读 profile 记录的真实矩形）：

```
left 506 / top 188 / right 1413 / bottom 892   → 907×704，在 1920×1080 上正中
```

读不到屏幕尺寸时自动退回默认摆法（不传位置，用合成器默认）。

## 视觉（按你的要求，已覆盖文档 §7.2 的「纯白 + 无衬线」）

- 纸面底色 `#faf4e6`（柔和米黄），正文 `#2f2b24`，分隔线 `#ded3bd`
- 题面与选项：衬线体（`Noto Serif CJK SC` / `Songti SC` / `Noto Serif` / Georgia）
- 用户作答（fill / sentence / essay 里的人话）：宋体（`SimSun` / `Songti SC` / `Times New Roman`）
- 题量上限 13，窗口初始 907×704
- 填空（`fill`）：题干里的 `____` 就地变成可编辑区（`contenteditable="plaintext-only"` 的 span），
  答案长了**自动换行、整段可见**，不会像单行输入框那样横向滚动藏掉开头；回车不换行；
  题干里没有横线时才退回独立作答行
- 空横线的宽度用**真实文本节点**（两个 nbsp）撑开，不用 `::before` 伪元素：
  浏览器不在伪元素内容里画光标，点上去会「聚焦了但看不见光标」
- **聚焦时不动选区**：让浏览器按点击位置落下折叠光标（细、会闪）。
  全选占位符会变成一块选中高亮，看起来像「又粗又不闪的光标」——别再这么干
- 失焦时清掉占位空格，横线宽度只跟答案本身走

## 与设计文档的差异（需你确认）

1. **目录布局**：文档 §6.3 把 `rounds/` / `state.json` 放在项目目录内（当时沙箱写不出去）。
   现在服务跑在沙箱外，改为 XDG 分离布局，程序可整体替换而不动答案。
2. **新增 `study serve` / `study stop`**：常驻服务入口与停止入口。
3. **`inject` 改由服务落盘**：agent 沙箱对数据目录只读，`round.json` 由服务写（返回 `written_by: service`）。
4. **判分地点**：文档 §7.5 写「前端算，键在本地」；本版把判分放在服务端
   （`build_result`）。前端只送原始答案。理由：键和判分逻辑只有一份，页面坏掉也不会
   产出不一致的 `result.json`；`read` 的语义与 §5.2 完全一致。
2. **新增 `study serve`**：文档只有 inject 自启服务。第一版实测到
   「agent 沙箱会连服务一起回收」，需要一个前台常驻入口，于是加了这一条（只加不改）。
3. **`state.json` 里没有 pid 存活判断**：容器/PID 命名空间里 pid 会串味，
   改为以 HTTP `/api/state` 健康检查为准。

## 沙箱限制（实测，必须知道）

本机 agent 的 bash 沙箱是 `bwrap --unshare-pid --die-with-parent`。
在沙箱内 `inject` 自启的服务会随该次工具调用结束被整体回收，窗口一闪而过。
`inject` 检测到该环境会在 stderr 明确提示。

可靠做法二选一：

- 用户在自己的终端跑一次 `./bin/study serve`（常驻），之后 agent 的 `inject` 直接生效；
- 用户自己在终端跑 `./bin/study inject`。

实测：沙箱外（`danger-full-access` 或用户终端）启动的服务可跨调用存活，窗口稳定存在。

## 已验证（本机实测记录）

| 项 | 结果 |
|---|---|
| 四题型渲染 + 白纸版式 | 截图核对，题目与作答共处一列 |
| 刷新/重载不丢（§11 P2） | 129 词作文 POST 后重载，内容与字数回显正常 |
| 客观题判分 | `do`→false/`make`、`Used to.`→true、`make`→false/`do`，`key` 均随错题回传 |
| 校验退出码 | 未知题型 3、contract 2 → 2、key 不在 options 3、round_id 非法 3、缺 contract 3、缺文件 1 |
| 窗口替换（§7.4） | 第二轮 inject 后旧窗口关闭，`windows` 只剩新轮 |
| 原子写（§11 E4） | 4 线程并发读 27677 次，0 次半截 JSON |
| 自启服务 + 沙箱提示 | inject 自启成功并给出回收警告；沙箱外服务跨调用存活 |

未验证：真实用户在 app 窗口里打字的手感、Wayland 下 `--window-size` 与焦点（§11 E1/E3）、
`window.close()` 能否被页面自己调用（本版不用它，关窗口靠服务端进程控制）。
