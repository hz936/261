"use client";

import type { Terminal } from "@/lib/types";
import { TerminalCard } from "./terminal-card";

interface ThumbnailData {
  thumbnail: string;
  updatedAt: Date;
}

interface TerminalGridProps {
  terminals: Terminal[];
  selectedIds: Set<string>;
  onSelect: (id: string, selected: boolean) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onTerminalDoubleClick?: (terminal: Terminal) => void;
  thumbnails?: Map<string, ThumbnailData>;
  onRefreshThumbnail?: (terminalId: string) => void;
}

export function TerminalGrid({
  terminals,
  selectedIds,
  onSelect,
  onTerminalDoubleClick,
  thumbnails,
  onRefreshThumbnail,
}: TerminalGridProps) {
  if (terminals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
          <svg
            className="h-8 w-8 text-muted-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
            />
          </svg>
        </div>
        <h3 className="text-lg font-medium mb-1">未发现终端</h3>
        <p className="text-sm text-muted-foreground max-w-sm">
          点击"扫描终端"按钮搜索网络中的云终端设备
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
      {terminals.map((terminal) => {
        const thumbnailData = thumbnails?.get(terminal.id);
        return (
          <TerminalCard
            key={terminal.id}
            terminal={terminal}
            selected={selectedIds.has(terminal.id)}
            onSelect={onSelect}
            onDoubleClick={onTerminalDoubleClick}
            thumbnail={thumbnailData?.thumbnail}
            thumbnailUpdatedAt={thumbnailData?.updatedAt}
            onRefreshThumbnail={onRefreshThumbnail}
          />
        );
      })}
    </div>
  );
}
