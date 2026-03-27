# Claude Code Skills（技能）完整指南

## 一、什么是 Skill（技能）？

Skill 是 Claude Code 的**可复用命令模块**，本质上是一个 Markdown 文件，里面写着"当用户执行这个命令时，Claude 该怎么做"。

你可以把它理解为：
- **快捷指令**：用 `/技能名` 触发一套复杂操作
- **工作流模板**：把重复性任务封装成一个命令
- **专业助手**：针对特定领域（如代码审查、安全检测）预设行为规范

---

## 二、如何调用 Skill？

使用**斜杠命令**调用：

```
/技能名称
/技能名称 [参数]
```

示例：
```
/simplify          → 审查代码质量并优化
/loop 5m /simplify → 每5分钟执行一次 simplify
/update-config     → 配置 settings.json
```

---

## 三、Skill 文件存放在哪里？

| 位置 | 作用范围 |
|------|---------|
| `~/.claude/skills/` | **全局**，所有项目都可用 |
| `项目目录/.claude/skills/` | **项目级**，仅当前项目可用 |

---

## 四、如何创建自定义 Skill？

### 4.1 文件格式

Skill 是一个 `.md` 文件，包含两部分：**YAML 前置信息** + **Markdown 正文**。

```markdown
---
name: 技能名称（对应斜杠命令，如 my-skill → /my-skill）
description: 一句话描述这个技能做什么
---

# 技能标题

这里写给 Claude 的详细指令——告诉它执行这个技能时该做什么、怎么做。

## 使用方式

描述用户如何使用这个技能。

## 行为说明

具体的执行逻辑、步骤、注意事项等。
```

### 4.2 前置信息字段说明

| 字段 | 是否必填 | 说明 |
|------|---------|------|
| `name` | 必填 | 技能标识符，决定斜杠命令名称 |
| `description` | 必填 | 简短描述，显示在技能列表中 |

### 4.3 文件命名规则

- 文件名建议与 `name` 字段保持一致
- 使用小写字母和连字符（kebab-case）
- 例：`name: code-review` → 文件名 `code-review.md` → 调用 `/code-review`

---

## 五、系统内置 Skill 列表

以下是 Claude Code 自带的技能：

| 斜杠命令 | 功能描述 |
|---------|---------|
| `/update-config` | 配置 settings.json，添加权限、环境变量、Hooks |
| `/keybindings-help` | 自定义键盘快捷键 |
| `/simplify` | 审查已修改代码的质量和效率 |
| `/loop` | 按时间间隔重复执行命令（如 `/loop 5m /foo`） |
| `/claude-api` | 使用 Claude API / Anthropic SDK 构建应用 |

---

## 六、完整示例

### 示例1：代码提交前检查

```markdown
---
name: pre-commit-check
description: 提交前自动检查代码质量、格式和安全问题
---

# 提交前检查

当用户执行此技能时，依次完成以下操作：

1. 运行 `git diff --staged` 查看暂存的变更
2. 检查是否有 console.log / debugger 等调试代码遗留
3. 检查是否有硬编码的密钥、密码、Token
4. 检查代码风格是否符合项目规范
5. 输出检查报告，列出发现的问题

如果发现严重问题，提醒用户修复后再提交。
```

调用方式：`/pre-commit-check`

---

### 示例2：项目日报生成

```markdown
---
name: daily-report
description: 根据今日 git 提交记录生成工作日报
---

# 工作日报生成器

执行步骤：
1. 运行 `git log --since="today" --oneline` 获取今日提交
2. 分析每条提交的改动内容
3. 按功能模块分类整理
4. 用简洁的中文生成日报，格式如下：

**今日工作内容：**
- [模块名] 完成了...
- [模块名] 修复了...

**明日计划：**
（根据未完成的 TODO 推断）
```

调用方式：`/daily-report`

---

## 七、Skill vs Memory vs Hook 的区别

| 机制 | 用途 | 触发方式 |
|------|------|---------|
| **Skill** | 封装一套操作流程 | 手动用 `/命令` 调用 |
| **Memory** | 跨对话记住用户偏好 | 自动加载到上下文 |
| **Hook** | 在特定事件自动执行 | 由系统事件触发（如文件保存、工具调用） |

> 如果你想"每次提交前自动检查"，需要配置 **Hook**，而不是 Skill。
> Skill 是手动触发的，Hook 是自动触发的。

---

## 八、本项目的 skill 文件夹

本文件夹（`F:\261\skill\`）用于存放本项目的**自定义技能文件**。

你可以在这里创建 `.md` 文件来定义项目专属的斜杠命令。

> 注意：要让 Claude Code 识别此目录中的技能，需要确认项目配置中包含此路径，
> 或将技能文件放到 `.claude/skills/` 目录下。

---

## 九、快速上手步骤

1. 在 `.claude/skills/` 目录下新建 `my-skill.md`
2. 按上面的格式填写前置信息和执行指令
3. 在 Claude Code 对话中输入 `/my-skill` 即可调用
4. 使用 Skill 工具（系统内部）来执行技能

---

*更多帮助请访问：https://github.com/anthropics/claude-code/issues*