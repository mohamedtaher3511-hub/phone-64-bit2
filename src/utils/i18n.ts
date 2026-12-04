import { StudioLang } from '../types/android';

export const STUDIO_COPY: Record<
  StudioLang,
  {
    navEmulator: string;
    navBuilder: string;
    navFiles: string;
    navGithub: string;
    buildAndroidBtn: string;
    buildingBtn: string;
    deviceLabel: string;
    orientationPortrait: string;
    orientationLandscape: string;
    scaleLabel: string;
    hardwareControls: string;
    tabSensors: string;
    tabLogcat: string;
    tabBuilder: string;
    powerBtn: string;
    volumeUp: string;
    volumeDown: string;
    rotateBtn: string;
    screenshotBtn: string;
    homeBtn: string;
    backBtn: string;
    recentsBtn: string;
    restartDevice: string;
    batterySection: string;
    batteryLevel: string;
    chargingToggle: string;
    networkSection: string;
    networkType: string;
    airplaneMode: string;
    sendNotification: string;
    locationSection: string;
    sensorsSection: string;
    shakeDevice: string;
    devOverlaySection: string;
    layoutBounds: string;
    pointerLocation: string;
    fpsOverlay: string;
    downloadZip: string;
    openInEmulator: string;
    lastBuiltAt: string;
  }
> = {
  ar: {
    navEmulator: 'المحاكي',
    navBuilder: 'منشئ التطبيق',
    navFiles: 'ملفات المشروع',
    navGithub: 'تصدير GitHub',
    buildAndroidBtn: 'Build an Android app',
    buildingBtn: 'جاري البناء والتشغيل...',
    deviceLabel: 'الجهاز',
    orientationPortrait: 'طولي',
    orientationLandscape: 'عرضي',
    scaleLabel: 'الحجم',
    hardwareControls: 'وحدة التحكم والعتاد',
    tabSensors: 'العتاد والحساسات',
    tabLogcat: 'سجل Logcat',
    tabBuilder: 'إعدادات المشروع',
    powerBtn: 'زر الطاقة (قفل/إيقاظ)',
    volumeUp: 'رفع الصوت',
    volumeDown: 'خفض الصوت',
    rotateBtn: 'تدوير الشاشة',
    screenshotBtn: 'لقطة شاشة',
    homeBtn: 'الرئيسية',
    backBtn: 'رجوع',
    recentsBtn: 'التطبيقات المفتوحة',
    restartDevice: 'إعادة تشغيل النظام',
    batterySection: 'البطارية والطاقة',
    batteryLevel: 'نسبة الشحن',
    chargingToggle: 'متصل بالشاحن (AC)',
    networkSection: 'الشبكة والإشعارات',
    networkType: 'نوع الشبكة الخلوية',
    airplaneMode: 'وضع الطيران',
    sendNotification: 'إرسال إشعار تجريبي للهاتف',
    locationSection: 'الموقع الجغرافي (GPS)',
    sensorsSection: 'مقياس التسارع والحركة',
    shakeDevice: 'هزّ الهاتف (Shake)',
    devOverlaySection: 'أدوات مطور أندرويد',
    layoutBounds: 'عرض حدود العناصر (Layout Bounds)',
    pointerLocation: 'إحداثيات اللمس (Pointer)',
    fpsOverlay: 'عداد الإطارات (FPS)',
    downloadZip: 'تحميل مشروع أندرويد (.zip)',
    openInEmulator: 'تشغيل التطبيق في المحاكي',
    lastBuiltAt: 'آخر بناء ناجح',
  },
  en: {
    navEmulator: 'Emulator',
    navBuilder: 'App Builder',
    navFiles: 'Project Files',
    navGithub: 'GitHub Export',
    buildAndroidBtn: 'Build an Android app',
    buildingBtn: 'Building & Installing...',
    deviceLabel: 'Device',
    orientationPortrait: 'Portrait',
    orientationLandscape: 'Landscape',
    scaleLabel: 'Scale',
    hardwareControls: 'Hardware & Emulator',
    tabSensors: 'Hardware & Sensors',
    tabLogcat: 'Logcat',
    tabBuilder: 'App Config',
    powerBtn: 'Power (Sleep / Wake)',
    volumeUp: 'Volume Up',
    volumeDown: 'Volume Down',
    rotateBtn: 'Rotate Screen',
    screenshotBtn: 'Take Screenshot',
    homeBtn: 'Home',
    backBtn: 'Back',
    recentsBtn: 'Recents',
    restartDevice: 'Reboot AVD',
    batterySection: 'Battery & Power',
    batteryLevel: 'Battery Level',
    chargingToggle: 'AC Charger Connected',
    networkSection: 'Cellular & Push',
    networkType: 'Network Type',
    airplaneMode: 'Airplane Mode',
    sendNotification: 'Dispatch Test Notification',
    locationSection: 'GPS Location',
    sensorsSection: 'Accelerometer & Motion',
    shakeDevice: 'Shake Device',
    devOverlaySection: 'Developer Overlays',
    layoutBounds: 'Show Layout Bounds',
    pointerLocation: 'Pointer Location',
    fpsOverlay: 'FPS Profiler',
    downloadZip: 'Download Android Project (.zip)',
    openInEmulator: 'Launch in Emulator',
    lastBuiltAt: 'Last built',
  },
};
