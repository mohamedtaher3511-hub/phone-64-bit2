import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { AndroidProjectConfig, StudioLang } from '../../types/android';
import { generateAndroidProjectFiles } from '../../utils/androidProjectGenerator';

interface ProjectFilesPanelProps {
  lang: StudioLang;
  config: AndroidProjectConfig;
  onExportZip: () => void;
}

export const ProjectFilesPanel: React.FC<ProjectFilesPanelProps> = ({
  lang,
  config,
  onExportZip,
}) => {
  const files = useMemo(() => generateAndroidProjectFiles(config), [config]);
  const filePaths = useMemo(() => Object.keys(files), [files]);
  const [selectedPath, setSelectedPath] = useState<string>(() =>
    filePaths.find((p) => p.endsWith('MainActivity.kt')) || filePaths[0]
  );
  const [copied, setCopied] = useState(false);

  const activePath = files[selectedPath] ? selectedPath : filePaths[0];
  const content = files[activePath] || '';
  const isAr = lang === 'ar';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[600px]">
      {/* File Tree */}
      <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col">
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {isAr ? 'هيكل مشروع Android Gradle' : 'Android Gradle Structure'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
              {filePaths.length} files · Kotlin 2.0 + Compose
            </p>
          </div>
        </div>

        <div dir="ltr" className="flex-1 overflow-y-auto emulator-scroll space-y-1">
          {filePaths.map((path) => {
            const active = path === activePath;
            return (
              <button
                key={path}
                type="button"
                onClick={() => setSelectedPath(path)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs font-mono transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-600/15 text-teal-700 dark:text-teal-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span className="truncate">{path}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onExportZip}
          className="mt-4 w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>{isAr ? 'تحميل المشروع كامل (.zip)' : 'Download Full Project (.zip)'}</span>
        </button>
      </div>

      {/* Code Viewer */}
      <div
        dir="ltr"
        className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-4 bg-slate-900/80">
          <span className="font-mono text-xs text-teal-300 truncate">{activePath}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <pre className="flex-1 p-4 overflow-auto emulator-scroll font-mono text-xs leading-relaxed text-slate-200">
          <code>{content}</code>
        </pre>
      </div>
    </div>
  );
};
