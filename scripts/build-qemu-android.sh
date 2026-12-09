#!/usr/bin/env bash
set -Eeuo pipefail

# Reproducible Android NDK cross-compilation script for official QEMU 9.1.0 (aarch64-softmmu)
# Supported Android ABIs:
#   - arm64-v8a    (64-bit Android, API 29+, /system/bin/linker64) [default]
#   - armeabi-v7a  (32-bit Android, API 29+, /system/bin/linker)
#
# Usage:
#   bash scripts/build-qemu-android.sh [ANDROID_DIR] [TARGET_ABI]
#   TARGET_ABI=armeabi-v7a bash scripts/build-qemu-android.sh android

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="${1:-$([[ -d "$ROOT_DIR/android/app" ]] && echo "$ROOT_DIR/android" || echo "$ROOT_DIR")}"
TARGET_ABI="${2:-${TARGET_ABI:-arm64-v8a}}"

case "$TARGET_ABI" in
  arm64-v8a)
    ABI_DIR_TAG="arm64"
    NDK_TRIPLE="aarch64-linux-android"
    AUTOTOOLS_HOST="aarch64-linux-android"
    QEMU_CROSS_PREFIX="aarch64-linux-android-"
    MESON_CPU_FAMILY="aarch64"
    MESON_CPU="aarch64"
    ARCH_CFLAGS=""
    ARCH_LDFLAGS=""
    ELF_CLASS_EXPECTED="ELF64"
    ELF_MACHINE_EXPECTED="AArch64"
    ANDROID_LINKER_EXPECTED="/system/bin/linker64"
    ;;
  armeabi-v7a)
    ABI_DIR_TAG="armeabi-v7a"
    NDK_TRIPLE="armv7a-linux-androideabi"
    AUTOTOOLS_HOST="arm-linux-androideabi"
    QEMU_CROSS_PREFIX="arm-linux-androideabi-"
    MESON_CPU_FAMILY="arm"
    MESON_CPU="armv7a"
    ARCH_CFLAGS="-march=armv7-a -mfloat-abi=softfp -mfpu=vfpv3-d16"
    ARCH_LDFLAGS=""
    ELF_CLASS_EXPECTED="ELF32"
    ELF_MACHINE_EXPECTED="ARM"
    ANDROID_LINKER_EXPECTED="/system/bin/linker"
    ;;
  *)
    echo "ERROR: Unsupported TARGET_ABI='$TARGET_ABI'. Expected 'arm64-v8a' or 'armeabi-v7a'." >&2
    exit 1
    ;;
esac

BUILD_DIR="${BUILD_DIR:-$ROOT_DIR/.qemu-build-${ABI_DIR_TAG}}"
SYSROOT="$BUILD_DIR/sysroot"
SRC_DIR="$BUILD_DIR/src"
CROSS_BIN="$BUILD_DIR/cross-bin"
JNILIBS_DIR="$ANDROID_DIR/app/src/main/jniLibs/$TARGET_ABI"
ASSETS_QEMU_DIR="$ANDROID_DIR/app/src/main/assets/qemu"

QEMU_VERSION="9.1.0"
QEMU_URL="https://download.qemu.org/qemu-${QEMU_VERSION}.tar.xz"
QEMU_SHA256="816b7022a8ba7c2ac30e2e0cf973e826f6bcc8505339603212c5ede8e94d7834"

ZLIB_VERSION="1.3.1"
LIBFFI_VERSION="3.4.6"
PCRE2_VERSION="10.44"
GLIB_VERSION="2.80.5"
PIXMAN_VERSION="0.43.4"
LIBSLIRP_VERSION="4.8.0"

API_LEVEL="${ANDROID_API_LEVEL:-29}"
JOBS="${JOBS:-$(nproc 2>/dev/null || echo 4)}"

# Deterministic Android NDK discovery
resolve_ndk() {
  if [[ -n "${ANDROID_NDK_HOME:-}" && -d "$ANDROID_NDK_HOME" ]]; then
    echo "$ANDROID_NDK_HOME"
    return 0
  fi
  for sdk_root in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}" "/usr/local/lib/android/sdk"; do
    if [[ -n "$sdk_root" && -d "$sdk_root/ndk" ]]; then
      local found=""
      found="$(find "$sdk_root/ndk" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -n 1)"
      if [[ -n "$found" && -d "$found" ]]; then
        echo "$found"
        return 0
      fi
    fi
  done
  return 1
}

