import React from 'react';
import { Cpu, ShieldAlert, Zap } from 'lucide-react';

export const ArchitectureModal: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-1">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Cpu className="w-5 h-5 text-teal-400" />
          <span>DroidForge Pro — System Architecture & Technical Specifications</span>
        </h2>
        <p className="text-xs text-slate-400">
          Comprehensive answers to the mandatory project reset and virtual hardware requirements.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 1. Proposed New Project Architecture */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs flex items-center justify-center">
              01
            </span>
            <span>Project Architecture</span>
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            DroidForge Pro consists of two parts: (1) A Web Studio control panel wired to a real host process checker (<code className="font-mono text-teal-300">/api/vm/*</code>) that refuses to simulate QEMU if no binary is installed; and (2) An Android NDK/Kotlin project (<code className="font-mono text-teal-300">android/</code>) with a GitHub Actions workflow that cross-compiles QEMU 9.1.0 for <code className="font-mono text-teal-300">arm64-v8a</code>.
          </p>
        </div>

        {/* 2. Emulator Engine */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs flex items-center justify-center">
              02
            </span>
            <span>Emulator & Hypervisor Engine</span>
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Targets <strong className="text-white">QEMU 9.1.0</strong> (<code className="font-mono text-teal-300">qemu-system-aarch64</code>) using <code className="font-mono text-teal-300">-machine virt,gic-version=3</code>, VirtIO block &amp; network devices, stdio UART serial pipes, and a QMP Unix socket.
          </p>
        </div>

        {/* 3. 64-bit Guest Emulation Strategy */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs flex items-center justify-center">
              03
            </span>
            <span>64-bit Guest Emulation Strategy</span>
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Guest images (Ubuntu Server 24.04 ARM64, Alpine Linux, Debian Bookworm, or Android 15 AOSP GSI) execute via QEMU TCG multi-threaded software emulation (<code className="font-mono text-teal-300">-accel tcg,thread=multi</code>) or <code className="font-mono text-teal-300">-accel kvm</code> when <code className="font-mono">/dev/kvm</code> is accessible.
          </p>
        </div>

        {/* 4. ARM32 & ARM64 Host Compatibility */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs flex items-center justify-center">
              04
            </span>
            <span>Host Device Compatibility</span>
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Only <code className="font-mono text-teal-300">arm64-v8a</code> (64-bit Android 10+ / API 29+) is built and packaged. 32-bit Android (<code className="font-mono text-amber-300">armeabi-v7a</code>) is excluded because QEMU 9.1 deprecated 32-bit host TCG support for 64-bit targets and 32-bit address spaces cannot safely map guest RAM + JIT caches.
          </p>
        </div>

        {/* 5. Native Libraries & Dependencies */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs flex items-center justify-center">
              05
            </span>
            <span>Native Libraries & Dependencies</span>
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Android NDK r27c, CMake 3.22.1, Meson, and Ninja cross-compile static <code className="font-mono text-teal-300">zlib</code>, <code className="font-mono text-teal-300">libffi</code>, <code className="font-mono text-teal-300">pcre2</code>, <code className="font-mono text-teal-300">glib</code>, <code className="font-mono text-teal-300">pixman</code>, and <code className="font-mono text-teal-300">libslirp</code> into <code className="font-mono text-teal-300">libqemu-system-aarch64.so</code>, packaged via <code className="font-mono">useLegacyPackaging = true</code>.
          </p>
        </div>

        {/* 6. Realistic Device Limitations */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-rose-500/20 text-rose-300 font-mono text-xs flex items-center justify-center">
              06
            </span>
            <span>Realistic Device & Sandbox Limitations</span>
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Running QEMU 9.1 and building Android APKs requires Linux NDK cross-compilation (done via GitHub Actions) and a real 64-bit ARM Android device (or host Linux with <code className="font-mono">qemu-system-aarch64</code>). The AI Studio browser preview container does not ship NDK or QEMU binaries.
          </p>
        </div>
      </div>
    </div>
  );
};
