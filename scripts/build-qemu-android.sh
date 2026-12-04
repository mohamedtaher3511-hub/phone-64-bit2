#!/usr/bin/env bash
set -euo pipefail

# Reproducible Android NDK cross-compilation script for official QEMU 9.1.0 (aarch64-softmmu)
# Target Android ABI: arm64-v8a (API 29+)

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="${1:-$ROOT_DIR/android}"
BUILD_DIR="${BUILD_DIR:-$ROOT_DIR/.qemu-build-arm64}"
SYSROOT="$BUILD_DIR/sysroot"
SRC_DIR="$BUILD_DIR/src"
JNILIBS_DIR="$ANDROID_DIR/app/src/main/jniLibs/arm64-v8a"
ASSETS_QEMU_DIR="$ANDROID_DIR/app/src/main/assets/qemu"

QEMU_VERSION="9.1.0"
QEMU_URL="https://download.qemu.org/qemu-${QEMU_VERSION}.tar.xz"
ZLIB_VERSION="1.3.1"
LIBFFI_VERSION="3.4.6"
PCRE2_VERSION="10.44"
GLIB_VERSION="2.80.5"
PIXMAN_VERSION="0.43.4"
LIBSLIRP_VERSION="4.8.0"

API_LEVEL="${ANDROID_API_LEVEL:-29}"
JOBS="${JOBS:-$(nproc 2>/dev/null || echo 4)}"

if [[ -z "${ANDROID_NDK_HOME:-}" ]]; then
  if [[ -n "${ANDROID_HOME:-}" && -d "$ANDROID_HOME/ndk" ]]; then
    ANDROID_NDK_HOME="$(find "$ANDROID_HOME/ndk" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -n 1)"
  fi
fi

if [[ -z "${ANDROID_NDK_HOME:-}" || ! -d "$ANDROID_NDK_HOME" ]]; then
  echo "ERROR: ANDROID_NDK_HOME is not set or does not exist." >&2
  exit 1
fi

HOST_OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
HOST_ARCH="$(uname -m)"
if [[ "$HOST_OS" == "linux" && "$HOST_ARCH" == "x86_64" ]]; then
  HOST_TAG="linux-x86_64"
else
  HOST_TAG="${HOST_OS}-${HOST_ARCH}"
fi

TOOLCHAIN="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/$HOST_TAG"
if [[ ! -d "$TOOLCHAIN" ]]; then
  echo "ERROR: NDK LLVM toolchain not found at $TOOLCHAIN" >&2
  exit 1
fi

export CC="$TOOLCHAIN/bin/aarch64-linux-android${API_LEVEL}-clang"
export CXX="$TOOLCHAIN/bin/aarch64-linux-android${API_LEVEL}-clang++"
export AR="$TOOLCHAIN/bin/llvm-ar"
export RANLIB="$TOOLCHAIN/bin/llvm-ranlib"
export STRIP="$TOOLCHAIN/bin/llvm-strip"
export NM="$TOOLCHAIN/bin/llvm-nm"
export PKG_CONFIG_LIBDIR="$SYSROOT/lib/pkgconfig:$SYSROOT/share/pkgconfig"
export PKG_CONFIG_PATH="$PKG_CONFIG_LIBDIR"
export CFLAGS="-O2 -fPIC -D__ANDROID_API__=${API_LEVEL} -I$SYSROOT/include"
export CXXFLAGS="$CFLAGS"
export LDFLAGS="-L$SYSROOT/lib"

mkdir -p "$BUILD_DIR" "$SYSROOT/lib/pkgconfig" "$SRC_DIR" "$JNILIBS_DIR" "$ASSETS_QEMU_DIR"

CROSS_FILE="$BUILD_DIR/android-aarch64-cross.txt"
cat > "$CROSS_FILE" <<EOF
[binaries]
c = '$CC'
cpp = '$CXX'
ar = '$AR'
strip = '$STRIP'
nm = '$NM'
pkg-config = 'pkg-config'

[built-in options]
c_args = ['-O2', '-fPIC', '-D__ANDROID_API__=${API_LEVEL}', '-I$SYSROOT/include']
cpp_args = ['-O2', '-fPIC', '-D__ANDROID_API__=${API_LEVEL}', '-I$SYSROOT/include']
c_link_args = ['-L$SYSROOT/lib']
cpp_link_args = ['-L$SYSROOT/lib']

[host_machine]
system = 'android'
cpu_family = 'aarch64'
cpu = 'armv8-a'
endian = 'little'

[properties]
needs_exe_wrapper = true
have_c99_snprintf = true
have_c99_vsnprintf = true
have_unix98_printf = true
strtod_works = true
va_copy = true
can_working_pthread_mutex_timedlock_default = true
have_threads = 'posix'
EOF

download_and_extract() {
  local name="$1"
  local url="$2"
  local archive="$BUILD_DIR/$(basename "$url")"
  if [[ ! -d "$SRC_DIR/$name" ]]; then
    if [[ ! -f "$archive" ]]; then
      echo "==> Downloading $url"
      curl -fSL --retry 3 -o "$archive" "$url"
    fi
    echo "==> Extracting $archive"
    mkdir -p "$SRC_DIR/$name"
    tar -xf "$archive" -C "$SRC_DIR/$name" --strip-components=1
  fi
}

# 1. zlib (static)
if [[ ! -f "$SYSROOT/lib/libz.a" ]]; then
  download_and_extract "zlib" "https://github.com/madler/zlib/releases/download/v${ZLIB_VERSION}/zlib-${ZLIB_VERSION}.tar.gz"
  pushd "$SRC_DIR/zlib" >/dev/null
  CHOST=aarch64-linux-android ./configure --prefix="$SYSROOT" --static
  make -j"$JOBS"
  make install
  popd >/dev/null
