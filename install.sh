#!/usr/bin/env bash
# study 安装脚本 —— 人可以跑，AI 也可以跑（幂等）。
#
# 落点（XDG）：
#   程序      ~/.local/lib/study/{bin,app}
#   命令入口  ~/.local/bin/study -> 程序目录
#   答案数据  ${XDG_DATA_HOME:-~/.local/share}/study/rounds
#   运行状态  ${XDG_DATA_HOME:-~/.local/share}/study/state.json
#   日志      ${XDG_STATE_HOME:-~/.local/state}/study/server.log
#   浏览器缓存 ${XDG_CACHE_HOME:-~/.cache}/study/chrome-profile
#   skill     ~/.dsh/skills/study-rounds/SKILL.md
#   登录自启  ~/.config/autostart/study-service.desktop
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB="${STUDY_LIB:-$HOME/.local/lib/study}"
BIN_DIR="$HOME/.local/bin"
DATA_ROOT="${STUDY_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/study}"
STATE_ROOT="${XDG_STATE_HOME:-$HOME/.local/state}/study"
CACHE_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}/study"
SKILL_DIR="$HOME/.dsh/skills/study-rounds"
AUTOSTART="$HOME/.config/autostart/study-service.desktop"
DESKTOP="$SRC/deploy/study-service.desktop"

say()  { printf '%s\n' "$*"; }
step() { printf '\n== %s\n' "$*"; }

stop_service() {
  if [ -x "$LIB/bin/study" ]; then
    "$LIB/bin/study" stop >/dev/null 2>&1 || true
  fi
  pkill -f "bin/study serve" >/dev/null 2>&1 || true
  sleep 0.3
}

do_install() {
  step "检查依赖"
  command -v python3 >/dev/null || { say "缺少 python3，无法安装"; exit 1; }
  say "python3: $(command -v python3)"
  if command -v google-chrome >/dev/null; then
    say "chrome:   $(command -v google-chrome)"
  else
    say "chrome:   未找到（窗口将无法打开，可用 firefox --kiosk 兜底）"
  fi

  step "停止旧实例"
  stop_service
  say "已停（若原本没在跑则忽略）"

  step "安装程序到 $LIB"
  mkdir -p "$LIB" "$BIN_DIR"
  rm -rf "$LIB/bin" "$LIB/app"
  cp -r "$SRC/bin" "$SRC/app" "$LIB/"
  chmod +x "$LIB/bin/study"
  ln -sfn "$LIB/bin/study" "$BIN_DIR/study"
  say "bin/study + app/  已就位"
  say "$BIN_DIR/study -> $LIB/bin/study"

  step "准备数据目录"
  mkdir -p "$DATA_ROOT/rounds" "$STATE_ROOT" "$CACHE_ROOT"
  # 老布局（数据在仓库目录里）迁移过来，不覆盖已有数据
  if [ -d "$SRC/rounds" ]; then
    for d in "$SRC"/rounds/*/; do
      [ -d "$d" ] || continue
      name="$(basename "$d")"
      if [ ! -d "$DATA_ROOT/rounds/$name" ]; then
        mv "$d" "$DATA_ROOT/rounds/$name"
        say "迁移旧轮次: $name"
      fi
    done
    rmdir "$SRC/rounds" 2>/dev/null || true
  fi
  [ -f "$SRC/state.json" ] && rm -f "$SRC/state.json"
  [ -f "$SRC/.server.log" ] && rm -f "$SRC/.server.log"
  [ -d "$SRC/.chrome-profile" ] && rm -rf "$SRC/.chrome-profile"
  say "数据: $DATA_ROOT"
  say "缓存: $CACHE_ROOT"

  step "安装 skill"
  mkdir -p "$SKILL_DIR"
  install -m 644 "$SRC/skill/SKILL.md" "$SKILL_DIR/SKILL.md"
  say "$SKILL_DIR/SKILL.md"

  step "安装登录自启"
  mkdir -p "$(dirname "$AUTOSTART")"
  sed "s#^Exec=.*#Exec=$LIB/bin/study serve#" "$DESKTOP" > "$AUTOSTART"
  chmod 644 "$AUTOSTART"
  say "$AUTOSTART"

  step "启动服务"
  setsid "$LIB/bin/study" serve >>"$STATE_ROOT/install.log" 2>&1 &
  sleep 1.2
  if "$LIB/bin/study" status 2>/dev/null | grep -q '"running": true'; then
    say "服务已在运行：$("$LIB/bin/study" status | tr -d '\n ' | sed 's/.*"port":\([0-9]*\).*/127.0.0.1:\1/')"
  else
    say "服务没起来（若你在 AI 的沙箱里跑，后台进程会随命令结束被回收）。"
    say "请在自己的终端里执行一次："
    say "    $LIB/bin/study serve"
    say "或重新登录，让自启生效。"
  fi

  step "完成"
  say "命令：   study inject <round.json> | read <id> | close <id> | status | stop"
  say "skill：  任意会话说「给我出几道题」即可"
}

do_uninstall() {
  purge=0
  for a in "$@"; do [ "$a" = "--purge" ] && purge=1; done
  step "停止服务"
  stop_service
  step "删除程序与入口"
  rm -rf "$LIB"
  rm -f "$BIN_DIR/study"
  step "删除 skill 与自启"
  rm -rf "$SKILL_DIR"
  rm -f "$AUTOSTART"
  if [ "$purge" = 1 ]; then
    step "删除数据与缓存"
    rm -rf "$DATA_ROOT" "$STATE_ROOT" "$CACHE_ROOT"
  else
    say "保留数据: $DATA_ROOT（要一起删加 --purge）"
    say "保留缓存: $CACHE_ROOT"
  fi
  say "卸载完成"
}

case "${1:-}" in
  --uninstall) shift; do_uninstall "$@" ;;
  ""|--install|--force) do_install ;;
  -h|--help)
    say "用法: $0 [--install | --uninstall [--purge]]"
    ;;
  *) say "未知参数: $1"; exit 2 ;;
esac
