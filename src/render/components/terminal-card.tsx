"use client";

import React from "react"

import type { Terminal } from "@/lib/types";
import { TerminalStatusBadge } from "./terminal-status-badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Monitor, Cpu, HardDrive, RefreshCw, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { useState, useCallback } from "react";

interface TerminalCardProps {
  terminal: Terminal;
  selected: boolean;
  onSelect: (id: string, selected: boolean) => void;
  onDoubleClick?: (terminal: Terminal) => void;
  thumbnail?: string;
  thumbnailUpdatedAt?: Date;
  onRefreshThumbnail?: (terminalId: string) => void;
}

export function TerminalCard({
  terminal,
  selected,
  onSelect,
  onDoubleClick,
  thumbnail,
  thumbnailUpdatedAt,
  onRefreshThumbnail,
}: TerminalCardProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [imageError, setImageError] = useState(false);

  const handleRefresh = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setIsRefreshing(true);
    onRefreshThumbnail?.(terminal.id);
    setTimeout(() => setIsRefreshing(false), 500);
  }, [onRefreshThumbnail, terminal.id]);

  const formatUpdateTime = (date?: Date) => {
    if (!date) return "";
    const now = new Date();
    const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diff < 5) return "刚刚";
    if (diff < 60) return `${diff}秒前`;
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
    return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  };

  const isOnline = terminal.status === "online" || terminal.status === "broadcasting" || terminal.status === "locked";
  const hasThumbnail = thumbnail && !imageError && isOnline;
  return (
    <Card
      className={cn(
        "relative cursor-pointer transition-all duration-200 hover:border-primary/50 overflow-hidden group",
        selected && "border-primary ring-1 ring-primary/30"
      )}
      onClick={() => onSelect(terminal.id, !selected)}
      onDoubleClick={() => onDoubleClick?.(terminal)}
    >
      {/* Thumbnail Area */}
      <div className="aspect-video bg-secondary/50 relative flex items-center justify-center overflow-hidden">
        {hasThumbnail ? (
          <div className="w-full h-full relative">
            <img
              src={thumbnail || "/placeholder.svg"}
              alt={`${terminal.name} 屏幕截图`}
              className="w-full h-full object-cover"
              onError={() => setImageError(true)}
            />
            {/* Thumbnail overlay gradient */}
            <div className="absolute inset-0 bg-gradient-to-t from-card/60 via-transparent to-transparent" />
            
            {/* Update time indicator */}
            {thumbnailUpdatedAt && (
              <div className="absolute bottom-1 right-1 flex items-center gap-1 text-[10px] text-foreground/70 bg-background/60 backdrop-blur-sm rounded px-1.5 py-0.5">
                <Clock className="h-2.5 w-2.5" />
                {formatUpdateTime(thumbnailUpdatedAt)}
              </div>
            )}
            
            {/* Refresh button */}
            <button
              onClick={handleRefresh}
              className="absolute bottom-1 left-1 p-1 bg-background/60 backdrop-blur-sm rounded hover:bg-background/80 transition-colors opacity-0 group-hover:opacity-100"
              title="刷新缩略图"
            >
              <RefreshCw className={cn("h-3 w-3 text-foreground/70", isRefreshing && "animate-spin")} />
            </button>
          </div>
        ) : isOnline ? (
          <div className="w-full h-full bg-gradient-to-br from-secondary to-muted flex items-center justify-center">
            <div className="flex flex-col items-center gap-1">
              <Monitor className="h-6 w-6 text-muted-foreground/50" />
              <span className="text-[10px] text-muted-foreground/50">等待截图...</span>
            </div>
            <div className="absolute inset-0 bg-gradient-to-t from-card/80 to-transparent" />
          </div>
        ) : (
          <div className="w-full h-full bg-muted/30 flex items-center justify-center">
            <div className="flex flex-col items-center gap-1">
              <Monitor className="h-6 w-6 text-muted-foreground/30" />
              <span className="text-[10px] text-muted-foreground/30">离线</span>
            </div>
          </div>
        )}
        
        {/* Selection Checkbox */}
        <div className="absolute top-2 left-2 z-10">
          <Checkbox
            checked={selected}
            onCheckedChange={(checked) =>
              onSelect(terminal.id, checked as boolean)
            }
            onClick={(e) => e.stopPropagation()}
            className="border-foreground/30 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
          />
        </div>

        {/* Status Badge */}
        <div className="absolute top-2 right-2">
          <TerminalStatusBadge status={terminal.status} />
        </div>

        {/* Broadcasting Indicator */}
        {terminal.status === "broadcasting" && (
          <div className="absolute inset-0 border-2 border-sky-400/50 animate-pulse" />
        )}
      </div>

      {/* Info Section */}
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-sm truncate">{terminal.name}</h3>
        </div>
        
        <div className="text-xs text-muted-foreground space-y-1">
          <p className="font-mono">{terminal.ip}</p>
        </div>

        {/* Resource Usage - Hidden */}
        {/* {terminal.status !== "offline" && (
          <div className="flex items-center gap-3 pt-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Cpu className="h-3 w-3" />
              <span>{terminal.cpuUsage}%</span>
            </div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <HardDrive className="h-3 w-3" />
              <span>{terminal.memoryUsage}%</span>
            </div>
          </div>
        )} */}
      </div>

      {/* Selected Overlay */}
      {selected && (
        <div className="absolute inset-0 bg-primary/5 pointer-events-none" />
      )}
    </Card>
  );
}
