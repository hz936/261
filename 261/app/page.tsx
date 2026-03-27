"use client";

import { useState, useCallback, useMemo } from "react";
import type { Terminal, BroadcastSession, ScheduleItem } from "@/lib/types";
import { useThumbnails } from "@/hooks/use-thumbnails";
import {
  mockTerminals,
  mockClassrooms,
  mockDesktopProfiles,
  mockSchedule,
} from "@/lib/mock-data";
import { SidebarNav, type NavItem } from "@/components/sidebar-nav";
import { StatsCards } from "@/components/stats-cards";
import { ControlToolbar } from "@/components/control-toolbar";
import { TerminalGrid } from "@/components/terminal-grid";
import { ClassroomSelector } from "@/components/classroom-selector";
import { ScheduleView } from "@/components/schedule-view";
import { ScheduleViewCalendar } from "@/components/schedule-view-calendar";
import { DesktopProfiles } from "@/components/desktop-profiles";
import { BroadcastPanel } from "@/components/broadcast-panel";
import { TerminalDetailModal } from "@/components/terminal-detail-modal";
import { SystemSettingsPanel } from "@/components/system-settings";
import { BindDesktopDialog } from "@/components/bind-desktop-dialog";
import { SwitchDesktopDialog } from "@/components/switch-desktop-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Search, CheckSquare, XSquare } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/toaster";
import type { SystemSettings, DesktopProfile } from "@/lib/types";