fi

# 2. libffi (static)
if [[ ! -f "$SYSROOT/lib/libffi.a" ]]; then
  download_and_extract "libffi" "https://github.com/libffi/libffi/releases/download/v${LIBFFI_VERSION}/libffi-${LIBFFI_VERSION}.tar.gz"
  pushd "$SRC_DIR/libffi" >/dev/null
  ./configure --host=aarch64-linux-android --prefix="$SYSROOT" --enable-static --disable-shared --disable-docs
  make -j"$JOBS"
  make install
  popd >/dev/null
fi

# 3. pcre2 (static)
if [[ ! -f "$SYSROOT/lib/libpcre2-8.a" ]]; then
  download_and_extract "pcre2" "https://github.com/PCRE2Project/pcre2/releases/download/pcre2-${PCRE2_VERSION}/pcre2-${PCRE2_VERSION}.tar.gz"
  pushd "$SRC_DIR/pcre2" >/dev/null
  ./configure --host=aarch64-linux-android --prefix="$SYSROOT" --enable-static --disable-shared --enable-pcre2-8 --disable-pcre2grep-jit
  make -j"$JOBS"
  make install
  popd >/dev/null
fi

# 4. glib (static)
if [[ ! -f "$SYSROOT/lib/libglib-2.0.a" ]]; then
  download_and_extract "glib" "https://download.gnome.org/sources/glib/2.80/glib-${GLIB_VERSION}.tar.xz"
  meson setup "$BUILD_DIR/build-glib" "$SRC_DIR/glib" \
    --cross-file "$CROSS_FILE" \
    --prefix="$SYSROOT" \
    --default-library=static \
    -Dlibmount=disabled \
    -Dselinux=disabled \
    -Dtests=false \
    -Dglib_debug=disabled \
    -Dman-pages=disabled \
    -Dnls=disabled
  ninja -C "$BUILD_DIR/build-glib" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-glib"
fi

# 5. pixman (static)
if [[ ! -f "$SYSROOT/lib/libpixman-1.a" ]]; then
  download_and_extract "pixman" "https://www.cairographics.org/releases/pixman-${PIXMAN_VERSION}.tar.gz"
  meson setup "$BUILD_DIR/build-pixman" "$SRC_DIR/pixman" \
    --cross-file "$CROSS_FILE" \
    --prefix="$SYSROOT" \
    --default-library=static \
    -Dlibpng=disabled \
    -Dtests=disabled \
    -Dopenmp=disabled
  ninja -C "$BUILD_DIR/build-pixman" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-pixman"
fi

# 6. libslirp (static user-mode networking)
if [[ ! -f "$SYSROOT/lib/libslirp.a" ]]; then
  download_and_extract "libslirp" "https://gitlab.freedesktop.org/slirp/libslirp/-/archive/v${LIBSLIRP_VERSION}/libslirp-v${LIBSLIRP_VERSION}.tar.gz"
  meson setup "$BUILD_DIR/build-slirp" "$SRC_DIR/libslirp" \
    --cross-file "$CROSS_FILE" \
    --prefix="$SYSROOT" \
    --default-library=static
  ninja -C "$BUILD_DIR/build-slirp" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-slirp"
fi

# 7. Official QEMU 9.1.0 (qemu-system-aarch64 + qemu-img with TCG)
download_and_extract "qemu" "$QEMU_URL"

QEMU_BUILD="$BUILD_DIR/build-qemu"
mkdir -p "$QEMU_BUILD"
pushd "$QEMU_BUILD" >/dev/null

# Configure QEMU using Android NDK compilers and static dependency sysroot
"$SRC_DIR/qemu/configure" \
  --cross-prefix=aarch64-linux-android- \
  --cc="$CC" \
  --cxx="$CXX" \
  --host-cc=gcc \
  --prefix="$SYSROOT/qemu-out" \
  --target-list=aarch64-softmmu \
  --enable-tcg \
  --enable-tools \
  --enable-slirp \
  --enable-fdt=internal \
  --disable-kvm \
  --disable-sdl \
  --disable-gtk \
  --disable-dbus-display \
  --disable-curses \
  --disable-brlapi \
  --disable-guest-agent \
  --disable-vhost-user \
  --disable-docs \
  --disable-werror \
  --extra-cflags="-O2 -fPIE -D__ANDROID_API__=${API_LEVEL} -I$SYSROOT/include" \
  --extra-ldflags="-pie -L$SYSROOT/lib"

ninja -j"$JOBS" qemu-system-aarch64 qemu-img
popd >/dev/null

# Package binaries into Android jniLibs/arm64-v8a with lib*.so names for W^X nativeLibraryDir execution
cp "$QEMU_BUILD/qemu-system-aarch64" "$JNILIBS_DIR/libqemu-system-aarch64.so"
cp "$QEMU_BUILD/qemu-img" "$JNILIBS_DIR/libqemu-img.so"
"$STRIP" "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"

if [[ -f "$SRC_DIR/qemu/pc-bios/edk2-aarch64-code.fd.bz2" ]]; then
  bzip2 -dc "$SRC_DIR/qemu/pc-bios/edk2-aarch64-code.fd.bz2" > "$ASSETS_QEMU_DIR/edk2-aarch64-code.fd"
fi

echo "==> Verification of compiled ARM64 QEMU binaries:"
file "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"
readelf -h "$JNILIBS_DIR/libqemu-system-aarch64.so" | grep -E "Class:|Machine:|Type:"
ls -lh "$JNILIBS_DIR" "$ASSETS_QEMU_DIR"
