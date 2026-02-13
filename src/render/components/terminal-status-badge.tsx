"use client";

import type { TerminalStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const statusConfig: Record<
  TerminalStatus,
  { label: string; color: string; bgColor: string }
> = {
  online: {
    label: "在线",
    color: "text-emerald-400",
    bgColor: "bg-emerald-400/10",
  },
  offline: {
    label: "离线",
    color: "text-muted-foreground",
    bgColor: "bg-muted/50",
  },
  broadcasting: {
    label: "广播中",
    color: "text-sky-400",
    bgColor: "bg-sky-400/10",
  },
  locked: {
    label: "已锁定",
    color: "text-amber-400",
    bgColor: "bg-amber-400/10",
  },
};

export function TerminalStatusBadge({ status }: { status: TerminalStatus }) {
  const config = statusConfig[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        config.bgColor,
        config.color
      )}
    >
      <span
        className={cn("h-1.5 w-1.5 rounded-full", {
          "bg-emerald-400 animate-pulse": status === "online",
          "bg-muted-foreground": status === "offline",
          "bg-sky-400 animate-pulse": status === "broadcasting",
          "bg-amber-400": status === "locked",
        })}
      />
      {config.label}
    </span>
  );
}
