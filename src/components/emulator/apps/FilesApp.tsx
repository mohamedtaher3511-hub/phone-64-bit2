import React, { useState } from 'react';
import JSZip from 'jszip';
import { FileCode, Folder, FolderUp, Image as ImageIcon, Package, Shield } from 'lucide-react';
import { AndroidProjectConfig, AppId, GalleryPhoto, HardwareState } from '../../../types/android';

interface FilesAppProps {
  hardware: HardwareState;
  projectConfig: AndroidProjectConfig;
  photos: GalleryPhoto[];
  onLaunchApp: (appId: AppId) => void;
  onExportZip: () => void;
}

interface ParsedApkInfo {
  fileName: string;
  totalBytes: number;
  entriesCount: number;
  dexFiles: string[];
  abis: string[];
  hasManifest: boolean;
  permissionsFound: string[];
  iconUrl: string | null;
}

export const FilesApp: React.FC<FilesAppProps> = ({
  hardware,
  projectConfig,
  photos,
  onLaunchApp,
  onExportZip,
}) => {
  const [apkInfo, setApkInfo] = useState<ParsedApkInfo | null>(null);
  const [apkError, setApkError] = useState<string | null>(null);
  const isDark = hardware.darkMode;
  const card = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const handleInspectApk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setApkError(null);
    try {
      const zip = await JSZip.loadAsync(file);
      const names = Object.keys(zip.files);
      const dexFiles = names.filter((n) => n.endsWith('.dex'));
      const abiSet = new Set<string>();
      for (const n of names) {
        const match = n.match(/^lib\/([^/]+)\//);
        if (match) abiSet.add(match[1]);
      }

      const permissionsFound: string[] = [];
      const manifestFile = zip.file('AndroidManifest.xml');
      if (manifestFile) {
        const buf = await manifestFile.async('uint8array');
        // Extract ASCII / UTF-16LE readable android.permission.* tokens from binary AXML
        let ascii = '';
        for (let i = 0; i < buf.length; i++) {
          const b = buf[i];
          if (b >= 32 && b <= 126) ascii += String.fromCharCode(b);
          else if (b !== 0) ascii += ' ';
        }
        const matches = ascii.match(/android\.permission\.[A-Z0-9_]+/g) || [];
        for (const m of matches) {
          if (!permissionsFound.includes(m)) permissionsFound.push(m);
        }
      }

      let iconUrl: string | null = null;
      const iconEntry =
        names.find((n) => /res\/mipmap-.*ic_launcher.*\.png$/i.test(n)) ||
        names.find((n) => /ic_launcher.*\.png$/i.test(n));
      if (iconEntry) {
        const blob = await zip.file(iconEntry)!.async('blob');
        iconUrl = URL.createObjectURL(blob);
      }

      setApkInfo({
        fileName: file.name,
        totalBytes: file.size,
        entriesCount: names.length,
        dexFiles,
        abis: Array.from(abiSet),
        hasManifest: Boolean(manifestFile),
        permissionsFound: permissionsFound.slice(0, 8),
        iconUrl,
      });
    } catch {
      setApkError('Could not parse file. Please select a valid .apk or .zip archive.');
    }
  };

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-500/10 flex items-center justify-between">
        <span className="text-sm font-bold">Files & APK Inspector</span>
        <span className={`text-[11px] tabular-nums ${muted}`}>64 GB Virtual Disk</span>
      </div>

      <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-2.5">
        {/* Upload & Parse Real .APK Binary */}
        <label className="w-full p-3 rounded-2xl border border-dashed border-teal-500/50 bg-teal-500/5 hover:bg-teal-500/10 flex items-center justify-center gap-2 text-xs font-semibold text-teal-500 cursor-pointer">
          <FolderUp className="w-4 h-4" />
          <span>Load & Inspect Real .APK File</span>
          <input type="file" accept=".apk,.zip" onChange={handleInspectApk} className="hidden" />
        </label>

        {apkError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 text-[11px]">
            {apkError}
          </div>
        )}

        {apkInfo && (
          <div className={`p-3.5 rounded-2xl border space-y-2 ${card}`}>
            <div className="flex items-center gap-3">
              {apkInfo.iconUrl ? (
                <img
                  src={apkInfo.iconUrl}
                  alt={apkInfo.fileName}
                  className="w-10 h-10 rounded-xl object-contain bg-slate-800"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate">{apkInfo.fileName}</div>
                <div className={`text-[10px] font-mono tabular-nums ${muted}`}>
                  {(apkInfo.totalBytes / (1024 * 1024)).toFixed(2)} MB · {apkInfo.entriesCount} entries
                </div>
              </div>
            </div>

            <div className="text-[11px] space-y-1 pt-1 border-t border-slate-500/15 font-mono">
              <div>Manifest: {apkInfo.hasManifest ? 'AndroidManifest.xml (OK)' : 'Missing'}</div>
              <div>DEX: {apkInfo.dexFiles.join(', ') || 'None'}</div>
              <div>Native ABIs: {apkInfo.abis.join(', ') || 'Pure Java/Kotlin'}</div>
              {apkInfo.permissionsFound.length > 0 && (
                <div className="pt-1 space-y-0.5">
                  <div className="flex items-center gap-1 text-teal-400">
                    <Shield className="w-3 h-3" />
                    <span>Permissions ({apkInfo.permissionsFound.length}):</span>
                  </div>
                  {apkInfo.permissionsFound.map((p) => (
                    <div key={p} className={`text-[10px] truncate ${muted}`}>
                      {p}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className={`p-3 rounded-2xl border flex items-center justify-between ${card}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-500 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {projectConfig.appName.toLowerCase().replace(/\s+/g, '-')}-debug.apk
              </div>
              <div className={`text-[10px] font-mono truncate ${muted}`}>
                /data/app/{projectConfig.packageName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onLaunchApp('custom-app')}
            className="px-2.5 py-1 rounded-lg bg-teal-500 text-slate-950 text-[11px] font-bold cursor-pointer shrink-0"
          >
            Open
          </button>
        </div>

        <button
          type="button"
          onClick={() => onLaunchApp('gallery')}
          className={`w-full p-3 rounded-2xl border flex items-center justify-between text-left cursor-pointer ${card}`}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold">DCIM & Screenshots</div>
              <div className={`text-[10px] tabular-nums ${muted}`}>
                {photos.length} media files
              </div>
            </div>
          </div>
          <Folder className={`w-4 h-4 ${muted}`} />
        </button>

        <button
          type="button"
          onClick={onExportZip}
          className={`w-full p-3 rounded-2xl border flex items-center justify-between text-left cursor-pointer ${card}`}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
              <FileCode className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold">Export GitHub Gradle ZIP</div>
              <div className={`text-[10px] ${muted}`}>Kotlin + Jetpack Compose + CI</div>
            </div>
          </div>
          <span className="text-[11px] font-semibold text-teal-500">Save</span>
        </button>
      </div>
    </div>
  );
};
