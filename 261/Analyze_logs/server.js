'use strict';
require('dotenv').config();

const express = require('express');
const { Client } = require('ssh2');
const OpenAI = require('openai');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0';

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ─── Build NVIDIA API client from request-supplied token ──────────────────────
// Priority: request body token > .env NVIDIA_API_KEY
const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const NVIDIA_MODEL    = process.env.NVIDIA_MODEL || 'openai/gpt-oss-120b';

function makeClient(reqToken) {
  const token = (reqToken || '').trim();
  const apiKey = token || process.env.NVIDIA_API_KEY || '';
  if (!apiKey || apiKey === 'your_nvidia_api_key_here') {
    throw new Error('未提供 API Key。请在设置面板填入你的 NVIDIA API Key。');
  }
  return new OpenAI({ apiKey, baseURL: NVIDIA_BASE_URL });
}

// ─── Dangerous command blacklist ──────────────────────────────────────────────
const DANGEROUS_PATTERNS = [
  /\brm\s+-rf?\b/i, /\bmkfs\b/i, /\bdd\b.*\bof=/i,
  /\bshutdown\b/i, /\breboot\b/i, /\bhalt\b/i, /\bpoweroff\b/i,
  /\bformat\b/i, /\bfdisk\b/i, /\bparted\b/i,
  />\s*\/dev\/(s|h|v|xv)d/i, /\biptables\s+-F\b/i, /\bufw\s+disable\b/i,
  /\bsystemctl\s+(stop|disable|mask)\s+(ssh|sshd)\b/i,
  /\bpasswd\b/i, /\bcrontab\s+-r\b/i, /\bkill\s+-9\s+1\b/i,
];
function isDangerous(cmd) { return DANGEROUS_PATTERNS.some(re => re.test(cmd)); }

// ─── SSH helper ───────────────────────────────────────────────────────────────
const MAX_PER_CMD = 50 * 1024;
const MAX_TOTAL   = 200 * 1024;

function executeCommandsOverSSH(sshConfig, commands) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    const results = [];
    let totalSize = 0;

    const runNext = (index) => {
      if (index >= commands.length) { conn.end(); return resolve(results); }
      const command = commands[index];
      conn.exec(command, (err, stream) => {
        if (err) {
          results.push({ command, stdout: '', stderr: err.message, exitCode: -1 });
          return runNext(index + 1);
        }
        let stdout = '', stderr = '';
        stream.on('data', chunk => {
          const rem = MAX_PER_CMD - stdout.length;
          if (rem > 0) stdout += chunk.toString().slice(0, rem);
        });
        stream.stderr.on('data', chunk => { stderr += chunk.toString().slice(0, 2048); });
        stream.on('close', code => {
          totalSize += stdout.length + stderr.length;
          if (totalSize > MAX_TOTAL)
            stdout = stdout.slice(0, Math.max(0, MAX_PER_CMD - (totalSize - MAX_TOTAL)));
          results.push({ command, stdout, stderr, exitCode: code });
          runNext(index + 1);
        });
      });
    };

    conn.on('ready', () => runNext(0));
    conn.on('error', err => reject(err));
    const cfg = {
      host: sshConfig.host, port: parseInt(sshConfig.port, 10) || 22,
      username: sshConfig.username, readyTimeout: 30000,
    };
    if (sshConfig.authType === 'key') {
      cfg.privateKey = sshConfig.privateKey;
      if (sshConfig.passphrase) cfg.passphrase = sshConfig.passphrase;
    } else {
      cfg.password = sshConfig.password;
    }
    conn.connect(cfg);
  });
}

// ─── Stage 1: Generate diagnostic commands ────────────────────────────────────
async function generateDiagnosticCommands(client, symptom, appContext) {
  const appInfo = appContext ? `\nApplication context: ${appContext}` : '';
  const system = `You are a Linux server and application diagnostic expert.
Target server: RabbitMQ(5672/15672), MariaDB, Redis, Docker(icsServer container).${appInfo}

Generate up to 8 READ-ONLY diagnostic commands for the given symptom.
Rules:
1. Only read-only commands (journalctl, docker logs, tail, cat, df, free, ps, ss, netstat, systemctl status, grep, find)
2. NO modifying commands
3. Limit output: -n 100 --no-pager, --tail 100
4. For application/business issues, include grep commands on app logs
5. Return ONLY a valid JSON array: ["cmd1","cmd2",...] — no other text`;

  const resp = await client.chat.completions.create({
    model: NVIDIA_MODEL, max_tokens: 1024,
    messages: [{ role: 'system', content: system }, { role: 'user', content: `Symptom: ${symptom}` }],
    temperature: 0.6, top_p: 0.95,
  });
  const text = resp.choices[0].message.content.trim();
  const match = text.match(/\[[\s\S]*?\]/);
  if (!match) throw new Error(`AI 未返回有效命令列表。响应：${text.slice(0, 200)}`);
  return JSON.parse(match[0]);
}

