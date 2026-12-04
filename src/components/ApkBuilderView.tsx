import React, { useState } from 'react';
import { Check, CheckCircle2, Download, FileCode, FolderGit2, ShieldCheck } from 'lucide-react';
import { ApkBuildState, VmConfig } from '../types/vm';
import { downloadApkProjectZip, generateVirtualPhoneAndroidProject } from '../utils/apkGenerator';

interface ApkBuilderViewProps {
  config: VmConfig;
  buildState: ApkBuildState;
  onStartBuild: () => void;
}

export const ApkBuilderView: React.FC<ApkBuilderViewProps> = ({ config, buildState }) => {
  const [selectedFile, setSelectedFile] = useState<string>('.github/workflows/build-apks.yml');
  const [copied, setCopied] = useState(false);

  const files = generateVirtualPhoneAndroidProject(config);
  const filePaths = Object.keys(files);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(files[selectedFile] || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-teal-400 text-xs font-mono font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>GitHub Actions Native QEMU 9.1 CI/CD Pipeline</span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">
            ARM64 & ARM32 Native QEMU Android APK Builder
          </h2>
          <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Real APKs cannot be compiled inside a browser tab. Export this complete Gradle + Android NDK project and push it to GitHub Actions to cross-compile official{' '}
            <span className="font-mono text-teal-300">QEMU 9.1.0 (aarch64-softmmu)</span> into{' '}
            <span className="font-mono text-teal-300">DroidForge-Pro-arm64-v8a.apk</span> and{' '}
            <span className="font-mono text-teal-300">DroidForge-Pro-armeabi-v7a.apk</span>.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => downloadApkProjectZip(config)}
            className="px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer shadow-lg shadow-teal-900/30 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download Real Android NDK Project ZIP</span>
          </button>
        </div>
      </div>

      {/* Honest ABI Build Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-300">arm64-v8a (64-bit Android) — Supported</div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              <span className="font-mono text-teal-300">build-arm64</span> compiles QEMU 9.1.0 ELF64 AArch64 PIE (<span className="font-mono text-teal-300">/system/bin/linker64</span>) with multi-threaded TCG into{' '}
              <span className="font-mono text-teal-300">DroidForge-Pro-arm64-v8a.apk</span>.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-300">armeabi-v7a (32-bit Android 12+) — Supported</div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              <span className="font-mono text-teal-300">build-arm32</span> independently compiles QEMU 9.1.0 ELF32 ARM PIE (<span className="font-mono text-teal-300">/system/bin/linker</span>) with{' '}
              <span className="font-mono text-teal-300">tcg,thread=single</span> &amp; safe &le;768 MB RAM cap into{' '}
              <span className="font-mono text-teal-300">DroidForge-Pro-armeabi-v7a.apk</span>.
            </p>
          </div>
        </div>
      </div>

      {/* CI Pipeline Steps Preview */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-2">
        <div className="text-xs font-bold text-white uppercase tracking-wider">GitHub Actions Build Stages</div>
        <ol className="grid grid-cols-1 md:grid-cols-5 gap-2 pt-1">
          {buildState.steps.map((step, i) => (
            <li key={i} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] text-slate-300">
              <span className="font-mono text-teal-400 font-bold mr-1.5">0{i + 1}.</span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      {/* Generated Project File Explorer & Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 flex flex-col h-[500px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
            <span className="text-xs font-bold text-white uppercase tracking-wider">Android NDK & CI Files</span>
            <span className="text-[10px] font-mono text-slate-400">{filePaths.length} files</span>
          </div>
          <div dir="ltr" className="flex-1 overflow-y-auto terminal-scroll space-y-1 pr-1">
            {filePaths.map((path) => {
              const active = path === selectedFile;
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => setSelectedFile(path)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs font-mono transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-600/20 text-teal-300 font-semibold'
                      : 'text-slate-400 hover:bg-slate-800/60'
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 shrink-0 text-teal-400" />
                  <span className="truncate">{path}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          dir="ltr"
          className="lg:col-span-8 rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 flex flex-col h-[500px] overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
            <span className="font-mono text-xs text-teal-300 truncate">{selectedFile}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
          </div>
          <pre className="flex-1 p-4 overflow-auto terminal-scroll font-mono text-xs leading-relaxed text-slate-200">
            <code>{files[selectedFile] || ''}</code>
          </pre>
        </div>
      </div>

      {/* GitHub Actions Guide */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <FolderGit2 className="w-4 h-4 text-teal-400" />
          <span>Push to GitHub Actions to Compile QEMU 9.1.0 &amp; Dual ARM64/ARM32 APKs</span>
        </h3>
        <pre dir="ltr" className="p-4 rounded-xl bg-slate-950 font-mono text-xs text-emerald-300 overflow-x-auto">
          <code>{`git init
git add .
git commit -m "DroidForge Pro real QEMU 9.1.0 ARM64 Android build"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/droidforge-virtual-phone.git
git push -u origin main`}</code>
        </pre>
      </div>
    </div>
  );
};
