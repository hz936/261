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
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Monitor, Check } from "lucide-react";
import type { DesktopProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

interface BindDesktopDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  desktopProfiles: DesktopProfile[];
  onConfirm: (selectedIds: string[]) => void;
  selectedCount: number;
}

export function BindDesktopDialog({
  open,
  onOpenChange,
  desktopProfiles,
  onConfirm,
  selectedCount,
}: BindDesktopDialogProps) {
  const [selectedDesktops, setSelectedDesktops] = useState<Set<string>>(new Set());

  const toggleDesktop = (id: string) => {
    const newSelection = new Set(selectedDesktops);
    if (newSelection.has(id)) {
      newSelection.delete(id);
    } else {
      newSelection.add(id);
    }
    setSelectedDesktops(newSelection);
  };

  const handleConfirm = () => {
    onConfirm(Array.from(selectedDesktops));
    setSelectedDesktops(new Set());
    onOpenChange(false);
  };

  const handleCancel = () => {
    setSelectedDesktops(new Set());
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>绑定桌面池模板</DialogTitle>
          <DialogDescription>
            为 {selectedCount} 台选中的终端绑定课程桌面，可多选
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>池桌面模板</Label>
            <ScrollArea className="h-[300px] rounded-md border p-4">
              <div className="space-y-3">
                {desktopProfiles.map((profile) => {
                  const isSelected = selectedDesktops.has(profile.id);
                  return (
                    <div
                      key={profile.id}
                      className={cn(
                        "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors hover:bg-accent",
                        isSelected && "bg-accent border-primary"
                      )}
                      onClick={() => toggleDesktop(profile.id)}
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleDesktop(profile.id)}
                        className="mt-1"
                      />
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <Monitor className="h-4 w-4 text-primary" />
                          <span className="font-medium">{profile.name}</span>
                          {isSelected && (
                            <Check className="h-4 w-4 text-primary ml-auto" />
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
          </div>

          {selectedDesktops.size > 0 && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              已选择 <span className="text-foreground font-medium">{selectedDesktops.size}</span> 个桌面模板
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleCancel}>
            取消
          </Button>
          <Button 
            onClick={handleConfirm}
            disabled={selectedDesktops.size === 0}
          >
            确定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
