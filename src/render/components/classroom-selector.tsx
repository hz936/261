"use client";

import type { Classroom } from "@/lib/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Building } from "lucide-react";

interface ClassroomSelectorProps {
  classrooms: Classroom[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export function ClassroomSelector({
  classrooms,
  selectedId,
  onSelect,
}: ClassroomSelectorProps) {
  return (
    <Select
      value={selectedId || "all"}
      onValueChange={(value) => onSelect(value === "all" ? null : value)}
    >
      <SelectTrigger className="w-[200px]">
        <Building className="h-4 w-4 mr-2 text-muted-foreground" />
        <SelectValue placeholder="选择教室" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">全部教室</SelectItem>
        {classrooms.map((classroom) => (
          <SelectItem key={classroom.id} value={classroom.id}>
            {classroom.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
