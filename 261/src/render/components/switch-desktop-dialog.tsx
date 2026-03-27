"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Monitor, CheckCircle2 } from "lucide-react";
import type { DesktopProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

interface SwitchDesktopDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boundDesktops: DesktopProfile[];
  currentDesktopId?: string;
  onConfirm: (desktopId: string) => void;
  selectedCount: number;
}

export function SwitchDesktopDialog({
  open,
  onOpenChange,
  boundDesktops,
  currentDesktopId,
  onConfirm,
  selectedCount,
}: SwitchDesktopDialogProps) {
  const [selectedDesktop, setSelectedDesktop] = useState<string>(
    currentDesktopId || ""
  );

  const handleConfirm = () => {
    if (selectedDesktop) {
      onConfirm(selectedDesktop);
      onOpenChange(false);
    }
  };

  const handleCancel = () => {
    setSelectedDesktop(currentDesktopId || "");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>切换课程桌面</DialogTitle>
          <DialogDescription>
            为 {selectedCount} 台选中的终端切换当前桌面
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>已绑定的课程桌面</Label>
            {boundDesktops.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Monitor className="h-12 w-12 mx-auto mb-2 opacity-20" />
                <p>暂无已绑定的桌面</p>
                <p className="text-sm">请先绑定桌面池模板</p>
              </div>
            ) : (
              <RadioGroup
                value={selectedDesktop}
                onValueChange={setSelectedDesktop}
              >
                <ScrollArea className="h-[300px] rounded-md border p-4">
                  <div className="space-y-3">
                    {boundDesktops.map((profile) => {
                      const isSelected = selectedDesktop === profile.id;
                      const isCurrent = currentDesktopId === profile.id;
                      return (
                        <div
                          key={profile.id}
                          className={cn(
                            "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors hover:bg-accent",
                            isSelected && "bg-accent border-primary"
                          )}
                          onClick={() => setSelectedDesktop(profile.id)}
                        >
                          <RadioGroupItem
                            value={profile.id}
                            id={profile.id}
                            className="mt-1"
                          />
                          <div className="flex-1 space-y-1">
                            <div className="flex items-center gap-2">
                              <Monitor className="h-4 w-4 text-primary" />
                              <span className="font-medium">{profile.name}</span>
                              {isCurrent && (
                                <Badge variant="secondary" className="text-xs">
                                  当前桌面
                                </Badge>
                              )}
                              {isSelected && (
                                <CheckCircle2 className="h-4 w-4 text-primary ml-auto" />
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {profile.description}
                            </p>
                            <div className="flex flex-wrap gap-1 mt-2">
                              {profile.applications.slice(0, 3).map((app) => (
                                <Badge key={app} variant="secondary" className="text-xs">
                                  {app}
                                </Badge>
                              ))}
                              {profile.applications.length > 3 && (
                                <Badge variant="secondary" className="text-xs">
                                  +{profile.applications.length - 3}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              </RadioGroup>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleCancel}>
            取消
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={!selectedDesktop || boundDesktops.length === 0}
          >
            确定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