// ─── Stage 2: Analyze logs ────────────────────────────────────────────────────
async function analyzeLogs(client, symptom, appContext, commandResults) {
  const appInfo = appContext ? `\nApplication context: ${appContext}` : '';
  const system = `You are a senior Linux/application diagnostic expert.${appInfo}

Analyze the command outputs and identify the root cause. Consider both infrastructure issues AND application-level issues.

Return ONLY valid JSON (no text outside):
{
  "root_cause": "根因说明（中文）",
  "confidence": "high|medium|low",
  "affected_components": ["组件1","组件2"],
  "solutions": [
    {
      "title": "方案标题（中文）",
      "description": "说明（中文）",
      "commands": ["cmd1","cmd2"],
      "risk_level": "safe|moderate|destructive",
      "estimated_downtime": "none|seconds|minutes"
    }
  ],
  "additional_info": "其他观察或建议（中文）"
}
Order solutions safest-first.`;

  const logsText = commandResults.map(r =>
    `$ ${r.command}\n[exit:${r.exitCode}]\n${r.stdout || '(no output)'}${r.stderr ? '\nSTDERR: ' + r.stderr : ''}`
  ).join('\n\n---\n\n');

  const resp = await client.chat.completions.create({
    model: NVIDIA_MODEL, max_tokens: 4096,
    messages: [{ role: 'system', content: system }, { role: 'user', content: `Symptom: ${symptom}\n\n${logsText}` }],
    temperature: 0.6, top_p: 0.95,
  });
  const text = resp.choices[0].message.content.trim();
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`AI 未返回有效 JSON。响应：${text.slice(0, 200)}`);
  return JSON.parse(match[0]);
}

// ─── Analyze pasted logs ──────────────────────────────────────────────────────
async function analyzePastedLogs(client, symptom, appContext, pastedLogs) {
  const appInfo = appContext ? `\nApplication context: ${appContext}` : '';
  const system = `You are a senior Linux/application diagnostic expert.${appInfo}
Analyze the pasted log content to find the root cause.
Return ONLY valid JSON:
{
  "root_cause":"（中文）","confidence":"high|medium|low",
  "affected_components":["..."],
  "solutions":[{"title":"（中文）","description":"（中文）","commands":["cmd"],"risk_level":"safe|moderate|destructive","estimated_downtime":"none|seconds|minutes"}],
  "additional_info":"（中文）"
}`;

  const resp = await client.chat.completions.create({
    model: NVIDIA_MODEL, max_tokens: 4096,
    messages: [{ role: 'system', content: system }, { role: 'user', content: `Symptom: ${symptom}\n\nLogs:\n${pastedLogs.slice(0, 80000)}` }],
    temperature: 0.6, top_p: 0.95,
  });
  const text = resp.choices[0].message.content.trim();
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`AI 未返回有效 JSON。响应：${text.slice(0, 200)}`);
  return JSON.parse(match[0]);
}

// ─── SSE helper ───────────────────────────────────────────────────────────────
function sendEvent(res, data) { res.write(`data: ${JSON.stringify(data)}\n\n`); }
function startSSE(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
}

// ─── POST /api/diagnose ───────────────────────────────────────────────────────
app.post('/api/diagnose', async (req, res) => {
  const { symptom, appContext, sshConfig, authToken } = req.body;
  if (!symptom || !sshConfig?.host)
    return res.status(400).json({ error: 'Missing symptom or sshConfig' });

  startSSE(res);
  let client;
  try { client = makeClient(authToken); }
  catch (e) { sendEvent(res, { type: 'error', message: e.message }); return res.end(); }

  try {
    sendEvent(res, { type: 'progress', step: 1, message: '正在连接服务器...' });
    await executeCommandsOverSSH(sshConfig, ['echo ok']);

    sendEvent(res, { type: 'progress', step: 2, message: '正在生成诊断命令...' });
    let commands;
    try { commands = await generateDiagnosticCommands(client, symptom, appContext); }
    catch (e) { sendEvent(res, { type: 'error', message: `命令生成失败: ${e.message}` }); return res.end(); }

    sendEvent(res, { type: 'commands_ready', commands });
    sendEvent(res, { type: 'progress', step: 3, message: `执行 ${commands.length} 条命令...` });

    let results;
    try { results = await executeCommandsOverSSH(sshConfig, commands); }
    catch (e) { sendEvent(res, { type: 'error', message: `SSH 执行失败: ${e.message}` }); return res.end(); }

    sendEvent(res, { type: 'logs_ready', results });
    sendEvent(res, { type: 'progress', step: 4, message: '正在分析，请稍候...' });

    let analysis;
    try { analysis = await analyzeLogs(client, symptom, appContext, results); }
    catch (e) { sendEvent(res, { type: 'error', message: `AI 分析失败: ${e.message}` }); return res.end(); }

    sendEvent(res, { type: 'complete', ...analysis });
  } catch (e) {
    sendEvent(res, { type: 'error', message: e.message });
  } finally { res.end(); }
});

