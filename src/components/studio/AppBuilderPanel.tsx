import React from 'react';
import { Hammer, ShieldCheck } from 'lucide-react';
import {
  AndroidPermission,
  AndroidProjectConfig,
  AppTemplateId,
  StudioLang,
} from '../../types/android';

interface AppBuilderPanelProps {
  lang: StudioLang;
  config: AndroidProjectConfig;
  isBuilding: boolean;
  onChange: (patch: Partial<AndroidProjectConfig>) => void;
  onBuildAndRun: () => void;
}

const TEMPLATES: {
  id: AppTemplateId;
  arTitle: string;
  enTitle: string;
  arSub: string;
  enSub: string;
  defaultName: string;
  defaultPkg: string;
}[] = [
  {
    id: 'commerce',
    arTitle: 'متجر إلكتروني (Commerce)',
    enTitle: 'E-Commerce Store',
    arSub: 'بحث، سلة مشتريات، وتحديد موقع التوصيل',
    enSub: 'Product catalog, cart, GPS delivery',
    defaultName: 'Matjar Flow',
    defaultPkg: 'com.droidforge.matjar',
  },
  {
    id: 'fitness',
    arTitle: 'تتبع اللياقة (Fitness)',
    enTitle: 'Fitness & Steps',
    arSub: 'عداد خطوات يتفاعل مع حساس الحركة',
    enSub: 'Step tracker synced to accelerometer',
    defaultName: 'Sehati Tracker',
    defaultPkg: 'com.droidforge.sehati',
  },
  {
    id: 'finance',
    arTitle: 'محفظة مالية (Finance)',
    enTitle: 'Finance Wallet',
    arSub: 'رصيد وتحويلات وقفل بالبصمة',
    enSub: 'Balance, transfers & biometric lock',
    defaultName: 'Mahfazati Wallet',
    defaultPkg: 'com.droidforge.mahfazati',
  },
  {
    id: 'tasks',
    arTitle: 'مهام وملاحظات (Tasks)',
    enTitle: 'Tasks & Notes',
    arSub: 'إدارة المهام اليومية محلياً',
    enSub: 'Local task list with Room DAO code',
    defaultName: 'Daftar Notes',
    defaultPkg: 'com.droidforge.daftar',
  },
];

const SEED_COLORS = ['#0D9488', '#2563EB', '#D97706', '#DC2626', '#4F46E5', '#059669'];

const ALL_PERMISSIONS: { id: AndroidPermission; label: string }[] = [
  { id: 'android.permission.INTERNET', label: 'INTERNET' },
  { id: 'android.permission.CAMERA', label: 'CAMERA' },
  { id: 'android.permission.ACCESS_FINE_LOCATION', label: 'ACCESS_FINE_LOCATION' },
  { id: 'android.permission.POST_NOTIFICATIONS', label: 'POST_NOTIFICATIONS' },
  { id: 'android.permission.USE_BIOMETRIC', label: 'USE_BIOMETRIC' },
];

