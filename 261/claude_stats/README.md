# Claude Token 消耗统计工具

## 快速使用

```bat
# 全部统计（默认）
token

# 最近7天
token --days 7

# 最近30天
token --days 30

# 指定日期范围
token --start 2026-03-01 --end 2026-03-31

# 只看某个项目
token --project F--261

# 只看按天明细
token --by day

# 只看按模型分类
token --by model

# 只看按项目分类
token --by project

# 组合使用
token --days 14 --by day
```

## 统计字段说明

| 字段 | 含义 |
|------|------|
| 输入 | 直接输入到模型的 token |
| 输出 | 模型生成的 token |
| 缓存写 | 写入 prompt cache 的 token（cache_creation） |
| 缓存读 | 从 prompt cache 读取的 token（便宜很多）|
| 费用 | 按 Anthropic API 官方定价估算（USD） |

## 定价参考（$/1M tokens）

| 模型 | 输入 | 输出 | 缓存写 | 缓存读 |
|------|------|------|--------|--------|
| claude-opus-4-6 | $15 | $75 | $18.75 | $1.50 |
| claude-sonnet-4-6 | $3 | $15 | $3.75 | $0.30 |
| claude-haiku-4-5 | $0.80 | $4 | $1.00 | $0.08 |

## 数据来源

读取 `~/.claude/projects/*/**.jsonl` 中每条 assistant 消息的 `usage` 字段。