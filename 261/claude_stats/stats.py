#!/usr/bin/env python3
"""
Claude Token 消耗统计工具
用法：
  python stats.py                    # 全部统计
  python stats.py --days 7           # 最近7天
  python stats.py --start 2026-03-01 --end 2026-03-31  # 指定日期范围
  python stats.py --project F--261   # 指定项目
  python stats.py --by day           # 按天明细
  python stats.py --by model         # 按模型分类
  python stats.py --by project       # 按项目分类
"""

import json
import glob
import os
import sys
import argparse
from datetime import datetime, timedelta, timezone
from collections import defaultdict

# Windows 终端 UTF-8 输出
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

# ── 定价（$/1M tokens，Claude API 2026年参考价）──────────────────────────────
PRICING = {
    "claude-opus-4-6":            {"input": 15.0,  "output": 75.0,  "cache_write": 18.75, "cache_read": 1.50},
    "claude-opus-4-5":            {"input": 15.0,  "output": 75.0,  "cache_write": 18.75, "cache_read": 1.50},
    "claude-sonnet-4-6":          {"input": 3.0,   "output": 15.0,  "cache_write": 3.75,  "cache_read": 0.30},
    "claude-sonnet-4-5-20250929": {"input": 3.0,   "output": 15.0,  "cache_write": 3.75,  "cache_read": 0.30},
    "claude-haiku-4-5-20251001":  {"input": 0.80,  "output": 4.0,   "cache_write": 1.0,   "cache_read": 0.08},
}
DEFAULT_PRICE = {"input": 3.0, "output": 15.0, "cache_write": 3.75, "cache_read": 0.30}

def get_price(model):
    for k, v in PRICING.items():
        if k in model:
            return v
    return DEFAULT_PRICE

def calc_cost(usage, model):
    p = get_price(model)
    M = 1_000_000
    return (
        usage["input"]        * p["input"]       / M +
        usage["output"]       * p["output"]       / M +
        usage["cache_write"]  * p["cache_write"]  / M +
        usage["cache_read"]   * p["cache_read"]   / M
    )

# ── 项目名映射 ────────────────────────────────────────────────────────────────
PROJECT_MAP = {
    "C--Users-Administrator": "C:/Users/Administrator",
    "F--261":                 "F:/261",
    "F--261-Analyze-logs":    "F:/261/Analyze_logs",
    "F--isingle":             "F:/isingle",
    "f--claudeCode":          "f:/claudeCode",
    "f--httprunner-framer-apifox": "f:/httprunner-framer-apifox",
}

def project_display(name):
    return PROJECT_MAP.get(name, name)

# ── 解析单条 usage ─────────────────────────────────────────────────────────────
def parse_usage(msg_usage):
    return {
        "input":       msg_usage.get("input_tokens", 0),
        "output":      msg_usage.get("output_tokens", 0),
        "cache_write": msg_usage.get("cache_creation_input_tokens", 0),
        "cache_read":  msg_usage.get("cache_read_input_tokens", 0),
    }

def total_tokens(u):
    return u["input"] + u["output"] + u["cache_write"] + u["cache_read"]

# ── 扫描所有项目 ──────────────────────────────────────────────────────────────
def scan_all(start_dt=None, end_dt=None, project_filter=None):
    home = os.path.expanduser("~")
    projects_dir = os.path.join(home, ".claude", "projects")

    records = []  # list of dicts

    for proj_name in os.listdir(projects_dir):
        if project_filter and project_filter.lower() not in proj_name.lower():
            continue
        proj_path = os.path.join(projects_dir, proj_name)
        if not os.path.isdir(proj_path):
            continue

        jsonl_files = glob.glob(os.path.join(proj_path, "*.jsonl"))
        for fpath in jsonl_files:
            session_id = os.path.splitext(os.path.basename(fpath))[0]
            try:
                with open(fpath, encoding="utf-8", errors="ignore") as f:
                    for line in f:
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            d = json.loads(line)
                        except json.JSONDecodeError:
                            continue

                        if d.get("type") != "assistant":
                            continue
                        msg = d.get("message", {})
                        raw_usage = msg.get("usage", {})
                        output_tok = raw_usage.get("output_tokens", 0)
                        input_tok  = raw_usage.get("input_tokens", 0)
                        if output_tok == 0 and input_tok == 0:
                            continue

                        ts_str = d.get("timestamp") or msg.get("created_at")
                        if not ts_str:
                            continue
                        try:
                            ts = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                        except ValueError:
                            continue

                        if start_dt and ts < start_dt:
                            continue
                        if end_dt and ts > end_dt:
                            continue

                        model = msg.get("model", "unknown")
                        usage = parse_usage(raw_usage)
                        cost  = calc_cost(usage, model)

                        records.append({
                            "ts":         ts,
                            "date":       ts.date().isoformat(),
                            "project":    proj_name,
                            "session":    session_id,
                            "model":      model,
                            "usage":      usage,
                            "cost":       cost,
                        })
            except Exception:
                continue

    return records