if ! ANDROID_NDK_HOME="$(resolve_ndk)"; then
  echo "ERROR: Android NDK directory could not be located." >&2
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

TARGET_CC="$TOOLCHAIN/bin/${NDK_TRIPLE}${API_LEVEL}-clang"
TARGET_CXX="$TOOLCHAIN/bin/${NDK_TRIPLE}${API_LEVEL}-clang++"
NDK_AR="$TOOLCHAIN/bin/llvm-ar"
NDK_RANLIB="$TOOLCHAIN/bin/llvm-ranlib"
NDK_STRIP="$TOOLCHAIN/bin/llvm-strip"
NDK_NM="$TOOLCHAIN/bin/llvm-nm"
NDK_OBJCOPY="$TOOLCHAIN/bin/llvm-objcopy"
NDK_READELF="$TOOLCHAIN/bin/llvm-readelf"

for tool in "$TARGET_CC" "$TARGET_CXX" "$NDK_AR" "$NDK_RANLIB" "$NDK_STRIP" "$NDK_NM" "$NDK_READELF"; do
  if [[ ! -x "$tool" ]]; then
    echo "ERROR: Required NDK tool missing or non-executable: $tool" >&2
    exit 1
  fi
done

if [[ "$TARGET_ABI" == "armeabi-v7a" ]]; then
  if "$TARGET_CC" -march=armv7-a -x c - -latomic -o /dev/null <<<'int main(void){return 0;}' 2>/dev/null; then
    ARCH_LDFLAGS="-latomic"
  fi
fi

echo "==> Target ABI:        $TARGET_ABI ($NDK_TRIPLE, API $API_LEVEL)"
echo "==> Using Android NDK: $ANDROID_NDK_HOME"
echo "==> Using Target CC:   $TARGET_CC"
"$TARGET_CC" --version | head -n 2

mkdir -p "$BUILD_DIR" "$SYSROOT/lib/pkgconfig" "$SRC_DIR" "$CROSS_BIN" "$JNILIBS_DIR" "$ASSETS_QEMU_DIR"

# Isolated pkg-config wrapper that NEVER resolves x86_64 host system .pc files
ANDROID_PKG_CONFIG="$BUILD_DIR/android-pkg-config"
cat > "$ANDROID_PKG_CONFIG" <<EOF
#!/usr/bin/env bash
unset PKG_CONFIG_PATH
export PKG_CONFIG_DIR=""
export PKG_CONFIG_LIBDIR="$SYSROOT/lib/pkgconfig:$SYSROOT/share/pkgconfig"
export PKG_CONFIG_SYSROOT_DIR=""
exec pkg-config "\$@"
EOF
chmod +x "$ANDROID_PKG_CONFIG"

# Cross-prefix wrapper directory so QEMU configure finds NDK llvm-* tools
PREFIX_NO_DASH="${QEMU_CROSS_PREFIX%-}"
ln -sf "$TARGET_CC" "$CROSS_BIN/${PREFIX_NO_DASH}-cc"
ln -sf "$TARGET_CC" "$CROSS_BIN/${PREFIX_NO_DASH}-gcc"
ln -sf "$TARGET_CXX" "$CROSS_BIN/${PREFIX_NO_DASH}-cxx"
ln -sf "$TARGET_CXX" "$CROSS_BIN/${PREFIX_NO_DASH}-g++"
ln -sf "$NDK_AR" "$CROSS_BIN/${PREFIX_NO_DASH}-ar"
ln -sf "$NDK_RANLIB" "$CROSS_BIN/${PREFIX_NO_DASH}-ranlib"
ln -sf "$NDK_STRIP" "$CROSS_BIN/${PREFIX_NO_DASH}-strip"
ln -sf "$NDK_NM" "$CROSS_BIN/${PREFIX_NO_DASH}-nm"
ln -sf "$NDK_OBJCOPY" "$CROSS_BIN/${PREFIX_NO_DASH}-objcopy"
ln -sf "$ANDROID_PKG_CONFIG" "$CROSS_BIN/${PREFIX_NO_DASH}-pkg-config"

