"use client";

import type { Terminal, DesktopProfile } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TerminalStatusBadge } from "./terminal-status-badge";
import {
  Monitor,
  Cpu,
  HardDrive,
  Network,
  Power,
  PowerOff,
  RotateCcw,
  Lock,
  Unlock,
  MonitorPlay,
  Clock,
  RefreshCw,
  Maximize2,
  MousePointer2,
} from "lucide-react";

interface TerminalDetailModalProps {
  terminal: Terminal | null;
  desktopProfiles: DesktopProfile[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPowerOn: () => void;
  onPowerOff: () => void;
  onRestart: () => void;
  onLock: () => void;
  onUnlock: () => void;
  onStartBroadcast: () => void;
  onVNCConnect: () => void;
  thumbnail?: string;
  thumbnailUpdatedAt?: Date;
  onRefreshThumbnail?: (terminalId: string) => void;
}

export function TerminalDetailModal({
  terminal,
  desktopProfiles,
  open,
  onOpenChange,
  onPowerOn,
  onPowerOff,
  onRestart,
  onLock,
  onUnlock,
  onStartBroadcast,
  onVNCConnect,
  thumbnail,
  thumbnailUpdatedAt,
  onRefreshThumbnail,
}: TerminalDetailModalProps) {
  if (!terminal) return null;

  const currentDesktop = desktopProfiles.find(
    (p) => p.id === terminal.currentDesktop
  );

  const isOnline = terminal.status === "online" || terminal.status === "broadcasting" || terminal.status === "locked";

  const handleRemoteControl = async () => {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      console.log('openVNCWindow', (window as any).electronAPI.openVNCWindow)
      // 使用类型断言绕过类型检查
      await (window as any).electronAPI.openVNCWindow(terminal.id, terminal.name, terminal.ip);
    }
  };

  const formatUpdateTime = (date?: Date) => {
    if (!date) return "";
    const now = new Date();
    const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diff < 5) return "刚刚";
    if (diff < 60) return `${diff}秒前`;
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
    return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <Monitor className="h-5 w-5" />
            {terminal.name}
          </DialogTitle>
          <DialogDescription>终端详细信息与控制</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Live Thumbnail */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-sm">实时屏幕</h4>
              {isOnline && (
                <div className="flex items-center gap-2">
                  {thumbnailUpdatedAt && (
                    <span className="text-xs text-muted-foreground">
                      更新于 {formatUpdateTime(thumbnailUpdatedAt)}
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRefreshThumbnail?.(terminal.id)}
                    className="h-7 w-7 p-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
            <div className="relative aspect-video bg-muted rounded-lg overflow-hidden border border-border">
              {thumbnail && isOnline ? (
                <>
                  <img
                    src={thumbnail || "/placeholder.svg"}
                    alt={`${terminal.name} 屏幕截图`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    className="absolute top-2 right-2 p-1.5 bg-background/70 backdrop-blur-sm rounded hover:bg-background/90 transition-colors"
                    title="全屏查看"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground">
                  <Monitor className="h-8 w-8 mb-2" />
                  <span className="text-sm">{isOnline ? "等待截图..." : "终端离线"}</span>
                </div>
              )}
            </div>
          </div>

          {/* Status */}
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">状态</span>
            <TerminalStatusBadge status={terminal.status} />
          </div>

          {/* Network Info */}
          <div className="space-y-3">
            <h4 className="font-medium text-sm">网络信息</h4>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="flex items-center gap-2">
                <Network className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">IP地址:</span>
              </div>
              <span className="font-mono">{terminal.ip}</span>
              <div className="flex items-center gap-2">
                <Network className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">MAC地址:</span>
              </div>
              <span className="font-mono text-xs">{terminal.mac}</span>
            </div>
          </div>

          {/* Resource Usage */}
          {terminal.status !== "offline" && (
            <div className="space-y-3">
              <h4 className="font-medium text-sm">资源使用</h4>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-muted-foreground" />
                    <span>CPU</span>
                  </div>
                  <span>{terminal.cpuUsage}%</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${terminal.cpuUsage}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-muted-foreground" />
                    <span>内存</span>
                  </div>
                  <span>{terminal.memoryUsage}%</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${terminal.memoryUsage}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Current Desktop */}
          <div className="space-y-3">
            <h4 className="font-medium text-sm">当前桌面</h4>
            <Badge variant="secondary">{currentDesktop?.name || "未知"}</Badge>
          </div>

          {/* Last Seen */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>最后在线: {terminal.lastSeen.toLocaleString()}</span>
          </div>

          {/* Actions */}
          <div className="space-y-3">
            <h4 className="font-medium text-sm">快捷操作</h4>
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onPowerOn}
                disabled={terminal.status === "online"}
                className="gap-1 bg-transparent"
              >
                <Power className="h-4 w-4 text-emerald-500" />
                开机
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onPowerOff}
                disabled={terminal.status === "offline"}
                className="gap-1 bg-transparent"
              >
                <PowerOff className="h-4 w-4 text-destructive" />
                关机
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onRestart}
                disabled={terminal.status === "offline"}
                className="gap-1 bg-transparent"
              >
                <RotateCcw className="h-4 w-4 text-amber-500" />
                重启
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onLock}
                disabled={
                  terminal.status === "offline" || terminal.status === "locked"
                }
                className="gap-1 bg-transparent"
              >
                <Lock className="h-4 w-4" />
                锁定
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onUnlock}
                disabled={terminal.status !== "locked"}
                className="gap-1 bg-transparent"
              >
                <Unlock className="h-4 w-4" />
                解锁
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onStartBroadcast}
                disabled={terminal.status === "offline"}
                className="gap-1 bg-transparent"
              >
                <MonitorPlay className="h-4 w-4 text-sky-500" />
                广播
              </Button>
            </div>
          </div>

          {/* VNC Remote Control */}
          <div className="pt-2 border-t border-border">
            <Button
              variant="default"
              size="sm"
              onClick={handleRemoteControl}
              disabled={terminal.status === "offline"}
              className="w-full gap-2"
            >
              <MousePointer2 className="h-4 w-4" />
              远程控制 (VNC)
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
