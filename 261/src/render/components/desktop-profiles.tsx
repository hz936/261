"use client";

import React from "react"

import type { DesktopProfile } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Monitor, Code, Palette, FileText, Upload, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface DesktopProfilesProps {
  profiles: DesktopProfile[];
  selectedProfile: string | null;
  onSelectProfile: (id: string) => void;
  onApplyToSelected: (profileId: string) => void;
  hasSelectedTerminals: boolean;
}

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Monitor,
  Code,
  Palette,
  FileText,
};

export function DesktopProfiles({
  profiles,
  selectedProfile,
  onSelectProfile,
  onApplyToSelected,
  hasSelectedTerminals,
}: DesktopProfilesProps) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">桌面配置</h2>
          <p className="text-sm text-muted-foreground">
            选择桌面配置并应用到终端
          </p>
        </div>
        {selectedProfile && hasSelectedTerminals && (
          <Button onClick={() => onApplyToSelected(selectedProfile)} className="gap-2">
            <Upload className="h-4 w-4" />
            应用到选中终端
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {profiles.map((profile) => {
          const Icon = iconMap[profile.icon] || Monitor;
          const isSelected = selectedProfile === profile.id;

          return (
            <Card
              key={profile.id}
              className={cn(
                "p-4 cursor-pointer transition-all hover:border-primary/50",
                isSelected && "border-primary ring-1 ring-primary/30"
              )}
              onClick={() => onSelectProfile(profile.id)}
            >
              <div className="flex items-start justify-between mb-3">
                <div
                  className={cn(
                    "h-10 w-10 rounded-lg flex items-center justify-center",
                    isSelected ? "bg-primary text-primary-foreground" : "bg-muted"
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
                {isSelected && (
                  <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center">
                    <Check className="h-4 w-4 text-primary-foreground" />
                  </div>
                )}
              </div>
              <h3 className="font-semibold mb-1">{profile.name}</h3>
              <p className="text-sm text-muted-foreground mb-3">
                {profile.description}
              </p>
              <div className="flex flex-wrap gap-1">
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
            </Card>
          );
        })}
      </div>
    </div>
  );
}