# Native build-machine file for Meson (build host is Linux x86_64)
NATIVE_FILE="$BUILD_DIR/linux-host-native.txt"
cat > "$NATIVE_FILE" <<EOF
[binaries]
c = 'gcc'
cpp = 'g++'
ar = 'ar'
strip = 'strip'
pkgconfig = 'pkg-config'
EOF

# Build Meson array string for c_args/cpp_args/link_args cleanly per ABI
if [[ -n "$ARCH_CFLAGS" ]]; then
  MESON_ARCH_CFLAGS_ARRAY=""
  for flag in $ARCH_CFLAGS; do
    MESON_ARCH_CFLAGS_ARRAY+="'$flag', "
  done
  MESON_C_ARGS="['-O2', '-fPIC', ${MESON_ARCH_CFLAGS_ARRAY}'-I$SYSROOT/include']"
else
  MESON_C_ARGS="['-O2', '-fPIC', '-I$SYSROOT/include']"
fi

if [[ -n "$ARCH_LDFLAGS" ]]; then
  MESON_ARCH_LDFLAGS_ARRAY=""
  for flag in $ARCH_LDFLAGS; do
    MESON_ARCH_LDFLAGS_ARRAY+="'$flag', "
  done
  MESON_LINK_ARGS="[${MESON_ARCH_LDFLAGS_ARRAY}'-L$SYSROOT/lib']"
else
  MESON_LINK_ARGS="['-L$SYSROOT/lib']"
fi

# Target cross-file for Meson (omit -D__ANDROID_API__ so Clang does not emit -Wmacro-redefined under -Werror)
CROSS_FILE="$BUILD_DIR/android-${ABI_DIR_TAG}-cross.txt"
cat > "$CROSS_FILE" <<EOF
[binaries]
c = '$TARGET_CC'
cpp = '$TARGET_CXX'
ar = '$NDK_AR'
strip = '$NDK_STRIP'
nm = '$NDK_NM'
pkgconfig = '$ANDROID_PKG_CONFIG'

[built-in options]
c_args = $MESON_C_ARGS
cpp_args = $MESON_C_ARGS
c_link_args = $MESON_LINK_ARGS
cpp_link_args = $MESON_LINK_ARGS

[host_machine]
system = 'android'
cpu_family = '$MESON_CPU_FAMILY'
cpu = '$MESON_CPU'
endian = 'little'

[properties]
needs_exe_wrapper = true
growing_stack = false
EOF

download_and_extract() {
  local name="$1"
  local url="$2"
  local expected_sha256="${3:-}"
  local archive="$BUILD_DIR/$(basename "$url")"
  if [[ ! -d "$SRC_DIR/$name" ]]; then
    if [[ ! -f "$archive" ]]; then
      echo "==> Downloading $url"
      curl -fSL --retry 3 -o "$archive" "$url"
    fi
    if [[ -n "$expected_sha256" ]]; then
      echo "==> Verifying SHA256 for $(basename "$archive")"
      echo "${expected_sha256}  $archive" | sha256sum -c -
    fi
    echo "==> Extracting $archive"
    mkdir -p "$SRC_DIR/$name"
    tar -xf "$archive" -C "$SRC_DIR/$name" --strip-components=1
  fi
}

verify_static_target_archive() {
  local lib_path="$1"
  local pkg_name="${2:-}"
  if [[ ! -f "$lib_path" ]]; then
    echo "ERROR: Expected static archive missing: $lib_path" >&2
    exit 1
  fi
  local first_obj=""
  first_obj="$("$NDK_AR" t "$lib_path" | awk '/\.o$/ { print; exit }')"
  if [[ -z "$first_obj" ]]; then
    echo "ERROR: Static archive $lib_path contains no object files." >&2
    exit 1
  fi
  local tmp_verify="$BUILD_DIR/verify-obj"
  mkdir -p "$tmp_verify"
  (
    cd "$tmp_verify"
    "$NDK_AR" x "$lib_path" "$first_obj"
    local hdr
    hdr="$("$NDK_READELF" -h "$first_obj")"
    echo "$hdr" | grep -q "$ELF_CLASS_EXPECTED"
    echo "$hdr" | grep -q "$ELF_MACHINE_EXPECTED"
    rm -f "$tmp_verify/$first_obj"
  )
  if [[ -n "$pkg_name" ]]; then
    "$ANDROID_PKG_CONFIG" --exists --print-errors "$pkg_name"
    local pc_flags
    pc_flags="$("$ANDROID_PKG_CONFIG" --cflags --libs "$pkg_name")"
    echo "Verified $TARGET_ABI ($ELF_MACHINE_EXPECTED) archive $lib_path | pkg-config($pkg_name): $pc_flags"
  else
    echo "Verified $TARGET_ABI ($ELF_MACHINE_EXPECTED) archive $lib_path"
  fi
}

