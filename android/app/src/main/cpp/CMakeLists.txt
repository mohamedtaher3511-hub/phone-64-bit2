cmake_minimum_required(VERSION 3.22.1)
project("qemu_native_bridge")

option(REQUIRE_QEMU_BINARY "Require compiled libqemu-system-aarch64.so and libqemu-img.so in jniLibs" OFF)

set(QEMU_PREBUILT_BIN "${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/${ANDROID_ABI}/libqemu-system-aarch64.so")
set(QEMU_IMG_BIN "${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/${ANDROID_ABI}/libqemu-img.so")

if(EXISTS "${QEMU_PREBUILT_BIN}" AND EXISTS "${QEMU_IMG_BIN}")
    message(STATUS "Found compiled QEMU binaries for ${ANDROID_ABI}: ${QEMU_PREBUILT_BIN}, ${QEMU_IMG_BIN}")
    add_library(qemu_system_aarch64 SHARED IMPORTED)
    set_target_properties(qemu_system_aarch64 PROPERTIES IMPORTED_LOCATION "${QEMU_PREBUILT_BIN}")
elseif(REQUIRE_QEMU_BINARY)
    message(FATAL_ERROR "Missing compiled QEMU 9.1 binaries for ${ANDROID_ABI} at ${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/${ANDROID_ABI}/. Run scripts/build-qemu-android.sh android ${ANDROID_ABI} before building the APK.")
else()
    message(WARNING "QEMU prebuilts not yet present for ${ANDROID_ABI}; run scripts/build-qemu-android.sh or CI workflow before packaging release APK.")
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

find_library(
        android-lib
        android
)

target_link_libraries(
        qemu_native_bridge
        ${log-lib}
        ${android-lib}
)
