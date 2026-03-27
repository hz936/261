"use client";

import { useState, useEffect } from "react";
import type { NetworkInterface, SystemSettings } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  Network, 
  ImageIcon, 
  Radio, 
  Settings2, 
  Save,
  RefreshCw,
  Wifi,
  Cable,
  Monitor,
  CheckCircle2,
  Server,
  Eye,
  EyeOff,
} from "lucide-react";
import { cn } from "@/lib/utils";

// 模拟网卡列表
const mockNetworkInterfaces: NetworkInterface[] = [
  {
    id: "eth0",
    name: "以太网",
    ip: "192.168.1.100",
    mac: "00:1A:2B:3C:4D:5E",
    type: "ethernet",
    isDefault: true,
  },
  {
    id: "eth1",
    name: "以太网 2",
    ip: "10.0.0.50",
    mac: "00:1A:2B:3C:4D:5F",
    type: "ethernet",
    isDefault: false,
  },
  {
    id: "wlan0",
    name: "无线网络",
    ip: "192.168.1.101",
    mac: "00:1A:2B:3C:4D:60",
    type: "wifi",
    isDefault: false,
  },
  {
    id: "vmnet1",
    name: "VMware Network Adapter",
    ip: "192.168.56.1",
    mac: "00:50:56:C0:00:01",
    type: "virtual",
    isDefault: false,
  },
];

interface SystemSettingsProps {
  settings: SystemSettings;
  onSettingsChange: (settings: SystemSettings) => void;
  onSave: () => void;
}