COMMON_CFLAGS="-O2 -fPIC${ARCH_CFLAGS:+ $ARCH_CFLAGS}"

# 1. zlib (static)
if [[ ! -f "$SYSROOT/lib/libz.a" ]]; then
  download_and_extract "zlib" "https://github.com/madler/zlib/releases/download/v${ZLIB_VERSION}/zlib-${ZLIB_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/zlib"
    export CC="$TARGET_CC" AR="$NDK_AR" RANLIB="$NDK_RANLIB"
    export CFLAGS="$COMMON_CFLAGS"
    CHOST="$AUTOTOOLS_HOST" ./configure --prefix="$SYSROOT" --static
    make -j"$JOBS"
    make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libz.a" "zlib"

# 2. libffi (static) — patch out GCC-only -print-multi-os-directory check that fails on NDK Clang
if [[ ! -f "$SYSROOT/lib/libffi.a" ]]; then
  download_and_extract "libffi" "https://github.com/libffi/libffi/releases/download/v${LIBFFI_VERSION}/libffi-${LIBFFI_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/libffi"
    sed -i 's/`$CC[^`]*-print-multi-os-directory`/./g' configure
    export CC="$TARGET_CC" CXX="$TARGET_CXX" AR="$NDK_AR" RANLIB="$NDK_RANLIB" STRIP="$NDK_STRIP"
    export CFLAGS="$COMMON_CFLAGS"
    export CXXFLAGS="$COMMON_CFLAGS"
    ./configure \
      --host="$AUTOTOOLS_HOST" \
      --prefix="$SYSROOT" \
      --libdir="$SYSROOT/lib" \
      --enable-static \
      --disable-shared \
      --disable-docs \
      --with-pic
    make -j"$JOBS"
    make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libffi.a" "libffi"

# 3. pcre2 (static)
if [[ ! -f "$SYSROOT/lib/libpcre2-8.a" ]]; then
  download_and_extract "pcre2" "https://github.com/PCRE2Project/pcre2/releases/download/pcre2-${PCRE2_VERSION}/pcre2-${PCRE2_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/pcre2"
    export CC="$TARGET_CC" CXX="$TARGET_CXX" AR="$NDK_AR" RANLIB="$NDK_RANLIB" STRIP="$NDK_STRIP"
    export CFLAGS="$COMMON_CFLAGS"
    ./configure \
      --host="$AUTOTOOLS_HOST" \
      --prefix="$SYSROOT" \
      --libdir="$SYSROOT/lib" \
      --enable-static \
      --disable-shared \
      --enable-pcre2-8 \
      --disable-pcre2grep-jit \
      --with-pic
    make -j"$JOBS"
    make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libpcre2-8.a" "libpcre2-8"

# Unset global compiler env vars before Meson builds so build-machine tools stay native x86_64
unset CC CXX AR RANLIB STRIP NM CFLAGS CXXFLAGS LDFLAGS PKG_CONFIG_PATH

# 4. glib (static)
if [[ ! -f "$SYSROOT/lib/libglib-2.0.a" ]]; then
  download_and_extract "glib" "https://download.gnome.org/sources/glib/2.80/glib-${GLIB_VERSION}.tar.xz"
  rm -rf "$BUILD_DIR/build-glib"
  meson setup "$BUILD_DIR/build-glib" "$SRC_DIR/glib" \
    --native-file "$NATIVE_FILE" \
    --cross-file "$CROSS_FILE" \
    --prefix="$SYSROOT" \
    --libdir=lib \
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
verify_static_target_archive "$SYSROOT/lib/libglib-2.0.a" "glib-2.0"

