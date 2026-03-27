"use client";

import { cn } from "@/lib/utils";
import {
  Monitor,
  Calendar,
  Layout,
  Settings,
  Radio,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export type NavItem = "terminals" | "broadcast" | "schedule" | "desktops" | "settings";

interface SidebarNavProps {
  activeItem: NavItem;
  onItemChange: (item: NavItem) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

const navItems = [
  { id: "terminals" as const, label: "终端管理", icon: Monitor },
  { id: "broadcast" as const, label: "屏幕广播", icon: Radio },
  { id: "schedule" as const, label: "课表管理", icon: Calendar },
  //{ id: "desktops" as const, label: "桌面配置", icon: Layout },
  { id: "settings" as const, label: "系统设置", icon: Settings },
];

export function SidebarNav({
  activeItem,
  onItemChange,
  collapsed,
  onCollapsedChange,
}: SidebarNavProps) {
  return (
    <aside
      className={cn(
        "flex flex-col h-full bg-sidebar border-r border-sidebar-border transition-all duration-300",
        collapsed ? "w-16" : "w-56"
      )}
    >
      {/* Logo */}
      <div className="h-14 flex items-center gap-3 px-4 border-b border-sidebar-border">
        <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
          <Monitor className="h-4 w-4 text-primary-foreground" />
        </div>
        {!collapsed && (
          <div className="flex flex-col overflow-hidden">
            <span className="font-semibold text-sm text-sidebar-foreground truncate">
              智慧教室
            </span>
            <span className="text-xs text-muted-foreground truncate">
              终端管理系统
            </span>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-2 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeItem === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onItemChange(item.id)}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-primary"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
              )}
            >
              <Icon
                className={cn(
                  "h-5 w-5 flex-shrink-0",
                  isActive ? "text-sidebar-primary" : "text-muted-foreground"
                )}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Collapse Toggle */}
      <div className="p-2 border-t border-sidebar-border">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onCollapsedChange(!collapsed)}
          className="w-full justify-center"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4 mr-2" />
              <span>收起菜单</span>
            </>
          )}
        </Button>
      </div>
    </aside>
  );
}