export function SystemSettingsPanel({
  settings,
  onSettingsChange,
  onSave,
}: SystemSettingsProps) {
  const [networkInterfaces, setNetworkInterfaces] = useState<NetworkInterface[]>(mockNetworkInterfaces);
  const [isRefreshingInterfaces, setIsRefreshingInterfaces] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const selectedInterface = networkInterfaces.find(
    (ni) => ni.id === settings.broadcastNetworkInterface
  );

  const handleRefreshInterfaces = () => {
    setIsRefreshingInterfaces(true);
    // 模拟刷新网卡列表
    setTimeout(() => {
      setIsRefreshingInterfaces(false);
    }, 1000);
  };

  const handleSettingChange = <K extends keyof SystemSettings>(
    key: K,
    value: SystemSettings[K]
  ) => {
    onSettingsChange({ ...settings, [key]: value });
    setHasChanges(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    await new Promise((resolve) => setTimeout(resolve, 500));
    onSave();
    setIsSaving(false);
    setHasChanges(false);
  };

  const getInterfaceIcon = (type: NetworkInterface["type"]) => {
    switch (type) {
      case "ethernet":
        return Cable;
      case "wifi":
        return Wifi;
      case "virtual":
        return Monitor;
      default:
        return Network;
    }
  };

  const getInterfaceTypeLabel = (type: NetworkInterface["type"]) => {
    switch (type) {
      case "ethernet":
        return "有线网络";
      case "wifi":
        return "无线网络";
      case "virtual":
        return "虚拟网卡";
      default:
        return "未知";
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold mb-2">系统设置</h2>
        <p className="text-sm text-muted-foreground">
          配置广播网络、缩略图刷新和其他系统参数
        </p>
      </div>

      {/* 广播网卡选择 */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <Network className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">广播网卡选择</CardTitle>
          </div>
          <CardDescription>
            选择用于屏幕广播的网络接口，选择与学生终端在同一网段的网卡
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label>网络接口</Label>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRefreshInterfaces}
              disabled={isRefreshingInterfaces}
              className="gap-2"
            >
              <RefreshCw className={cn("h-4 w-4", isRefreshingInterfaces && "animate-spin")} />
              刷新
            </Button>
          </div>

          <Select
            value={settings.broadcastNetworkInterface}
            onValueChange={(value) => handleSettingChange("broadcastNetworkInterface", value)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="选择网卡">
                {selectedInterface && (
                  <div className="flex items-center gap-2">
                    {(() => {
                      const Icon = getInterfaceIcon(selectedInterface.type);
                      return <Icon className="h-4 w-4 text-muted-foreground" />;
                    })()}
                    <span>{selectedInterface.name}</span>
                    <span className="text-muted-foreground">({selectedInterface.ip})</span>
                  </div>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {networkInterfaces.map((ni) => {
                const Icon = getInterfaceIcon(ni.type);
                return (
                  <SelectItem key={ni.id} value={ni.id}>
                    <div className="flex items-center gap-3 py-1">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{ni.name}</span>
                          {ni.isDefault && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-primary/10 text-primary rounded">
                              默认
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>{ni.ip}</span>
                          <span className="text-muted-foreground/50">|</span>
                          <span>{getInterfaceTypeLabel(ni.type)}</span>
                        </div>
                      </div>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>

          {selectedInterface && (
            <div className="p-3 bg-secondary/50 rounded-lg space-y-2">
              <div className="text-sm font-medium">当前选择</div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <span className="text-muted-foreground">名称: </span>
                  <span>{selectedInterface.name}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">类型: </span>
                  <span>{getInterfaceTypeLabel(selectedInterface.type)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">IP地址: </span>
                  <span className="font-mono">{selectedInterface.ip}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">MAC地址: </span>
                  <span className="font-mono text-xs">{selectedInterface.mac}</span>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 缩略图刷新频率 */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">缩略图刷新频率</CardTitle>
          </div>
          <CardDescription>
            设置终端屏幕缩略图的刷新间隔，较短的间隔会增加网络流量
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <Label>刷新间隔</Label>
              <span className="text-lg font-semibold text-primary">
                {settings.thumbnailRefreshInterval} 秒
              </span>
            </div>
            <Slider
              value={[settings.thumbnailRefreshInterval]}
              onValueChange={([value]) => handleSettingChange("thumbnailRefreshInterval", value)}
              min={3}
              max={10}
              step={1}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>3秒 (实时)</span>
              <span>10秒 (节省带宽)</span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[3, 5, 7, 10].map((interval) => (
              <Button
                key={interval}
                variant={settings.thumbnailRefreshInterval === interval ? "default" : "outline"}
                size="sm"
                onClick={() => handleSettingChange("thumbnailRefreshInterval", interval)}
                className={cn(
                  "bg-transparent",
                  settings.thumbnailRefreshInterval === interval && "bg-primary text-primary-foreground"
                )}
              >
                {interval}秒
              </Button>
            ))}
          </div>

          <div className="p-3 bg-secondary/50 rounded-lg">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary mt-0.5" />
              <div className="text-sm">
                <p className="font-medium">建议设置</p>
                <p className="text-muted-foreground">
                  {settings.thumbnailRefreshInterval <= 4
                    ? "当前设置适合需要实时监控的场景，但会消耗较多网络资源"
                    : settings.thumbnailRefreshInterval <= 6
                      ? "当前设置在实时性和资源消耗之间取得了良好平衡"
                      : "当前设置适合节省带宽，但屏幕更新会有明显延迟"}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 服务器连接配置 */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">服务器连接配置</CardTitle>
          </div>
          <CardDescription>配置教学管理服务器的连接参数</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="serverAddress">服务器地址</Label>
            <Input
              id="serverAddress"
              value={settings.serverAddress}
              onChange={(e) => handleSettingChange("serverAddress", e.target.value)}
              placeholder="例如: 192.168.1.100:8080"
            />
            <p className="text-xs text-muted-foreground">
              请输入服务器的IP地址或域名，可包含端口号
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="adminUsername">管理员账号</Label>
              <Input
                id="adminUsername"
                value={settings.adminUsername}
                onChange={(e) => handleSettingChange("adminUsername", e.target.value)}
                placeholder="管理员账号"
                autoComplete="username"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="adminPassword">管理员密码</Label>
              <div className="relative">
                <Input
                  id="adminPassword"
                  type={showPassword ? "text" : "password"}
                  value={settings.adminPassword}
                  onChange={(e) => handleSettingChange("adminPassword", e.target.value)}
                  placeholder="管理员密码"
                  autoComplete="current-password"
                  className="pr-10"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </div>
            </div>
          </div>

          <div className="p-3 bg-secondary/50 rounded-lg">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary mt-0.5" />
              <div className="text-sm">
                <p className="font-medium">安全提示</p>
                <p className="text-muted-foreground">
                  管理员凭据将加密保存，用于与服务器建立安全连接
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 广播设置 */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">广播设置</CardTitle>
          </div>
          <CardDescription>配置屏幕广播的组播参数</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="multicastAddress">组播地址</Label>
              <Input
                id="multicastAddress"
                value={settings.multicastAddress}
                onChange={(e) => handleSettingChange("multicastAddress", e.target.value)}
                placeholder="239.1.1.1"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="broadcastPort">广播端口</Label>
              <Input
                id="broadcastPort"
                type="number"
                value={settings.broadcastPort}
                onChange={(e) => handleSettingChange("broadcastPort", Number(e.target.value))}
                placeholder="5004"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 其他设置 */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">其他设置</CardTitle>
          </div>
          <CardDescription>终端扫描和自动连接配置</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="scanTimeout">扫描超时 (秒)</Label>
            <Input
              id="scanTimeout"
              type="number"
              value={settings.scanTimeout}
              onChange={(e) => handleSettingChange("scanTimeout", Number(e.target.value))}
              className="max-w-[200px]"
            />
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <Checkbox
                id="autoScanOnStartup"
                checked={settings.autoScanOnStartup}
                onCheckedChange={(checked) =>
                  handleSettingChange("autoScanOnStartup", checked === true)
                }
              />
              <Label htmlFor="autoScanOnStartup" className="cursor-pointer">
                启动时自动扫描终端
              </Label>
            </div>
            <div className="flex items-center gap-3">
              <Checkbox
                id="autoReconnect"
                checked={settings.autoReconnect}
                onCheckedChange={(checked) =>
                  handleSettingChange("autoReconnect", checked === true)
                }
              />
              <Label htmlFor="autoReconnect" className="cursor-pointer">
                自动重连离线终端
              </Label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 保存按钮 */}
      <div className="flex items-center justify-between pt-4 border-t border-border">
        <div className="text-sm text-muted-foreground">
          {hasChanges ? "您有未保存的更改" : "所有更改已保存"}
        </div>
        <Button onClick={handleSave} disabled={isSaving || !hasChanges} className="gap-2">
          {isSaving ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {isSaving ? "保存中..." : "保存设置"}
        </Button>
      </div>
    </div>
  );
}