# 5. pixman (static)
if [[ ! -f "$SYSROOT/lib/libpixman-1.a" ]]; then
  download_and_extract "pixman" "https://www.cairographics.org/releases/pixman-${PIXMAN_VERSION}.tar.gz"
  rm -rf "$BUILD_DIR/build-pixman"
  PIXMAN_EXTRA_OPTS=()
  if [[ "$TARGET_ABI" == "armeabi-v7a" ]]; then
    # Disable legacy GAS ARMv6/NEON .S intrinsics on 32-bit Clang so pixman builds purely in portable C
    PIXMAN_EXTRA_OPTS+=(-Darm-simd=disabled -Dneon=disabled -Diwmmxt=disabled)
  fi
  meson setup "$BUILD_DIR/build-pixman" "$SRC_DIR/pixman" \
    --native-file "$NATIVE_FILE" \
    --cross-file "$CROSS_FILE" \
    --prefix="$SYSROOT" \
    --libdir=lib \
    --default-library=static \
    -Dlibpng=disabled \
    -Dtests=disabled \
    -Dopenmp=disabled \
    "${PIXMAN_EXTRA_OPTS[@]}"
  ninja -C "$BUILD_DIR/build-pixman" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-pixman"
fi
verify_static_target_archive "$SYSROOT/lib/libpixman-1.a" "pixman-1"

# 6. libslirp (static user-mode networking)
if [[ ! -f "$SYSROOT/lib/libslirp.a" ]]; then
  download_and_extract "libslirp" "https://gitlab.freedesktop.org/slirp/libslirp/-/archive/v${LIBSLIRP_VERSION}/libslirp-v${LIBSLIRP_VERSION}.tar.gz"
  rm -rf "$BUILD_DIR/build-slirp"
  meson setup "$BUILD_DIR/build-slirp" "$SRC_DIR/libslirp" \
    --native-file "$NATIVE_FILE" \
    --cross-file "$CROSS_FILE" \
    --prefix="$SYSROOT" \
    --libdir=lib \
    --default-library=static
  ninja -C "$BUILD_DIR/build-slirp" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-slirp"
fi
verify_static_target_archive "$SYSROOT/lib/libslirp.a" "slirp"

# 7. Official QEMU 9.1.0 (qemu-system-aarch64 + qemu-img with TCG + 9p/VirtFS)
download_and_extract "qemu" "$QEMU_URL" "$QEMU_SHA256"

# Idempotent Android Bionic patches for QEMU 9.1.0:
# - Renames V9fsStatDotl::{st_atime_nsec, st_mtime_nsec, st_ctime_nsec} -> v9_st_*
#   across fsdev/9p-marshal.h, fsdev/9p-iov-marshal.c, and hw/9pfs/9p.c without #undef
#   or -Wno-error, preserving Bionic sys/stat.h macros and keeping 9p/VirtFS enabled.
# - Adapts backends/hostmem-shm.c to memfd_create syscall under __ANDROID__ (Bionic lacks shm_open).
# - Disables Android 12+ Bionic heap tagging in system/vl.c for TCG stability.
echo "==> Applying & verifying QEMU 9.1.0 Android NDK compatibility patches..."
python3 - "$SRC_DIR/qemu" <<'PYEOF'
import os
import re
import sys

qemu_src = sys.argv[1]

def replace_exact(rel_path, old, new, already_marker):
    full_path = os.path.join(qemu_src, rel_path)
    with open(full_path, "r", encoding="utf-8") as f:
        txt = f.read()
    if already_marker in txt:
        print(f"  [OK] {rel_path} already contains {already_marker}")
        return
    if old not in txt:
        raise RuntimeError(f"Expected patch anchor not found in {rel_path}: {old[:100]!r}")
    txt = txt.replace(old, new, 1)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(txt)
    print(f"  [PATCHED] {rel_path}")

replace_exact(
    "fsdev/9p-marshal.h",
    """    uint64_t st_atime_sec;
    uint64_t st_atime_nsec;
    uint64_t st_mtime_sec;
    uint64_t st_mtime_nsec;
    uint64_t st_ctime_sec;
    uint64_t st_ctime_nsec;""",
    """    uint64_t st_atime_sec;
    uint64_t v9_st_atime_nsec;
    uint64_t st_mtime_sec;
    uint64_t v9_st_mtime_nsec;
    uint64_t st_ctime_sec;
    uint64_t v9_st_ctime_nsec;""",
    "v9_st_atime_nsec",
)