# ── 聚合工具 ──────────────────────────────────────────────────────────────────
def empty_agg():
    return {"input": 0, "output": 0, "cache_write": 0, "cache_read": 0, "cost": 0.0, "turns": 0}

def add_agg(agg, rec):
    for k in ("input", "output", "cache_write", "cache_read"):
        agg[k] += rec["usage"][k]
    agg["cost"]  += rec["cost"]
    agg["turns"] += 1

def aggregate_by(records, key_fn):
    agg = defaultdict(empty_agg)
    for r in records:
        k = key_fn(r)
        add_agg(agg[k], r)
    return dict(sorted(agg.items()))

# ── 格式化工具 ────────────────────────────────────────────────────────────────
def fmt_num(n):
    if n >= 1_000_000:
        return f"{n/1_000_000:.2f}M"
    if n >= 1_000:
        return f"{n/1_000:.1f}K"
    return str(n)

def fmt_cost(c):
    return f"${c:.4f}"

SEP  = "─" * 90
SEP2 = "═" * 90

def print_header(title):
    print(f"\n{SEP2}")
    print(f"  {title}")
    print(SEP2)

def print_table(rows, headers, col_widths):
    fmt = "  ".join(f"{{:<{w}}}" for w in col_widths)
    header_line = fmt.format(*headers)
    print(f"  {header_line}")
    print(f"  {'-' * (sum(col_widths) + 2*(len(col_widths)-1))}")
    for row in rows:
        print(f"  {fmt.format(*row)}")

# ── 主汇总 ────────────────────────────────────────────────────────────────────
def print_summary(records):
    if not records:
        print("  (无数据)")
        return

    total = empty_agg()
    for r in records:
        add_agg(total, r)

    sessions = len(set(r["session"] for r in records))
    projects = len(set(r["project"] for r in records))
    dates    = sorted(set(r["date"] for r in records))

    print_header("📊 总体汇总")
    print(f"  时间范围  : {dates[0]} ~ {dates[-1]}  ({len(dates)} 天活跃)")
    print(f"  项目数    : {projects}")
    print(f"  会话数    : {sessions}")
    print(f"  API调用数 : {total['turns']}")
    print(f"  ───────────────────────────────")
    print(f"  输入Token         : {fmt_num(total['input']):>10}")
    print(f"  输出Token         : {fmt_num(total['output']):>10}")
    print(f"  缓存写入Token     : {fmt_num(total['cache_write']):>10}")
    print(f"  缓存读取Token     : {fmt_num(total['cache_read']):>10}")
    print(f"  Token总计         : {fmt_num(total['input']+total['output']+total['cache_write']+total['cache_read']):>10}")
    print(f"  ───────────────────────────────")
    print(f"  估算费用          : {fmt_cost(total['cost']):>10}  (参考API官方定价)")

# ── 按模型统计 ─────────────────────────────────────────────────────────────────
def print_by_model(records):
    print_header("🤖 按模型分类")
    agg = aggregate_by(records, lambda r: r["model"])
    rows = []
    for model, a in sorted(agg.items(), key=lambda x: -x[1]["cost"]):
        rows.append([
            model[:35],
            fmt_num(a["input"]),
            fmt_num(a["output"]),
            fmt_num(a["cache_write"]),
            fmt_num(a["cache_read"]),
            fmt_cost(a["cost"]),
            str(a["turns"]),
        ])
    print_table(rows,
        ["模型", "输入", "输出", "缓存写", "缓存读", "费用", "调用"],
        [35, 10, 10, 10, 10, 12, 6])

# ── 按项目统计 ─────────────────────────────────────────────────────────────────
def print_by_project(records):
    print_header("📁 按项目分类")
    agg = aggregate_by(records, lambda r: r["project"])
    rows = []
    for proj, a in sorted(agg.items(), key=lambda x: -x[1]["cost"]):
        rows.append([
            project_display(proj)[:35],
            fmt_num(a["input"]),
            fmt_num(a["output"]),
            fmt_num(a["cache_write"]),
            fmt_num(a["cache_read"]),
            fmt_cost(a["cost"]),
            str(a["turns"]),
        ])
    print_table(rows,
        ["项目", "输入", "输出", "缓存写", "缓存读", "费用", "调用"],
        [35, 10, 10, 10, 10, 12, 6])

