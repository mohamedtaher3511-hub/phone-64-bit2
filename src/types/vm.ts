export type StudioTab = 'dashboard' | 'hardware' | 'os' | 'console' | 'apk' | 'architecture';

export type VmStatus = 'stopped' | 'booting' | 'running' | 'paused' | 'error';

export type CpuArch = 'aarch64' | 'armv7l';

export type AcceleratorMode = 'kvm' | 'tcg-software' | 'hvf';

export type GuestOsId = 'ubuntu-2404-arm64' | 'alpine-320-arm64' | 'debian-12-arm64' | 'android-15-gsi';

export interface VmConfig {
  name: string;
  uuid: string;
  arch: CpuArch;
  cpuCores: number;
  ramMb: number;
  storageGb: number;
  accelerator: AcceleratorMode;
  guestOs: GuestOsId;
  macAddress: string;
  displayResolution: string;
  enableAudio: boolean;
  enableNetworking: boolean;
  uartBaudRate: number;
}

export interface GuestOsImage {
  id: GuestOsId;
  name: string;
  version: string;
  arch: CpuArch;
  sizeMb: number;
  kernelVersion: string;
  description: string;
  downloadUrl: string;
  checksumSha256: string;
  recommendedRamMb: number;
  isCustom?: boolean;
}

export interface ConsoleLogLine {
  id: string;
  timestamp: string;
  source: 'qemu' | 'kernel' | 'init' | 'user' | 'system';
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
}

export interface ApkBuildState {
  isBuilding: boolean;
  stepIndex: number;
  steps: string[];
  error: string | null;
  lastBuiltTimestamp: string | null;
  arm64ApkSize: string;
  arm32ApkSize: string;
}
