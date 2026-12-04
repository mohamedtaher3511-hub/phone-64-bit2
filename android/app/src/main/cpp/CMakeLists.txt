cmake_minimum_required(VERSION 3.22.1)
project("qemu_native_bridge")

option(REQUIRE_QEMU_BINARY "Require compiled libqemu-system-aarch64.so in jniLibs" OFF)

set(QEMU_PREBUILT_BIN "${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/${ANDROID_ABI}/libqemu-system-aarch64.so")

if(EXISTS "${QEMU_PREBUILT_BIN}")
    message(STATUS "Found compiled QEMU binary for ${ANDROID_ABI}: ${QEMU_PREBUILT_BIN}")
    add_library(qemu_system_aarch64 SHARED IMPORTED)
    set_target_properties(qemu_system_aarch64 PROPERTIES IMPORTED_LOCATION "${QEMU_PREBUILT_BIN}")
elseif(REQUIRE_QEMU_BINARY)
    message(FATAL_ERROR "Missing compiled QEMU 9.1 binary for ${ANDROID_ABI} at ${QEMU_PREBUILT_BIN}. Run scripts/build-qemu-android.sh before building the APK.")
else()
    message(WARNING "libqemu-system-aarch64.so not yet present at ${QEMU_PREBUILT_BIN}; run scripts/build-qemu-android.sh or CI workflow before packaging release APK.")
endif()

add_library(
        qemu_native_bridge
        SHARED
        qemu-jni.cpp
)

target_compile_options(qemu_native_bridge PRIVATE -Wall -Wextra -Werror=return-type)

find_library(
        log-lib
        log
)

target_link_libraries(
        qemu_native_bridge
        ${log-lib}
)
