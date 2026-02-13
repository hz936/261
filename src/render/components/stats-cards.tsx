"use client";

import { Card } from "@/components/ui/card";
import { Monitor, Wifi, WifiOff, Radio, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatsCardsProps {
  total: number;
  online: number;
  offline: number;
  broadcasting: number;
  locked: number;
}

export function StatsCards({
  total,
  online,
  offline,
  broadcasting,
  locked,
}: StatsCardsProps) {
  const stats = [
    {
      label: "终端总数",
      value: total,
      icon: Monitor,
      color: "text-foreground",
      bgColor: "bg-muted",
    },
    {
      label: "在线",
      value: online,
      icon: Wifi,
      color: "text-emerald-400",
      bgColor: "bg-emerald-400/10",
    },
    {
      label: "离线",
      value: offline,
      icon: WifiOff,
      color: "text-muted-foreground",
      bgColor: "bg-muted/50",
    },
    {
      label: "广播中",
      value: broadcasting,
      icon: Radio,
      color: "text-sky-400",
      bgColor: "bg-sky-400/10",
    },
    {
      label: "已锁定",
      value: locked,
      icon: Lock,
      color: "text-amber-400",
      bgColor: "bg-amber-400/10",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <Card key={stat.label} className="p-4">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  "h-10 w-10 rounded-lg flex items-center justify-center",
                  stat.bgColor
                )}
              >
                <Icon className={cn("h-5 w-5", stat.color)} />
              </div>
              <div>
                <p className="text-2xl font-semibold">{stat.value}</p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