replace_exact(
    "fsdev/9p-iov-marshal.c",
    """                                      statp->st_blocks, statp->st_atime_sec,
                                      statp->st_atime_nsec,
                                      statp->st_mtime_sec,
                                      statp->st_mtime_nsec,
                                      statp->st_ctime_sec,
                                      statp->st_ctime_nsec,""",
    """                                      statp->st_blocks, statp->st_atime_sec,
                                      statp->v9_st_atime_nsec,
                                      statp->st_mtime_sec,
                                      statp->v9_st_mtime_nsec,
                                      statp->st_ctime_sec,
                                      statp->v9_st_ctime_nsec,""",
    "statp->v9_st_atime_nsec",
)

replace_exact(
    "hw/9pfs/9p.c",
    """#ifdef CONFIG_DARWIN
    v9lstat->st_atime_nsec = stbuf->st_atimespec.tv_nsec;
    v9lstat->st_mtime_nsec = stbuf->st_mtimespec.tv_nsec;
    v9lstat->st_ctime_nsec = stbuf->st_ctimespec.tv_nsec;
#else
    v9lstat->st_atime_nsec = stbuf->st_atim.tv_nsec;
    v9lstat->st_mtime_nsec = stbuf->st_mtim.tv_nsec;
    v9lstat->st_ctime_nsec = stbuf->st_ctim.tv_nsec;
#endif""",
    """#ifdef CONFIG_DARWIN
    v9lstat->v9_st_atime_nsec = stbuf->st_atimespec.tv_nsec;
    v9lstat->v9_st_mtime_nsec = stbuf->st_mtimespec.tv_nsec;
    v9lstat->v9_st_ctime_nsec = stbuf->st_ctimespec.tv_nsec;
#else
    v9lstat->v9_st_atime_nsec = stbuf->st_atim.tv_nsec;
    v9lstat->v9_st_mtime_nsec = stbuf->st_mtim.tv_nsec;
    v9lstat->v9_st_ctime_nsec = stbuf->st_ctim.tv_nsec;
#endif""",
    "v9lstat->v9_st_atime_nsec",
)

replace_exact(
    "backends/hostmem-shm.c",
    "#include \"qemu/osdep.h\"\n#include \"sysemu/hostmem.h\"\n#include \"qapi/error.h\"",
    "#include \"qemu/osdep.h\"\n#include \"sysemu/hostmem.h\"\n#include \"qapi/error.h\"\n#ifdef __ANDROID__\n#include <sys/syscall.h>\n#include <linux/memfd.h>\n#endif",
    "linux/memfd.h",
)

replace_exact(
    "backends/hostmem-shm.c",
    """    fd = shm_open(shm_name->str, oflag, mode);
    if (fd < 0) {
        error_setg_errno(errp, errno,
                         "failed to create POSIX shared memory");
        return false;
    }

    /*
     * We have the file descriptor, so we no longer need to expose the
     * POSIX shared memory object. However it will remain allocated as long as
     * there are file descriptors pointing to it.
     */
    shm_unlink(shm_name->str);""",
    """#ifdef __ANDROID__
    (void)oflag;
    (void)mode;
    fd = (int)syscall(__NR_memfd_create, shm_name->str + 1, MFD_CLOEXEC);
    if (fd < 0) {
        error_setg_errno(errp, errno,
                         "failed to create Android memfd shared memory");
        return false;
    }
#else
    fd = shm_open(shm_name->str, oflag, mode);
    if (fd < 0) {
        error_setg_errno(errp, errno,
                         "failed to create POSIX shared memory");
        return false;
    }

    /*
     * We have the file descriptor, so we no longer need to expose the
     * POSIX shared memory object. However it will remain allocated as long as
     * there are file descriptors pointing to it.
     */
    shm_unlink(shm_name->str);
#endif""",
    "__NR_memfd_create",
)

