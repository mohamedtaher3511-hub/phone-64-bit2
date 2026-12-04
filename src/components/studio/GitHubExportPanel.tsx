import React, { useState } from 'react';
import { Check, Copy, Download, FolderGit2, Play } from 'lucide-react';
import { AndroidProjectConfig, StudioLang } from '../../types/android';

interface GitHubExportPanelProps {
  lang: StudioLang;
  config: AndroidProjectConfig;
  onExportZip: () => void;
  onOpenEmulator: () => void;
}

export const GitHubExportPanel: React.FC<GitHubExportPanelProps> = ({
  lang,
  config,
  onExportZip,
  onOpenEmulator,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const isAr = lang === 'ar';

  const gitCommands = `git init
git add .
git commit -m "Initial ${config.appName} Android Compose project"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/${config.appName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}.git
git push -u origin main`;

  const copyCommands = async () => {
    await navigator.clipboard.writeText(gitCommands);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {isAr
                ? 'تحويل المشروع إلى تطبيق أندرويد (.APK) عبر GitHub'
                : 'Convert Project to Android APK via GitHub Actions'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? 'يحتوي ملف الـ ZIP المُصدَّر على كود Kotlin و Jetpack Compose كامل مع ملف GitHub Actions لبناء ملف APK تلقائياً في السحابة دون الحاجة لتثبيت Android Studio.'
                : 'The exported ZIP includes full Kotlin + Jetpack Compose source files and a pre-configured GitHub Actions workflow that compiles a downloadable .apk automatically.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenEmulator}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isAr ? 'اختبار في المحاكي' : 'Test in Emulator'}</span>
            </button>
            <button
              type="button"
              onClick={onExportZip}
              className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isAr ? 'تحميل مشروع GitHub (.zip)' : 'Download GitHub ZIP'}</span>
            </button>
          </div>
        </div>

        {/* Metadata strip (no pills!) */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
          <span className="font-semibold text-slate-800 dark:text-slate-200">{config.appName}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{config.packageName}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">Target API {config.targetSdk}</span>
          <span aria-hidden="true">·</span>
          <span>Gradle 8.9 + AGP 8.7.2</span>
        </div>
      </div>

      {/* 3 Steps */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            step: '01',
            title: isAr ? 'حمّل وفك ضغط المشروع' : 'Download & Unzip',
            desc: isAr
              ? 'اضغط على زر التحميل لتحصل على مجلد أندرويد جاهز يضم ملفات Gradle و Kotlin وملف الـ Workflow.'
              : 'Click Download ZIP to get the complete Android Gradle folder including .github/workflows/android-apk.yml.',
          },
          {
            step: '02',
            title: isAr ? 'ارفع الملفات إلى GitHub' : 'Push to GitHub',
            desc: isAr
              ? 'أنشئ مستودعاً جديداً على GitHub وارفع إليه الملفات عبر الأوامر بالأسفل أو عبر السحب والإفلات.'
              : 'Create a new repository on GitHub and push the unzipped project files to your main branch.',
          },
          {
            step: '03',
            title: isAr ? 'حمّل ملف الـ APK الجاهز' : 'Download Built APK',
            desc: isAr
              ? 'افتح تبويب Actions في مستودعك، وبعد انتهاء البناء حمّل app-debug.apk وثبّته على أي هاتف أندرويد.'
              : 'Open the Actions tab in GitHub, wait ~2 minutes for Build Android APK, and download the APK artifact.',
          },
        ].map((item) => (
          <div
            key={item.step}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
          >
            <div className="font-mono text-xs font-bold text-teal-600 dark:text-teal-400">
              {item.step}.
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {item.desc}
            </p>
          </div>
        ))}
      </div>

      {/* Git Push Snippet */}
      <div
        dir="ltr"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
            <FolderGit2 className="w-4 h-4 text-teal-400" />
            <span>Terminal · Push to GitHub</span>
          </div>
          <button
            type="button"
            onClick={copyCommands}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
          >
            {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCmd ? 'Copied' : 'Copy commands'}</span>
          </button>
        </div>
        <pre className="p-4 font-mono text-xs text-emerald-300 overflow-x-auto leading-relaxed">
          <code>{gitCommands}</code>
        </pre>
      </div>
    </div>
  );
};