export default function TerminalManagementApp() {
  const { toast } = useToast();
  
  // Navigation
  const [activeNav, setActiveNav] = useState<NavItem>("terminals");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Terminals state
  const [terminals, setTerminals] = useState<Terminal[]>(mockTerminals);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClassroom, setSelectedClassroom] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Broadcast state
  const [broadcastSession, setBroadcastSession] = useState<BroadcastSession | null>(null);

  // Desktop state
  const [selectedDesktopProfile, setSelectedDesktopProfile] = useState<string | null>(null);

  // Schedule state
  const [schedule, setSchedule] = useState<ScheduleItem[]>(mockSchedule);

  // Modal state
  const [detailTerminal, setDetailTerminal] = useState<Terminal | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  // VNC state
  const [vncTerminal, setVncTerminal] = useState<Terminal | null>(null);
  const [isVNCOpen, setIsVNCOpen] = useState(false);

  // Desktop management state
  const [isBindDesktopOpen, setIsBindDesktopOpen] = useState(false);
  const [isSwitchDesktopOpen, setIsSwitchDesktopOpen] = useState(false);

  // System settings state
  const [systemSettings, setSystemSettings] = useState<SystemSettings>({
    broadcastNetworkInterface: "eth0",
    thumbnailRefreshInterval: 5,
    multicastAddress: "239.1.1.1",
    broadcastPort: 5004,
    scanTimeout: 30,
    autoScanOnStartup: false,
    autoReconnect: true,
    serverAddress: "",
    adminUsername: "",
    adminPassword: "",
  });

  // Thumbnails - 接收终端周期上报的缩略图
  const { thumbnails, refreshThumbnail } = useThumbnails(terminals);

  // Filter terminals
  const filteredTerminals = useMemo(() => {
    return terminals.filter((terminal) => {
      const matchesSearch =
        searchQuery === "" ||
        terminal.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        terminal.ip.includes(searchQuery);
      const matchesClassroom =
        selectedClassroom === null || terminal.classroom === selectedClassroom;
      return matchesSearch && matchesClassroom;
    });
  }, [terminals, searchQuery, selectedClassroom]);

  // Stats
  const stats = useMemo(() => {
    return {
      total: filteredTerminals.length,
      online: filteredTerminals.filter((t) => t.status === "online").length,
      offline: filteredTerminals.filter((t) => t.status === "offline").length,
      broadcasting: filteredTerminals.filter((t) => t.status === "broadcasting").length,
      locked: filteredTerminals.filter((t) => t.status === "locked").length,
    };
  }, [filteredTerminals]);

  // Selected terminals
  const selectedTerminals = useMemo(() => {
    return terminals.filter((t) => selectedIds.has(t.id));
  }, [terminals, selectedIds]);

  // Handlers
  const handleSelect = useCallback((id: string, selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (selected) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(new Set(filteredTerminals.map((t) => t.id)));
  }, [filteredTerminals]);

  const handleDeselectAll = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleScanTerminals = useCallback(() => {
    setIsScanning(true);
    toast({
      title: "正在扫描网络...",
      description: "搜索网络中的云终端设备",
    });
    setTimeout(() => {
      setIsScanning(false);
      toast({
        title: "扫描完成",
        description: `发现 ${terminals.length} 台终端设备`,
      });
    }, 2000);
  }, [toast, terminals.length]);

  const handleRefresh = useCallback(() => {
    toast({
      title: "刷新成功",
      description: "终端状态已更新",
    });
  }, [toast]);

  const handlePowerOn = useCallback(() => {
    setTerminals((prev) =>
      prev.map((t) =>
        selectedIds.has(t.id) && t.status === "offline"
          ? { ...t, status: "online" as const, lastSeen: new Date() }
          : t
      )
    );
    toast({
      title: "开机指令已发送",
      description: `正在唤醒 ${selectedIds.size} 台终端`,
    });
  }, [selectedIds, toast]);

  const handlePowerOff = useCallback(() => {
    setTerminals((prev) =>
      prev.map((t) =>
        selectedIds.has(t.id) && t.status !== "offline"
          ? { ...t, status: "offline" as const }
          : t
      )
    );
    toast({
      title: "关机指令已发送",
      description: `正在关闭 ${selectedIds.size} 台终端`,
    });
  }, [selectedIds, toast]);

  const handleRestart = useCallback(() => {
    toast({
      title: "重启指令已发送",
      description: `正在重启 ${selectedIds.size} 台终端`,
    });
  }, [selectedIds, toast]);

  const handleLock = useCallback(() => {
    setTerminals((prev) =>
      prev.map((t) =>
        selectedIds.has(t.id) && t.status === "online"
          ? { ...t, status: "locked" as const }
          : t
      )
    );
    toast({
      title: "锁定成功",
      description: `已锁定 ${selectedIds.size} 台终端`,
    });
  }, [selectedIds, toast]);

  const handleUnlock = useCallback(() => {
    setTerminals((prev) =>
      prev.map((t) =>
        selectedIds.has(t.id) && t.status === "locked"
          ? { ...t, status: "online" as const }
          : t
      )
    );
    toast({
      title: "解锁成功",
      description: `已解锁 ${selectedIds.size} 台终端`,
    });
  }, [selectedIds, toast]);

  const handleStartBroadcast = useCallback(() => {
    const targetIds = Array.from(selectedIds);
    setTerminals((prev) =>
      prev.map((t) =>
        selectedIds.has(t.id) && t.status === "online"
          ? { ...t, status: "broadcasting" as const }
          : t
      )
    );
    setBroadcastSession({
      id: `broadcast-${Date.now()}`,
      teacherTerminal: "teacher-1",
      targetTerminals: targetIds,
      startTime: new Date(),
      multicastAddress: "239.1.1.1",
      port: 5004,
      status: "active",
    });
    toast({
      title: "屏幕广播已开始",
      description: `正在向 ${selectedIds.size} 台终端广播`,
    });
  }, [selectedIds, toast]);

  const handlePauseBroadcast = useCallback(() => {
    setBroadcastSession((prev) =>
      prev ? { ...prev, status: "paused" } : null
    );
    toast({
      title: "广播已暂停",
    });
  }, [toast]);

  const handleStopBroadcast = useCallback(() => {
    setTerminals((prev) =>
      prev.map((t) =>
        t.status === "broadcasting" ? { ...t, status: "online" as const } : t
      )
    );
    setBroadcastSession(null);
    toast({
      title: "广播已停止",
    });
  }, [toast]);

  const handleApplyDesktop = useCallback(
    (scheduleId: string) => {
      const scheduleItem = schedule.find((s) => s.id === scheduleId);
      if (scheduleItem) {
        const classroomTerminals = terminals.filter(
          (t) => t.classroom === scheduleItem.classroom
        );
        setTerminals((prev) =>
          prev.map((t) =>
            t.classroom === scheduleItem.classroom
              ? { ...t, currentDesktop: scheduleItem.desktopProfile }
              : t
          )
        );
        toast({
          title: "桌面切换成功",
          description: `已为 ${classroomTerminals.length} 台终端切换到 ${mockDesktopProfiles.find((p) => p.id === scheduleItem.desktopProfile)?.name}`,
        });
      }
    },
    [schedule, terminals, toast]
  );

  const handleAddSchedule = useCallback(
    (newSchedule: Omit<ScheduleItem, "id">) => {
      const id = `s${Date.now()}`;
      setSchedule((prev) => [...prev, { ...newSchedule, id }]);
      toast({
        title: "课程已添加",
        description: `${newSchedule.courseName} 已添加到课表`,
      });
    },
    [toast]
  );

  const handleEditSchedule = useCallback(
    (updatedSchedule: ScheduleItem) => {
      setSchedule((prev) =>
        prev.map((item) =>
          item.id === updatedSchedule.id ? updatedSchedule : item
        )
      );
      toast({
        title: "课程已更新",
        description: `${updatedSchedule.courseName} 已更新`,
      });
    },
    [toast]
  );

  const handleDeleteSchedule = useCallback(
    (scheduleId: string) => {
      setSchedule((prev) => prev.filter((item) => item.id !== scheduleId));
      const deletedSchedule = schedule.find((item) => item.id === scheduleId);
      toast({
        title: "课程已删除",
        description: `${deletedSchedule?.courseName || "课程"} 已从课表删除`,
      });
    },
    [schedule, toast]
  );

  const handleApplyDesktopToSelected = useCallback(
    (profileId: string) => {
      setTerminals((prev) =>
        prev.map((t) =>
          selectedIds.has(t.id) ? { ...t, currentDesktop: profileId } : t
        )
      );
      const profile = mockDesktopProfiles.find((p) => p.id === profileId);
      toast({
        title: "桌面切换成功",
        description: `已为 ${selectedIds.size} 台终端切换到 ${profile?.name}`,
      });
    },
    [selectedIds, toast]
  );

  const handleTerminalDoubleClick = useCallback((terminal: Terminal) => {
    setDetailTerminal(terminal);
    setIsDetailModalOpen(true);
  }, []);

  // VNC connection handler
  const handleVNCConnect = useCallback((terminal?: Terminal) => {
    // If a specific terminal is provided, use it; otherwise use the first selected online terminal
    const targetTerminal = terminal || selectedTerminals.find(
      (t) => t.status === "online" || t.status === "broadcasting" || t.status === "locked"
    );
    
    if (targetTerminal) {
      (window as any).electronAPI.openVNCWindow(targetTerminal.id,targetTerminal.name,targetTerminal.ip)
      toast({
        title: "正在建立VNC连接",
        description: `连接到 ${targetTerminal.name} (${targetTerminal.ip})`,
      });
    }
  }, [selectedTerminals, toast]);

  // Can connect VNC: exactly 1 terminal selected and it's online
  const canVNCConnect = useMemo(() => {
    if (selectedIds.size !== 1) return false;
    const terminal = terminals.find((t) => selectedIds.has(t.id));
    return terminal?.status !== "offline";
  }, [selectedIds, terminals]);

  const handleSaveSettings = useCallback(() => {
    // Here you would save settings to backend/localStorage
    toast({
      title: "设置已保存",
      description: "系统设置已成功更新",
    });
  }, [toast]);

  // Desktop management handlers
  const handleBindDesktop = useCallback(() => {
    setIsBindDesktopOpen(true);
  }, []);

  const handleSwitchDesktop = useCallback(() => {
    setIsSwitchDesktopOpen(true);
  }, []);

  const handleConfirmBindDesktop = useCallback((desktopIds: string[]) => {
    // Here you would bind desktops to selected terminals via API
    const desktopNames = desktopIds
      .map((id) => mockDesktopProfiles.find((p) => p.id === id)?.name)
      .filter(Boolean)
      .join(", ");
    
    toast({
      title: "绑定成功",
      description: `已为 ${selectedIds.size} 台终端绑定 ${desktopIds.length} 个桌面: ${desktopNames}`,
    });
  }, [selectedIds.size, toast]);

  const handleConfirmSwitchDesktop = useCallback((desktopId: string) => {
    // Switch current desktop for selected terminals
    setTerminals((prev) =>
      prev.map((t) =>
        selectedIds.has(t.id) ? { ...t, currentDesktop: desktopId } : t
      )
    );
    
    const desktopName = mockDesktopProfiles.find((p) => p.id === desktopId)?.name;
    toast({
      title: "切换成功",
      description: `已为 ${selectedIds.size} 台终端切换到 ${desktopName}`,
    });
  }, [selectedIds, toast]);

  // Get bound desktops for selected terminals (for demo, use all profiles)
  const boundDesktops = useMemo<DesktopProfile[]>(() => {
    // In real app, this would filter based on what desktops are actually bound to the selected terminals
    return mockDesktopProfiles;
  }, []);

  // Get current desktop for switch dialog
  const currentDesktopForSwitch = useMemo(() => {
    if (selectedIds.size === 0) return undefined;
    const firstSelected = terminals.find((t) => selectedIds.has(t.id));
    return firstSelected?.currentDesktop;
  }, [selectedIds, terminals]);

  const isBroadcasting = broadcastSession?.status === "active";

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <SidebarNav
        activeItem={activeNav}
        onItemChange={setActiveNav}
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
      />

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-14 border-b border-border flex items-center justify-between px-6">
          <h1 className="text-lg font-semibold">
            {activeNav === "terminals" && "终端管理"}
            {activeNav === "broadcast" && "屏幕广播"}
            {activeNav === "schedule" && "课表管理"}
          {/*  {activeNav === "desktops" && "桌面配置"}  */}
            {activeNav === "settings" && "系统设置"}
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">
              {new Date().toLocaleDateString("zh-CN", {
                year: "numeric",
                month: "long",
                day: "numeric",
                weekday: "long",
              })}
            </span>
            <ThemeToggle />
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-auto p-6">
          {activeNav === "terminals" && (
            <div className="space-y-6">
              {/* Stats */}
              <StatsCards {...stats} />

              {/* Toolbar */}
              <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                <ControlToolbar
                  selectedCount={selectedIds.size}
                  onPowerOn={handlePowerOn}
                  onPowerOff={handlePowerOff}
                  onRestart={handleRestart}
                  onLock={handleLock}
                  onUnlock={handleUnlock}
                  onStartBroadcast={handleStartBroadcast}
                  onStopBroadcast={handleStopBroadcast}
                  onScanTerminals={handleScanTerminals}
                  onRefresh={handleRefresh}
                  onVNCConnect={() => handleVNCConnect()}
                  onBindDesktop={handleBindDesktop}
                  onSwitchDesktop={handleSwitchDesktop}
                  isScanning={isScanning}
                  isBroadcasting={isBroadcasting}
                  canVNCConnect={canVNCConnect}
                />
              </div>

              {/* Filters */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="搜索终端名称或IP..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
              {/*  <ClassroomSelector
                  classrooms={mockClassrooms}
                  selectedId={selectedClassroom}
                  onSelect={setSelectedClassroom}
                />  */}
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSelectAll}
                    className="gap-2 bg-transparent"
                  >
                    <CheckSquare className="h-4 w-4" />
                    全选
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDeselectAll}
                    className="gap-2 bg-transparent"
                  >
                    <XSquare className="h-4 w-4" />
                    取消
                  </Button>
                </div>
              </div>

              {/* Terminal Grid */}
              <TerminalGrid
                terminals={filteredTerminals}
                selectedIds={selectedIds}
                onSelect={handleSelect}
                onSelectAll={handleSelectAll}
                onDeselectAll={handleDeselectAll}
                onTerminalDoubleClick={handleTerminalDoubleClick}
                thumbnails={thumbnails}
                onRefreshThumbnail={refreshThumbnail}
              />
            </div>
          )}

          {activeNav === "broadcast" && (
            <BroadcastPanel
              selectedTerminals={selectedTerminals}
              onStartBroadcast={handleStartBroadcast}
              onPauseBroadcast={handlePauseBroadcast}
              onStopBroadcast={handleStopBroadcast}
              broadcastSession={broadcastSession}
            />
          )}

          {activeNav === "schedule" && (
            <ScheduleViewCalendar
              schedule={schedule}
              desktopProfiles={mockDesktopProfiles}
              classrooms={mockClassrooms}
              onApplyDesktop={handleApplyDesktop}
              onAddSchedule={handleAddSchedule}
              onEditSchedule={handleEditSchedule}
              onDeleteSchedule={handleDeleteSchedule}
            />
          )}

          {activeNav === "desktops" && (
            <DesktopProfiles
              profiles={mockDesktopProfiles}
              selectedProfile={selectedDesktopProfile}
              onSelectProfile={setSelectedDesktopProfile}
              onApplyToSelected={handleApplyDesktopToSelected}
              hasSelectedTerminals={selectedIds.size > 0}
            />
          )}

          {activeNav === "settings" && (
            <SystemSettingsPanel
              settings={systemSettings}
              onSettingsChange={setSystemSettings}
              onSave={handleSaveSettings}
            />
          )}
        </div>
      </main>

      {/* Terminal Detail Modal */}
      <TerminalDetailModal
        terminal={detailTerminal}
        desktopProfiles={mockDesktopProfiles}
        open={isDetailModalOpen}
        onOpenChange={setIsDetailModalOpen}
        onPowerOn={handlePowerOn}
        onPowerOff={handlePowerOff}
        onRestart={handleRestart}
        onLock={handleLock}
        onUnlock={handleUnlock}
        onStartBroadcast={handleStartBroadcast}
        onVNCConnect={() => detailTerminal && handleVNCConnect(detailTerminal)}
        thumbnail={detailTerminal ? thumbnails.get(detailTerminal.id)?.thumbnail : undefined}
        thumbnailUpdatedAt={detailTerminal ? thumbnails.get(detailTerminal.id)?.updatedAt : undefined}
        onRefreshThumbnail={refreshThumbnail}
      />

      {/* Desktop Management Dialogs */}
      <BindDesktopDialog
        open={isBindDesktopOpen}
        onOpenChange={setIsBindDesktopOpen}
        desktopProfiles={mockDesktopProfiles}
        onConfirm={handleConfirmBindDesktop}
        selectedCount={selectedIds.size}
      />

      <SwitchDesktopDialog
        open={isSwitchDesktopOpen}
        onOpenChange={setIsSwitchDesktopOpen}
        boundDesktops={boundDesktops}
        currentDesktopId={currentDesktopForSwitch}
        onConfirm={handleConfirmSwitchDesktop}
        selectedCount={selectedIds.size}
      />

      <Toaster />
    </div>
  );
}
