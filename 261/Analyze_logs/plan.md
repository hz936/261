 Linux 服务器问题日志诊断工具                                                                                                                                                                         
                                                                                                                                                                                                      
 Context

 用户需要一个独立的 Web 工具，用于：描述问题现象 → SSH 查询 Linux 服务器日志 → Claude AI 分析根因 → 给出解决方案建议（不自动执行修复）。

 目标服务器环境：192.168.3.x，运行 RabbitMQ、MariaDB、Redis、Docker（icsServer 容器）。

 项目位置

 F:\261\Analyze_logs\（新建独立目录）

 目录结构

 Analyze_logs/
 ├── package.json
 ├── .env.example
 ├── .env              (gitignored，存放 API Key)
 ├── .gitignore
 ├── server.js         # Express 后端（约 350 行）
 └── public/
     └── index.html    # 单页前端（约 600 行）

 技术栈

 - 后端: Node.js + Express
 - SSH: ssh2 包
 - AI: @anthropic-ai/sdk（Claude claude-sonnet-4-6）
 - 前端: 纯 HTML/CSS/JS（无框架）

 两阶段 AI 工作流

 Stage 1 — 命令生成

 Claude 根据症状描述，生成最多 8 条只读诊断命令（如 journalctl、docker logs、tail、df -h、free -h 等）。

 System Prompt 要点：
 - 仅生成只读命令，禁止修改性命令
 - 限制输出量（-n 100、--no-pager 等）
 - 返回纯 JSON 数组 ["cmd1", "cmd2", ...]
 - 了解目标服务器：RabbitMQ(5672/8679)、MariaDB、Redis、Docker icsServer

 Stage 2 — 日志分析

 将命令输出喂给 Claude，返回结构化 JSON：
 {
   "root_cause": "根因说明",
   "confidence": "high|medium|low",
   "affected_components": ["..."],
   "solutions": [
     {
       "title": "方案标题",
       "description": "说明",
       "commands": ["fix cmd1"],
       "risk_level": "safe|moderate|destructive",
       "estimated_downtime": "none|seconds|minutes"
     }
   ],
   "additional_info": "其他观察"
 }

 后端 API 设计（server.js）

 POST /api/diagnose — SSE 流式响应

 用 Server-Sent Events 实时推送进度（因诊断需 20-60 秒）：
 { type: "progress",       step, message }
 { type: "commands_ready", commands }
 { type: "logs_ready",     results }
 { type: "complete",       root_cause, solutions, ... }
 { type: "error",          message }

 POST /api/execute-fix — 修复执行（用户主动触发）

 - 包含危险命令黑名单校验（rm -rf、mkfs、shutdown 等）
 - 用户在前端确认弹窗后才执行

 SSH 辅助函数 executeCommandsOverSSH(config, commands)

 - 支持密码和私钥两种认证
 - 每条命令输出限制 50KB，总量 200KB
 - 30 秒连接超时
 - 返回 [{ command, stdout, stderr, exitCode }]

 前端设计（public/index.html）

 UI 布局（深色终端风格）

 1. 服务器配置面板：Host、Port、Username、密码/私钥切换
   - 配置自动保存到 localStorage（不保存密码）
 2. 症状输入区：大文本框 + 常见问题快捷标签（RabbitMQ异常、磁盘满、内存高等）
 3. 进度时间线：实时显示 4 个步骤状态（连接中/命令生成/执行命令/分析中）
 4. 结果面板：
   - 执行的命令列表（可折叠）
   - 日志摘录（超长可展开）
   - 根因分析（高亮卡片）
   - 解决方案列表（带"应用此方案"按钮）

 SSE 读取（fetch + ReadableStream）

 因 EventSource 不支持 POST，使用 fetch + response.body.getReader() 读取流。

 修复执行流程

 1. 点击"应用此方案" → 弹出确认框（列出将执行的命令）
 2. 用户确认 → POST /api/execute-fix
 3. 结果内联显示在方案卡片中

 安全考虑

 - 密码/私钥仅在请求中传输，不持久化
 - ssh2 的 conn.exec() 不通过 shell，防止注入
 - 危险命令黑名单过滤 Claude 生成的修复命令
 - 建议工具仅监听 localhost

 启动方式

 cd F:\261\Analyze_logs
 npm install
 cp .env.example .env  # 填入 ANTHROPIC_API_KEY
 node server.js
 # 访问 http://localhost:3001

 验证方式

 1. 访问 http://localhost:3001 确认页面加载正常
 2. 点击"Test Connection"测试 SSH 连通性
 3. 输入症状（如"RabbitMQ无法接收消息"）点击诊断
 4. 验证进度时间线实时更新
 5. 验证结果面板显示根因和方案列表
 6. 点击"应用此方案"确认弹窗出现

 关键实现文件

 - Analyze_logs/server.js — SSH 执行、两阶段 Claude 调用、SSE 路由、修复安全校验
 - Analyze_logs/public/index.html — 完整前端 UI
 - Analyze_logs/package.json — 依赖声明
 - Analyze_logs/.env.example — 配置模板


所有项目文件都已经在 Analyze_logs/ 目录下了：                                                                                                                                                 
                                                                                                                                                                                                      
  F:\261\Analyze_logs\                                                                                                                                                                                  ├── package.json                                                                                                                                                                                    
  ├── .env.example                                                                                                                                                                                      ├── .gitignore                                                                                                                                                                                    
  ├── server.js                                                                                                                                                                                         ├── plan.md                                                                                                                                                                                           ├── node_modules/                                                                                                                                                                                     └── public/
      └── index.html                                                                                                                                                                                  

  唯一在外部的是 Claude 的记忆文件（存在 C:\Users\Administrator\.claude\...），那是 Claude Code 的内部系统目录，不是项目文件，不影响项目本身。

  ---
  启动方式：

  cd F:\261\Analyze_logs
  cp .env.example .env
  # 编辑 .env，填入 ANTHROPIC_API_KEY
  node server.js

  访问 http://localhost:3001

  功能说明：
  - 左侧配置 SSH 连接（支持密码/私钥），点"测试连接"验证
  - 输入症状描述或点快捷标签，点"开始诊断"
  - 右侧实时显示 4 步进度：连接→生成命令→执行→AI分析
  - 结果包含根因分析（置信度标签）+ 解决方案列表
  - 点"应用此方案"弹出确认框，确认后执行修复命令

✻ Churned for 6m 55s              
                                                                                          
● Background command "Install npm dependencies" completed (exit code 0)
                                                                                                                                                                                                      
● npm install 已成功完成（exit code 0），依赖都已安装好了。


关于业务分析的问题：现在工具已经支持了。有两种方式用于业务问题（如创建桌面失败、还原异常）：

  1. SSH 采集模式：填写"应用上下文"描述你的业务系统 → AI 会生成针对业务日志的查询命令（如 grep "创建桌面" /var/log/icsServer.log），再分析结果
  2. 粘贴日志模式（新增）：直接把错误日志粘贴进去 → AI 直接分析，不需要 SSH。适合你已经拿到日志的情况

  应用上下文示例填写：
  教育终端管理平台，icsServer 容器负责处理终端指令（创建桌面、还原磁盘、任务推送）。
  日志位于 docker 容器内 /app/logs/，RabbitMQ 是消息队列入口。



执行：node server.js