replace_exact(
    "system/vl.c",
    """#define MAX_VIRTIO_CONSOLES 1""",
    """#ifdef __ANDROID__
#include <dlfcn.h>
#ifndef M_BIONIC_SET_HEAP_TAGGING_LEVEL
#define M_BIONIC_SET_HEAP_TAGGING_LEVEL (-204)
#endif
static void android_disable_tags(void)
{
    void *lib_handle = dlopen("libc.so", RTLD_LAZY);
    if (!lib_handle) {
        return;
    }
    if (android_get_device_api_level() >= 31) {
        int (*mallopt_func)(int, int) = dlsym(lib_handle, "mallopt");
        if (mallopt_func) {
            mallopt_func(M_BIONIC_SET_HEAP_TAGGING_LEVEL, 0);
        }
    } else {
        bool (*android_mallopt)(int, void *, size_t) = dlsym(lib_handle, "android_mallopt");
        if (android_mallopt) {
            int level = 0;
            android_mallopt(8, &level, sizeof(level));
        }
    }
    dlclose(lib_handle);
}
#else
static inline void android_disable_tags(void) {}
#endif

#define MAX_VIRTIO_CONSOLES 1""",
    "android_disable_tags",
)

replace_exact(
    "system/vl.c",
    """    FILE *vmstate_dump_file = NULL;

    qemu_add_opts(&qemu_drive_opts);""",
    """    FILE *vmstate_dump_file = NULL;

    android_disable_tags();

    qemu_add_opts(&qemu_drive_opts);""",
    "android_disable_tags();",
)

# Verification check: ensure ZERO conflicting st_{a,m,c}time_nsec identifiers remain in fsdev/ or hw/9pfs/
for sub in ("fsdev", "hw/9pfs"):
    subdir = os.path.join(qemu_src, sub)
    for fname in sorted(os.listdir(subdir)):
        if not fname.endswith((".c", ".h")):
            continue
        fpath = os.path.join(subdir, fname)
        content = open(fpath, "r", encoding="utf-8").read()
        hits = re.findall(r"\b(st_atime_nsec|st_mtime_nsec|st_ctime_nsec)\b", content)
        if hits:
            raise RuntimeError(f"Unpatched conflicting identifier(s) {hits} found in {sub}/{fname}")

print("Verified: 0 conflicting st_{a,m,c}time_nsec occurrences remain in fsdev/ or hw/9pfs/.")
PYEOF

# Real NDK compiler verification: compile fsdev/9p-marshal.h alongside real Android NDK <sys/stat.h>
echo "==> Verifying patched fsdev/9p-marshal.h against real Android NDK <sys/stat.h> macros ($TARGET_ABI)..."
VERIFY_9P_DIR="$BUILD_DIR/verify-9p"
mkdir -p "$VERIFY_9P_DIR"
sed 's|#include "p9array.h"|#define P9ARRAY_DECLARE_TYPE(T) typedef struct { T *data; } T##Array|' \
  "$SRC_DIR/qemu/fsdev/9p-marshal.h" > "$VERIFY_9P_DIR/9p-marshal-check.h"
cat > "$VERIFY_9P_DIR/check_9p_bionic.c" <<'EOF'
#include <stdint.h>
#include <sys/stat.h>
#include "9p-marshal-check.h"

void verify_v9fs_stat_dotl_with_bionic_macros(const struct stat *stbuf, V9fsStatDotl *v9) {
    v9->v9_st_atime_nsec = (uint64_t)stbuf->st_atime_nsec;
    v9->v9_st_mtime_nsec = (uint64_t)stbuf->st_mtime_nsec;
    v9->v9_st_ctime_nsec = (uint64_t)stbuf->st_ctime_nsec;
}
EOF
"$TARGET_CC" $ARCH_CFLAGS -Wall -Wextra -Werror -fsyntax-only -I"$VERIFY_9P_DIR" "$VERIFY_9P_DIR/check_9p_bionic.c"
echo "Verified: Patched fsdev/9p-marshal.h compiles cleanly with real Android NDK <sys/stat.h> ($TARGET_ABI)."

QEMU_BUILD="$BUILD_DIR/build-qemu"
rm -rf "$QEMU_BUILD"
mkdir -p "$QEMU_BUILD"

QEMU_EXTRA_CFLAGS="-O2 -fPIE${ARCH_CFLAGS:+ $ARCH_CFLAGS} -I$SYSROOT/include"
QEMU_EXTRA_LDFLAGS="-pie -L$SYSROOT/lib${ARCH_LDFLAGS:+ $ARCH_LDFLAGS}"

