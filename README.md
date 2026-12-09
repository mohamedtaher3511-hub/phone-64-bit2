# DroidForge Pro — Native QEMU 9.1 ARM64 & ARM32 Virtual Smartphone

Real Android NDK C++ JNI integration launching compiled QEMU 9.1.0 (`libqemu-system-aarch64.so`) from `applicationInfo.nativeLibraryDir`, with TCG software emulation, UART stdio pipe streaming, and QMP Unix socket control.

## Supported ABIs

- **arm64-v8a (64-bit Android)**: Compiles official QEMU 9.1.0 ELF64 AArch64 PIE binaries (`/system/bin/linker64`) with `tcg,thread=multi`, packaged into `Virtual-Phone-ARM64.apk`.
- **armeabi-v7a (32-bit Android 12+ userspace, e.g. Realme RMX3690)**: Independently compiles official QEMU 9.1.0 ELF32 ARM PIE binaries (`/system/bin/linker`) with `tcg,thread=single` and safe `<= 768M` guest RAM ceiling, packaged into `Virtual-Phone-ARM32.apk`.

## Build Real APKs via GitHub Actions

1. Push this project to GitHub.
2. Open the **Actions** tab and run **Build Native QEMU 9.1 ARM64 & ARM32 Android APKs**.
3. Download **Virtual-Phone-ARM64** (`Virtual-Phone-ARM64.apk`) and/or **Virtual-Phone-ARM32** (`Virtual-Phone-ARM32.apk`) plus per-ABI diagnostic artifacts.
