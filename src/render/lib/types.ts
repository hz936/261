export type TerminalStatus = "online" | "offline" | "broadcasting" | "locked";

export interface Terminal {
  id: string;
  name: string;
  ip: string;
  mac: string;
  status: TerminalStatus;
  classroom: string;
  lastSeen: Date;
  thumbnail?: string;
  thumbnailUpdatedAt?: Date;
  currentDesktop?: string;
  cpuUsage?: number;
  memoryUsage?: number;
}

export interface ThumbnailReport {
  terminalId: string;
  thumbnail: string;
  timestamp: Date;
  width: number;
  height: number;
}

export interface Classroom {
  id: string;
  name: string;
  building: string;
  floor: number;
  terminalCount: number;
}

export interface ScheduleItem {
  id: string;
  courseName: string;
  teacher: string;
  classroom: string;
  startTime: string;
  endTime: string;
  dayOfWeek: number;
  desktopProfile: string;
  // New fields for recurring schedules
  startDate?: Date;
  endDate?: Date;
  recurringDays?: number[]; // Array of day numbers for recurring schedules
  duration?: number; // in minutes
  delay?: number; // delay in minutes
  speed?: number; // speed setting
}

export interface DesktopProfile {
  id: string;
  name: string;
  description: string;
  icon: string;
  applications: string[];
}

export interface BroadcastSession {
  id: string;
  teacherTerminal: string;
  targetTerminals: string[];
  startTime: Date;
  multicastAddress: string;
  port: number;
  status: "active" | "paused" | "stopped";
}

export interface NetworkInterface {
  id: string;
  name: string;
  ip: string;
  mac: string;
  type: "ethernet" | "wifi" | "virtual";
  isDefault: boolean;
}

export interface SystemSettings {
  broadcastNetworkInterface: string;
  thumbnailRefreshInterval: number;
  multicastAddress: string;
  broadcastPort: number;
  scanTimeout: number;
  autoScanOnStartup: boolean;
  autoReconnect: boolean;
  serverAddress: string;
  adminUsername: string;
  adminPassword: string;
}