(
  cd "$QEMU_BUILD"
  export PATH="$CROSS_BIN:$PATH"
  export PKG_CONFIG="$ANDROID_PKG_CONFIG"
  export PKG_CONFIG_LIBDIR="$SYSROOT/lib/pkgconfig:$SYSROOT/share/pkgconfig"
  unset PKG_CONFIG_PATH

  "$SRC_DIR/qemu/configure" \
    --cross-prefix="$QEMU_CROSS_PREFIX" \
    --cc="$TARGET_CC" \
    --cxx="$TARGET_CXX" \
    --host-cc=gcc \
    --prefix="$SYSROOT/qemu-out" \
    --target-list=aarch64-softmmu \
    --with-coroutine=sigaltstack \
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
    --extra-cflags="$QEMU_EXTRA_CFLAGS" \
    --extra-ldflags="$QEMU_EXTRA_LDFLAGS"

  echo "==> Checking configured QEMU 9.1.0 features ($TARGET_ABI / TCG / VNC / 9p / VirtFS / aarch64-softmmu):"
  if [[ -f config-host.h ]]; then
    grep -E "CONFIG_TCG|CONFIG_VNC|CONFIG_VIRTFS|CONFIG_FSDEV_9P|CONFIG_VIRTIO_9P|HOST_|CONFIG_ATOMIC64" config-host.h
  fi
  if [[ -f aarch64-softmmu-config-target.h ]]; then
    grep -E "TARGET_AARCH64|CONFIG_TCG" aarch64-softmmu-config-target.h
  fi

  ninja -j"$JOBS" qemu-system-aarch64 qemu-img
)

for bin_name in qemu-system-aarch64 qemu-img; do
  if [[ ! -f "$QEMU_BUILD/$bin_name" ]]; then
    echo "ERROR: Compiled QEMU binary missing: $QEMU_BUILD/$bin_name" >&2
    exit 1
  fi
done

cp "$QEMU_BUILD/qemu-system-aarch64" "$JNILIBS_DIR/libqemu-system-aarch64.so"
cp "$QEMU_BUILD/qemu-img" "$JNILIBS_DIR/libqemu-img.so"
"$NDK_STRIP" "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"
chmod 0755 "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"

if [[ -f "$SRC_DIR/qemu/pc-bios/edk2-aarch64-code.fd.bz2" ]]; then
  bzip2 -dc "$SRC_DIR/qemu/pc-bios/edk2-aarch64-code.fd.bz2" > "$ASSETS_QEMU_DIR/edk2-aarch64-code.fd"
fi

echo "==> Strict $ELF_CLASS_EXPECTED $ELF_MACHINE_EXPECTED PIE & Android Dynamic Linker Verification ($TARGET_ABI):"
for out_bin in "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"; do
  test -x "$out_bin"
  file "$out_bin"
  "$NDK_READELF" -h "$out_bin" | grep -E "Class:|Machine:|Type:"
  "$NDK_READELF" -h "$out_bin" | grep -q "$ELF_CLASS_EXPECTED"
  "$NDK_READELF" -h "$out_bin" | grep -q "$ELF_MACHINE_EXPECTED"
  "$NDK_READELF" -h "$out_bin" | grep -q "DYN"
  local_interp="$("$NDK_READELF" -l "$out_bin" | grep "Requesting program interpreter")"
  echo "$local_interp"
  echo "$local_interp" | grep -qE ": ${ANDROID_LINKER_EXPECTED}\]"
  echo "--- Dynamic NEEDED dependencies for $(basename "$out_bin") ---"
  NEEDED_DEPS="$("$NDK_READELF" -d "$out_bin" | grep "NEEDED")"
  echo "$NEEDED_DEPS"
  echo "$NEEDED_DEPS" | grep -q "libc\.so"
  if echo "$NEEDED_DEPS" | grep -qE "libc\.so\.6|libpthread\.so\.0|libglib-2\.0|libpixman"; then
    echo "ERROR: Non-Android host shared library dependency detected in $out_bin!" >&2
    exit 1
  fi
  sha256sum "$out_bin"
done

ls -lh "$JNILIBS_DIR" "$ASSETS_QEMU_DIR"