# ── 按天统计 ──────────────────────────────────────────────────────────────────
def print_by_day(records):
    print_header("📅 按日期明细")
    agg = aggregate_by(records, lambda r: r["date"])
    rows = []
    for date, a in agg.items():
        rows.append([
            date,
            fmt_num(a["input"]),
            fmt_num(a["output"]),
            fmt_num(a["cache_write"]),
            fmt_num(a["cache_read"]),
            fmt_cost(a["cost"]),
            str(a["turns"]),
        ])
    print_table(rows,
        ["日期", "输入", "输出", "缓存写", "缓存读", "费用", "调用"],
        [12, 10, 10, 10, 10, 12, 6])

# ── 按周统计 ──────────────────────────────────────────────────────────────────
def print_by_week(records):
    print_header("📆 按周汇总")
    def week_key(r):
        d = datetime.fromisoformat(r["date"])
        # ISO week: YYYY-WXX
        return d.strftime("%Y-W%V")
    agg = aggregate_by(records, week_key)
    rows = []
    for week, a in agg.items():
        rows.append([
            week,
            fmt_num(a["input"]),
            fmt_num(a["output"]),
            fmt_num(a["cache_write"]),
            fmt_num(a["cache_read"]),
            fmt_cost(a["cost"]),
            str(a["turns"]),
        ])
    print_table(rows,
        ["周", "输入", "输出", "缓存写", "缓存读", "费用", "调用"],
        [10, 10, 10, 10, 10, 12, 6])

# ── 每日趋势迷你图 ────────────────────────────────────────────────────────────
def print_sparkline(records, days=30):
    print_header(f"📈 最近{days}天每日Token趋势")
    end   = datetime.now(timezone.utc).date()
    start = end - timedelta(days=days - 1)
    daily = defaultdict(int)
    for r in records:
        d = datetime.fromisoformat(r["date"]).date()
        if start <= d <= end:
            daily[d] += total_tokens(r["usage"])

    values = [daily.get(start + timedelta(i), 0) for i in range(days)]
    max_v  = max(values) if any(values) else 1
    bars   = " ▁▂▃▄▅▆▇█"

    line = ""
    for v in values:
        idx  = int(v / max_v * 8) if max_v else 0
        line += bars[idx]

    print(f"  {start} {'─'*2}> {end}")
    print(f"  [{line}]")
    print(f"  峰值: {fmt_num(max_v)} tokens/day")

# ── CLI 入口 ──────────────────────────────────────────────────────────────────
def main():
    parser = argparse.ArgumentParser(description="Claude Token 消耗统计")
    parser.add_argument("--days",    type=int,   help="最近N天（默认全部）")
    parser.add_argument("--start",   type=str,   help="开始日期 YYYY-MM-DD")
    parser.add_argument("--end",     type=str,   help="结束日期 YYYY-MM-DD")
    parser.add_argument("--project", type=str,   help="项目名称过滤（模糊匹配）")
    parser.add_argument("--by",      type=str,   choices=["day", "week", "model", "project", "all"],
                        default="all", help="分组维度（默认all）")
    args = parser.parse_args()

    # 时间范围
    start_dt = end_dt = None
    tz = timezone.utc

    if args.days:
        end_dt   = datetime.now(tz)
        start_dt = end_dt - timedelta(days=args.days)
    if args.start:
        start_dt = datetime.fromisoformat(args.start).replace(tzinfo=tz)
    if args.end:
        end_dt   = datetime.fromisoformat(args.end + "T23:59:59").replace(tzinfo=tz)

    print(f"\n{'='*90}")
    print(f"  Claude Token 消耗统计  (生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')})")
    if start_dt or end_dt:
        s = start_dt.date().isoformat() if start_dt else "最早"
        e = end_dt.date().isoformat()   if end_dt   else "最新"
        print(f"  筛选范围: {s} ~ {e}")
    if args.project:
        print(f"  项目过滤: {args.project}")
    print(f"{'='*90}")

    print("\n  扫描会话文件中...", end="", flush=True)
    records = scan_all(start_dt, end_dt, args.project)
    print(f" 找到 {len(records)} 条API调用记录")

    if not records:
        print("\n  没有找到匹配的数据。")
        return

    # 输出
    print_summary(records)
    print_sparkline(records, days=args.days or 30)

    by = args.by
    if by in ("model", "all"):
        print_by_model(records)
    if by in ("project", "all"):
        print_by_project(records)
    if by in ("week", "all"):
        print_by_week(records)
    if by in ("day", "all"):
        print_by_day(records)

    print(f"\n{SEP}\n")

if __name__ == "__main__":
    main()