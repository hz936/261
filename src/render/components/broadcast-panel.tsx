"use client";

import { useState, useEffect } from "react";
import type { Terminal, BroadcastSession } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import {
  Radio,
  Play,
  Pause,
  Square,
  Monitor,
  Users,
  Clock,
  Wifi,
  Settings2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface BroadcastPanelProps {
  selectedTerminals: Terminal[];
  onStartBroadcast: () => void;
  onPauseBroadcast: () => void;
  onStopBroadcast: () => void;
  broadcastSession: BroadcastSession | null;
}

export function BroadcastPanel({
  selectedTerminals,
  onStartBroadcast,
  onPauseBroadcast,
  onStopBroadcast,
  broadcastSession,
}: BroadcastPanelProps) {
  const [elapsedTime, setElapsedTime] = useState(0);
  const [frameRate, setFrameRate] = useState(30);
  const [quality, setQuality] = useState(75);
  const [encoding, setEncoding] = useState<"soft" | "hard">("soft");

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (broadcastSession?.status === "active") {
      interval = setInterval(() => {
        setElapsedTime((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [broadcastSession?.status]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const isActive = broadcastSession?.status === "active";
  const isPaused = broadcastSession?.status === "paused";

  return (
    <div className="space-y-6">
      {/* Broadcast Status */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "h-12 w-12 rounded-xl flex items-center justify-center",
                isActive
                  ? "bg-sky-500/10 text-sky-500"
                  : isPaused
                  ? "bg-amber-500/10 text-amber-500"
                  : "bg-muted text-muted-foreground"
              )}
            >
              <Radio className={cn("h-6 w-6", isActive && "animate-pulse")} />
            </div>
            <div>
              <h2 className="text-lg font-semibold">屏幕广播</h2>
              <div className="flex items-center gap-2">
                <Badge
                  variant={isActive ? "default" : isPaused ? "secondary" : "outline"}
                  className={cn(
                    isActive && "bg-sky-500 text-white",
                    isPaused && "bg-amber-500 text-white"
                  )}
                >
                  {isActive ? "广播中" : isPaused ? "已暂停" : "未开始"}
                </Badge>
                {(isActive || isPaused) && (
                  <span className="text-sm text-muted-foreground">
                    {formatTime(elapsedTime)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Control Buttons */}
          <div className="flex items-center gap-2">
            {!isActive && !isPaused && (
              <Button
                onClick={onStartBroadcast}
                disabled={selectedTerminals.length === 0}
                className="gap-2"
              >
                <Play className="h-4 w-4" />
                开始广播
              </Button>
            )}
            {isActive && (
              <>
                <Button variant="outline" onClick={onPauseBroadcast} className="gap-2 bg-transparent">
                  <Pause className="h-4 w-4" />
                  暂停
                </Button>
                <Button variant="destructive" onClick={onStopBroadcast} className="gap-2">
                  <Square className="h-4 w-4" />
                  停止
                </Button>
              </>
            )}
            {isPaused && (
              <>
                <Button onClick={onStartBroadcast} className="gap-2">
                  <Play className="h-4 w-4" />
                  继续
                </Button>
                <Button variant="destructive" onClick={onStopBroadcast} className="gap-2">
                  <Square className="h-4 w-4" />
                  停止
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
            <Users className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-semibold">{selectedTerminals.length}</p>
              <p className="text-xs text-muted-foreground">接收终端</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
            <Monitor className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-semibold">{frameRate}</p>
              <p className="text-xs text-muted-foreground">帧率 FPS</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
            <Settings2 className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-semibold">{quality}%</p>
              <p className="text-xs text-muted-foreground">画质</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
            <Wifi className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-semibold">
                {broadcastSession?.multicastAddress || "--"}
              </p>
              <p className="text-xs text-muted-foreground">组播地址</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Broadcast Settings */}
      <Card className="p-6">
        <h3 className="font-semibold mb-4">广播设置</h3>
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>帧率</span>
              <span className="text-muted-foreground">{frameRate} FPS</span>
            </div>
            <input
              type="range"
              min="15"
              max="60"
              value={frameRate}
              onChange={(e) => setFrameRate(Number(e.target.value))}
              className="w-full accent-primary"
              disabled={isActive}
            />
          </div>
          
          {/* Encoding Settings */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>编码</span>
              <span className="text-muted-foreground">
                {encoding === "soft" ? "软编码" : "硬编码"}
              </span>
            </div>
            <RadioGroup 
              value={encoding} 
              onValueChange={(value: "soft" | "hard") => setEncoding(value)}
              className="flex gap-4"
              disabled={isActive}
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="soft" id="soft" />
                <Label htmlFor="soft" className="text-sm cursor-pointer">软编码</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="hard" id="hard" />
                <Label htmlFor="hard" className="text-sm cursor-pointer">硬编码</Label>
              </div>
            </RadioGroup>
            <p className="text-xs text-muted-foreground">
              {encoding === "soft" 
                ? "使用CPU进行编码，兼容性好但占用资源较多" 
                : "使用GPU进行编码，性能更好但需要硬件支持"}
            </p>
          </div>
          
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>画质</span>
              <span className="text-muted-foreground">{quality}%</span>
            </div>
            <input
              type="range"
              min="25"
              max="100"
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full accent-primary"
              disabled={isActive}
            />
          </div>
        </div>
      </Card>

      {/* Target Terminals */}
      <Card className="p-6">
        <h3 className="font-semibold mb-4">目标终端 ({selectedTerminals.length})</h3>
        {selectedTerminals.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            请在终端管理中选择要广播的目标终端
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {selectedTerminals.map((terminal) => (
              <div
                key={terminal.id}
                className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 text-sm"
              >
                <Monitor className="h-4 w-4 text-muted-foreground" />
                <span className="truncate">{terminal.name}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
