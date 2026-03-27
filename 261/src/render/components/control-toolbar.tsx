"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Power, PowerOff, RotateCcw, Lock, Unlock, MonitorPlay, MonitorOff, ChevronDown, Search, RefreshCw, Monitor, MousePointer2, MonitorIcon as MonitorCog } from "lucide-react";
import { cn } from "@/lib/utils";

interface ControlToolbarProps {
  selectedCount: number;
  onPowerOn: () => void;
  onPowerOff: () => void;
  onRestart: () => void;
  onLock: () => void;
  onUnlock: () => void;
  onStartBroadcast: () => void;
  onStopBroadcast: () => void;
  onScanTerminals: () => void;
  onRefresh: () => void;
  onVNCConnect: () => void;
  onBindDesktop: () => void;
  onSwitchDesktop: () => void;
  isScanning?: boolean;
  isBroadcasting?: boolean;
  canVNCConnect?: boolean;
}

export function ControlToolbar({
  selectedCount,
  onPowerOn,
  onPowerOff,
  onRestart,
  onLock,
  onUnlock,
  onStartBroadcast,
  onStopBroadcast,
  onScanTerminals,
  onRefresh,
  onVNCConnect,
  onBindDesktop,
  onSwitchDesktop,
  isScanning = false,
  isBroadcasting = false,
  canVNCConnect = false,
}: ControlToolbarProps) {
  const hasSelection = selectedCount > 0;
  // const onVNCConnect = async () => {
  //   console.log('openVNCWindow', 'oooooooooooooooo')
  //   // if (typeof window !== 'undefined' && (window as any).electronAPI) {
  //   //   console.log('openVNCWindow', (window as any).electronAPI.openVNCWindow)
  //   //   // 使用类型断言绕过类型检查
  //   //   await (window as any).electronAPI.openVNCWindow(terminal.id, terminal.name, terminal.ip);
  //   // }
  // };
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* Scan & Refresh */}
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={onScanTerminals}
          disabled={isScanning}
          className="gap-2 bg-transparent"
        >
          <Search className={cn("h-4 w-4", isScanning && "animate-pulse")} />
          {isScanning ? "扫描中..." : "扫描终端"}
        </Button>
        <Button variant="outline" size="sm" onClick={onRefresh}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      <div className="h-6 w-px bg-border" />

      {/* Power Controls */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasSelection}
            className="gap-2 bg-transparent"
          >
            <Power className="h-4 w-4" />
            电源管理
            <ChevronDown className="h-3 w-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={onPowerOn}>
            <Power className="h-4 w-4 mr-2 text-emerald-500" />
            开机
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onPowerOff}>
            <PowerOff className="h-4 w-4 mr-2 text-destructive" />
            关机
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onRestart}>
            <RotateCcw className="h-4 w-4 mr-2 text-amber-500" />
            重启
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Lock Controls */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasSelection}
            className="gap-2 bg-transparent"
          >
            <Lock className="h-4 w-4" />
            锁屏管理
            <ChevronDown className="h-3 w-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={onLock}>
            <Lock className="h-4 w-4 mr-2 text-amber-500" />
            锁定屏幕
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onUnlock}>
            <Unlock className="h-4 w-4 mr-2 text-emerald-500" />
            解锁屏幕
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="h-6 w-px bg-border" />

      {/* Desktop Management */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasSelection}
            className="gap-2 bg-transparent"
          >
            <MonitorCog className="h-4 w-4" />
            桌面管理
            <ChevronDown className="h-3 w-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={onBindDesktop}>
            <Monitor className="h-4 w-4 mr-2 text-primary" />
            绑定课程桌面
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onSwitchDesktop}>
            <MonitorCog className="h-4 w-4 mr-2 text-emerald-500" />
            切换课程桌面
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* VNC Remote Control */}
      <Button
        variant="outline"
        size="sm"
        disabled={!canVNCConnect}
        onClick={onVNCConnect}
        className="gap-2 bg-transparent"
        title={canVNCConnect ? "远程控制选中终端" : "请选择单个在线终端"}
      >
        <MousePointer2 className="h-4 w-4" />
        远程控制
      </Button>

      <div className="h-6 w-px bg-border" />

      {/* Broadcast Controls */}
      {isBroadcasting ? (
        <Button
          variant="destructive"
          size="sm"
          onClick={onStopBroadcast}
          className="gap-2"
        >
          <MonitorOff className="h-4 w-4" />
          停止广播
        </Button>
      ) : (
        <Button
          variant="default"
          size="sm"
          disabled={!hasSelection}
          onClick={onStartBroadcast}
          className="gap-2"
        >
          <MonitorPlay className="h-4 w-4" />
          屏幕广播
        </Button>
      )}

      {/* Selection Info */}
      {hasSelection && (
        <>
          <div className="h-6 w-px bg-border" />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Monitor className="h-4 w-4" />
            已选择 <span className="text-foreground font-medium">{selectedCount}</span> 台终端
          </div>
        </>
      )}
    </div>
  );
}
