#!/usr/bin/env bash
set -Eeuo pipefail

# Real-device ADB verification script for DroidForge Pro ARM32 (armeabi-v7a)
# Target example: Realme RMX3690 running Android 12 in 32-bit userspace
# Prerequisites on host: adb, curl
# Prerequisites on device: USB debugging enabled

PKG="com.droidforge.virtualphone"
APK_PATH="${1:-output_apks/DroidForge-Pro-armeabi-v7a.apk}"
TEST_APK_PATH="${2:-output_apks/DroidForge-Pro-armeabi-v7a-androidTest.apk}"
WORK_DIR="${WORK_DIR:-.device-test-ubuntu-arm32}"

UBUNTU_IMG_URL="https://cloud-images.ubuntu.com/releases/24.04/release/ubuntu-24.04-server-cloudimg-arm64.img"
UBUNTU_KERNEL_URL="https://cloud-images.ubuntu.com/releases/24.04/release/unpacked/ubuntu-24.04-server-cloudimg-arm64-vmlinuz-generic"
UBUNTU_INITRD_URL="https://cloud-images.ubuntu.com/releases/24.04/release/unpacked/ubuntu-24.04-server-cloudimg-arm64-initrd-generic"

for cmd in adb curl; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required host tool missing: $cmd" >&2
    exit 1
  fi
done

if [[ ! -f "$APK_PATH" ]]; then
  echo "ERROR: ARM32 APK not found at $APK_PATH" >&2
  echo "Download DroidForge-Pro-armeabi-v7a.apk from the GitHub Actions build-arm32 artifact first." >&2
  exit 1
fi

echo "==> Checking connected Android device properties..."
adb wait-for-device
DEVICE_MODEL="$(adb shell getprop ro.product.model | tr -d '\r\n')"
DEVICE_ABI="$(adb shell getprop ro.product.cpu.abi | tr -d '\r\n')"
DEVICE_ABILIST="$(adb shell getprop ro.product.cpu.abilist | tr -d '\r\n')"
ANDROID_VER="$(adb shell getprop ro.build.version.release | tr -d '\r\n')"
echo "Model: $DEVICE_MODEL | Android: $ANDROID_VER | Primary ABI: $DEVICE_ABI | ABI List: $DEVICE_ABILIST"

if [[ ",$DEVICE_ABILIST," != *",armeabi-v7a,"* && "$DEVICE_ABI" != "armeabi-v7a" ]]; then
  echo "ERROR: Connected device does not advertise armeabi-v7a in ro.product.cpu.abilist ('$DEVICE_ABILIST')." >&2
  exit 1
fi

echo "==> Installing $APK_PATH..."
adb install -r "$APK_PATH"

echo "==> Verifying extracted ARM32 native libraries on device..."
NATIVE_LIB_DIR="$(adb shell dumpsys package "$PKG" | grep -m1 'nativeLibraryDir=' | sed 's/.*nativeLibraryDir=//' | tr -d '\r\n')"
PRIMARY_CPU_ABI="$(adb shell dumpsys package "$PKG" | grep -m1 'primaryCpuAbi=' | sed 's/.*primaryCpuAbi=//' | tr -d '\r\n')"
echo "primaryCpuAbi: $PRIMARY_CPU_ABI | nativeLibraryDir: $NATIVE_LIB_DIR"
if [[ "$PRIMARY_CPU_ABI" != "armeabi-v7a" ]]; then
  echo "ERROR: Expected primaryCpuAbi=armeabi-v7a on device, got '$PRIMARY_CPU_ABI'." >&2
  exit 1
fi
adb shell ls -l "$NATIVE_LIB_DIR"
for so in libqemu_native_bridge.so libqemu-system-aarch64.so libqemu-img.so libc++_shared.so; do
  adb shell test -f "$NATIVE_LIB_DIR/$so"
done

mkdir -p "$WORK_DIR"
DISK_IMG="$WORK_DIR/ubuntu-24.04-arm64.qcow2"
KERNEL_IMG="$WORK_DIR/vmlinuz-arm64"
INITRD_IMG="$WORK_DIR/initrd-arm64"

if [[ ! -f "$DISK_IMG" ]]; then
  echo "==> Downloading official Ubuntu 24.04 ARM64 cloud image..."
  curl -fSL --retry 3 -o "$DISK_IMG" "$UBUNTU_IMG_URL"
fi
if [[ ! -f "$KERNEL_IMG" ]]; then
  echo "==> Downloading Ubuntu 24.04 ARM64 kernel..."
  curl -fSL --retry 3 -o "$KERNEL_IMG" "$UBUNTU_KERNEL_URL"
fi
if [[ ! -f "$INITRD_IMG" ]]; then
  echo "==> Downloading Ubuntu 24.04 ARM64 initrd..."
  curl -fSL --retry 3 -o "$INITRD_IMG" "$UBUNTU_INITRD_URL"
fi

echo "==> Pushing Ubuntu 24.04 ARM64 files to /data/local/tmp and copying into app filesDir..."
adb push "$DISK_IMG" /data/local/tmp/ubuntu-24.04-arm64.qcow2
adb push "$KERNEL_IMG" /data/local/tmp/vmlinuz-arm64
adb push "$INITRD_IMG" /data/local/tmp/initrd-arm64

adb shell "run-as $PKG cp /data/local/tmp/ubuntu-24.04-arm64.qcow2 files/ubuntu-24.04-arm64.qcow2"
adb shell "run-as $PKG cp /data/local/tmp/vmlinuz-arm64 files/vmlinuz-arm64"
adb shell "run-as $PKG cp /data/local/tmp/initrd-arm64 files/initrd-arm64"
adb shell "run-as $PKG ls -lh files/"

if [[ -f "$TEST_APK_PATH" ]]; then
  echo "==> Installing $TEST_APK_PATH and running automated ARM32 QEMU instrumentation suite..."
  adb install -r -t "$TEST_APK_PATH"
  adb shell am instrument -w -e class com.droidforge.virtualphone.QemuNativeInstrumentationTest \
    "$PKG.test/androidx.test.runner.AndroidJUnitRunner"
fi

echo "==> Clearing logcat and launching DroidForge Pro MainActivity..."
adb logcat -c
adb shell am start -n "$PKG/.MainActivity"

echo ""
echo "Next manual verification steps on Realme RMX3690 (armeabi-v7a):"
echo "  1. Confirm MainActivity reports 'Host ABI: armeabi-v7a (32-bit, ...)' and 'Binary (...): READY'."
echo "  2. Tap 'Start VM' (uses TCG thread=single + <= 768M RAM for 32-bit VA space)."
echo "  3. Observe live QEMU PID and UART serial boot output below."
echo "  4. Once logged into Ubuntu guest, type 'uname -m' in UART Command and tap 'Send' (expected output: aarch64)."
echo "  5. Tap 'Stop VM' and verify process termination with: adb shell ps -A | grep qemu"
echo ""
echo "==> Streaming real native logs (Ctrl+C to stop)..."
adb logcat -s QemuNativeBridge:V GuestVmEngine:V