// ─── POST /api/diagnose-paste ─────────────────────────────────────────────────
app.post('/api/diagnose-paste', async (req, res) => {
  const { symptom, appContext, pastedLogs, authToken } = req.body;
  if (!symptom || !pastedLogs)
    return res.status(400).json({ error: 'Missing symptom or pastedLogs' });

  startSSE(res);
  let client;
  try { client = makeClient(authToken); }
  catch (e) { sendEvent(res, { type: 'error', message: e.message }); return res.end(); }

  try {
    sendEvent(res, { type: 'progress', step: 1, message: '已接收日志...' });
    sendEvent(res, { type: 'logs_ready', results: [{ command: '(粘贴的日志)', stdout: pastedLogs, stderr: '', exitCode: 0 }] });
    sendEvent(res, { type: 'progress', step: 4, message: '正在分析，请稍候...' });

    let analysis;
    try { analysis = await analyzePastedLogs(client, symptom, appContext, pastedLogs); }
    catch (e) { sendEvent(res, { type: 'error', message: `AI 分析失败: ${e.message}` }); return res.end(); }

    sendEvent(res, { type: 'complete', ...analysis });
  } catch (e) {
    sendEvent(res, { type: 'error', message: e.message });
  } finally { res.end(); }
});

// ─── POST /api/test-connection ────────────────────────────────────────────────
app.post('/api/test-connection', async (req, res) => {
  const { sshConfig } = req.body;
  if (!sshConfig?.host) return res.status(400).json({ success: false, error: 'Missing sshConfig' });
  try {
    await executeCommandsOverSSH(sshConfig, ['echo ok']);
    res.json({ success: true, message: '连接成功' });
  } catch (e) { res.json({ success: false, error: e.message }); }
});

