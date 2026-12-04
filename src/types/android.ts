export type StudioLang = 'ar' | 'en';

export type StudioView = 'emulator' | 'builder' | 'files' | 'github';

export type DeviceProfileId = 'pixel-9-pro' | 'galaxy-s24-ultra' | 'foldable-open' | 'compact-phone';

export type AppId =
  | 'home'
  | 'custom-app'
  | 'chrome'
  | 'playstore'
  | 'phone'
  | 'messages'
  | 'maps'
  | 'youtube'
  | 'settings'
  | 'calculator'
  | 'clock'
  | 'camera'
  | 'gallery'
  | 'terminal'
  | 'files'
  | 'notes'
  | 'sketch'
  | 'game2048';

export interface SmsMessage {
  id: string;
  sender: string;
  body: string;
  time: string;
  fromMe: boolean;
}

export interface CallRecord {
  id: string;
  number: string;
  name: string;
  time: string;
  durationSec: number;
  direction: 'outgoing' | 'incoming';
}

export type AppTemplateId = 'commerce' | 'fitness' | 'finance' | 'tasks';

export type AndroidPermission =
  | 'android.permission.INTERNET'
  | 'android.permission.CAMERA'
  | 'android.permission.ACCESS_FINE_LOCATION'
  | 'android.permission.POST_NOTIFICATIONS'
  | 'android.permission.USE_BIOMETRIC';

export interface AndroidProjectConfig {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  template: AppTemplateId;
  primaryColor: string;
  useDynamicColor: boolean;
  enableNavigationBar: boolean;
  enableBiometricPrompt: boolean;
  permissions: AndroidPermission[];
}

export interface HardwareState {
  isScreenOn: boolean;
  isLocked: boolean;
  isBooting: boolean;
  powerMenuOpen: boolean;
  orientation: 'portrait' | 'landscape';
  batteryLevel: number;
  isCharging: boolean;
  brightness: number;
  volume: number;
  showVolumeHud: boolean;
  wifiEnabled: boolean;
  wifiNetwork: string;
  cellularType: '5G' | 'LTE' | '3G' | 'Offline';
  signalStrength: number;
  airplaneMode: boolean;
  bluetoothEnabled: boolean;
  flashlightOn: boolean;
  locationEnabled: boolean;
  gpsLat: number;
  gpsLng: number;
  gpsCity: string;
  darkMode: boolean;
  dndEnabled: boolean;
  autoRotate: boolean;
  wallpaper: 'material' | 'dunes';
  accelX: number;
  accelY: number;
  accelZ: number;
  showLayoutBounds: boolean;
  showPointerLocation: boolean;
  showFpsOverlay: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  pid: number;
  level: 'V' | 'D' | 'I' | 'W' | 'E';
  tag: string;
  message: string;
}

export interface NotificationItem {
  id: string;
  appId: AppId;
  appName: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
}

export interface GalleryPhoto {
  id: string;
  src: string;
  caption: string;
  timestamp: string;
  resolution: string;
  kind: 'photo' | 'screenshot';
}

export interface DeviceProfile {
  id: DeviceProfileId;
  name: string;
  manufacturer: string;
  androidVersion: string;
  apiLevel: number;
  resolution: string;
  dpi: string;
  abi: string;
  portraitWidth: number;
  portraitHeight: number;
  bezelRadius: string;
  screenRadius: string;
  cutoutStyle: 'punch-center' | 'punch-small' | 'bezel-top' | 'corner-dot';
  frameFinish: string;
}

export interface BuildProgressState {
  isBuilding: boolean;
  stageIndex: number;
  stages: string[];
  error: string | null;
  lastBuildTime: string | null;
}
