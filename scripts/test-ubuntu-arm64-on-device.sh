#!/usr/bin/env bash
set -Eeuo pipefail

# Reproducible real-device verification script for DroidForge Pro (Native QEMU 9.1 ARM64)
# Prerequisites on host: adb, curl, qemu-utils (for extracting kernel/initrd or cloud-image prep if needed)
# Prerequisites on device: Android arm64-v8a phone/emulator with USB debugging enabled

PKG="com.droidforge.virtualphone"
APK_PATH="${1:-output_apks/DroidForge-Pro-arm64-v8a.apk}"
TEST_APK_PATH="${2:-output_apks/DroidForge-Pro-arm64-v8a-androidTest.apk}"
WORK_DIR="${WORK_DIR:-.device-test-ubuntu-arm64}"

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
  echo "ERROR: APK not found at $APK_PATH" >&2
  echo "Download DroidForge-Pro-arm64-v8a.apk from the GitHub Actions workflow artifact first." >&2
  exit 1
fi

echo "==> Checking connected Android device ABI..."
adb wait-for-device
DEVICE_ABI="$(adb shell getprop ro.product.cpu.abi | tr -d '\r\n')"
echo "Device ABI: $DEVICE_ABI"
if [[ "$DEVICE_ABI" != "arm64-v8a" ]]; then
  echo "ERROR: Device ABI is '$DEVICE_ABI'; arm64-v8a is required." >&2
  exit 1
fi

echo "==> Installing $APK_PATH..."
adb install -r "$APK_PATH"

echo "==> Verifying packaged libqemu-system-aarch64.so on device..."
NATIVE_LIB_DIR="$(adb shell dumpsys package "$PKG" | grep -m1 'nativeLibraryDir=' | sed 's/.*nativeLibraryDir=//' | tr -d '\r\n')"
echo "nativeLibraryDir: $NATIVE_LIB_DIR"
adb shell ls -l "$NATIVE_LIB_DIR"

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
  echo "==> Installing $TEST_APK_PATH and running automated QEMU instrumentation suite..."
  adb install -r -t "$TEST_APK_PATH"
  adb shell am instrument -w -e class com.droidforge.virtualphone.QemuNativeInstrumentationTest \
    "$PKG.test/androidx.test.runner.AndroidJUnitRunner"
fi

echo "==> Clearing logcat and launching DroidForge Pro MainActivity..."
adb logcat -c
adb shell am start -n "$PKG/.MainActivity"

echo ""
echo "Next manual verification steps on the device screen:"
echo "  1. Tap 'Start VM' inside DroidForge Pro."
echo "  2. Observe live QEMU PID and UART serial boot output below."
echo "  3. Once logged into Ubuntu guest, type 'uname -m' in UART Command and tap 'Send' (expected output: aarch64)."
echo "  4. Tap 'Stop VM' and verify in a second terminal with: adb shell ps -A | grep qemu"
echo ""
echo "==> Streaming real native logs (Ctrl+C to stop)..."
adb logcat -s QemuNativeBridge:V GuestVmEngine:V
