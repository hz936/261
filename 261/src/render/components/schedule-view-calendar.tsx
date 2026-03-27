"use client";

import { useState, useMemo } from "react";
import type { ScheduleItem, DesktopProfile, Classroom } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronLeft, ChevronRight, Plus, Edit2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScheduleViewCalendarProps {
  schedule: ScheduleItem[];
  desktopProfiles: DesktopProfile[];
  classrooms: Classroom[];
  onApplyDesktop: (scheduleId: string) => void;
  onAddSchedule: (schedule: Omit<ScheduleItem, "id">) => void;
  onEditSchedule?: (schedule: ScheduleItem) => void;
  onDeleteSchedule?: (scheduleId: string) => void;
}

const weekDays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const timeSlots = [
  "06:00", "07:00", "08:00", "09:00", "10:00", "11:00",
  "12:00", "13:00", "14:00", "15:00", "16:00", "17:00",
  "18:00", "19:00", "20:00", "21:00"
];

type ViewMode = "month" | "week" | "day";

export function ScheduleViewCalendar({
  schedule,
  desktopProfiles,
  classrooms,
  onApplyDesktop,
  onAddSchedule,
  onEditSchedule,
  onDeleteSchedule,
}: ScheduleViewCalendarProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const [selectedClassroom, setSelectedClassroom] = useState<string>(
    classrooms[0]?.id || ""
  );
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>("08:00");
  const [selectedSchedule, setSelectedSchedule] = useState<ScheduleItem | null>(null);
  const [selectedSchedules, setSelectedSchedules] = useState<Set<string>>(new Set());

  const [newSchedule, setNewSchedule] = useState({
    courseName: "",
    desktopProfile: "",
    recurringDays: [] as number[],
    startTime: "06:00",
    endTime: "",
    duration: 3,
    delay: 3,
    speed: 0,
  });

  const [editSchedule, setEditSchedule] = useState<ScheduleItem | null>(null);

  // Get week dates
  const weekDates = useMemo(() => {
    const start = new Date(currentDate);
    const day = start.getDay();
    const diff = start.getDate() - day + (day === 0 ? -6 : 1);
    start.setDate(diff);
    start.setHours(0, 0, 0, 0);

    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      return date;
    });
  }, [currentDate]);

  const weekRange = useMemo(() => {
    const start = weekDates[0];
    const end = weekDates[6];
    return `${start.getMonth() + 1}月 ${start.getDate()} — ${end.getDate()} ${start.getFullYear()}`;
  }, [weekDates]);

  // Get month calendar dates (including leading/trailing days to fill complete weeks)
  const monthDates = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    // Monday-based: getDay() 0=Sun→offset 6, 1=Mon→offset 0, ...
    let startOffset = firstDay.getDay() - 1;
    if (startOffset < 0) startOffset = 6;

    const startDate = new Date(firstDay);
    startDate.setDate(firstDay.getDate() - startOffset);

    // End on Sunday
    const endDate = new Date(lastDay);
    const endDayOfWeek = lastDay.getDay();
    if (endDayOfWeek !== 0) {
      endDate.setDate(lastDay.getDate() + (7 - endDayOfWeek));
    }

    const dates: Date[] = [];
    const cur = new Date(startDate);
    while (cur <= endDate) {
      dates.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return dates;
  }, [currentDate]);

  const monthRange = useMemo(() => {
    return `${currentDate.getFullYear()}年${currentDate.getMonth() + 1}月`;
  }, [currentDate]);

  // Navigate weeks
  const goToPreviousWeek = () => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() - 7);
    setCurrentDate(newDate);
  };

  const goToNextWeek = () => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + 7);
    setCurrentDate(newDate);
  };

  // Navigate months
  const goToPreviousMonth = () => {
    const newDate = new Date(currentDate);
    newDate.setMonth(newDate.getMonth() - 1);
    setCurrentDate(newDate);
  };

  const goToNextMonth = () => {
    const newDate = new Date(currentDate);
    newDate.setMonth(newDate.getMonth() + 1);
    setCurrentDate(newDate);
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  // Handle schedule cell click
  const handleCellClick = (date: Date, timeSlot: string) => {
    setSelectedDate(date);
    setSelectedTimeSlot(timeSlot);
    setNewSchedule({
      courseName: "",
      desktopProfile: "",
      recurringDays: [],
      startTime: timeSlot,
      endTime: "",
      duration: 3,
      delay: 3,
      speed: 0,
    });
    setIsAddDialogOpen(true);
  };

  // Handle recurring day toggle
  const toggleRecurringDay = (dayIndex: number) => {
    setNewSchedule((prev) => ({
      ...prev,
      recurringDays: prev.recurringDays.includes(dayIndex)
        ? prev.recurringDays.filter((d) => d !== dayIndex)
        : [...prev.recurringDays, dayIndex],
    }));
  };

  // Handle add schedule
  const handleAddSchedule = () => {
    if (newSchedule.courseName && newSchedule.desktopProfile && selectedDate) {
      onAddSchedule({
        courseName: newSchedule.courseName,
        teacher: "",
        classroom: selectedClassroom,
        startTime: newSchedule.startTime,
        endTime: newSchedule.endTime,
        dayOfWeek: selectedDate.getDay() || 7,
        desktopProfile: newSchedule.desktopProfile,
        recurringDays: newSchedule.recurringDays,
        duration: newSchedule.duration,
        delay: newSchedule.delay,
        speed: newSchedule.speed,
      });
      setIsAddDialogOpen(false);
      setNewSchedule({
        courseName: "",
        desktopProfile: "",
        recurringDays: [],
        startTime: "06:00",
        endTime: "",
        duration: 3,
        delay: 3,
        speed: 0,
      });
    }
  };

  // Handle edit schedule
  const handleEditSchedule = () => {
    if (editSchedule && editSchedule.courseName && editSchedule.desktopProfile) {
      onEditSchedule?.(editSchedule);
      setIsEditDialogOpen(false);
      setEditSchedule(null);
    }
  };

  // Handle delete schedule
  const handleDeleteSchedule = () => {
    if (selectedSchedules.size > 0) {
      if (confirm(`确定要删除选中的 ${selectedSchedules.size} 个课程安排吗？`)) {
        selectedSchedules.forEach(scheduleId => {
          onDeleteSchedule?.(scheduleId);
        });
        setSelectedSchedules(new Set());
      }
    } else {
      alert("请先选择要删除的课程安排");
    }
  };

  // Handle clear all schedules
  const handleClearAll = () => {
    if (schedule.length > 0) {
      if (confirm("确定要清空所有课程安排吗？此操作不可撤销。")) {
        schedule.forEach(item => {
          onDeleteSchedule?.(item.id);
        });
      }
    } else {
      alert("当前没有课程安排可清空");
    }
  };

  // Toggle schedule selection
  const toggleScheduleSelection = (scheduleId: string) => {
    const newSelected = new Set(selectedSchedules);
    if (newSelected.has(scheduleId)) {
      newSelected.delete(scheduleId);
    } else {
      newSelected.add(scheduleId);
    }
    setSelectedSchedules(newSelected);
  };

  // Start editing a schedule
  const startEditingSchedule = (scheduleItem: ScheduleItem) => {
    setEditSchedule({ ...scheduleItem });
    setIsEditDialogOpen(true);
  };

  // Get schedules for a specific date and time
  const getSchedulesForCell = (date: Date, timeSlot: string) => {
    const dayOfWeek = date.getDay() || 7;
    return schedule.filter(
      (item) =>
        item.classroom === selectedClassroom &&
        item.dayOfWeek === dayOfWeek &&
        item.startTime === timeSlot
    );
  };

  const todayString = new Date().toDateString();

  return (
    <div className="space-y-4">
      {/* Header with tabs */}
      <div className="border-b">
        <div className="flex items-center gap-1 -mb-px">
          
          <Button
            variant="ghost"
            className={cn(
              "rounded-none border-b-2 border-primary px-6 py-3",
              "bg-background"
            )}
          >
            桌面池调度
          </Button>
        {/*
          <Button
            variant="ghost"
            className={cn(
              "rounded-none border-b-2 border-transparent px-6 py-3",
              "hover:bg-secondary/50"
            )}
          >
            任务管理
          </Button>
        */}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
       {/* <div className="flex items-center gap-2">
          <Label className="text-sm whitespace-nowrap">当前调度表:</Label>
          <Select value={selectedClassroom} onValueChange={setSelectedClassroom}>
            <SelectTrigger className="w-40">
              <SelectValue />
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
        */}

        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsAddDialogOpen(true)}
          className="gap-2 bg-transparent"
        >
          新增课程表
        </Button>
        <Button 
          variant="outline" 
          size="sm" 
          className="gap-2 bg-transparent"
          onClick={() => {
            if (selectedSchedules.size === 1) {
              const scheduleId = Array.from(selectedSchedules)[0];
              const scheduleItem = schedule.find(item => item.id === scheduleId);
              if (scheduleItem) {
                startEditingSchedule(scheduleItem);
              }
            } else {
              alert(selectedSchedules.size === 0 ? "请先选择一个课程安排进行编辑" : "只能编辑单个课程安排");
            }
          }}
        >
          <Edit2 className="h-4 w-4" />
          编辑
        </Button>
        <Button 
          variant="outline" 
          size="sm" 
          className="gap-2 bg-transparent"
          onClick={handleClearAll}
        >
          清空
        </Button>
        <Button 
          variant="outline" 
          size="sm" 
          className="gap-2 bg-transparent"
          onClick={handleDeleteSchedule}
        >
          <Trash2 className="h-4 w-4" />
          删除
        </Button>

        <div className="flex-1" />

        {/* Navigation */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={viewMode === "month" ? goToPreviousMonth : goToPreviousWeek}
            className="h-8 w-8 bg-transparent"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={goToToday} className="bg-transparent">
            今天
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={viewMode === "month" ? goToNextMonth : goToNextWeek}
            className="h-8 w-8 bg-transparent"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Date range display */}
      <div className="text-center text-lg font-semibold">
        {viewMode === "month" ? monthRange : weekRange}
      </div>

      {/* View mode selector */}
      <div className="flex justify-end gap-1">
        <Button
          variant={viewMode === "month" ? "default" : "outline"}
          size="sm"
          onClick={() => setViewMode("month")}
        >
          月
        </Button>
        <Button
          variant={viewMode === "week" ? "default" : "outline"}
          size="sm"
          onClick={() => setViewMode("week")}
        >
          周
        </Button>
        <Button
          variant={viewMode === "day" ? "default" : "outline"}
          size="sm"
          onClick={() => setViewMode("day")}
        >
          日
        </Button>
      </div>

      {/* Month Calendar Grid */}
      {viewMode === "month" && (
        <Card className="overflow-hidden">
          <div className="min-w-[700px]">
            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b bg-secondary/30">
              {weekDays.map((day) => (
                <div key={day} className="p-2 text-center text-sm font-medium border-r last:border-r-0">
                  {day}
                </div>
              ))}
            </div>

            {/* Month Day Cells */}
            <div className="grid grid-cols-7">
              {monthDates.map((date, index) => {
                const isCurrentMonth = date.getMonth() === currentDate.getMonth();
                const isToday = date.toDateString() === todayString;
                const dayOfWeek = date.getDay() || 7;
                const daySchedules = schedule.filter(
                  (item) => item.classroom === selectedClassroom && item.dayOfWeek === dayOfWeek
                );

                return (
                  <div
                    key={index}
                    className={cn(
                      "min-h-[110px] p-1.5 border-r border-b last:border-r-0 cursor-pointer hover:bg-secondary/20 transition-colors",
                      !isCurrentMonth && "bg-secondary/10",
                      isToday && "bg-primary/5"
                    )}
                    onClick={() => {
                      setSelectedDate(date);
                      setSelectedTimeSlot("08:00");
                      setNewSchedule({
                        courseName: "",
                        desktopProfile: "",
                        recurringDays: [],
                        startTime: "08:00",
                        endTime: "",
                        duration: 3,
                        delay: 3,
                        speed: 0,
                      });
                      setIsAddDialogOpen(true);
                    }}
                  >
                    {/* Day number */}
                    <div
                      className={cn(
                        "text-sm font-medium mb-1 w-6 h-6 flex items-center justify-center rounded-full",
                        isToday && "bg-primary text-primary-foreground",
                        !isToday && !isCurrentMonth && "text-muted-foreground",
                      )}
                    >
                      {date.getDate()}
                    </div>

                    {/* Schedule chips */}
                    <div className="space-y-0.5">
                      {daySchedules.slice(0, 3).map((item) => {
                        const isSelected = selectedSchedules.has(item.id);
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "text-[10px] px-1.5 py-0.5 rounded truncate cursor-pointer transition-colors",
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : "bg-primary/10 text-primary hover:bg-primary/20"
                            )}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleScheduleSelection(item.id);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              startEditingSchedule(item);
                            }}
                          >
                            {item.startTime} {item.courseName}
                          </div>
                        );
                      })}
                      {daySchedules.length > 3 && (
                        <div className="text-[10px] text-muted-foreground px-1">
                          +{daySchedules.length - 3} 更多
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {/* Week Calendar Grid */}
      {viewMode !== "month" && (
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[800px]">
            <div className="max-h-[600px] overflow-y-auto">
              <div className="min-w-full">
                {/* Header Row */}
                <div className="grid grid-cols-8 border-b bg-secondary/30 sticky top-0 z-10">
                  <div className="p-2 border-r" />
                  {weekDates.map((date, index) => (
                    <div
                      key={index}
                      className={cn(
                        "p-2 text-center font-medium border-r last:border-r-0",
                        date.toDateString() === todayString && "bg-primary/10 text-primary"
                      )}
                    >
                      <div className="text-xs text-muted-foreground">{weekDays[index]}</div>
                      <div className="text-sm">
                        {date.getMonth() + 1}/{date.getDate()}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Time Rows */}
                <div className="divide-y">
                  {timeSlots.map((timeSlot) => (
                    <div key={timeSlot} className="grid grid-cols-8 min-h-[60px]">
                      {/* Time Label */}
                      <div className="p-2 border-r text-sm text-muted-foreground bg-secondary/20 flex items-start justify-end pr-3">
                        {timeSlot}
                      </div>

                      {/* Day Cells */}
                      {weekDates.map((date, index) => {
                        const schedules = getSchedulesForCell(date, timeSlot);
                        const isToday = date.toDateString() === todayString;
                        return (
                          <div
                            key={index}
                            className={cn(
                              "p-1 border-r last:border-r-0 cursor-pointer hover:bg-secondary/30 transition-colors",
                              isToday && "bg-primary/5"
                            )}
                            onClick={() => handleCellClick(date, timeSlot)}
                          >
                            {schedules.map((item) => {
                              const profile = desktopProfiles.find((p) => p.id === item.desktopProfile);
                              const isSelected = selectedSchedules.has(item.id);
                              return (
                                <div
                                  key={item.id}
                                  className={cn(
                                    "text-xs p-1.5 rounded border mb-1 cursor-pointer transition-all",
                                    isSelected
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : "bg-primary/10 text-primary border-primary/20"
                                  )}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleScheduleSelection(item.id);
                                  }}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    startEditingSchedule(item);
                                  }}
                                >
                                  <div className="font-medium truncate">{item.courseName}</div>
                                  <div className="text-[10px] opacity-80 truncate">{profile?.name}</div>
                                  {isSelected && (
                                    <div className="absolute top-1 right-1 w-2 h-2 bg-primary-foreground rounded-full"></div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>
      )}

      {/* Add/Edit Schedule Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selectedDate
                ? `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}-${String(selectedDate.getDate()).padStart(2, "0")}`
                : "新增调度"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="courseName">
                课程: <span className="text-destructive">*</span>
              </Label>
              <Input
                id="courseName"
                value={newSchedule.courseName}
                onChange={(e) =>
                  setNewSchedule((prev) => ({ ...prev, courseName: e.target.value }))
                }
                placeholder="输入课程名称"
              />
            </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>
                桌面池: <span className="text-destructive">*</span>
              </Label>
              <Select
                value={newSchedule.desktopProfile}
                onValueChange={(value) =>
                  setNewSchedule((prev) => ({ ...prev, desktopProfile: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="请选择" />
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


            <div className="space-y-2">
                <Label htmlFor="speed">
                  执行速度（每分钟操作虚拟机数目）: <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-2">
                <Input
                  id="speed"
                  type="number"
                  min="0"
                  value={newSchedule.speed}
                  onChange={(e) =>
                    setNewSchedule((prev) => ({ ...prev, speed: Number(e.target.value) }))
                  }
                />
                <span className="text-sm text-muted-foreground">0不做限制</span>
                 </div>
            </div>
          </div>

            <div className="space-y-2">
              <Label>周期</Label>
              <div className="grid grid-cols-4 gap-2">
                {weekDays.map((day, index) => (
                  <div key={day} className="flex items-center gap-2">
                    <Checkbox
                      id={`day-${index}`}
                      checked={newSchedule.recurringDays.includes(index + 1)}
                      onCheckedChange={() => toggleRecurringDay(index + 1)}
                    />
                    <Label htmlFor={`day-${index}`} className="text-sm font-normal">
                      {day}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startTime">
                  开始时间: <span className="text-destructive">*</span>
                </Label>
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
                <Label htmlFor="duration">
                  提前: <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="duration"
                    type="number"
                    min="1"
                    value={newSchedule.duration}
                    onChange={(e) =>
                      setNewSchedule((prev) => ({
                        ...prev,
                        duration: Number(e.target.value),
                      }))
                    }
                    className="flex-1"
                  />
                  <span className="text-sm text-muted-foreground">分钟</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="endTime">
                  结束时间: <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="endTime"
                  type="time"
                  value={newSchedule.endTime}
                  onChange={(e) =>
                    setNewSchedule((prev) => ({ ...prev, endTime: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="delay">
                  延后: <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="delay"
                    type="number"
                    min="0"
                    value={newSchedule.delay}
                    onChange={(e) =>
                      setNewSchedule((prev) => ({
                        ...prev,
                        delay: Number(e.target.value),
                      }))
                    }
                    className="flex-1"
                  />
                  <span className="text-sm text-muted-foreground">分钟</span>
                </div>
              </div>
            </div>
          </div>
 
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsAddDialogOpen(false)}
              className="bg-transparent"
            >
              取消
            </Button>
            <Button onClick={handleAddSchedule}>确定</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Schedule Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>编辑课程安排</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-courseName">
                课程: <span className="text-destructive">*</span>
              </Label>
              <Input
                id="edit-courseName"
                value={editSchedule?.courseName || ""}
                onChange={(e) =>
                  setEditSchedule(prev => prev ? { ...prev, courseName: e.target.value } : null)
                }
                placeholder="输入课程名称"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>
                  桌面池: <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={editSchedule?.desktopProfile || ""}
                  onValueChange={(value) =>
                    setEditSchedule(prev => prev ? { ...prev, desktopProfile: value } : null)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="请选择" />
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

              <div className="space-y-2">
                <Label htmlFor="edit-speed">
                  执行速度（每分钟操作虚拟机数目）: <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="edit-speed"
                    type="number"
                    min="0"
                    value={editSchedule?.speed || 0}
                    onChange={(e) =>
                      setEditSchedule(prev => prev ? { ...prev, speed: Number(e.target.value) } : null)
                    }
                  />
                  <span className="text-sm text-muted-foreground">0不做限制</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label>周期</Label>
              <div className="grid grid-cols-4 gap-2">
                {weekDays.map((day, index) => (
                  <div key={day} className="flex items-center gap-2">
                    <Checkbox
                      id={`edit-day-${index}`}
                      checked={editSchedule?.recurringDays?.includes(index + 1) || false}
                      onCheckedChange={() => {
                        if (editSchedule) {
                          const dayIndex = index + 1;
                          const newRecurringDays = editSchedule.recurringDays?.includes(dayIndex)
                            ? editSchedule.recurringDays.filter(d => d !== dayIndex)
                            : [...(editSchedule.recurringDays || []), dayIndex];
                          setEditSchedule({ ...editSchedule, recurringDays: newRecurringDays });
                        }
                      }}
                    />
                    <Label htmlFor={`edit-day-${index}`} className="text-sm font-normal">
                      {day}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-startTime">
                  开始时间: <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="edit-startTime"
                  type="time"
                  value={editSchedule?.startTime || "06:00"}
                  onChange={(e) =>
                    setEditSchedule(prev => prev ? { ...prev, startTime: e.target.value } : null)
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-duration">
                  提前: <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="edit-duration"
                    type="number"
                    min="1"
                    value={editSchedule?.duration || 3}
                    onChange={(e) =>
                      setEditSchedule(prev => prev ? { 
                        ...prev, 
                        duration: Number(e.target.value) 
                      } : null)
                    }
                    className="flex-1"
                  />
                  <span className="text-sm text-muted-foreground">分钟</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-endTime">
                  结束时间: <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="edit-endTime"
                  type="time"
                  value={editSchedule?.endTime || ""}
                  onChange={(e) =>
                    setEditSchedule(prev => prev ? { ...prev, endTime: e.target.value } : null)
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-delay">
                  延后: <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="edit-delay"
                    type="number"
                    min="0"
                    value={editSchedule?.delay || 3}
                    onChange={(e) =>
                      setEditSchedule(prev => prev ? { 
                        ...prev, 
                        delay: Number(e.target.value) 
                      } : null)
                    }
                    className="flex-1"
                  />
                  <span className="text-sm text-muted-foreground">分钟</span>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsEditDialogOpen(false);
                setEditSchedule(null);
              }}
              className="bg-transparent"
            >
              取消
            </Button>
            <Button onClick={handleEditSchedule}>保存修改</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
