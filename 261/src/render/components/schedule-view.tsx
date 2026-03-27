"use client";

import { useState } from "react";
import type { ScheduleItem, DesktopProfile, Classroom } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Clock, User, Monitor, Plus, Play } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScheduleViewProps {
  schedule: ScheduleItem[];
  desktopProfiles: DesktopProfile[];
  classrooms: Classroom[];
  onApplyDesktop: (scheduleId: string) => void;
  onAddSchedule: (schedule: Omit<ScheduleItem, "id">) => void;
}

const dayNames = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export function ScheduleView({
  schedule,
  desktopProfiles,
  classrooms,
  onApplyDesktop,
  onAddSchedule,
}: ScheduleViewProps) {
  const [selectedDay, setSelectedDay] = useState(1);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newSchedule, setNewSchedule] = useState({
    courseName: "",
    teacher: "",
    classroom: "",
    startTime: "08:00",
    endTime: "09:40",
    desktopProfile: "",
  });

  const daySchedule = schedule.filter((item) => item.dayOfWeek === selectedDay);

  const getDesktopProfile = (id: string) =>
    desktopProfiles.find((p) => p.id === id);
  const getClassroom = (id: string) => classrooms.find((c) => c.id === id);

  const handleAddSchedule = () => {
    if (newSchedule.courseName && newSchedule.classroom && newSchedule.desktopProfile) {
      onAddSchedule({
        ...newSchedule,
        dayOfWeek: selectedDay,
      });
      setIsAddDialogOpen(false);
      setNewSchedule({
        courseName: "",
        teacher: "",
        classroom: "",
        startTime: "08:00",
        endTime: "09:40",
        desktopProfile: "",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Day Selector */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {dayNames.map((day, index) => (
          <Button
            key={day}
            variant={selectedDay === index + 1 ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedDay(index + 1)}
            className="flex-shrink-0"
          >
            {day}
          </Button>
        ))}
        <div className="flex-1" />
        <Button size="sm" onClick={() => setIsAddDialogOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" />
          添加课程
        </Button>
      </div>

      {/* Schedule List */}
      <div className="space-y-3">
        {daySchedule.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-muted-foreground">当天没有安排课程</p>
          </Card>
        ) : (
          daySchedule.map((item) => {
            const profile = getDesktopProfile(item.desktopProfile);
            const classroom = getClassroom(item.classroom);

            return (
              <Card key={item.id} className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="font-semibold truncate">{item.courseName}</h3>
                      <Badge variant="secondary" className="flex-shrink-0">
                        {profile?.name || "未指定桌面"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />
                        <span>
                          {item.startTime} - {item.endTime}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <User className="h-4 w-4" />
                        <span>{item.teacher}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Monitor className="h-4 w-4" />
                        <span>{classroom?.name || "未指定教室"}</span>
                      </div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => onApplyDesktop(item.id)}
                    className="gap-2 flex-shrink-0"
                  >
                    <Play className="h-4 w-4" />
                    应用桌面
                  </Button>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Add Schedule Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>添加课程安排</DialogTitle>
            <DialogDescription>
              为 {dayNames[selectedDay - 1]} 添加新的课程安排
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="courseName">课程名称</Label>
              <Input
                id="courseName"
                value={newSchedule.courseName}
                onChange={(e) =>
                  setNewSchedule((prev) => ({ ...prev, courseName: e.target.value }))
                }
                placeholder="输入课程名称"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="teacher">授课教师</Label>
              <Input
                id="teacher"
                value={newSchedule.teacher}
                onChange={(e) =>
                  setNewSchedule((prev) => ({ ...prev, teacher: e.target.value }))
                }
                placeholder="输入教师姓名"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startTime">开始时间</Label>
                <Input
                  id="startTime"
                  type="time"
                  value={newSchedule.startTime}
                  onChange={(e) =>
                    setNewSchedule((prev) => ({ ...prev, startTime: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endTime">结束时间</Label>
                <Input
                  id="endTime"
                  type="time"
                  value={newSchedule.endTime}
                  onChange={(e) =>
                    setNewSchedule((prev) => ({ ...prev, endTime: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>教室</Label>
              <Select
                value={newSchedule.classroom}
                onValueChange={(value) =>
                  setNewSchedule((prev) => ({ ...prev, classroom: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择教室" />
                </SelectTrigger>
                <SelectContent>
                  {classrooms.map((classroom) => (
                    <SelectItem key={classroom.id} value={classroom.id}>
                      {classroom.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>桌面配置</Label>
              <Select
                value={newSchedule.desktopProfile}
                onValueChange={(value) =>
                  setNewSchedule((prev) => ({ ...prev, desktopProfile: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择桌面配置" />
                </SelectTrigger>
                <SelectContent>
                  {desktopProfiles.map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleAddSchedule}>添加</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
