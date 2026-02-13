"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { thumbnailManager } from "@/lib/thumbnail-service";
import type { ThumbnailReport, Terminal } from "@/lib/types";

interface ThumbnailData {
  thumbnail: string;
  updatedAt: Date;
}

export function useThumbnails(terminals: Terminal[]) {
  const [thumbnails, setThumbnails] = useState<Map<string, ThumbnailData>>(new Map());
  const activeTerminalsRef = useRef<Set<string>>(new Set());

  // 处理缩略图上报
  const handleThumbnailReport = useCallback((report: ThumbnailReport) => {
    setThumbnails(prev => {
      const next = new Map(prev);
      next.set(report.terminalId, {
        thumbnail: report.thumbnail,
        updatedAt: report.timestamp,
      });
      return next;
    });
  }, []);

  // 订阅缩略图上报
  useEffect(() => {
    const unsubscribe = thumbnailManager.subscribe(handleThumbnailReport);
    return () => {
      unsubscribe();
      thumbnailManager.stopAll();
    };
  }, [handleThumbnailReport]);

  // 根据终端状态启动/停止上报
  useEffect(() => {
    const onlineTerminalIds = terminals
      .filter(t => t.status === "online" || t.status === "broadcasting" || t.status === "locked")
      .map(t => t.id);
    
    const offlineTerminalIds = terminals
      .filter(t => t.status === "offline")
      .map(t => t.id);

    // 启动在线终端的上报
    const newOnlineIds = onlineTerminalIds.filter(id => !activeTerminalsRef.current.has(id));
    if (newOnlineIds.length > 0) {
      thumbnailManager.startReporting(newOnlineIds);
      newOnlineIds.forEach(id => activeTerminalsRef.current.add(id));
    }

    // 停止离线终端的上报
    const nowOfflineIds = offlineTerminalIds.filter(id => activeTerminalsRef.current.has(id));
    if (nowOfflineIds.length > 0) {
      thumbnailManager.stopReporting(nowOfflineIds);
      nowOfflineIds.forEach(id => {
        activeTerminalsRef.current.delete(id);
        // 清除离线终端的缩略图
        setThumbnails(prev => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
      });
    }
  }, [terminals]);

  // 获取终端的缩略图数据
  const getThumbnail = useCallback((terminalId: string): ThumbnailData | undefined => {
    return thumbnails.get(terminalId);
  }, [thumbnails]);

  // 手动刷新指定终端的缩略图
  const refreshThumbnail = useCallback((terminalId: string) => {
    thumbnailManager.stopReporting([terminalId]);
    thumbnailManager.startReporting([terminalId]);
  }, []);

  return {
    thumbnails,
    getThumbnail,
    refreshThumbnail,
  };
}