export const AppBuilderPanel: React.FC<AppBuilderPanelProps> = ({
  lang,
  config,
  isBuilding,
  onChange,
  onBuildAndRun,
}) => {
  const isAr = lang === 'ar';

  const togglePermission = (perm: AndroidPermission) => {
    const exists = config.permissions.includes(perm);
    onChange({
      permissions: exists
        ? config.permissions.filter((p) => p !== perm)
        : [...config.permissions, perm],
    });
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Template Selector */}
      <div className="space-y-2">
        <label className="block font-semibold text-slate-800 dark:text-slate-200">
          {isAr ? 'قالب التطبيق (Jetpack Compose)' : 'App Template (Jetpack Compose)'}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {TEMPLATES.map((tpl) => {
            const active = config.template === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() =>
                  onChange({
                    template: tpl.id,
                    appName: tpl.defaultName,
                    packageName: tpl.defaultPkg,
                  })
                }
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-500 bg-teal-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="font-semibold">{isAr ? tpl.arTitle : tpl.enTitle}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {isAr ? tpl.arSub : tpl.enSub}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* App Identity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
            {isAr ? 'اسم التطبيق' : 'Application Name'}
          </label>
          <input
            type="text"
            value={config.appName}
            onChange={(e) => onChange({ appName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:border-teal-500"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
            {isAr ? 'معرّف الحزمة (Package ID)' : 'Package Name'}
          </label>
          <input
            type="text"
            dir="ltr"
            value={config.packageName}
            onChange={(e) => onChange({ packageName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono focus:outline-none focus:border-teal-500"
          />
        </div>
      </div>

      {/* SDK & Version */}
      <div className="grid grid-cols-3 gap-2.5">
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
            Version
          </label>
          <input
            type="text"
            dir="ltr"
            value={config.versionName}
            onChange={(e) => onChange({ versionName: e.target.value })}
            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
            Min SDK
          </label>
          <select
            value={config.minSdk}
            onChange={(e) => onChange({ minSdk: Number(e.target.value) })}
            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono tabular-nums"
          >
            <option value={24}>API 24 (7.0)</option>
            <option value={26}>API 26 (8.0)</option>
            <option value={29}>API 29 (10)</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
            Target SDK
          </label>
          <select
            value={config.targetSdk}
            onChange={(e) => onChange({ targetSdk: Number(e.target.value) })}
            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono tabular-nums"
          >
            <option value={34}>API 34 (14)</option>
            <option value={35}>API 35 (15)</option>
          </select>
        </div>
      </div>

      {/* Material You Seed Color */}
      <div className="space-y-2">
        <label className="block font-semibold text-slate-800 dark:text-slate-200">
          {isAr ? 'لون الهوية (Material 3 Seed)' : 'Material 3 Primary Color'}
        </label>
        <div className="flex items-center gap-2.5 flex-wrap">
          {SEED_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => onChange({ primaryColor: hex })}
              className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                config.primaryColor === hex
                  ? 'ring-2 ring-offset-2 ring-teal-500 dark:ring-offset-slate-950 scale-110'
                  : 'opacity-85 hover:opacity-100'
              }`}
              style={{ backgroundColor: hex }}
              aria-label={`Select color ${hex}`}
            />
          ))}
        </div>
      </div>

      {/* Feature Flags */}
      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <label className="flex items-center justify-between cursor-pointer text-slate-700 dark:text-slate-300">
          <span>{isAr ? 'شريط التنقل السفلي (NavigationBar)' : 'Material Bottom NavigationBar'}</span>
          <input
            type="checkbox"
            checked={config.enableNavigationBar}
            onChange={(e) => onChange({ enableNavigationBar: e.target.checked })}
            className="w-4 h-4 accent-teal-500 cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between cursor-pointer text-slate-700 dark:text-slate-300">
          <span>{isAr ? 'قفل التطبيق بالبصمة (BiometricPrompt)' : 'Require BiometricPrompt Lock'}</span>
          <input
            type="checkbox"
            checked={config.enableBiometricPrompt}
            onChange={(e) => onChange({ enableBiometricPrompt: e.target.checked })}
            className="w-4 h-4 accent-teal-500 cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between cursor-pointer text-slate-700 dark:text-slate-300">
          <span>{isAr ? 'ألوان النظام الديناميكية (Android 12+)' : 'Material You Dynamic Color'}</span>
          <input
            type="checkbox"
            checked={config.useDynamicColor}
            onChange={(e) => onChange({ useDynamicColor: e.target.checked })}
            className="w-4 h-4 accent-teal-500 cursor-pointer"
          />
        </label>
      </div>

      {/* Manifest Permissions */}
      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-500" />
          <span>{isAr ? 'أذونات AndroidManifest.xml' : 'AndroidManifest Permissions'}</span>
        </div>
        <div className="space-y-1.5" dir="ltr">
          {ALL_PERMISSIONS.map((perm) => (
            <label
              key={perm.id}
              className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 cursor-pointer"
            >
              <span className="font-mono text-[11px]">{perm.label}</span>
              <input
                type="checkbox"
                checked={config.permissions.includes(perm.id)}
                onChange={() => togglePermission(perm.id)}
                className="w-4 h-4 accent-teal-500 cursor-pointer"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Primary Build Action */}
      <button
        type="button"
        disabled={isBuilding}
        onClick={onBuildAndRun}
        className="w-full py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
      >
        <Hammer className="w-4 h-4" />
        <span>
          {isBuilding
            ? isAr
              ? 'جاري تجميع APK وتشغيله...'
              : 'Compiling APK & Installing...'
            : isAr
            ? 'بناء وتشغيل التطبيق في المحاكي'
            : 'Build an Android app & Run'}
        </span>
      </button>
    </div>
  );
};
