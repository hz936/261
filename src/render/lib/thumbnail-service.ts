"use client";

import type { ThumbnailReport } from "./types";

// 模拟不同的屏幕内容场景
const screenScenarios = [
  { name: "desktop", colors: ["#1e3a5f", "#2d4a6f", "#1a2f4f"] },
  { name: "browser", colors: ["#ffffff", "#f5f5f5", "#e0e0e0"] },
  { name: "document", colors: ["#f8f9fa", "#ffffff", "#e9ecef"] },
  { name: "code", colors: ["#1e1e1e", "#252526", "#2d2d30"] },
  { name: "video", colors: ["#000000", "#1a1a1a", "#0d0d0d"] },
];

// 生成模拟的屏幕缩略图（Canvas绘制）
export function generateMockThumbnail(terminalId: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  
  if (!ctx) return "";

  // 根据终端ID选择场景，保持一定的一致性
  const scenarioIndex = Math.abs(hashCode(terminalId)) % screenScenarios.length;
  const scenario = screenScenarios[scenarioIndex];
  
  // 绘制背景
  ctx.fillStyle = scenario.colors[0];
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 根据场景绘制不同的模拟界面
  switch (scenario.name) {
    case "desktop":
      drawDesktopScene(ctx, canvas.width, canvas.height);
      break;
    case "browser":
      drawBrowserScene(ctx, canvas.width, canvas.height);
      break;
    case "document":
      drawDocumentScene(ctx, canvas.width, canvas.height);
      break;
    case "code":
      drawCodeScene(ctx, canvas.width, canvas.height);
      break;
    case "video":
      drawVideoScene(ctx, canvas.width, canvas.height);
      break;
  }

  // 添加时间戳水印
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = "10px monospace";
  const time = new Date().toLocaleTimeString("zh-CN");
  ctx.fillText(time, canvas.width - 60, canvas.height - 8);

  return canvas.toDataURL("image/jpeg", 0.7);
}

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return hash;
}

function drawDesktopScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // 任务栏
  ctx.fillStyle = "#0d1b2a";
  ctx.fillRect(0, h - 20, w, 20);
  
  // 桌面图标
  const iconPositions = [
    { x: 20, y: 20 },
    { x: 20, y: 60 },
    { x: 20, y: 100 },
    { x: 70, y: 20 },
  ];
  
  iconPositions.forEach(pos => {
    ctx.fillStyle = "#3a6ea5";
    ctx.fillRect(pos.x, pos.y, 30, 30);
    ctx.fillStyle = "#5a8ec5";
    ctx.fillRect(pos.x + 5, pos.y + 5, 20, 15);
  });
  
  // 开始按钮
  ctx.fillStyle = "#4a90d9";
  ctx.fillRect(5, h - 18, 40, 16);
}

function drawBrowserScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // 浏览器背景
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  
  // 标题栏
  ctx.fillStyle = "#f0f0f0";
  ctx.fillRect(0, 0, w, 25);
  
  // 标签页
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(5, 5, 80, 18);
  ctx.fillStyle = "#e0e0e0";
  ctx.fillRect(90, 5, 60, 18);
  
  // 地址栏
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(10, 28, w - 20, 18);
  ctx.strokeStyle = "#ddd";
  ctx.strokeRect(10, 28, w - 20, 18);
  
  // 内容区域
  ctx.fillStyle = "#333";
  ctx.fillRect(20, 60, w - 40, 12);
  ctx.fillStyle = "#666";
  ctx.fillRect(20, 80, w - 60, 8);
  ctx.fillRect(20, 95, w - 80, 8);
  ctx.fillRect(20, 110, w - 50, 8);
  
  // 图片占位
  ctx.fillStyle = "#e0e0e0";
  ctx.fillRect(20, 130, 100, 40);
}

function drawDocumentScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // 文档背景
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(30, 10, w - 60, h - 20);
  ctx.strokeStyle = "#ddd";
  ctx.strokeRect(30, 10, w - 60, h - 20);
  
  // 工具栏
  ctx.fillStyle = "#f5f5f5";
  ctx.fillRect(30, 10, w - 60, 20);
  
  // 文字行
  const lineY = [40, 55, 70, 85, 100, 115, 130, 145];
  lineY.forEach((y, i) => {
    const lineWidth = w - 80 - (Math.random() * 40);
    ctx.fillStyle = i === 0 ? "#333" : "#666";
    ctx.fillRect(40, y, lineWidth, i === 0 ? 10 : 6);
  });
}

function drawCodeScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // 侧边栏
  ctx.fillStyle = "#252526";
  ctx.fillRect(0, 0, 40, h);
  
  // 文件树
  ctx.fillStyle = "#333";
  ctx.fillRect(40, 0, 60, h);
  
  // 代码区域
  const codeColors = ["#569cd6", "#4ec9b0", "#ce9178", "#dcdcaa", "#9cdcfe"];
  for (let i = 0; i < 12; i++) {
    const indent = (Math.random() * 3) | 0;
    ctx.fillStyle = codeColors[i % codeColors.length];
    ctx.fillRect(110 + indent * 15, 15 + i * 12, 50 + Math.random() * 100, 8);
  }
  
  // 行号
  ctx.fillStyle = "#858585";
  for (let i = 0; i < 12; i++) {
    ctx.fillRect(105, 15 + i * 12, 3, 8);
  }
}

function drawVideoScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // 视频背景
  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#1a1a2e");
  gradient.addColorStop(1, "#16213e");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  
  // 播放按钮
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath();
  ctx.moveTo(w/2 - 15, h/2 - 20);
  ctx.lineTo(w/2 + 20, h/2);
  ctx.lineTo(w/2 - 15, h/2 + 20);
  ctx.closePath();
  ctx.fill();
  
  // 进度条
  ctx.fillStyle = "#333";
  ctx.fillRect(20, h - 25, w - 40, 6);
  ctx.fillStyle = "#e94560";
  ctx.fillRect(20, h - 25, (w - 40) * 0.4, 6);
  
  // 控制按钮
  ctx.fillStyle = "#fff";
  ctx.fillRect(20, h - 15, 10, 10);
  ctx.fillRect(35, h - 15, 10, 10);
}

// 模拟终端上报缩略图的回调类型
type ThumbnailCallback = (report: ThumbnailReport) => void;

// 终端缩略图上报管理器
class ThumbnailReportManager {
  private callbacks: Set<ThumbnailCallback> = new Set();
  private intervals: Map<string, NodeJS.Timeout> = new Map();
  private reportInterval = 3000; // 3秒上报一次

  subscribe(callback: ThumbnailCallback) {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  startReporting(terminalIds: string[]) {
    terminalIds.forEach(id => {
      if (this.intervals.has(id)) return;
      
      // 立即发送一次
      this.sendReport(id);
      
      // 定期发送
      const interval = setInterval(() => {
        this.sendReport(id);
      }, this.reportInterval + Math.random() * 1000);
      
      this.intervals.set(id, interval);
    });
  }

  stopReporting(terminalIds: string[]) {
    terminalIds.forEach(id => {
      const interval = this.intervals.get(id);
      if (interval) {
        clearInterval(interval);
        this.intervals.delete(id);
      }
    });
  }

  stopAll() {
    this.intervals.forEach(interval => clearInterval(interval));
    this.intervals.clear();
  }

  private sendReport(terminalId: string) {
    const thumbnail = generateMockThumbnail(terminalId);
    const report: ThumbnailReport = {
      terminalId,
      thumbnail,
      timestamp: new Date(),
      width: 320,
      height: 180,
    };
    
    this.callbacks.forEach(cb => cb(report));
  }

  setReportInterval(ms: number) {
    this.reportInterval = ms;
  }
}

export const thumbnailManager = new ThumbnailReportManager();