// ─── POST /api/execute-fix ────────────────────────────────────────────────────
app.post('/api/execute-fix', async (req, res) => {
  const { sshConfig, commands } = req.body;
  if (!sshConfig || !Array.isArray(commands))
    return res.status(400).json({ error: 'Missing sshConfig or commands' });
  const dangerous = commands.filter(isDangerous);
  if (dangerous.length)
    return res.status(400).json({ error: '包含危险命令，已拒绝', dangerous_commands: dangerous });
  try {
    const results = await executeCommandsOverSSH(sshConfig, commands);
    res.json({ success: true, results });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Agent loop (ReAct) ───────────────────────────────────────────────────────
async function runAgentLoop(client, symptom, appContext, sshConfig, res) {
  const appInfo = appContext ? `\nApplication context: ${appContext}` : '';
  const systemPrompt = `You are a Linux server diagnostic expert. Investigate the reported issue step by step.
Server: RabbitMQ(5672/15672), MariaDB, Redis, Docker(icsServer container).${appInfo}

Each turn respond with ONLY valid JSON in one of two formats:

To run a command:
{"action":"run","command":"exact command here","reason":"为什么要看这里（中文）"}

To give final conclusion:
{"action":"conclude","root_cause":"根因（中文）","confidence":"high|medium|low","affected_components":["组件"],"solutions":[{"title":"方案（中文）","description":"说明（中文）","commands":["cmd"],"risk_level":"safe|moderate|destructive","estimated_downtime":"none|seconds|minutes"}],"additional_info":"其他建议（中文）"}

Rules:
- Only READ-ONLY commands: journalctl, docker logs, tail, cat, df, free, ps, ss, netstat, systemctl status, grep, find
- Always add --no-pager and limit output: -n 100 or --tail 100
- Follow the evidence: if log A mentions component B, go check B next
- Conclude when root cause is clear, no need to exhaust all steps`;

  const messages = [
    { role: 'user', content: `Symptom: ${symptom}\n\nBegin investigation.` }
  ];

  const MAX_STEPS = 12;
  for (let step = 1; step <= MAX_STEPS; step++) {
    sendEvent(res, { type: 'step_thinking', stepNum: step });

    let aiText;
    try {
      const resp = await client.chat.completions.create({
        model: NVIDIA_MODEL, max_tokens: 1024,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature: 0.4, top_p: 0.9,
      });
      aiText = resp.choices[0].message.content.trim();
    } catch (e) {
      sendEvent(res, { type: 'error', message: `AI 响应失败: ${e.message}` }); return;
    }

    let decision;
    try {
      const m = aiText.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('no JSON');
      decision = JSON.parse(m[0]);
    } catch {
      sendEvent(res, { type: 'error', message: `AI 返回格式错误：${aiText.slice(0, 200)}` }); return;
    }

    messages.push({ role: 'assistant', content: aiText });

    if (decision.action === 'conclude') {
      sendEvent(res, { type: 'complete', ...decision }); return;
    }

    if (decision.action === 'run') {
      const cmd = decision.command || '';
      if (isDangerous(cmd)) {
        messages.push({ role: 'user', content: `Command rejected as dangerous: ${cmd}. Choose a read-only command.` });
        continue;
      }
      sendEvent(res, { type: 'step_command', stepNum: step, command: cmd, reason: decision.reason || '' });
      let result;
      try {
        const results = await executeCommandsOverSSH(sshConfig, [cmd]);
        result = results[0];
      } catch (e) {
        sendEvent(res, { type: 'error', message: `SSH 执行失败: ${e.message}` }); return;
      }
      sendEvent(res, { type: 'step_result', stepNum: step, command: cmd,
        stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode });
      const output = `$ ${cmd}\n[exit:${result.exitCode}]\n${result.stdout || '(no output)'}${result.stderr ? '\nSTDERR: ' + result.stderr : ''}`;
      messages.push({ role: 'user', content: output });
    } else {
      messages.push({ role: 'user', content: 'Please provide your final conclusion now.' });
    }
  }

  // Force conclusion after max steps
  sendEvent(res, { type: 'step_thinking', stepNum: MAX_STEPS + 1 });
  try {
    messages.push({ role: 'user', content: 'Maximum steps reached. Provide your final conclude JSON now.' });
    const resp = await client.chat.completions.create({
      model: NVIDIA_MODEL, max_tokens: 2048,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      temperature: 0.4, top_p: 0.9,
    });
    const text = resp.choices[0].message.content.trim();
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('no JSON');
    sendEvent(res, { type: 'complete', ...JSON.parse(m[0]) });
  } catch (e) {
    sendEvent(res, { type: 'error', message: `最终汇总失败: ${e.message}` });
  }
}

// ─── POST /api/diagnose-agent ─────────────────────────────────────────────────
app.post('/api/diagnose-agent', async (req, res) => {
  const { symptom, appContext, sshConfig, authToken } = req.body;
  if (!symptom || !sshConfig?.host)
    return res.status(400).json({ error: 'Missing symptom or sshConfig' });

  startSSE(res);
  let client;
  try { client = makeClient(authToken); }
  catch (e) { sendEvent(res, { type: 'error', message: e.message }); return res.end(); }

  try {
    sendEvent(res, { type: 'agent_start', message: '正在连接服务器...' });
    await executeCommandsOverSSH(sshConfig, ['echo ok']);
    sendEvent(res, { type: 'agent_start', message: '连接成功，开始深度追踪...' });
    await runAgentLoop(client, symptom, appContext, sshConfig, res);
  } catch (e) {
    sendEvent(res, { type: 'error', message: e.message });
  } finally { res.end(); }
});

// ─── Operation trace agent ────────────────────────────────────────────────────
async function runOperationTrace(client, operation, appContext, sshConfig, res) {
  const appInfo = appContext ? `\nPlatform context: ${appContext}` : '';
  const systemPrompt = `You are a log analyst for an education terminal management platform.
Product logs: /var/log/ics/ — ALWAYS start here first.
Server: RabbitMQ(5672/15672), MariaDB, Redis, Docker(icsServer container).${appInfo}

The user performed an operation. Trace the logs to find out if it succeeded or failed.

Investigation steps:
1. First run: ls -lht /var/log/ics/ to see available log files and recent ones
2. Search those logs for keywords related to the operation (device/VM name, operation type, recent time)
3. If product logs point to system errors, check relevant system/docker logs too
4. Conclude once you have a clear result

Read-only commands only. Use --no-pager, limit lines (-n 200 or --tail 200), grep with context (-A 3 -B 2).

Respond ONLY with valid JSON, one of two formats:

To run a command:
{"action":"run","command":"the command","reason":"为什么查这里（中文）"}

To give conclusion:
{
  "action": "conclude",
  "status": "success|failed|partial|unknown",
  "summary": "一句话结论（中文）",
  "details": "详细说明：时间、涉及设备、操作链路（中文）",
  "timeline": [{"time":"HH:MM:SS","event":"事件（中文）"}],
  "key_logs": ["原始关键日志行1","原始关键日志行2"],
  "suggestions": "若失败或异常，给出处理建议（中文）；成功则留空"
}`;

  const messages = [
    { role: 'user', content: `Operation: ${operation}\n\nTrace the logs to determine the result.` }
  ];

  const MAX_STEPS = 14;
  for (let step = 1; step <= MAX_STEPS; step++) {
    sendEvent(res, { type: 'step_thinking', stepNum: step });

    let aiText;
    try {
      const resp = await client.chat.completions.create({
        model: NVIDIA_MODEL, max_tokens: 1536,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature: 0.3, top_p: 0.9,
      });
      aiText = resp.choices[0].message.content.trim();
    } catch (e) {
      sendEvent(res, { type: 'error', message: `AI 响应失败: ${e.message}` }); return;
    }

    let decision;
    try {
      const m = aiText.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('no JSON');
      decision = JSON.parse(m[0]);
    } catch {
      sendEvent(res, { type: 'error', message: `AI 格式错误：${aiText.slice(0, 200)}` }); return;
    }

    messages.push({ role: 'assistant', content: aiText });

    if (decision.action === 'conclude') {
      sendEvent(res, { type: 'trace_complete', ...decision }); return;
    }

    if (decision.action === 'run') {
      const cmd = decision.command || '';
      if (isDangerous(cmd)) {
        messages.push({ role: 'user', content: `Rejected (dangerous): ${cmd}. Use read-only command.` });
        continue;
      }
      sendEvent(res, { type: 'step_command', stepNum: step, command: cmd, reason: decision.reason || '' });
      let result;
      try {
        const results = await executeCommandsOverSSH(sshConfig, [cmd]);
        result = results[0];
      } catch (e) {
        sendEvent(res, { type: 'error', message: `SSH 执行失败: ${e.message}` }); return;
      }
      sendEvent(res, { type: 'step_result', stepNum: step, command: cmd,
        stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode });
      const output = `$ ${cmd}\n[exit:${result.exitCode}]\n${result.stdout || '(no output)'}${result.stderr ? '\nSTDERR: ' + result.stderr : ''}`;
      messages.push({ role: 'user', content: output });
    } else {
      messages.push({ role: 'user', content: 'Please provide your conclusion now.' });
    }
  }

  // Force conclusion
  messages.push({ role: 'user', content: 'Maximum steps reached. Provide conclude JSON now.' });
  try {
    const resp = await client.chat.completions.create({
      model: NVIDIA_MODEL, max_tokens: 2048,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      temperature: 0.3, top_p: 0.9,
    });
    const text = resp.choices[0].message.content.trim();
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('no JSON');
    sendEvent(res, { type: 'trace_complete', ...JSON.parse(m[0]) });
  } catch (e) {
    sendEvent(res, { type: 'error', message: `汇总失败: ${e.message}` });
  }
}

// ─── POST /api/trace-operation ────────────────────────────────────────────────
app.post('/api/trace-operation', async (req, res) => {
  const { operation, appContext, sshConfig, authToken } = req.body;
  if (!operation || !sshConfig?.host)
    return res.status(400).json({ error: 'Missing operation or sshConfig' });

  startSSE(res);
  let client;
  try { client = makeClient(authToken); }
  catch (e) { sendEvent(res, { type: 'error', message: e.message }); return res.end(); }

  try {
    sendEvent(res, { type: 'agent_start', message: '正在连接服务器...' });
    await executeCommandsOverSSH(sshConfig, ['echo ok']);
    sendEvent(res, { type: 'agent_start', message: '已连接，开始追溯日志...' });
    await runOperationTrace(client, operation, appContext, sshConfig, res);
  } catch (e) {
    sendEvent(res, { type: 'error', message: e.message });
  } finally { res.end(); }
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, HOST, () => {
  console.log(`\n  Linux Log Analyzer  →  http://127.0.0.1:${PORT}\n`);
});
