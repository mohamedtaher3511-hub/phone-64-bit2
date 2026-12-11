import JSZip from 'jszip';
import { VmConfig } from '../types/vm';

export function generateVirtualPhoneAndroidProject(config: VmConfig): Record<string, string> {
  const packageName = 'com.droidforge.virtualphone';
  const packagePath = 'com/droidforge/virtualphone';
  const appName = 'DroidForge Pro Virtual Smartphone';

  return {
    'settings.gradle.kts': `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "DroidForgeVirtualPhone"
include(":app")
`,

    'build.gradle.kts': `plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}
`,

    'gradle/libs.versions.toml': `[versions]
agp = "8.7.2"
kotlin = "2.0.21"
coreKtx = "1.15.0"
lifecycleRuntimeKtx = "2.8.7"
activityCompose = "1.9.3"
composeBom = "2024.11.00"
junit4 = "4.13.2"
androidxJunit = "1.2.1"
androidxTestRunner = "1.6.2"
androidxTestCore = "1.6.1"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "coreKtx" }
androidx-lifecycle-runtime-ktx = { group = "androidx.lifecycle", name = "lifecycle-runtime-ktx", version.ref = "lifecycleRuntimeKtx" }
androidx-activity-compose = { group = "androidx.activity", name = "activity-compose", version.ref = "activityCompose" }
androidx-compose-bom = { group = "androidx.compose", name = "compose-bom", version.ref = "composeBom" }
androidx-ui = { group = "androidx.compose.ui", name = "ui" }
androidx-ui-graphics = { group = "androidx.compose.ui", name = "ui-graphics" }
androidx-ui-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview" }
androidx-material3 = { group = "androidx.compose.material3", name = "material3" }
junit = { group = "junit", name = "junit", version.ref = "junit4" }
androidx-junit = { group = "androidx.test.ext", name = "junit", version.ref = "androidxJunit" }
androidx-test-runner = { group = "androidx.test", name = "runner", version.ref = "androidxTestRunner" }
androidx-test-core = { group = "androidx.test", name = "core", version.ref = "androidxTestCore" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }
`,

    'gradle.properties': `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,

    'app/build.gradle.kts': `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

val requireQemuBinary = (project.findProperty("REQUIRE_QEMU_BINARY") as? String) ?: "OFF"
val targetAbi = ((project.findProperty("TARGET_ABI") as? String)?.trim()?.takeIf { it.isNotEmpty() }) ?: "arm64-v8a"
if (targetAbi != "arm64-v8a" && targetAbi != "armeabi-v7a") {
    throw GradleException("Unsupported TARGET_ABI='$targetAbi'. Expected 'arm64-v8a' or 'armeabi-v7a'.")
}

android {
    namespace = "${packageName}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${packageName}"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        ndk {
            abiFilters.clear()
            abiFilters.add(targetAbi)
        }

        externalNativeBuild {
            cmake {
                cppFlags += "-std=c++17"
                arguments += "-DANDROID_STL=c++_shared"
                arguments += "-DREQUIRE_QEMU_BINARY=$requireQemuBinary"
            }
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.core)
}
`,

    'app/proguard-rules.pro': `# Keep Compose & JNI runtime symbols
-keepattributes Signature,InnerClasses,EnclosingMethod
-keep class com.droidforge.virtualphone.vm.** { *; }
`,

    'app/src/main/cpp/CMakeLists.txt': `cmake_minimum_required(VERSION 3.22.1)
project("qemu_native_bridge")

option(REQUIRE_QEMU_BINARY "Require compiled libqemu-system-aarch64.so and libqemu-img.so in jniLibs" OFF)

set(QEMU_PREBUILT_BIN "\${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/\${ANDROID_ABI}/libqemu-system-aarch64.so")
set(QEMU_IMG_BIN "\${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/\${ANDROID_ABI}/libqemu-img.so")

if(EXISTS "\${QEMU_PREBUILT_BIN}" AND EXISTS "\${QEMU_IMG_BIN}")
    message(STATUS "Found compiled QEMU binaries for \${ANDROID_ABI}: \${QEMU_PREBUILT_BIN}, \${QEMU_IMG_BIN}")
    add_library(qemu_system_aarch64 SHARED IMPORTED)
    set_target_properties(qemu_system_aarch64 PROPERTIES IMPORTED_LOCATION "\${QEMU_PREBUILT_BIN}")
elseif(REQUIRE_QEMU_BINARY)
    message(FATAL_ERROR "Missing compiled QEMU 9.1 binaries for \${ANDROID_ABI} at \${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/\${ANDROID_ABI}/. Run scripts/build-qemu-android.sh android \${ANDROID_ABI} before building the APK.")
else()
    message(WARNING "QEMU prebuilts not yet present for \${ANDROID_ABI}; run scripts/build-qemu-android.sh or CI workflow before packaging release APK.")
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
        \${log-lib}
        \${android-lib}
)
`,

    'app/src/main/cpp/qemu-jni.cpp': `#include <jni.h>
#include <android/log.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <mutex>
#include <signal.h>
#include <string>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>
#include <vector>

#define LOG_TAG "QemuNativeBridge"
#define ALOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define ALOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {
std::mutex g_proc_mutex;
pid_t g_qemu_pid = -1;
int g_stdin_fd = -1;
int g_stdout_fd = -1;
int g_stderr_fd = -1;
int g_last_exit_code = -1;
bool g_has_exited = false;

std::mutex g_display_mutex;
ANativeWindow* g_native_window = nullptr;
int g_display_width = 0;
int g_display_height = 0;

void close_fd_safe(int& fd) {
    if (fd >= 0) {
        close(fd);
        fd = -1;
    }
}

void close_all_pipes_locked() {
    close_fd_safe(g_stdin_fd);
    close_fd_safe(g_stdout_fd);
    close_fd_safe(g_stderr_fd);
}

void set_nonblocking(int fd) {
    int flags = fcntl(fd, F_GETFL, 0);
    if (flags >= 0) {
        fcntl(fd, F_SETFL, flags | O_NONBLOCK);
    }
}

int decode_wait_status(int status) {
    if (WIFEXITED(status)) {
        return WEXITSTATUS(status);
    }
    if (WIFSIGNALED(status)) {
        return 128 + WTERMSIG(status);
    }
    return -1;
}
} // namespace

extern "C" JNIEXPORT jboolean JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeFileExistsExecutable(
        JNIEnv* env,
        jobject /* this */,
        jstring path) {
    if (!path) return JNI_FALSE;
    const char* nativePath = env->GetStringUTFChars(path, nullptr);
    bool ok = (nativePath != nullptr) && (access(nativePath, F_OK | X_OK) == 0);
    if (nativePath) env->ReleaseStringUTFChars(path, nativePath);
    return ok ? JNI_TRUE : JNI_FALSE;
}

extern char** environ;

extern "C" JNIEXPORT jint JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeStartQemu(
        JNIEnv* env,
        jobject /* this */,
        jstring qemuPath,
        jobjectArray argsArray,
        jstring tmpDir,
        jstring homeDir) {
    if (!qemuPath) {
        ALOGE("nativeStartQemu: qemuPath is null");
        return -1;
    }

    const char* rawPath = env->GetStringUTFChars(qemuPath, nullptr);
    if (!rawPath) return -1;
    std::string exePath(rawPath);
    env->ReleaseStringUTFChars(qemuPath, rawPath);

    std::string tmpDirStr;
    if (tmpDir != nullptr) {
        const char* rawTmp = env->GetStringUTFChars(tmpDir, nullptr);
        if (rawTmp) {
            tmpDirStr.assign(rawTmp);
            env->ReleaseStringUTFChars(tmpDir, rawTmp);
        }
    }

    std::string homeDirStr;
    if (homeDir != nullptr) {
        const char* rawHome = env->GetStringUTFChars(homeDir, nullptr);
        if (rawHome) {
            homeDirStr.assign(rawHome);
            env->ReleaseStringUTFChars(homeDir, rawHome);
        }
    }

    if (access(exePath.c_str(), F_OK) != 0) {
        ALOGE("QEMU binary not found at: %s (errno=%d: %s)", exePath.c_str(), errno, strerror(errno));
        return -2;
    }
    if (access(exePath.c_str(), X_OK) != 0) {
        ALOGE("QEMU binary is not executable at: %s (errno=%d: %s)", exePath.c_str(), errno, strerror(errno));
        return -3;
    }

    std::vector<std::string> argStorage;
    argStorage.push_back(exePath);

    if (argsArray != nullptr) {
        jsize argCount = env->GetArrayLength(argsArray);
        argStorage.reserve(static_cast<size_t>(argCount) + 1);
        for (jsize i = 0; i < argCount; ++i) {
            auto jArg = static_cast<jstring>(env->GetObjectArrayElement(argsArray, i));
            if (jArg != nullptr) {
                const char* cArg = env->GetStringUTFChars(jArg, nullptr);
                if (cArg != nullptr) {
                    argStorage.emplace_back(cArg);
                    env->ReleaseStringUTFChars(jArg, cArg);
                }
                env->DeleteLocalRef(jArg);
            }
        }
    }

    std::vector<std::string> envStorage;
    if (environ != nullptr) {
        for (char** ep = environ; *ep != nullptr; ++ep) {
            std::string entry(*ep);
            if (!tmpDirStr.empty() && entry.rfind("TMPDIR=", 0) == 0) continue;
            if (!homeDirStr.empty() && entry.rfind("HOME=", 0) == 0) continue;
            envStorage.push_back(std::move(entry));
        }
    }
    if (!tmpDirStr.empty()) envStorage.push_back("TMPDIR=" + tmpDirStr);
    if (!homeDirStr.empty()) envStorage.push_back("HOME=" + homeDirStr);

    std::lock_guard<std::mutex> lock(g_proc_mutex);
    if (g_qemu_pid > 0) {
        int st = 0;
        pid_t w = waitpid(g_qemu_pid, &st, WNOHANG);
        if (w == 0) {
            ALOGE("Refusing to start: QEMU already running with pid=%d", g_qemu_pid);
            return -4;
        }
        g_qemu_pid = -1;
        close_all_pipes_locked();
    }

    int stdinPipe[2] = {-1, -1};
    int stdoutPipe[2] = {-1, -1};
    int stderrPipe[2] = {-1, -1};

    if (pipe(stdinPipe) != 0 || pipe(stdoutPipe) != 0 || pipe(stderrPipe) != 0) {
        ALOGE("Failed to create pipes: %s", strerror(errno));
        close_fd_safe(stdinPipe[0]); close_fd_safe(stdinPipe[1]);
        close_fd_safe(stdoutPipe[0]); close_fd_safe(stdoutPipe[1]);
        close_fd_safe(stderrPipe[0]); close_fd_safe(stderrPipe[1]);
        return -5;
    }

    std::vector<char*> argv;
    argv.reserve(argStorage.size() + 1);
    for (auto& s : argStorage) {
        argv.push_back(const_cast<char*>(s.c_str()));
    }
    argv.push_back(nullptr);

    std::vector<char*> envp;
    envp.reserve(envStorage.size() + 1);
    for (auto& e : envStorage) {
        envp.push_back(const_cast<char*>(e.c_str()));
    }
    envp.push_back(nullptr);

    ALOGI("Spawning QEMU binary: %s with %zu args", exePath.c_str(), argStorage.size() - 1);

    pid_t pid = fork();
    if (pid < 0) {
        ALOGE("fork() failed: %s", strerror(errno));
        close_fd_safe(stdinPipe[0]); close_fd_safe(stdinPipe[1]);
        close_fd_safe(stdoutPipe[0]); close_fd_safe(stdoutPipe[1]);
        close_fd_safe(stderrPipe[0]); close_fd_safe(stderrPipe[1]);
        return -6;
    }

    if (pid == 0) {
        dup2(stdinPipe[0], STDIN_FILENO);
        dup2(stdoutPipe[1], STDOUT_FILENO);
        dup2(stderrPipe[1], STDERR_FILENO);

        close(stdinPipe[0]);
        close(stdinPipe[1]);
        close(stdoutPipe[0]);
        close(stdoutPipe[1]);
        close(stderrPipe[0]);
        close(stderrPipe[1]);

        execve(exePath.c_str(), argv.data(), envp.data());
        int err = errno;
        dprintf(STDERR_FILENO, "execve(%s) failed: errno=%d (%s)\\n", exePath.c_str(), err, strerror(err));
        ALOGE("execve(%s) failed: errno=%d (%s)", exePath.c_str(), err, strerror(err));
        _exit(127);
    }

    close_fd_safe(stdinPipe[0]);
    close_fd_safe(stdoutPipe[1]);
    close_fd_safe(stderrPipe[1]);

    set_nonblocking(stdoutPipe[0]);
    set_nonblocking(stderrPipe[0]);

    g_qemu_pid = pid;
    g_stdin_fd = stdinPipe[1];
    g_stdout_fd = stdoutPipe[0];
    g_stderr_fd = stderrPipe[0];
    g_last_exit_code = -1;
    g_has_exited = false;

    ALOGI("QEMU child process spawned with real pid=%d", pid);
    return static_cast<jint>(pid);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeIsProcessAlive(
        JNIEnv* /* env */,
        jobject /* this */,
        jint pid) {
    if (pid <= 0) return JNI_FALSE;
    std::lock_guard<std::mutex> lock(g_proc_mutex);

    if (g_has_exited && g_qemu_pid != pid) {
        return JNI_FALSE;
    }

    int status = 0;
    pid_t result = waitpid(static_cast<pid_t>(pid), &status, WNOHANG);
    if (result == 0) {
        return JNI_TRUE;
    }
    if (result == static_cast<pid_t>(pid)) {
        g_last_exit_code = decode_wait_status(status);
        g_has_exited = true;
        if (g_qemu_pid == pid) {
            g_qemu_pid = -1;
        }
        ALOGI("QEMU pid=%d exited with code=%d", pid, g_last_exit_code);
        return JNI_FALSE;
    }
    if (errno == ECHILD) {
        return (kill(static_cast<pid_t>(pid), 0) == 0) ? JNI_TRUE : JNI_FALSE;
    }
    return JNI_FALSE;
}

extern "C" JNIEXPORT jint JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeGetLastExitCode(
        JNIEnv* /* env */,
        jobject /* this */) {
    std::lock_guard<std::mutex> lock(g_proc_mutex);
    return static_cast<jint>(g_last_exit_code);
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeReadOutput(
        JNIEnv* env,
        jobject /* this */,
        jboolean readStderr) {
    int fd = -1;
    {
        std::lock_guard<std::mutex> lock(g_proc_mutex);
        fd = readStderr ? g_stderr_fd : g_stdout_fd;
    }
    if (fd < 0) return nullptr;

    char buffer[4096];
    std::vector<jbyte> collected;
    while (true) {
        ssize_t n = read(fd, buffer, sizeof(buffer));
        if (n > 0) {
            collected.insert(collected.end(), buffer, buffer + n);
            if (collected.size() >= 32768) break;
        } else if (n == 0) {
            std::lock_guard<std::mutex> lock(g_proc_mutex);
            if (readStderr) close_fd_safe(g_stderr_fd);
            else close_fd_safe(g_stdout_fd);
            break;
        } else {
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                break;
            }
            break;
        }
    }

    if (collected.empty()) {
        return env->NewByteArray(0);
    }
    jbyteArray out = env->NewByteArray(static_cast<jsize>(collected.size()));
    if (!out) return nullptr;
    env->SetByteArrayRegion(out, 0, static_cast<jsize>(collected.size()), collected.data());
    return out;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeWriteStdin(
        JNIEnv* env,
        jobject /* this */,
        jstring input) {
    if (!input) return JNI_FALSE;
    std::lock_guard<std::mutex> lock(g_proc_mutex);
    if (g_stdin_fd < 0) return JNI_FALSE;

    const char* utf = env->GetStringUTFChars(input, nullptr);
    if (!utf) return JNI_FALSE;

    size_t len = strlen(utf);
    size_t written = 0;
    bool ok = true;
    while (written < len) {
        ssize_t n = write(g_stdin_fd, utf + written, len - written);
        if (n <= 0) {
            if (errno == EINTR) continue;
            ok = false;
            break;
        }
        written += static_cast<size_t>(n);
    }
    env->ReleaseStringUTFChars(input, utf);
    return ok ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jint JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeStopQemu(
        JNIEnv* /* env */,
        jobject /* this */,
        jint pid,
        jboolean forceKill) {
    if (pid <= 0) return -1;
    pid_t target = static_cast<pid_t>(pid);

    {
        std::lock_guard<std::mutex> lock(g_proc_mutex);
        if (g_has_exited && g_qemu_pid != target) {
            close_all_pipes_locked();
            return static_cast<jint>(g_last_exit_code);
        }
    }

    int sig = forceKill ? SIGKILL : SIGTERM;
    if (kill(target, sig) != 0) {
        if (errno != ESRCH) {
            ALOGE("kill(%d, %d) failed: %s", pid, sig, strerror(errno));
            return -2;
        }
    }

    int finalExitCode = -1;
    bool reapedDone = false;

    for (int i = 0; i < 40; ++i) {
        {
            std::lock_guard<std::mutex> lock(g_proc_mutex);
            if (g_has_exited) {
                finalExitCode = g_last_exit_code;
                reapedDone = true;
                break;
            }
            int status = 0;
            pid_t w = waitpid(target, &status, WNOHANG);
            if (w == target) {
                g_last_exit_code = decode_wait_status(status);
                g_has_exited = true;
                finalExitCode = g_last_exit_code;
                reapedDone = true;
                break;
            } else if (w < 0 && errno == ECHILD) {
                reapedDone = true;
                finalExitCode = g_has_exited ? g_last_exit_code : -1;
                break;
            }
        }
        usleep(50000);
    }

    if (!reapedDone) {
        ALOGI("QEMU pid=%d did not exit after SIGTERM, escalating to SIGKILL", pid);
        kill(target, SIGKILL);
        int status = 0;
        pid_t w = waitpid(target, &status, 0);
        std::lock_guard<std::mutex> lock(g_proc_mutex);
        if (w == target) {
            g_last_exit_code = decode_wait_status(status);
            g_has_exited = true;
        }
        finalExitCode = g_last_exit_code;
    }

    std::lock_guard<std::mutex> lock(g_proc_mutex);
    if (g_qemu_pid == target) {
        g_qemu_pid = -1;
    }
    close_all_pipes_locked();

    ALOGI("Stopped QEMU pid=%d, final exitCode=%d", pid, finalExitCode);
    return static_cast<jint>(finalExitCode);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeAttachSurface(
        JNIEnv* env,
        jobject /* this */,
        jobject surface) {
    std::lock_guard<std::mutex> lock(g_display_mutex);
    if (g_native_window != nullptr) {
        ANativeWindow_release(g_native_window);
        g_native_window = nullptr;
    }
    if (!surface) return JNI_FALSE;
    g_native_window = ANativeWindow_fromSurface(env, surface);
    if (!g_native_window) {
        ALOGE("nativeAttachSurface: ANativeWindow_fromSurface failed");
        return JNI_FALSE;
    }
    ALOGI("nativeAttachSurface: successfully attached ANativeWindow=%p", g_native_window);
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeDetachSurface(
        JNIEnv* /* env */,
        jobject /* this */) {
    std::lock_guard<std::mutex> lock(g_display_mutex);
    if (g_native_window != nullptr) {
        ANativeWindow_release(g_native_window);
        g_native_window = nullptr;
        ALOGI("nativeDetachSurface: detached and released ANativeWindow");
    }
}

extern "C" JNIEXPORT jboolean JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeSetSurfaceGeometry(
        JNIEnv* /* env */,
        jobject /* this */,
        jint width,
        jint height,
        jint format) {
    if (width <= 0 || height <= 0 || width > 8192 || height > 8192) return JNI_FALSE;
    std::lock_guard<std::mutex> lock(g_display_mutex);
    if (!g_native_window) return JNI_FALSE;
    g_display_width = width;
    g_display_height = height;
    int32_t androidFormat = (format == 1) ? WINDOW_FORMAT_RGBA_8888 : WINDOW_FORMAT_RGBX_8888;
    int res = ANativeWindow_setBuffersGeometry(g_native_window, width, height, androidFormat);
    ALOGI("nativeSetSurfaceGeometry: %dx%d format=%d res=%d", g_display_width, g_display_height, androidFormat, res);
    return (res == 0) ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_${packagePath.replace(/\//g, '_')}_vm_GuestVmEngine_nativeRenderRgbaFrame(
        JNIEnv* env,
        jobject /* this */,
        jbyteArray frameData,
        jint width,
        jint height) {
    if (!frameData || width <= 0 || height <= 0 || width > 8192 || height > 8192) return JNI_FALSE;
    std::lock_guard<std::mutex> lock(g_display_mutex);
    if (!g_native_window) return JNI_FALSE;

    ANativeWindow_Buffer buffer;
    if (ANativeWindow_lock(g_native_window, &buffer, nullptr) != 0) {
        return JNI_FALSE;
    }

    jsize dataLen = env->GetArrayLength(frameData);
    int64_t requiredBytes = static_cast<int64_t>(width) * static_cast<int64_t>(height) * 4LL;
    if (static_cast<int64_t>(dataLen) < requiredBytes) {
        ANativeWindow_unlockAndPost(g_native_window);
        return JNI_FALSE;
    }

    jbyte* pixels = env->GetByteArrayElements(frameData, nullptr);
    if (!pixels) {
        ANativeWindow_unlockAndPost(g_native_window);
        return JNI_FALSE;
    }

    auto* srcRow = reinterpret_cast<const uint8_t*>(pixels);
    auto* dstRow = reinterpret_cast<uint8_t*>(buffer.bits);
    int copyWidth = (width < buffer.width) ? width : buffer.width;
    int copyHeight = (height < buffer.height) ? height : buffer.height;
    size_t srcStrideBytes = static_cast<size_t>(width) * 4;
    size_t dstStrideBytes = static_cast<size_t>(buffer.stride) * 4;
    size_t rowBytes = static_cast<size_t>(copyWidth) * 4;

    for (int y = 0; y < copyHeight; ++y) {
        memcpy(dstRow + y * dstStrideBytes, srcRow + y * srcStrideBytes, rowBytes);
    }

    env->ReleaseByteArrayElements(frameData, pixels, JNI_ABORT);
    ANativeWindow_unlockAndPost(g_native_window);
    return JNI_TRUE;
}

`,

    [`app/src/main/java/${packagePath}/vm/DiskImageManager.kt`]: `package ${packageName}.vm

import android.content.Context
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

data class Qcow2ValidationResult(
    val valid: Boolean,
    val version: Int = 0,
    val clusterBits: Int = 0,
    val virtualSizeBytes: Long = 0L,
    val fileSizeBytes: Long = 0L,
    val errorMessage: String? = null
)

sealed class DiskStatus {
    data object Missing : DiskStatus()

    data class Ready(
        val path: String,
        val displayName: String,
        val fileSizeBytes: Long,
        val qcow2Version: Int,
        val virtualSizeBytes: Long
    ) : DiskStatus()

    data class Invalid(
        val path: String,
        val displayName: String,
        val reason: String
    ) : DiskStatus()
}

interface DiskImportListener {
    fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long)
}

class DiskImageManager(private val context: Context) {
    companion object {
        private const val PREFS_NAME = "droidforge_vm_prefs"
        private const val KEY_ACTIVE_DISK_PATH = "active_disk_path"
        private const val KEY_ACTIVE_DISK_NAME = "active_disk_name"
        private const val KEY_ACTIVE_DISK_SIZE_BYTES = "active_disk_size_bytes"

        private const val DEFAULT_LEGACY_DISK_NAME = "ubuntu-24.04-arm64.qcow2"
        private const val DISKS_SUBDIR = "disks"
        private const val TMP_SUFFIX = ".importing.tmp"
        private const val MIN_QCOW2_V2_HEADER_BYTES = 72
        private const val MIN_QCOW2_V3_HEADER_BYTES = 104
        private const val COPY_BUFFER_BYTES = 256 * 1024
        private const val MIN_FREE_SPACE_MARGIN_BYTES = 4L * 1024L * 1024L

        fun formatBytes(bytes: Long): String {
            if (bytes < 1024L) return "$bytes B"
            val kib = bytes / 1024.0
            if (kib < 1024.0) return String.format(Locale.US, "%.1f KB", kib)
            val mib = kib / 1024.0
            if (mib < 1024.0) return String.format(Locale.US, "%.1f MB", mib)
            val gib = mib / 1024.0
            return String.format(Locale.US, "%.2f GB", gib)
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val disksDir = File(context.filesDir, DISKS_SUBDIR)

    fun getDefaultDiskPath(): String {
        val saved = prefs.getString(KEY_ACTIVE_DISK_PATH, null)
        if (!saved.isNullOrBlank()) return saved
        return File(context.filesDir, DEFAULT_LEGACY_DISK_NAME).absolutePath
    }

    fun cleanupStaleTempFiles() {
        if (!disksDir.exists()) return
        disksDir.listFiles()?.forEach { child ->
            if (child.isFile && child.name.endsWith(TMP_SUFFIX)) {
                child.delete()
            }
        }
    }

    fun validateQcow2Header(header: ByteArray, readLen: Int, totalFileSize: Long): Qcow2ValidationResult {
        if (readLen < MIN_QCOW2_V2_HEADER_BYTES || totalFileSize < MIN_QCOW2_V2_HEADER_BYTES) {
            return Qcow2ValidationResult(
                valid = false,
                fileSizeBytes = totalFileSize,
                errorMessage = "File too small (\${totalFileSize} bytes) to contain a valid QCOW2 header"
            )
        }

        val magicOk = header[0] == 'Q'.code.toByte() &&
            header[1] == 'F'.code.toByte() &&
            header[2] == 'I'.code.toByte() &&
            header[3] == 0xFB.toByte()

        if (!magicOk) {
            return Qcow2ValidationResult(
                valid = false,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 magic signature (expected QFI\\\\xfb)"
            )
        }

        val buf = ByteBuffer.wrap(header, 0, readLen).order(ByteOrder.BIG_ENDIAN)
        val version = buf.getInt(4)
        if (version != 2 && version != 3) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                fileSizeBytes = totalFileSize,
                errorMessage = "Unsupported QCOW2 version: $version (expected 2 or 3)"
            )
        }

        val clusterBits = buf.getInt(20)
        if (clusterBits !in 9..21) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                clusterBits = clusterBits,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 cluster_bits=$clusterBits (expected 9..21)"
            )
        }

        val virtualSize = buf.getLong(24)
        val maxSaneVirtualBytes = 8L * 1024L * 1024L * 1024L * 1024L // 8 TB sanity cap
        if (virtualSize <= 0L || virtualSize > maxSaneVirtualBytes) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                clusterBits = clusterBits,
                virtualSizeBytes = virtualSize,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 virtual size: $virtualSize"
            )
        }

        if (version == 3) {
            if (readLen < MIN_QCOW2_V3_HEADER_BYTES || totalFileSize < MIN_QCOW2_V3_HEADER_BYTES) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Truncated QCOW2 v3 header"
                )
            }
            val refcountOrder = buf.getInt(96)
            if (refcountOrder !in 0..6) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Invalid QCOW2 v3 refcount_order=$refcountOrder (expected 0..6)"
                )
            }
            val headerLength = buf.getInt(100)
            if (headerLength < MIN_QCOW2_V3_HEADER_BYTES) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Invalid QCOW2 v3 header_length=$headerLength (expected >= 104)"
                )
            }
        }

        return Qcow2ValidationResult(
            valid = true,
            version = version,
            clusterBits = clusterBits,
            virtualSizeBytes = virtualSize,
            fileSizeBytes = totalFileSize
        )
    }

    fun validateQcow2File(file: File): Qcow2ValidationResult {
        if (!file.exists()) {
            return Qcow2ValidationResult(valid = false, errorMessage = "File does not exist: \${file.absolutePath}")
        }
        if (!file.isFile || !file.canRead()) {
            return Qcow2ValidationResult(valid = false, errorMessage = "Disk file is unreadable: \${file.absolutePath}")
        }
        val length = file.length()
        if (length <= 0L) {
            return Qcow2ValidationResult(valid = false, fileSizeBytes = length, errorMessage = "Disk file is empty (0 bytes)")
        }

        return try {
            val header = ByteArray(MIN_QCOW2_V3_HEADER_BYTES)
            val bytesRead = FileInputStream(file).use { input ->
                var totalRead = 0
                while (totalRead < header.size) {
                    val n = input.read(header, totalRead, header.size - totalRead)
                    if (n <= 0) break
                    totalRead += n
                }
                totalRead
            }
            validateQcow2Header(header, bytesRead, length)
        } catch (e: IOException) {
            Qcow2ValidationResult(
                valid = false,
                fileSizeBytes = length,
                errorMessage = "Failed to read QCOW2 header: \${e.message ?: "I/O error"}"
            )
        }
    }

    fun resolveActiveDisk(): DiskStatus {
        cleanupStaleTempFiles()

        val savedPath = prefs.getString(KEY_ACTIVE_DISK_PATH, null)
        val savedName = prefs.getString(KEY_ACTIVE_DISK_NAME, null)
        if (!savedPath.isNullOrBlank()) {
            val savedFile = File(savedPath)
            if (savedFile.exists()) {
                val displayName = savedName?.takeIf { it.isNotBlank() } ?: savedFile.name
                val validation = validateQcow2File(savedFile)
                return if (validation.valid) {
                    DiskStatus.Ready(
                        path = savedFile.absolutePath,
                        displayName = displayName,
                        fileSizeBytes = validation.fileSizeBytes,
                        qcow2Version = validation.version,
                        virtualSizeBytes = validation.virtualSizeBytes
                    )
                } else {
                    DiskStatus.Invalid(
                        path = savedFile.absolutePath,
                        displayName = displayName,
                        reason = validation.errorMessage ?: "Invalid QCOW2 image"
                    )
                }
            }
        }

        // Check legacy ADB push path if present in app filesDir
        val legacyFile = File(context.filesDir, DEFAULT_LEGACY_DISK_NAME)
        if (legacyFile.exists()) {
            val validation = validateQcow2File(legacyFile)
            return if (validation.valid) {
                persistActiveDisk(legacyFile.absolutePath, legacyFile.name, validation.fileSizeBytes)
                DiskStatus.Ready(
                    path = legacyFile.absolutePath,
                    displayName = legacyFile.name,
                    fileSizeBytes = validation.fileSizeBytes,
                    qcow2Version = validation.version,
                    virtualSizeBytes = validation.virtualSizeBytes
                )
            } else {
                DiskStatus.Invalid(
                    path = legacyFile.absolutePath,
                    displayName = legacyFile.name,
                    reason = validation.errorMessage ?: "Invalid QCOW2 image"
                )
            }
        }

        // Fallback: check if any validated disk already sits in filesDir/disks
        if (disksDir.exists()) {
            val candidate = disksDir.listFiles()
                ?.firstOrNull { it.isFile && !it.name.endsWith(TMP_SUFFIX) }
            if (candidate != null) {
                val validation = validateQcow2File(candidate)
                if (validation.valid) {
                    persistActiveDisk(candidate.absolutePath, candidate.name, validation.fileSizeBytes)
                    return DiskStatus.Ready(
                        path = candidate.absolutePath,
                        displayName = candidate.name,
                        fileSizeBytes = validation.fileSizeBytes,
                        qcow2Version = validation.version,
                        virtualSizeBytes = validation.virtualSizeBytes
                    )
                }
            }
        }

        return DiskStatus.Missing
    }

    fun clearActiveDiskPreference() {
        prefs.edit()
            .remove(KEY_ACTIVE_DISK_PATH)
            .remove(KEY_ACTIVE_DISK_NAME)
            .remove(KEY_ACTIVE_DISK_SIZE_BYTES)
            .commit()
    }

    fun registerVerifiedDisk(file: File, displayName: String = file.name): Result<DiskStatus.Ready> {
        val validation = validateQcow2File(file)
        if (!validation.valid) {
            return Result.failure(
                IOException("Cannot register invalid QCOW2 file '\${file.name}': \${validation.errorMessage}")
            )
        }
        if (disksDir.exists()) {
            disksDir.listFiles()?.forEach { other ->
                if (other.isFile && other.absolutePath != file.absolutePath && !other.name.endsWith(TMP_SUFFIX)) {
                    other.delete()
                }
            }
        }
        persistActiveDisk(file.absolutePath, displayName, validation.fileSizeBytes)
        return Result.success(
            DiskStatus.Ready(
                path = file.absolutePath,
                displayName = displayName,
                fileSizeBytes = validation.fileSizeBytes,
                qcow2Version = validation.version,
                virtualSizeBytes = validation.virtualSizeBytes
            )
        )
    }

    private fun persistActiveDisk(path: String, displayName: String, sizeBytes: Long) {
        prefs.edit()
            .putString(KEY_ACTIVE_DISK_PATH, path)
            .putString(KEY_ACTIVE_DISK_NAME, displayName)
            .putLong(KEY_ACTIVE_DISK_SIZE_BYTES, sizeBytes)
            .commit()
    }

    private fun queryUriMetadata(uri: Uri): Pair<String, Long> {
        if (uri.scheme == "file") {
            val f = uri.path?.let { File(it) }
            if (f != null && f.exists()) {
                return f.name to f.length()
            }
        }

        var displayName = uri.lastPathSegment?.substringAfterLast('/') ?: "ubuntu-guest.qcow2"
        var sizeBytes = -1L

        context.contentResolver.query(
            uri,
            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
            null,
            null,
            null
        )?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (nameIdx >= 0) {
                    val queriedName = cursor.getString(nameIdx)
                    if (!queriedName.isNullOrBlank()) {
                        displayName = queriedName
                    }
                }
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                    sizeBytes = cursor.getLong(sizeIdx)
                }
            }
        }

        return displayName to sizeBytes
    }

    private fun sanitizeFileName(rawName: String): String {
        val base = rawName.substringAfterLast('/').substringAfterLast('\\\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .trim('.')
        val nonEmpty = if (base.isBlank() || base == "." || base == "..") {
            DEFAULT_LEGACY_DISK_NAME
        } else {
            base
        }
        return if (nonEmpty.endsWith(".qcow2", ignoreCase = true) || nonEmpty.endsWith(".img", ignoreCase = true)) {
            nonEmpty
        } else {
            "$nonEmpty.qcow2"
        }
    }

    fun importFromUri(
        uri: Uri,
        listener: DiskImportListener? = null,
        cancelled: AtomicBoolean = AtomicBoolean(false)
    ): Result<DiskStatus.Ready> {
        if (!disksDir.exists() && !disksDir.mkdirs()) {
            return Result.failure(IOException("Unable to create private disk directory: \${disksDir.absolutePath}"))
        }
        cleanupStaleTempFiles()

        val (rawDisplayName, expectedSizeBytes) = queryUriMetadata(uri)
        val safeName = sanitizeFileName(rawDisplayName)

        // Check available internal storage before starting copy
        val availableBytes = StatFs(disksDir.absolutePath).availableBytes
        if (expectedSizeBytes > 0L && availableBytes < expectedSizeBytes + MIN_FREE_SPACE_MARGIN_BYTES) {
            return Result.failure(
                IOException(
                    "Insufficient storage space: selected disk needs \${formatBytes(expectedSizeBytes)}, " +
                        "only \${formatBytes(availableBytes)} available in app storage."
                )
            )
        }

        val tempFile = File(disksDir, "$safeName$TMP_SUFFIX")
        val targetFile = File(disksDir, safeName)
        if (tempFile.exists()) tempFile.delete()

        var copiedBytes = 0L
        var committed = false

        try {
            val inputStream = context.contentResolver.openInputStream(uri)
                ?: return Result.failure(IOException("Cannot open selected document URI for reading."))

            inputStream.use { input ->
                FileOutputStream(tempFile).use { output ->
                    val buffer = ByteArray(COPY_BUFFER_BYTES)
                    var headerValidated = false
                    var lastProgressReportMs = 0L

                    // Read initial header chunk first so non-QCOW2 files fail immediately
                    val headerAccum = ByteArray(MIN_QCOW2_V3_HEADER_BYTES)
                    var headerAccumLen = 0

                    while (true) {
                        if (cancelled.get() || Thread.currentThread().isInterrupted) {
                            throw IOException("Import cancelled before completion.")
                        }

                        val bytesRead = input.read(buffer)
                        if (bytesRead < 0) break
                        if (bytesRead == 0) continue

                        if (!headerValidated) {
                            val needed = minOf(bytesRead, headerAccum.size - headerAccumLen)
                            if (needed > 0) {
                                System.arraycopy(buffer, 0, headerAccum, headerAccumLen, needed)
                                headerAccumLen += needed
                            }
                            if (headerAccumLen >= MIN_QCOW2_V3_HEADER_BYTES) {
                                val effectiveTotal = if (expectedSizeBytes > 0L) expectedSizeBytes else headerAccumLen.toLong()
                                val preCheck = validateQcow2Header(headerAccum, headerAccumLen, effectiveTotal)
                                if (!preCheck.valid) {
                                    throw IOException("Selected file is not a valid QCOW2 disk: \${preCheck.errorMessage}")
                                }
                                headerValidated = true
                            }
                        }

                        output.write(buffer, 0, bytesRead)
                        copiedBytes += bytesRead

                        val now = System.currentTimeMillis()
                        if (now - lastProgressReportMs >= 100L || copiedBytes == expectedSizeBytes) {
                            lastProgressReportMs = now
                            listener?.onProgress(safeName, copiedBytes, expectedSizeBytes)
                        }
                    }

                    output.flush()
                    output.fd.sync()
                }
            }

            listener?.onProgress(safeName, copiedBytes, expectedSizeBytes)

            if (!tempFile.exists() || tempFile.length() <= 0L) {
                return Result.failure(IOException("Copied file is empty or missing after transfer."))
            }

            if (expectedSizeBytes > 0L && tempFile.length() != expectedSizeBytes) {
                return Result.failure(
                    IOException(
                        "Incomplete copy: expected \${formatBytes(expectedSizeBytes)} ($expectedSizeBytes bytes), " +
                            "copied \${formatBytes(tempFile.length())} (\${tempFile.length()} bytes)."
                    )
                )
            }

            val postValidation = validateQcow2File(tempFile)
            if (!postValidation.valid) {
                return Result.failure(
                    IOException("Copied file failed QCOW2 integrity verification: \${postValidation.errorMessage}")
                )
            }

            if (targetFile.exists() && !targetFile.delete()) {
                return Result.failure(IOException("Unable to replace existing disk file at \${targetFile.absolutePath}"))
            }
            if (!tempFile.renameTo(targetFile)) {
                return Result.failure(IOException("Failed to finalize imported disk file at \${targetFile.absolutePath}"))
            }

            // Clean up any older imported disks inside private disksDir only after verified replacement
            disksDir.listFiles()?.forEach { other ->
                if (other.isFile && other.absolutePath != targetFile.absolutePath) {
                    other.delete()
                }
            }
            // Remove legacy disk if different path inside filesDir so status stays consistent
            val legacy = File(context.filesDir, DEFAULT_LEGACY_DISK_NAME)
            if (legacy.exists() && legacy.absolutePath != targetFile.absolutePath) {
                legacy.delete()
            }

            persistActiveDisk(targetFile.absolutePath, safeName, targetFile.length())
            committed = true

            return Result.success(
                DiskStatus.Ready(
                    path = targetFile.absolutePath,
                    displayName = safeName,
                    fileSizeBytes = targetFile.length(),
                    qcow2Version = postValidation.version,
                    virtualSizeBytes = postValidation.virtualSizeBytes
                )
            )
        } catch (e: IOException) {
            return Result.failure(e)
        } catch (e: SecurityException) {
            return Result.failure(IOException("Storage permission denied for selected file: \${e.message}", e))
        } catch (e: Throwable) {
            return Result.failure(IOException("Unexpected import failure: \${e.message ?: e::class.java.simpleName}", e))
        } finally {
            if (!committed && tempFile.exists()) {
                tempFile.delete()
            }
        }
    }

    /**
     * Imports directly from a local source File (useful for instrumentation tests without deleting the source).
     */
    fun importFromLocalFile(sourceFile: File, listener: DiskImportListener? = null): Result<DiskStatus.Ready> {
        if (!sourceFile.exists() || !sourceFile.isFile || !sourceFile.canRead()) {
            return Result.failure(IOException("Source disk file does not exist or is unreadable: \${sourceFile.absolutePath}"))
        }
        return importFromUri(Uri.fromFile(sourceFile), listener)
    }
}
`,

    [`app/src/main/java/${packagePath}/vm/UbuntuDownloadManager.kt`]: `package ${packageName}.vm

import android.content.Context
import android.os.StatFs
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

enum class DownloadPhase {
    FETCHING_METADATA,
    DOWNLOADING,
    VERIFYING_SHA256,
    VERIFYING_QCOW2
}

data class DownloadProgress(
    val phase: DownloadPhase,
    val bytesDownloaded: Long,
    val totalBytes: Long,
    val speedBytesPerSec: Long,
    val etaSeconds: Long
)

data class PendingDownloadState(
    val bytesDownloaded: Long,
    val totalBytes: Long,
    val expectedSha256: String
)

sealed class UbuntuDownloadOutcome {
    data class Completed(
        val diskStatus: DiskStatus.Ready,
        val verifiedSha256: String
    ) : UbuntuDownloadOutcome()

    data class Paused(
        val bytesDownloaded: Long,
        val totalBytes: Long
    ) : UbuntuDownloadOutcome()

    data object Cancelled : UbuntuDownloadOutcome()

    data class Failed(val reason: String) : UbuntuDownloadOutcome()
}

interface UbuntuDownloadListener {
    fun onProgress(progress: DownloadProgress)
}

class UbuntuDownloadManager(private val context: Context) {
    companion object {
        const val CANONICAL_BASE_URL = "https://cloud-images.ubuntu.com/noble/current/"
        const val UBUNTU_IMAGE_NAME = "noble-server-cloudimg-arm64.img"
        const val UBUNTU_IMAGE_URL = "\${CANONICAL_BASE_URL}\${UBUNTU_IMAGE_NAME}"
        const val UBUNTU_SHA256SUMS_URL = "\${CANONICAL_BASE_URL}SHA256SUMS"
        const val FINAL_QCOW2_FILENAME = "ubuntu-24.04-arm64.qcow2"

        private const val PREFS_NAME = "droidforge_ubuntu_dl_prefs"
        private const val KEY_EXPECTED_SHA256 = "dl_expected_sha256"
        private const val KEY_ETAG = "dl_etag"
        private const val KEY_TOTAL_BYTES = "dl_total_bytes"
        private const val KEY_PAUSED = "dl_paused"

        private const val DOWNLOADS_SUBDIR = "downloads"
        private const val PART_FILENAME = "\$UBUNTU_IMAGE_NAME.downloading.part"
        private const val BUFFER_BYTES = 128 * 1024
        private const val FREE_SPACE_SAFETY_BYTES = 64L * 1024L * 1024L
        private const val CONNECT_TIMEOUT_MS = 20_000
        private const val READ_TIMEOUT_MS = 30_000

        fun parseSha256FromSums(sha256SumsBody: String, targetFilename: String = UBUNTU_IMAGE_NAME): String? {
            val pattern = Regex("""^([0-9a-fA-F]{64})\\s+[* ]?(.+)\$""")
            for (rawLine in sha256SumsBody.lineSequence()) {
                val line = rawLine.trim()
                if (line.isEmpty()) continue
                val match = pattern.matchEntire(line) ?: continue
                val hash = match.groupValues[1].lowercase(Locale.US)
                val name = match.groupValues[2].trim().removePrefix("./")
                if (name == targetFilename) {
                    return hash
                }
            }
            return null
        }

        fun formatDuration(seconds: Long): String {
            if (seconds < 0L) return "--"
            val h = seconds / 3600L
            val m = (seconds % 3600L) / 60L
            val s = seconds % 60L
            return when {
                h > 0L -> String.format(Locale.US, "%dh %02dm", h, m)
                m > 0L -> String.format(Locale.US, "%dm %02ds", m, s)
                else -> String.format(Locale.US, "%ds", s)
            }
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val downloadsDir = File(context.filesDir, DOWNLOADS_SUBDIR)
    private val diskManager = DiskImageManager(context)

    fun getPartFile(): File = File(downloadsDir, PART_FILENAME)

    fun getFinalImageFile(): File = File(context.filesDir, FINAL_QCOW2_FILENAME)

    fun getPendingDownloadState(): PendingDownloadState? {
        val partFile = getPartFile()
        if (!partFile.exists() || partFile.length() <= 0L) return null
        val total = prefs.getLong(KEY_TOTAL_BYTES, -1L)
        val sha = prefs.getString(KEY_EXPECTED_SHA256, "") ?: ""
        return PendingDownloadState(
            bytesDownloaded = partFile.length(),
            totalBytes = total,
            expectedSha256 = sha
        )
    }

    fun discardPendingDownload() {
        val part = getPartFile()
        if (part.exists()) part.delete()
        clearPendingMetadata()
    }

    private fun clearPendingMetadata() {
        prefs.edit()
            .remove(KEY_EXPECTED_SHA256)
            .remove(KEY_ETAG)
            .remove(KEY_TOTAL_BYTES)
            .remove(KEY_PAUSED)
            .commit()
    }

    private fun savePendingMetadata(sha256: String, etag: String, totalBytes: Long, paused: Boolean) {
        prefs.edit()
            .putString(KEY_EXPECTED_SHA256, sha256)
            .putString(KEY_ETAG, etag)
            .putLong(KEY_TOTAL_BYTES, totalBytes)
            .putBoolean(KEY_PAUSED, paused)
            .commit()
    }

    private fun fetchTextOverHttps(urlString: String): String {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "DroidForgePro/1.0")
            setRequestProperty("Accept-Encoding", "identity")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("HTTP \$code fetching \$urlString")
            }
            return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private data class RemoteHeadMetadata(
        val contentLength: Long,
        val etag: String,
        val supportsRange: Boolean
    )

    private fun probeRemoteImage(urlString: String): RemoteHeadMetadata {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "HEAD"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "DroidForgePro/1.0")
            setRequestProperty("Accept-Encoding", "identity")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("HTTP \$code probing \$urlString")
            }
            val length = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            val etag = conn.getHeaderField("ETag")?.trim().orEmpty()
            val acceptRanges = conn.getHeaderField("Accept-Ranges")?.lowercase(Locale.US).orEmpty()
            return RemoteHeadMetadata(
                contentLength = length,
                etag = etag,
                supportsRange = acceptRanges.contains("bytes")
            )
        } finally {
            conn.disconnect()
        }
    }

    fun computeFileSha256(
        file: File,
        onBytesHashed: ((hashed: Long, total: Long) -> Unit)? = null
    ): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val total = file.length()
        val buf = ByteArray(BUFFER_BYTES)
        var hashed = 0L
        var lastEmitMs = 0L
        FileInputStream(file).use { input ->
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
                hashed += n
                val now = System.currentTimeMillis()
                if (onBytesHashed != null && (now - lastEmitMs >= 150L || hashed == total)) {
                    lastEmitMs = now
                    onBytesHashed(hashed, total)
                }
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun downloadAndVerify(
        listener: UbuntuDownloadListener,
        pauseRequested: AtomicBoolean,
        cancelRequested: AtomicBoolean
    ): UbuntuDownloadOutcome {
        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            return UbuntuDownloadOutcome.Failed("Cannot create download directory: \${downloadsDir.absolutePath}")
        }

        listener.onProgress(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L))

        val expectedSha256: String
        val remoteMeta: RemoteHeadMetadata
        try {
            val sumsText = fetchTextOverHttps(UBUNTU_SHA256SUMS_URL)
            expectedSha256 = parseSha256FromSums(sumsText, UBUNTU_IMAGE_NAME)
                ?: return UbuntuDownloadOutcome.Failed("Official SHA256SUMS missing entry for \$UBUNTU_IMAGE_NAME")
            remoteMeta = probeRemoteImage(UBUNTU_IMAGE_URL)
        } catch (t: Throwable) {
            return UbuntuDownloadOutcome.Failed("Failed fetching Canonical metadata: \${t.message ?: t::class.java.simpleName}")
        }

        val partFile = getPartFile()
        val totalBytes = remoteMeta.contentLength
        val savedSha = prefs.getString(KEY_EXPECTED_SHA256, null)
        val savedEtag = prefs.getString(KEY_ETAG, null)

        val canAttemptResume = partFile.exists() &&
            partFile.length() > 0L &&
            savedSha == expectedSha256 &&
            (remoteMeta.etag.isBlank() || savedEtag == remoteMeta.etag) &&
            (totalBytes <= 0L || partFile.length() <= totalBytes)

        if (partFile.exists() && !canAttemptResume) {
            partFile.delete()
        }

        var existingBytes = if (canAttemptResume) partFile.length() else 0L
        savePendingMetadata(expectedSha256, remoteMeta.etag, totalBytes, paused = false)

        val remainingNeeded = if (totalBytes > 0L) (totalBytes - existingBytes).coerceAtLeast(0L) else 1024L * 1024L * 1024L
        val availableBytes = StatFs(context.filesDir.absolutePath).availableBytes
        if (availableBytes < remainingNeeded + FREE_SPACE_SAFETY_BYTES) {
            return UbuntuDownloadOutcome.Failed(
                "Insufficient storage space: need \${DiskImageManager.formatBytes(remainingNeeded + FREE_SPACE_SAFETY_BYTES)}, " +
                    "only \${DiskImageManager.formatBytes(availableBytes)} free."
            )
        }

        if (totalBytes <= 0L || existingBytes < totalBytes) {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(UBUNTU_IMAGE_URL).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = READ_TIMEOUT_MS
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "DroidForgePro/1.0")
                    setRequestProperty("Accept-Encoding", "identity")
                    if (existingBytes > 0L && remoteMeta.supportsRange) {
                        setRequestProperty("Range", "bytes=\$existingBytes-")
                    }
                }

                val code = conn.responseCode
                if (code == 416 && totalBytes > 0L && existingBytes == totalBytes) {
                    // Already downloaded full size
                } else {
                    val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
                    if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                        return UbuntuDownloadOutcome.Failed("Server returned HTTP \$code for Ubuntu image")
                    }
                    if (!appendMode && existingBytes > 0L) {
                        existingBytes = 0L
                    }

                    val expectedTotal = if (totalBytes > 0L) {
                        totalBytes
                    } else {
                        val contentLen = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                        if (appendMode && contentLen > 0L) existingBytes + contentLen else contentLen
                    }

                    var downloaded = existingBytes
                    var emaSpeed = 0.0
                    var windowStartMs = System.currentTimeMillis()
                    var windowBytes = 0L
                    var lastEmitMs = 0L

                    conn.inputStream.use { input ->
                        FileOutputStream(partFile, appendMode).use { output ->
                            val buf = ByteArray(BUFFER_BYTES)
                            while (true) {
                                if (cancelRequested.get()) {
                                    output.flush()
                                    partFile.delete()
                                    clearPendingMetadata()
                                    return UbuntuDownloadOutcome.Cancelled
                                }
                                if (pauseRequested.get()) {
                                    output.flush()
                                    output.fd.sync()
                                    savePendingMetadata(expectedSha256, remoteMeta.etag, expectedTotal, paused = true)
                                    return UbuntuDownloadOutcome.Paused(downloaded, expectedTotal)
                                }

                                val n = input.read(buf)
                                if (n < 0) break
                                if (n == 0) continue

                                output.write(buf, 0, n)
                                downloaded += n
                                windowBytes += n



                                val now = System.currentTimeMillis()
                                val elapsedMs = now - windowStartMs
                                if (elapsedMs >= 500L) {
                                    val instSpeed = (windowBytes * 1000.0) / elapsedMs.toDouble()
                                    emaSpeed = if (emaSpeed <= 0.0) instSpeed else (0.35 * instSpeed + 0.65 * emaSpeed)
                                    windowStartMs = now
                                    windowBytes = 0L
                                }
                                if (now - lastEmitMs >= 150L || (expectedTotal > 0L && downloaded >= expectedTotal)) {
                                    lastEmitMs = now
                                    val speedLong = emaSpeed.toLong()
                                    val etaSec = if (expectedTotal > 0L && speedLong > 0L) {
                                        ((expectedTotal - downloaded).coerceAtLeast(0L)) / speedLong
                                    } else {
                                        -1L
                                    }
                                    listener.onProgress(
                                        DownloadProgress(
                                            phase = DownloadPhase.DOWNLOADING,
                                            bytesDownloaded = downloaded,
                                            totalBytes = expectedTotal,
                                            speedBytesPerSec = speedLong,
                                            etaSeconds = etaSec
                                        )
                                    )
                                }
                            }
                            output.flush()
                            output.fd.sync()
                        }
                    }
                }
            } catch (t: Throwable) {
                if (cancelRequested.get()) {
                    partFile.delete()
                    clearPendingMetadata()
                    return UbuntuDownloadOutcome.Cancelled
                }
                if (pauseRequested.get()) {
                    savePendingMetadata(expectedSha256, remoteMeta.etag, totalBytes, paused = true)
                    return UbuntuDownloadOutcome.Paused(partFile.length(), totalBytes)
                }
                return UbuntuDownloadOutcome.Failed("Download interrupted: \${t.message ?: t::class.java.simpleName}")
            } finally {
                conn?.disconnect()
            }
        }

        if (totalBytes > 0L && partFile.length() != totalBytes) {
            savePendingMetadata(expectedSha256, remoteMeta.etag, totalBytes, paused = true)
            return UbuntuDownloadOutcome.Failed(
                "Incomplete file size: expected \${DiskImageManager.formatBytes(totalBytes)}, got \${DiskImageManager.formatBytes(partFile.length())}"
            )
        }

        // Verify SHA-256 against official Canonical SHA256SUMS
        val actualSha256 = try {
            computeFileSha256(partFile) { hashed, total ->
                listener.onProgress(
                    DownloadProgress(
                        phase = DownloadPhase.VERIFYING_SHA256,
                        bytesDownloaded = hashed,
                        totalBytes = total,
                        speedBytesPerSec = 0L,
                        etaSeconds = -1L
                    )
                )
            }
        } catch (t: Throwable) {
            return UbuntuDownloadOutcome.Failed("Failed computing SHA-256: \${t.message}")
        }

        if (!actualSha256.equals(expectedSha256, ignoreCase = true)) {
            partFile.delete()
            clearPendingMetadata()
            return UbuntuDownloadOutcome.Failed(
                "SHA-256 verification failed! Expected \$expectedSha256, got \$actualSha256"
            )
        }

        // Verify binary QCOW2 header before finalizing
        listener.onProgress(
            DownloadProgress(DownloadPhase.VERIFYING_QCOW2, partFile.length(), partFile.length(), 0L, 0L)
        )
        val qcow2Validation = diskManager.validateQcow2File(partFile)
        if (!qcow2Validation.valid) {
            partFile.delete()
            clearPendingMetadata()
            return UbuntuDownloadOutcome.Failed(
                "QCOW2 header verification failed: \${qcow2Validation.errorMessage}"
            )
        }

        // Move verified image to ubuntu-24.04-arm64.qcow2 inside filesDir
        val finalFile = getFinalImageFile()
        if (finalFile.exists() && !finalFile.delete()) {
            return UbuntuDownloadOutcome.Failed("Unable to replace existing disk at \${finalFile.absolutePath}")
        }
        if (!partFile.renameTo(finalFile)) {
            return UbuntuDownloadOutcome.Failed("Failed moving verified image to \${finalFile.absolutePath}")
        }

        val registered = diskManager.registerVerifiedDisk(finalFile, FINAL_QCOW2_FILENAME)
        if (registered.isFailure) {
            return UbuntuDownloadOutcome.Failed(registered.exceptionOrNull()?.message ?: "Failed registering verified disk")
        }

        clearPendingMetadata()
        return UbuntuDownloadOutcome.Completed(
            diskStatus = registered.getOrThrow(),
            verifiedSha256 = actualSha256
        )
    }
}
`,

    [`app/src/main/java/${packagePath}/vm/CloudInitSeedGenerator.kt`]: `package ${packageName}.vm

import android.content.Context
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.SecureRandom

data class CloudInitSeedInfo(
    val isoPath: String,
    val username: String,
    val password: String,
    val hostname: String,
    val isoSizeBytes: Long
)

class CloudInitSeedGenerator(private val context: Context) {
    companion object {
        private const val PREFS_NAME = "droidforge_cloud_init_prefs"
        private const val KEY_INSTANCE_ID = "ci_instance_id"
        private const val KEY_UBUNTU_PASSWORD = "ci_ubuntu_password"

        const val SEED_ISO_FILENAME = "cloud-init-seed.iso"
        const val VOLUME_LABEL = "CIDATA"
        const val DEFAULT_USERNAME = "ubuntu"
        const val DEFAULT_HOSTNAME = "droidforge-arm64"

        private const val SECTOR_SIZE = 2048
        private const val PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        private const val PASSWORD_LENGTH = 12

        fun validateCidataIso(file: File): Boolean {
            if (!file.exists() || !file.isFile || file.length() < 26L * SECTOR_SIZE) {
                return false
            }
            val pvdOffset = 16L * SECTOR_SIZE
            val svdOffset = 17L * SECTOR_SIZE
            val buf = ByteArray(18 * SECTOR_SIZE)
            FileInputStream(file).use { fis ->
                var read = 0
                while (read < buf.size) {
                    val n = fis.read(buf, read, buf.size - read)
                    if (n <= 0) break
                    read += n
                }
                if (read < buf.size) return false
            }

            // PVD checks: type=1, magic="CD001", volume_id="CIDATA"
            val p = pvdOffset.toInt()
            if (buf[p] != 0x01.toByte()) return false
            val pvdMagic = String(buf, p + 1, 5, Charsets.US_ASCII)
            if (pvdMagic != "CD001") return false
            val pvdLabel = String(buf, p + 40, 32, Charsets.US_ASCII).trim()
            if (pvdLabel != VOLUME_LABEL) return false

            // SVD (Joliet) checks: type=2, magic="CD001", escape="%/E"
            val s = svdOffset.toInt()
            if (buf[s] != 0x02.toByte()) return false
            val svdMagic = String(buf, s + 1, 5, Charsets.US_ASCII)
            if (svdMagic != "CD001") return false
            return buf[s + 88] == 0x25.toByte() &&
                buf[s + 89] == 0x2F.toByte() &&
                buf[s + 90] == 0x45.toByte()
        }

        internal fun buildIso9660JolietBytes(
            volumeLabel: String,
            files: List<Pair<String, ByteArray>>
        ): ByteArray {
            val fileEntries = mutableListOf<Triple<String, ByteArray, Int>>()
            var nextDataSector = 25 // Sectors 0..24 are system area, descriptors, path tables & root dirs
            for ((name, content) in files) {
                val sectorsNeeded = maxOf(1, (content.size + SECTOR_SIZE - 1) / SECTOR_SIZE)
                fileEntries += Triple(name, content, nextDataSector)
                nextDataSector += sectorsNeeded
            }
            val totalSectors = nextDataSector
            val image = ByteArray(totalSectors * SECTOR_SIZE)

            val pvdSector = 16
            val svdSector = 17
            val vdstSector = 18
            val pvdLPathSector = 19
            val pvdMPathSector = 20
            val pvdRootSector = 21
            val svdLPathSector = 22
            val svdMPathSector = 23
            val svdRootSector = 24

            // Build PVD Root Directory
            val pvdRootBytes = ByteArrayOutputStream()
            writeDirRecord(pvdRootBytes, byteArrayOf(0x00), pvdRootSector, SECTOR_SIZE, isDir = true)
            writeDirRecord(pvdRootBytes, byteArrayOf(0x01), pvdRootSector, SECTOR_SIZE, isDir = true)
            for ((idx, entry) in fileEntries.withIndex()) {
                val (name, content, lba) = entry
                val dosName = toIsoLevel1Name(name, idx)
                writeDirRecord(pvdRootBytes, dosName.toByteArray(Charsets.US_ASCII), lba, content.size, isDir = false)
            }
            val pvdRootRaw = pvdRootBytes.toByteArray()
            System.arraycopy(pvdRootRaw, 0, image, pvdRootSector * SECTOR_SIZE, pvdRootRaw.size)

            // Build SVD (Joliet) Root Directory with exact lowercase UTF-16BE filenames
            val svdRootBytes = ByteArrayOutputStream()
            writeDirRecord(svdRootBytes, byteArrayOf(0x00), svdRootSector, SECTOR_SIZE, isDir = true)
            writeDirRecord(svdRootBytes, byteArrayOf(0x01), svdRootSector, SECTOR_SIZE, isDir = true)
            for ((name, content, lba) in fileEntries) {
                val jolietId = name.toByteArray(Charsets.UTF_16BE)
                writeDirRecord(svdRootBytes, jolietId, lba, content.size, isDir = false)
            }
            val svdRootRaw = svdRootBytes.toByteArray()
            System.arraycopy(svdRootRaw, 0, image, svdRootSector * SECTOR_SIZE, svdRootRaw.size)

            // Write Path Tables (single root directory record = 10 bytes)
            writePathTable(image, pvdLPathSector * SECTOR_SIZE, pvdRootSector, bigEndian = false)
            writePathTable(image, pvdMPathSector * SECTOR_SIZE, pvdRootSector, bigEndian = true)
            writePathTable(image, svdLPathSector * SECTOR_SIZE, svdRootSector, bigEndian = false)
            writePathTable(image, svdMPathSector * SECTOR_SIZE, svdRootSector, bigEndian = true)

            // Write PVD (Sector 16)
            val pvdOff = pvdSector * SECTOR_SIZE
            image[pvdOff] = 0x01
            putAscii(image, pvdOff + 1, "CD001")
            image[pvdOff + 6] = 0x01
            fillAscii(image, pvdOff + 8, 32, "LINUX")
            fillAscii(image, pvdOff + 40, 32, volumeLabel)
            putBothEndian32(image, pvdOff + 80, totalSectors)
            putBothEndian16(image, pvdOff + 120, 1) // Volume Set Size
            putBothEndian16(image, pvdOff + 124, 1) // Volume Sequence Number
            putBothEndian16(image, pvdOff + 128, SECTOR_SIZE) // Logical Block Size
            putBothEndian32(image, pvdOff + 132, 10) // Path Table Size
            putLe32(image, pvdOff + 140, pvdLPathSector)
            putBe32(image, pvdOff + 148, pvdMPathSector)
            val pvdRootRec = buildDirRecordBytes(byteArrayOf(0x00), pvdRootSector, SECTOR_SIZE, isDir = true)
            System.arraycopy(pvdRootRec, 0, image, pvdOff + 156, 34)
            fillAscii(image, pvdOff + 190, 128, volumeLabel)
            fillAscii(image, pvdOff + 318, 128, "DROIDFORGE PRO")
            fillAscii(image, pvdOff + 446, 128, "DROIDFORGE NOCLOUD GENERATOR")
            fillAscii(image, pvdOff + 574, 128, "CLOUD-INIT NOCLOUD")
            fillAscii(image, pvdOff + 702, 37, "")
            fillAscii(image, pvdOff + 739, 37, "")
            fillAscii(image, pvdOff + 776, 37, "")
            putAscii(image, pvdOff + 813, "2026010100000000\\u0000")
            putAscii(image, pvdOff + 830, "2026010100000000\\u0000")
            putAscii(image, pvdOff + 847, "0000000000000000\\u0000")
            putAscii(image, pvdOff + 864, "2026010100000000\\u0000")
            image[pvdOff + 881] = 0x01 // File Structure Version

            // Write SVD Joliet (Sector 17)
            val svdOff = svdSector * SECTOR_SIZE
            image[svdOff] = 0x02
            putAscii(image, svdOff + 1, "CD001")
            image[svdOff + 6] = 0x01
            fillUtf16Be(image, svdOff + 8, 32, "LINUX")
            fillUtf16Be(image, svdOff + 40, 32, volumeLabel)
            putBothEndian32(image, svdOff + 80, totalSectors)
            image[svdOff + 88] = 0x25 // '%'
            image[svdOff + 89] = 0x2F // '/'
            image[svdOff + 90] = 0x45 // 'E' (Joliet UCS-2 Level 3)
            putBothEndian16(image, svdOff + 120, 1)
            putBothEndian16(image, svdOff + 124, 1)
            putBothEndian16(image, svdOff + 128, SECTOR_SIZE)
            putBothEndian32(image, svdOff + 132, 10)
            putLe32(image, svdOff + 140, svdLPathSector)
            putBe32(image, svdOff + 148, svdMPathSector)
            val svdRootRec = buildDirRecordBytes(byteArrayOf(0x00), svdRootSector, SECTOR_SIZE, isDir = true)
            System.arraycopy(svdRootRec, 0, image, svdOff + 156, 34)
            fillUtf16Be(image, svdOff + 190, 128, volumeLabel)
            fillUtf16Be(image, svdOff + 318, 128, "DROIDFORGE PRO")
            fillUtf16Be(image, svdOff + 446, 128, "DROIDFORGE NOCLOUD GENERATOR")
            fillUtf16Be(image, svdOff + 574, 128, "CLOUD-INIT NOCLOUD")
            putAscii(image, svdOff + 813, "2026010100000000\\u0000")
            putAscii(image, svdOff + 830, "2026010100000000\\u0000")
            putAscii(image, svdOff + 847, "0000000000000000\\u0000")
            putAscii(image, svdOff + 864, "2026010100000000\\u0000")
            image[svdOff + 881] = 0x01

            // Write Volume Descriptor Set Terminator (Sector 18)
            val termOff = vdstSector * SECTOR_SIZE
            image[termOff] = 0xFF.toByte()
            putAscii(image, termOff + 1, "CD001")
            image[termOff + 6] = 0x01

            // Copy file payload sectors
            for ((_, content, lba) in fileEntries) {
                System.arraycopy(content, 0, image, lba * SECTOR_SIZE, content.size)
            }

            return image
        }

        private fun toIsoLevel1Name(name: String, index: Int): String {
            val cleaned = name.uppercase()
                .replace('-', '_')
                .replace(Regex("[^A-Z0-9_]"), "")
                .take(8)
                .ifEmpty { "FILE\$index" }
            return "\$cleaned.;1"
        }

        private fun writeDirRecord(
            out: ByteArrayOutputStream,
            fileId: ByteArray,
            lba: Int,
            dataLen: Int,
            isDir: Boolean
        ) {
            out.write(buildDirRecordBytes(fileId, lba, dataLen, isDir))
        }

        private fun buildDirRecordBytes(
            fileId: ByteArray,
            lba: Int,
            dataLen: Int,
            isDir: Boolean
        ): ByteArray {
            val padByte = if (fileId.size % 2 == 0) 1 else 0
            val recLen = 33 + fileId.size + padByte
            val rec = ByteArray(recLen)
            rec[0] = recLen.toByte()
            rec[1] = 0 // Extended attribute record length
            putBothEndian32(rec, 2, lba)
            putBothEndian32(rec, 10, dataLen)
            // Recording date/time (2026-01-01 00:00:00 UTC)
            rec[18] = (2026 - 1900).toByte()
            rec[19] = 1
            rec[20] = 1
            rec[21] = 0
            rec[22] = 0
            rec[23] = 0
            rec[24] = 0
            rec[25] = if (isDir) 0x02 else 0x00
            rec[26] = 0
            rec[27] = 0
            putBothEndian16(rec, 28, 1) // Volume Sequence Number
            rec[32] = fileId.size.toByte()
            System.arraycopy(fileId, 0, rec, 33, fileId.size)
            return rec
        }

        private fun writePathTable(dest: ByteArray, offset: Int, rootLba: Int, bigEndian: Boolean) {
            dest[offset] = 1 // Identifier length
            dest[offset + 1] = 0 // Extended attribute length
            if (bigEndian) {
                putBe32(dest, offset + 2, rootLba)
                dest[offset + 6] = 0
                dest[offset + 7] = 1
            } else {
                putLe32(dest, offset + 2, rootLba)
                dest[offset + 6] = 1
                dest[offset + 7] = 0
            }
            dest[offset + 8] = 0x00 // Root identifier
            dest[offset + 9] = 0x00 // Padding to even length
        }

        private fun putLe32(buf: ByteArray, off: Int, v: Int) {
            buf[off] = (v and 0xFF).toByte()
            buf[off + 1] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 2] = ((v ushr 16) and 0xFF).toByte()
            buf[off + 3] = ((v ushr 24) and 0xFF).toByte()
        }

        private fun putBe32(buf: ByteArray, off: Int, v: Int) {
            buf[off] = ((v ushr 24) and 0xFF).toByte()
            buf[off + 1] = ((v ushr 16) and 0xFF).toByte()
            buf[off + 2] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 3] = (v and 0xFF).toByte()
        }

        private fun putBothEndian32(buf: ByteArray, off: Int, v: Int) {
            putLe32(buf, off, v)
            putBe32(buf, off + 4, v)
        }

        private fun putBothEndian16(buf: ByteArray, off: Int, v: Int) {
            buf[off] = (v and 0xFF).toByte()
            buf[off + 1] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 2] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 3] = (v and 0xFF).toByte()
        }

        private fun putAscii(buf: ByteArray, off: Int, text: String) {
            val bytes = text.toByteArray(Charsets.US_ASCII)
            System.arraycopy(bytes, 0, buf, off, bytes.size)
        }

        private fun fillAscii(buf: ByteArray, off: Int, len: Int, text: String) {
            for (i in 0 until len) buf[off + i] = 0x20 // ASCII space
            val bytes = text.toByteArray(Charsets.US_ASCII)
            val n = minOf(bytes.size, len)
            System.arraycopy(bytes, 0, buf, off, n)
        }

        private fun fillUtf16Be(buf: ByteArray, off: Int, byteLen: Int, text: String) {
            var idx = 0
            while (idx + 1 < byteLen) {
                buf[off + idx] = 0x00
                buf[off + idx + 1] = 0x20
                idx += 2
            }
            val bytes = text.toByteArray(Charsets.UTF_16BE)
            val n = minOf(bytes.size, byteLen - (byteLen % 2))
            System.arraycopy(bytes, 0, buf, off, n)
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val rng = SecureRandom()

    private fun getOrCreateInstanceId(): String {
        val existing = prefs.getString(KEY_INSTANCE_ID, null)
        if (!existing.isNullOrBlank()) return existing
        val created = "droidforge-\${(1..8).map { "0123456789abcdef"[rng.nextInt(16)] }.joinToString("")}"
        prefs.edit().putString(KEY_INSTANCE_ID, created).commit()
        return created
    }

    private fun getOrCreatePassword(): String {
        val existing = prefs.getString(KEY_UBUNTU_PASSWORD, null)
        if (!existing.isNullOrBlank() && existing.length >= PASSWORD_LENGTH) return existing
        val generated = buildString(PASSWORD_LENGTH) {
            repeat(PASSWORD_LENGTH) {
                append(PASSWORD_ALPHABET[rng.nextInt(PASSWORD_ALPHABET.length)])
            }
        }
        prefs.edit().putString(KEY_UBUNTU_PASSWORD, generated).commit()
        return generated
    }

    fun ensureSeedIso(): CloudInitSeedInfo {
        val instanceId = getOrCreateInstanceId()
        val password = getOrCreatePassword()

        val metaData = buildString {
            append("instance-id: ").append(instanceId).append('\\n')
            append("local-hostname: ").append(DEFAULT_HOSTNAME).append('\\n')
        }.toByteArray(Charsets.UTF_8)

        val userData = buildString {
            append("#cloud-config\\n")
            append("users:\\n")
            append("  - name: ").append(DEFAULT_USERNAME).append('\\n')
            append("    sudo: ALL=(ALL) NOPASSWD:ALL\\n")
            append("    groups: sudo\\n")
            append("    shell: /bin/bash\\n")
            append("    lock_passwd: false\\n")
            append("    plain_text_passwd: \\"").append(password).append("\\"\\n")
            append("ssh_pwauth: true\\n")
            append("chpasswd:\\n")
            append("  expire: false\\n")
        }.toByteArray(Charsets.UTF_8)

        val isoBytes = buildIso9660JolietBytes(
            volumeLabel = VOLUME_LABEL,
            files = listOf(
                "meta-data" to metaData,
                "user-data" to userData
            )
        )

        val isoFile = File(context.filesDir, SEED_ISO_FILENAME)
        val tmpFile = File(context.filesDir, "\$SEED_ISO_FILENAME.tmp")
        FileOutputStream(tmpFile).use { fos ->
            fos.write(isoBytes)
            fos.flush()
            fos.fd.sync()
        }
        if (isoFile.exists()) isoFile.delete()
        if (!tmpFile.renameTo(isoFile)) {
            throw java.io.IOException("Failed writing cloud-init seed ISO to \${isoFile.absolutePath}")
        }

        return CloudInitSeedInfo(
            isoPath = isoFile.absolutePath,
            username = DEFAULT_USERNAME,
            password = password,
            hostname = DEFAULT_HOSTNAME,
            isoSizeBytes = isoFile.length()
        )
    }
}
`,

    [`app/src/main/java/${packagePath}/vm/AndroidDisplayBridge.kt`]: `package com.droidforge.virtualphone.vm

import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.MotionEvent
import android.view.SurfaceHolder
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

data class DisplayStats(
    val connected: Boolean = false,
    val guestWidth: Int = 0,
    val guestHeight: Int = 0,
    val framesRendered: Long = 0L,
    val fps: Int = 0,
    val inputPath: String = "IDLE",
    val lastError: String? = "VM STOPPED"
)

enum class InputRoute {
    NONE,
    VNC_RFB,
    QMP_VIRTIO
}

interface DisplayStatsListener {
    fun onStatsUpdated(stats: DisplayStats)
}

class AndroidDisplayBridge(
    private val engine: GuestVmEngine,
    private val vncHost: String = "127.0.0.1",
    private val vncPort: Int = GuestVmEngine.ANDROID_VNC_PORT
) : SurfaceHolder.Callback {

    companion object {
        private const val TAG = "AndroidDisplayBridge"
        const val DEFAULT_GUEST_WIDTH = 720
        const val DEFAULT_GUEST_HEIGHT = 1280
        private const val SURFACE_FORMAT_RGBX_8888 = 2

        // RFB client-to-server message types
        private const val RFB_SET_PIXEL_FORMAT = 0
        private const val RFB_SET_ENCODINGS = 2
        private const val RFB_FRAMEBUFFER_UPDATE_REQUEST = 3
        private const val RFB_KEY_EVENT = 4
        private const val RFB_POINTER_EVENT = 5

        // RFB server-to-client message types
        private const val RFB_FRAMEBUFFER_UPDATE = 0
        private const val RFB_SET_COLOUR_MAP_ENTRIES = 1
        private const val RFB_BELL = 2
        private const val RFB_SERVER_CUT_TEXT = 3

        // Supported RFB encodings
        private const val ENCODING_RAW = 0
        private const val ENCODING_DESKTOP_SIZE = -223

        private const val MOVE_THROTTLE_MS = 28L

        fun selectSingleInputRoute(
            vncConnected: Boolean,
            qmpAvailable: Boolean,
            hasRfbRepresentation: Boolean
        ): InputRoute {
            return when {
                vncConnected && hasRfbRepresentation -> InputRoute.VNC_RFB
                qmpAvailable -> InputRoute.QMP_VIRTIO
                else -> InputRoute.NONE
            }
        }

        fun mapAsciiCharToQcodeAndKeySym(ch: Char): Pair<String, Int>? {
            return when (ch) {
                in 'a'..'z' -> ch.toString() to ch.code
                in 'A'..'Z' -> ch.lowercaseChar().toString() to ch.code
                in '0'..'9' -> ch.toString() to ch.code
                ' ' -> "spc" to 0x0020
                '\\n' -> "ret" to 0xff0d
                '\\b' -> "backspace" to 0xff08
                '\\t' -> "tab" to 0xff09
                '.' -> "dot" to 0x002e
                ',' -> "comma" to 0x002c
                '-' -> "minus" to 0x002d
                '/' -> "slash" to 0x002f
                ';' -> "semicolon" to 0x003b
                ':' -> "semicolon" to 0x003a
                '=' -> "equal" to 0x003d
                '_' -> "minus" to 0x005f
                '!' -> "1" to 0x0021
                '@' -> "2" to 0x0040
                '#' -> "3" to 0x0023
                '$' -> "4" to 0x0024
                '%' -> "5" to 0x0025
                '^' -> "6" to 0x005e
                '&' -> "7" to 0x0026
                '*' -> "8" to 0x002a
                '(' -> "9" to 0x0028
                ')' -> "0" to 0x0029
                '+' -> "equal" to 0x002b
                '?' -> "slash" to 0x003f
                '\\'' -> "apostrophe" to 0x0027
                '"' -> "apostrophe" to 0x0022
                '\\\\' -> "backslash" to 0x005c
                '|' -> "backslash" to 0x007c
                '[' -> "bracket_left" to 0x005b
                ']' -> "bracket_right" to 0x005d
                else -> if (ch.code in 0x20..0x7e) "spc" to ch.code else null
            }
        }

        fun needsShiftForAscii(ch: Char): Boolean {
            return ch in 'A'..'Z' || ch in setOf(':', '_', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '+', '?', '"', '|', '{', '}', '<', '>', '~')
        }
    }

    // Separate executors so the blocking display loop never starves touch/key injection
    private val displayExecutor = Executors.newSingleThreadExecutor()
    private val inputExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val isRunning = AtomicBoolean(false)
    private val isSurfaceAttached = AtomicBoolean(false)

    @Volatile
    private var vncSocket: Socket? = null
    @Volatile
    private var dataOut: DataOutputStream? = null

    @Volatile
    var guestWidth: Int = DEFAULT_GUEST_WIDTH
        private set
    @Volatile
    var guestHeight: Int = DEFAULT_GUEST_HEIGHT
        private set

    private var rawFrameBuffer: ByteArray = ByteArray(DEFAULT_GUEST_WIDTH * DEFAULT_GUEST_HEIGHT * 4)
    private var lastMoveEventMs = 0L

    @Volatile
    var stats = DisplayStats()
        private set

    var statsListener: DisplayStatsListener? = null

    fun setPreferredResolution(width: Int, height: Int) {
        val safeWidth = width.coerceIn(320, 2560)
        val safeHeight = height.coerceIn(480, 2560)
        if (!stats.connected) {
            guestWidth = safeWidth
            guestHeight = safeHeight
            val needed = safeWidth * safeHeight * 4
            if (rawFrameBuffer.size < needed) {
                rawFrameBuffer = ByteArray(needed)
            }
            if (isSurfaceAttached.get()) {
                engine.setSurfaceGeometry(safeWidth, safeHeight, SURFACE_FORMAT_RGBX_8888)
            }
        }
    }

    fun start() {
        if (isRunning.getAndSet(true)) return
        displayExecutor.execute { runDisplayLoop() }
    }

    fun stop() {
        isRunning.set(false)
        closeSocket()
        updateStats { copy(connected = false, fps = 0, framesRendered = 0L, inputPath = "IDLE", lastError = "VM STOPPED") }
    }

    fun release() {
        stop()
        displayExecutor.shutdownNow()
        inputExecutor.shutdownNow()
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        val attached = engine.attachSurface(holder.surface)
        isSurfaceAttached.set(attached)
        if (attached && guestWidth > 0 && guestHeight > 0) {
            engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
        }
        Log.i(TAG, "surfaceCreated: attached=$attached")
        start()
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        Log.i(TAG, "surfaceChanged: format=$format, width=$width, height=$height")
        if (isSurfaceAttached.get() && guestWidth > 0 && guestHeight > 0) {
            engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        isSurfaceAttached.set(false)
        engine.detachSurface()
        Log.i(TAG, "surfaceDestroyed: surface detached")
    }

    private fun closeSocket() {
        try {
            dataOut = null
            vncSocket?.close()
        } catch (_: Exception) {}
        vncSocket = null
    }

    private fun updateStats(update: DisplayStats.() -> DisplayStats) {
        val newStats = stats.update()
        stats = newStats
        mainHandler.post { statsListener?.onStatsUpdated(newStats) }
    }

    private fun sendRgba8888PixelFormat(output: DataOutputStream) {
        // Explicit 32bpp little-endian RGBX_8888 matching ANativeWindow WINDOW_FORMAT_RGBX_8888
        synchronized(output) {
            output.writeByte(RFB_SET_PIXEL_FORMAT)
            output.writeByte(0) // padding 1
            output.writeByte(0) // padding 2
            output.writeByte(0) // padding 3
            output.writeByte(32) // bits-per-pixel
            output.writeByte(24) // depth
            output.writeByte(0)  // big-endian-flag (0 = little-endian)
            output.writeByte(1)  // true-colour-flag (1 = true colour)
            output.writeShort(255) // red-max
            output.writeShort(255) // green-max
            output.writeShort(255) // blue-max
            output.writeByte(0)    // red-shift (byte 0 = R)
            output.writeByte(8)    // green-shift (byte 1 = G)
            output.writeByte(16)   // blue-shift (byte 2 = B)
            output.writeByte(0)    // padding 1
            output.writeByte(0)    // padding 2
            output.writeByte(0)    // padding 3
            output.flush()
        }
    }

    private fun runDisplayLoop() {
        while (isRunning.get()) {
            if (!engine.isRunning()) {
                updateStats { copy(connected = false, fps = 0, framesRendered = 0L, lastError = "VM offline") }
                try {
                    Thread.sleep(450)
                } catch (_: InterruptedException) {
                    break
                }
                continue
            }

            var socket: Socket? = null
            try {
                updateStats { copy(connected = false, lastError = "Connecting VNC $vncHost:$vncPort...") }
                socket = Socket()
                socket.connect(InetSocketAddress(vncHost, vncPort), 3000)
                socket.tcpNoDelay = true
                socket.soTimeout = 12000
                vncSocket = socket

                val input = DataInputStream(BufferedInputStream(socket.getInputStream(), 65536))
                val output = DataOutputStream(BufferedOutputStream(socket.getOutputStream(), 4096))
                dataOut = output

                // 1. RFB ProtocolVersion handshake (supports 3.3, 3.7, 3.8)
                val versionBuf = ByteArray(12)
                input.readFully(versionBuf)
                val serverVersion = String(versionBuf, Charsets.US_ASCII)
                if (!serverVersion.startsWith("RFB ")) {
                    throw IllegalStateException("Invalid RFB banner: $serverVersion")
                }
                val isRfb33 = serverVersion.startsWith("RFB 003.003")
                output.write(versionBuf)
                output.flush()

                // 2. RFB Security handshake
                if (isRfb33) {
                    val secType = input.readInt()
                    if (secType == 0) {
                        val reasonLen = input.readInt().coerceIn(0, 4096)
                        val reasonBytes = ByteArray(reasonLen)
                        input.readFully(reasonBytes)
                        throw IllegalStateException("VNC 3.3 failed: \${String(reasonBytes)}")
                    }
                    if (secType != 1) {
                        throw IllegalStateException("Unsupported VNC 3.3 security type: $secType")
                    }
                } else {
                    val numSecTypes = input.readUnsignedByte()
                    if (numSecTypes == 0) {
                        val reasonLen = input.readInt().coerceIn(0, 4096)
                        val reasonBytes = ByteArray(reasonLen)
                        input.readFully(reasonBytes)
                        throw IllegalStateException("VNC auth failed: \${String(reasonBytes)}")
                    }
                    val secTypes = ByteArray(numSecTypes)
                    input.readFully(secTypes)
                    if (!secTypes.contains(1.toByte())) {
                        throw IllegalStateException("QEMU VNC server requires auth (None=1 absent)")
                    }
                    output.writeByte(1) // None
                    output.flush()

                    val secResult = input.readInt()
                    if (secResult != 0) {
                        throw IllegalStateException("Security result failed: code=$secResult")
                    }
                }

                // 3. ClientInit (shared-flag = 1)
                output.writeByte(1)
                output.flush()

                // 4. ServerInit
                val sWidth = input.readUnsignedShort()
                val sHeight = input.readUnsignedShort()
                val pixelFormat = ByteArray(16)
                input.readFully(pixelFormat)
                val nameLen = input.readInt().coerceIn(0, 4096)
                val nameBytes = ByteArray(nameLen)
                input.readFully(nameBytes)
                val desktopName = String(nameBytes, Charsets.UTF_8)

                guestWidth = if (sWidth in 1..4096) sWidth else DEFAULT_GUEST_WIDTH
                guestHeight = if (sHeight in 1..4096) sHeight else DEFAULT_GUEST_HEIGHT

                val requiredBufSize = guestWidth * guestHeight * 4
                if (rawFrameBuffer.size < requiredBufSize) {
                    rawFrameBuffer = ByteArray(requiredBufSize)
                }

                if (isSurfaceAttached.get()) {
                    engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
                }

                Log.i(TAG, "VNC negotiated: $guestWidth x $guestHeight ('$desktopName')")
                updateStats {
                    copy(
                        connected = true,
                        guestWidth = this@AndroidDisplayBridge.guestWidth,
                        guestHeight = this@AndroidDisplayBridge.guestHeight,
                        inputPath = "VNC RFB",
                        lastError = null
                    )
                }

                // 5. Force little-endian RGBX_8888 & advertise Raw (0) + DesktopSize (-223)
                sendRgba8888PixelFormat(output)
                synchronized(output) {
                    output.writeByte(RFB_SET_ENCODINGS)
                    output.writeByte(0) // padding
                    output.writeShort(2) // 2 encodings
                    output.writeInt(ENCODING_RAW)
                    output.writeInt(ENCODING_DESKTOP_SIZE)
                    output.flush()
                }

                // Initial full framebuffer request
                requestFramebufferUpdate(output, incremental = false)

                var framesCount = 0L
                var lastFpsCalc = System.currentTimeMillis()
                var fpsCounter = 0

                // Main frame receive loop
                while (isRunning.get() && engine.isRunning()) {
                    val msgType = try {
                        input.readUnsignedByte()
                    } catch (_: SocketTimeoutException) {
                        requestFramebufferUpdate(output, incremental = false)
                        continue
                    }

                    when (msgType) {
                        RFB_FRAMEBUFFER_UPDATE -> {
                            input.readByte() // padding
                            val numRects = input.readUnsignedShort()
                            var resizeHandled = false
                            for (r in 0 until numRects) {
                                val rx = input.readUnsignedShort()
                                val ry = input.readUnsignedShort()
                                val rw = input.readUnsignedShort()
                                val rh = input.readUnsignedShort()
                                val encoding = input.readInt()

                                when (encoding) {
                                    ENCODING_DESKTOP_SIZE -> {
                                        if (rw in 1..4096 && rh in 1..4096) {
                                            guestWidth = rw
                                            guestHeight = rh
                                            val newSize = guestWidth * guestHeight * 4
                                            if (rawFrameBuffer.size < newSize) {
                                                rawFrameBuffer = ByteArray(newSize)
                                            }
                                            if (isSurfaceAttached.get()) {
                                                engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
                                            }
                                            updateStats {
                                                copy(
                                                    guestWidth = this@AndroidDisplayBridge.guestWidth,
                                                    guestHeight = this@AndroidDisplayBridge.guestHeight
                                                )
                                            }
                                            resizeHandled = true
                                        }
                                    }
                                    ENCODING_RAW -> {
                                        if (rw !in 1..4096 || rh !in 1..4096) {
                                            throw IllegalStateException("Invalid RFB RAW rect dimensions: \${rw}x\${rh}")
                                        }
                                        val rectBytes = rw * rh * 4
                                        val tempRect = ByteArray(rectBytes)
                                        input.readFully(tempRect)

                                        // Enforce opaque alpha=0xFF so ANativeWindow RGBX/RGBA compositing never drops dark/zero-alpha scanout
                                        var idx = 3
                                        while (idx < tempRect.size) {
                                            tempRect[idx] = 0xFF.toByte()
                                            idx += 4
                                        }

                                        val bpp = 4
                                        val frameStride = guestWidth * bpp
                                        val rectStride = rw * bpp
                                        for (row in 0 until rh) {
                                            val dstY = ry + row
                                            if (dstY >= guestHeight) break
                                            val srcOffset = row * rectStride
                                            val dstOffset = (dstY * frameStride) + (rx * bpp)
                                            val safeCopyBytes = minOf(
                                                rectStride,
                                                frameStride - (rx * bpp)
                                            ).coerceAtLeast(0)
                                            if (safeCopyBytes > 0 &&
                                                dstOffset >= 0 &&
                                                dstOffset + safeCopyBytes <= rawFrameBuffer.size &&
                                                srcOffset + safeCopyBytes <= tempRect.size
                                            ) {
                                                System.arraycopy(tempRect, srcOffset, rawFrameBuffer, dstOffset, safeCopyBytes)
                                            }
                                        }
                                    }
                                    else -> {
                                        throw IllegalStateException("Unexpected RFB encoding $encoding")
                                    }
                                }
                            }

                            if (!resizeHandled && isSurfaceAttached.get()) {
                                engine.renderRgbaFrame(rawFrameBuffer, guestWidth, guestHeight)
                            }

                            framesCount++
                            fpsCounter++
                            val now = System.currentTimeMillis()
                            if (now - lastFpsCalc >= 1000L) {
                                val currentFps = (fpsCounter * 1000L / (now - lastFpsCalc)).toInt()
                                fpsCounter = 0
                                lastFpsCalc = now
                                updateStats { copy(framesRendered = framesCount, fps = currentFps) }
                            } else if (framesCount == 1L) {
                                updateStats { copy(framesRendered = 1L) }
                            }

                            requestFramebufferUpdate(output, incremental = !resizeHandled)
                        }
                        RFB_SET_COLOUR_MAP_ENTRIES -> {
                            input.readByte() // padding
                            input.readUnsignedShort() // first-colour
                            val numColours = input.readUnsignedShort()
                            input.skipBytes(numColours * 6)
                        }
                        RFB_BELL -> Unit
                        RFB_SERVER_CUT_TEXT -> {
                            input.skipBytes(3) // padding
                            val textLen = input.readInt().coerceAtLeast(0)
                            var remaining = textLen
                            val discard = ByteArray(minOf(remaining, 4096))
                            while (remaining > 0) {
                                val chunk = minOf(remaining, discard.size)
                                input.readFully(discard, 0, chunk)
                                remaining -= chunk
                            }
                        }
                        else -> {
                            Log.d(TAG, "Unhandled server message: $msgType")
                        }
                    }
                }
            } catch (e: Exception) {
                if (isRunning.get()) {
                    Log.w(TAG, "Display connection error: \${e.message}")
                    updateStats { copy(connected = false, fps = 0, lastError = e.message ?: "VNC disconnected") }
                }
            } finally {
                closeSocket()
            }

            if (isRunning.get()) {
                try {
                    Thread.sleep(700)
                } catch (_: InterruptedException) {
                    break
                }
            }
        }
    }

    private fun requestFramebufferUpdate(out: DataOutputStream, incremental: Boolean) {
        synchronized(out) {
            out.writeByte(RFB_FRAMEBUFFER_UPDATE_REQUEST)
            out.writeByte(if (incremental) 1 else 0)
            out.writeShort(0)
            out.writeShort(0)
            out.writeShort(guestWidth)
            out.writeShort(guestHeight)
            out.flush()
        }
    }

    /**
     * Translates Android touch event (tap, drag, long press, release) into a SINGLE clear QEMU input path:
     * - When VNC RFB stream is connected, uses RFB_POINTER_EVENT exclusively.
     * - Otherwise falls back to QMP input-send-event. Never sends both for one event.
     */
    fun handleTouchEvent(event: MotionEvent, surfaceWidth: Int, surfaceHeight: Int): Boolean {
        if (surfaceWidth <= 0 || surfaceHeight <= 0) return false

        val action = event.actionMasked
        val now = System.currentTimeMillis()
        if (action == MotionEvent.ACTION_MOVE && (now - lastMoveEventMs) < MOVE_THROTTLE_MS) {
            return true
        }
        if (action == MotionEvent.ACTION_MOVE) {
            lastMoveEventMs = now
        }

        val normX = (event.x / surfaceWidth.toFloat()).coerceIn(0f, 1f)
        val normY = (event.y / surfaceHeight.toFloat()).coerceIn(0f, 1f)
        val isDown = (action != MotionEvent.ACTION_UP &&
            action != MotionEvent.ACTION_CANCEL &&
            action != MotionEvent.ACTION_OUTSIDE)

        inputExecutor.execute {
            val out = dataOut
            val route = selectSingleInputRoute(
                vncConnected = (out != null && stats.connected),
                qmpAvailable = engine.isRunning(),
                hasRfbRepresentation = true
            )
            when (route) {
                InputRoute.VNC_RFB -> {
                    if (out != null) {
                        try {
                            val gX = (normX * guestWidth).toInt().coerceIn(0, (guestWidth - 1).coerceAtLeast(0))
                            val gY = (normY * guestHeight).toInt().coerceIn(0, (guestHeight - 1).coerceAtLeast(0))
                            synchronized(out) {
                                out.writeByte(RFB_POINTER_EVENT)
                                out.writeByte(if (isDown) 1 else 0)
                                out.writeShort(gX)
                                out.writeShort(gY)
                                out.flush()
                            }
                            if (stats.inputPath != "VNC RFB") {
                                updateStats { copy(inputPath = "VNC RFB") }
                            }
                        } catch (e: Exception) {
                            updateStats { copy(lastError = "RFB pointer write failed: \${e.message}") }
                        }
                    }
                }
                InputRoute.QMP_VIRTIO -> {
                    val absX = (normX * 32767f).toInt().coerceIn(0, 32767)
                    val absY = (normY * 32767f).toInt().coerceIn(0, 32767)
                    val argsJson =
                        """{"events":[{"type":"abs","data":{"axis":"x","value":$absX}},{"type":"abs","data":{"axis":"y","value":$absY}},{"type":"btn","data":{"down":$isDown,"button":"left"}}]}"""
                    engine.sendQmpCommand("input-send-event", argsJson)
                    if (stats.inputPath != "QMP VirtIO") {
                        updateStats { copy(inputPath = "QMP VirtIO") }
                    }
                }
                InputRoute.NONE -> Unit
            }
        }
        return true
    }

    /**
     * Injects a key press over ONE path only (VNC RFB when connected & keySym != 0, otherwise QMP qcode).
     */
    fun sendKeyEvent(qcode: String, keySym: Int = 0, withShift: Boolean = false) {
        inputExecutor.execute {
            val out = dataOut
            val route = selectSingleInputRoute(
                vncConnected = (out != null && stats.connected),
                qmpAvailable = engine.isRunning(),
                hasRfbRepresentation = (keySym != 0)
            )
            when (route) {
                InputRoute.VNC_RFB -> {
                    if (out != null) {
                        try {
                            synchronized(out) {
                                out.writeByte(RFB_KEY_EVENT)
                                out.writeByte(1) // down
                                out.writeShort(0) // padding
                                out.writeInt(keySym)
                                out.flush()
                            }
                            Thread.sleep(35)
                            synchronized(out) {
                                out.writeByte(RFB_KEY_EVENT)
                                out.writeByte(0) // up
                                out.writeShort(0) // padding
                                out.writeInt(keySym)
                                out.flush()
                            }
                        } catch (e: Exception) {
                            updateStats { copy(lastError = "RFB key write failed: \${e.message}") }
                        }
                    }
                }
                InputRoute.QMP_VIRTIO -> {
                    if (withShift) {
                        val shiftDown = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"shift"},"down":true}}]}"""
                        val keyDown = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":true}}]}"""
                        val keyUp = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":false}}]}"""
                        val shiftUp = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"shift"},"down":false}}]}"""
                        engine.sendQmpCommand("input-send-event", shiftDown)
                        engine.sendQmpCommand("input-send-event", keyDown)
                        Thread.sleep(35)
                        engine.sendQmpCommand("input-send-event", keyUp)
                        engine.sendQmpCommand("input-send-event", shiftUp)
                    } else {
                        val qmpDownArgs = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":true}}]}"""
                        val qmpUpArgs = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":false}}]}"""
                        engine.sendQmpCommand("input-send-event", qmpDownArgs)
                        Thread.sleep(35)
                        engine.sendQmpCommand("input-send-event", qmpUpArgs)
                    }
                }
                InputRoute.NONE -> Unit
            }
        }
    }

    /**
     * Sends plain text string character-by-character through the active single input path.
     */
    fun sendTextInput(text: String) {
        if (text.isEmpty()) return
        for (ch in text) {
            val mapped = mapAsciiCharToQcodeAndKeySym(ch) ?: continue
            sendKeyEvent(mapped.first, mapped.second, withShift = needsShiftForAscii(ch))
        }
    }

    // Android Navigation Shortcuts
    fun pressBack() = sendKeyEvent("esc", 0xff1b)
    fun pressHome() = sendKeyEvent("ac_home", 0xff50)
    fun pressMenu() = sendKeyEvent("menu", 0xff67)
    fun pressPower() = sendKeyEvent("power", 0)
    fun pressVolumeUp() = sendKeyEvent("volumeup", 0)
    fun pressVolumeDown() = sendKeyEvent("volumedown", 0)
}
`,

    [`app/src/main/java/${packagePath}/vm/AndroidGuestManager.kt`]: `package com.droidforge.virtualphone.vm

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPInputStream
import java.util.zip.ZipInputStream

enum class AndroidBootProfile(val displayName: String) {
    NONE("Not Ready"),
    UEFI_DISK("LineageOS 24.0 QEMU ARM64 (UEFI + VirtIO GPT)"),
    DIRECT_KERNEL("Direct Kernel ARM64 (Image + System Partition)")
}

data class AndroidGuestPaths(
    val baseDir: File,
    val kernelFile: File,
    val initrdFile: File,
    val systemDiskFile: File,
    val vendorDiskFile: File,
    val dtbFile: File,
    val uefiSystemDiskFile: File,
    val efiVarsFile: File,
    val userdataDiskFile: File
)

data class AndroidComponentValidation(
    val valid: Boolean,
    val detectedFormat: String,
    val reason: String? = null
)

data class AndroidComponentStatus(
    val name: String,
    val file: File,
    val exists: Boolean,
    val valid: Boolean,
    val sizeBytes: Long,
    val detectedFormat: String,
    val validationError: String?,
    val description: String
)

enum class AndroidReadinessState {
    MISSING_FILES,
    VERIFYING_FILES,
    INCOMPATIBLE_FILES,
    USERDATA_REQUIRED,
    READY_TO_BOOT
}

data class AndroidReadinessReport(
    val bootProfile: AndroidBootProfile,
    val kernel: AndroidComponentStatus,
    val initrd: AndroidComponentStatus,
    val systemDisk: AndroidComponentStatus,
    val vendorDisk: AndroidComponentStatus,
    val dtb: AndroidComponentStatus,
    val uefiSystemDisk: AndroidComponentStatus,
    val efiVars: AndroidComponentStatus,
    val userdataDisk: AndroidComponentStatus,
    val importedFiles: List<String>,
    val missingFiles: List<String>,
    val state: AndroidReadinessState,
    val isBootable: Boolean,
    val incompatibleReasons: List<String>,
    val summary: String
)

enum class AndroidComponentType(val fileName: String, val displayName: String) {
    KERNEL("Image", "Android ARM64 Kernel (Image)"),
    INITRD("ramdisk.img", "Android Ramdisk (ramdisk.img)"),
    SYSTEM("system.img", "Android System (system.img)"),
    VENDOR("vendor.img", "Android Vendor (vendor.img)"),
    DTB("virt.dtb", "QEMU Device Tree (virt.dtb)"),
    UEFI_SYSTEM_DISK("vda.qcow2", "LineageOS UEFI System Disk (vda.qcow2)"),
    EFI_VARS("efi_vars.fd", "UEFI NVRAM Vars (efi_vars.fd)"),
    USERDATA("userdata.qcow2", "LineageOS Userdata Disk (userdata.qcow2 / vdb.qcow2)")
}

sealed class AndroidBundleDownloadOutcome {
    data class Completed(
        val file: File,
        val componentType: AndroidComponentType,
        val detectedFormat: String,
        val actualSha256: String
    ) : AndroidBundleDownloadOutcome()

    data class BundleCompleted(
        val imported: List<Pair<AndroidComponentType, String>>,
        val actualSha256: String,
        val report: AndroidReadinessReport
    ) : AndroidBundleDownloadOutcome()

    data class Paused(val bytesDownloaded: Long, val totalBytes: Long) : AndroidBundleDownloadOutcome()
    data object Cancelled : AndroidBundleDownloadOutcome()
    data class Failed(val reason: String) : AndroidBundleDownloadOutcome()
}

data class AndroidBundleImportResult(
    val imported: List<Pair<AndroidComponentType, String>>,
    val rejected: List<Pair<String, String>>
)

class AndroidGuestManager(private val context: Context) {
    companion object {
        const val ANDROID_SUBDIR = "android-guest"
        const val KERNEL_FILENAME = "Image"
        const val INITRD_FILENAME = "ramdisk.img"
        const val SYSTEM_DISK_FILENAME = "system.img"
        const val VENDOR_DISK_FILENAME = "vendor.img"
        const val DTB_FILENAME = "virt.dtb"
        const val UEFI_SYSTEM_DISK_FILENAME = "vda.qcow2"
        const val EFI_VARS_FILENAME = "efi_vars.fd"
        const val USERDATA_DISK_FILENAME = "userdata.qcow2"

        const val DEFAULT_USERDATA_SIZE_GB = 8
        const val MAX_USERDATA_SIZE_GB = 64
        const val MIN_KERNEL_BYTES = 1024L * 1024L
        const val MIN_INITRD_BYTES = 4096L
        const val MIN_PARTITION_BYTES = 8L * 1024L * 1024L
        const val MIN_DTB_BYTES = 64L
        const val MIN_EFI_VARS_BYTES = 64L * 1024L
        const val PFLASH_TOTAL_BYTES = 64L * 1024L * 1024L // 64 MiB required by QEMU hw/arm/virt.c pflash_cfi01
        const val DYNAMIC_SAFETY_MARGIN_BYTES = 128L * 1024L * 1024L // 128 MB safety margin for download/staging
        private const val MIN_FREE_SPACE_MARGIN_BYTES = 32L * 1024L * 1024L

        // Android sparse file constants (system/core/libsparse/sparse_format.h)
        private const val SPARSE_HEADER_MAGIC = 0xED26FF3A.toInt()
        private const val CHUNK_TYPE_RAW = 0xCAC1
        private const val CHUNK_TYPE_FILL = 0xCAC2
        private const val CHUNK_TYPE_DONT_CARE = 0xCAC3
        private const val CHUNK_TYPE_CRC32 = 0xCAC4

        // Verified open-source QEMU ARM64 Android source: LineageOS 24.0 virtio_arm64only (jqssun/android-lineage-qemu)
        const val LINEAGE_QEMU_VERSION = "LineageOS 24.0 (virtio_arm64only) — v2026.11.29"
        const val LINEAGE_QEMU_REPO_URL = "https://github.com/jqssun/android-lineage-qemu"
        const val LINEAGE_UPSTREAM_DEVICE_URL = "https://github.com/LineageOS/android_device_virt_virtio_arm64"
        const val LINEAGE_QEMU_BUNDLE_FILENAME = "UTM-VM-lineage-24.0-20261129-jqssun-virtio_arm64only.zip"
        const val LINEAGE_QEMU_BUNDLE_URL =
            "https://github.com/jqssun/android-lineage-qemu/releases/download/v2026.11.29/UTM-VM-lineage-24.0-20261129-jqssun-virtio_arm64only.zip"
        const val LINEAGE_QEMU_BUNDLE_SIZE_BYTES = 1122574226L
        const val LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES = 2231249901L // vda.qcow2 (2.23 GB) + efi_vars.fd + vdb.qcow2 + config.plist
        const val LINEAGE_QEMU_BUNDLE_SHA256 =
            "a3f70a6fb2b354fe15a18daeaaeae55617d0436c5e4a1e40b710adf51fcc2480"

        // Reference AOSP & Kernel upstream documentation URLs
        const val OFFICIAL_AOSP_KERNEL_URL = "https://android.googlesource.com/kernel/common/"
        const val OFFICIAL_AOSP_KERNEL_BRANCH = "android14-6.1"
        const val OFFICIAL_AOSP_GSI_URL = "https://developer.android.com/topic/generic-system-image/releases"

        const val REQUIRED_KERNEL_CONFIGS =
            "CONFIG_ARM64=y, CONFIG_ARCH_VIRT=y, CONFIG_VIRTIO_PCI=y, CONFIG_VIRTIO_BLK=y, " +
            "CONFIG_DRM_VIRTIO_GPU=y, CONFIG_VIRTIO_INPUT=y, CONFIG_ANDROID_BINDER_IPC=y"

        const val RECOMMENDED_KERNEL_APPEND =
            "console=ttyAMA0 androidboot.hardware=virt androidboot.selinux=permissive androidboot.use_memfd=true root=/dev/vda rw"

        fun classifyFilename(fileName: String): AndroidComponentType? {
            val base = fileName.substringAfterLast('/').substringAfterLast('\\\\')
            val lower = base.lowercase(Locale.US)
            return when {
                lower == "vda.qcow2" || (lower.contains("lineage") && lower.endsWith(".qcow2")) ->
                    AndroidComponentType.UEFI_SYSTEM_DISK
                lower == "efi_vars.fd" || lower.endsWith("vars.fd") ->
                    AndroidComponentType.EFI_VARS
                lower == "vdb.qcow2" || lower == "userdata.qcow2" || (lower.startsWith("userdata") && lower.endsWith(".qcow2")) ->
                    AndroidComponentType.USERDATA
                lower == "image" || lower == "image.gz" || lower.startsWith("image-") ||
                    lower.startsWith("boot") && lower.endsWith(".img") ||
                    lower.contains("vmlinux") || lower.contains("kernel") ->
                    AndroidComponentType.KERNEL
                lower.contains("ramdisk") || lower.contains("initrd") ->
                    AndroidComponentType.INITRD
                lower.contains("system") || lower == "super.img" ->
                    AndroidComponentType.SYSTEM
                lower.contains("vendor") ->
                    AndroidComponentType.VENDOR
                lower.endsWith(".dtb") ->
                    AndroidComponentType.DTB
                else -> null
            }
        }

        fun isAndroidSparseHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 28 &&
                header[0] == 0x3A.toByte() &&
                header[1] == 0xFF.toByte() &&
                header[2] == 0x26.toByte() &&
                header[3] == 0xED.toByte()
        }

        fun isGzipHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 2 &&
                header[0] == 0x1F.toByte() &&
                header[1] == 0x8B.toByte()
        }

        fun isAndroidBootImgHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 64 &&
                header[0] == 'A'.code.toByte() && header[1] == 'N'.code.toByte() &&
                header[2] == 'D'.code.toByte() && header[3] == 'R'.code.toByte() &&
                header[4] == 'O'.code.toByte() && header[5] == 'I'.code.toByte() &&
                header[6] == 'D'.code.toByte() && header[7] == '!'.code.toByte()
        }

        fun isZipHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 4 &&
                header[0] == 'P'.code.toByte() &&
                header[1] == 'K'.code.toByte() &&
                (header[2] == 3.toByte() || header[2] == 5.toByte()) &&
                (header[3] == 4.toByte() || header[3] == 6.toByte())
        }

        fun isQcow2Header(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 72 &&
                header[0] == 'Q'.code.toByte() &&
                header[1] == 'F'.code.toByte() &&
                header[2] == 'I'.code.toByte() &&
                header[3] == 0xFB.toByte()
        }

        fun validateZipEntryPath(rawEntryName: String): Result<String?> {
            val normalized = rawEntryName.replace('\\\\', '/')
            if (normalized.isBlank() ||
                normalized.startsWith("/") ||
                normalized.contains("..") ||
                (normalized.length >= 2 && normalized[1] == ':')
            ) {
                return Result.failure(SecurityException("Unsafe ZIP entry path rejected: $rawEntryName"))
            }
            if (normalized.startsWith("__MACOSX/") || normalized.contains("/__MACOSX/")) {
                return Result.success(null)
            }
            val baseName = normalized.substringAfterLast('/')
            if (baseName.isBlank() || baseName == "." || baseName.startsWith("._")) {
                return Result.success(null)
            }
            return Result.success(baseName)
        }

        fun validateKernelHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_KERNEL_BYTES || readLen < 64) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Kernel too small ($totalSize bytes; ARM64 Image must be >= 1 MB)."
                )
            }
            if (isAndroidBootImgHeader(header, readLen)) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Android boot.img",
                    reason = "Packed Android boot.img detected (ANDROID!). Unpack raw ARM64 'Image' + 'ramdisk.img' first."
                )
            }
            if (isGzipHeader(header, readLen)) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Gzip (Image.gz)",
                    reason = "Compressed Image.gz detected; decompress with gunzip to raw uncompressed ARM64 Image for QEMU -kernel."
                )
            }
            // Linux ARM64 Image header magic "ARM\\x64" at offset 0x38
            if (header[0x38] == 0x41.toByte() && header[0x39] == 0x52.toByte() &&
                header[0x3A] == 0x4D.toByte() && header[0x3B] == 0x64.toByte()
            ) {
                return AndroidComponentValidation(true, "Linux ARM64 Image (ARM\\\\x64)")
            }
            // ELF64 AArch64 (e_ident=\\x7fELF, EI_CLASS=2, e_machine=183 = 0x00B7)
            if (header[0] == 0x7F.toByte() && header[1] == 'E'.code.toByte() &&
                header[2] == 'L'.code.toByte() && header[3] == 'F'.code.toByte()
            ) {
                val elfClass = header[4].toInt() and 0xFF
                val machine = (header[18].toInt() and 0xFF) or ((header[19].toInt() and 0xFF) shl 8)
                return if (elfClass == 2 && machine == 183) {
                    AndroidComponentValidation(true, "ELF64 AArch64 vmlinux")
                } else {
                    AndroidComponentValidation(
                        valid = false,
                        detectedFormat = "Non-ARM64 ELF (class=$elfClass, machine=$machine)",
                        reason = "ELF binary is not ELF64 AArch64 (expected class=2, machine=183)."
                    )
                }
            }
            return AndroidComponentValidation(
                valid = false,
                detectedFormat = "Unknown",
                reason = "Not an ARM64 Linux kernel (missing ARM\\\\x64 magic at 0x38 and ELF64 AArch64 header)."
            )
        }

        fun validateInitrdHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_INITRD_BYTES || readLen < 6) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Ramdisk too small ($totalSize bytes)."
                )
            }
            val b0 = header[0].toInt() and 0xFF
            val b1 = header[1].toInt() and 0xFF
            val b2 = header[2].toInt() and 0xFF
            val b3 = header[3].toInt() and 0xFF
            return when {
                b0 == 0x1F && b1 == 0x8B ->
                    AndroidComponentValidation(true, "gzip compressed initramfs")
                b0 == 0x02 && b1 == 0x21 && b2 == 0x4C && b3 == 0x18 ->
                    AndroidComponentValidation(true, "LZ4 legacy initramfs")
                b0 == 0x04 && b1 == 0x22 && b2 == 0x4D && b3 == 0x18 ->
                    AndroidComponentValidation(true, "LZ4 frame initramfs")
                b0 == 0x28 && b1 == 0xB5 && b2 == 0x2F && b3 == 0xFD ->
                    AndroidComponentValidation(true, "ZSTD initramfs")
                b0 == 0xFD && b1 == 0x37 && b2 == 0x7A && b3 == 0x58 ->
                    AndroidComponentValidation(true, "XZ compressed initramfs")
                String(header, 0, 6, Charsets.US_ASCII).let { it == "070701" || it == "070702" } ->
                    AndroidComponentValidation(true, "Uncompressed CPIO newc")
                else -> AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Unknown",
                    reason = "Invalid ramdisk magic (expected gzip, lz4, zstd, xz, or cpio newc archive)."
                )
            }
        }

        fun validatePartitionHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_PARTITION_BYTES || readLen < 1280) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Partition image too small (\${totalSize} bytes; expected >= 8 MB valid Android filesystem/disk image)."
                )
            }
            if (isAndroidSparseHeader(header, readLen)) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Android Sparse Image",
                    reason = "Android sparse image (0x3AFF26ED) must be unpacked via simg2img before QEMU can mount it."
                )
            }
            // QCOW2 magic QFI\\xfb
            if (header[0] == 'Q'.code.toByte() && header[1] == 'F'.code.toByte() &&
                header[2] == 'I'.code.toByte() && header[3] == 0xFB.toByte()
            ) {
                return AndroidComponentValidation(true, "QCOW2 Disk Image")
            }
            // GPT header "EFI PART" at offset 512
            if (readLen >= 520 && String(header, 512, 8, Charsets.US_ASCII) == "EFI PART") {
                return AndroidComponentValidation(true, "Raw GPT Partitioned Disk")
            }
            // EROFS superblock magic 0xE0F5E1E2 LE at offset 1024
            if (header[1024] == 0xE2.toByte() && header[1025] == 0xE1.toByte() &&
                header[1026] == 0xF5.toByte() && header[1027] == 0xE0.toByte()
            ) {
                return AndroidComponentValidation(true, "Raw EROFS Filesystem")
            }
            // ext4 superblock magic 0xEF53 LE at offset 1024 + 0x38 = 1080
            if (header[1080] == 0x53.toByte() && header[1081] == 0xEF.toByte()) {
                return AndroidComponentValidation(true, "Raw ext4 Filesystem")
            }
            // MBR signature 0x55AA at offset 510
            if (header[510] == 0x55.toByte() && header[511] == 0xAA.toByte()) {
                return AndroidComponentValidation(true, "Raw MBR Disk Image")
            }
            return AndroidComponentValidation(
                valid = false,
                detectedFormat = "Unrecognized",
                reason = "Unrecognized partition filesystem/container (expected raw ext4, erofs, GPT/MBR, or QCOW2; dummy/empty/text files are rejected)."
            )
        }

        fun validateDtbHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_DTB_BYTES || readLen < 8) {
                return AndroidComponentValidation(false, "Too small", "DTB file is smaller than 64 bytes.")
            }
            return if (header[0] == 0xD0.toByte() && header[1] == 0x0D.toByte() &&
                header[2] == 0xFE.toByte() && header[3] == 0xED.toByte()
            ) {
                AndroidComponentValidation(true, "Flattened Device Tree (FDT)")
            } else {
                AndroidComponentValidation(false, "Invalid DTB", "Missing FDT magic 0xD00DFEED.")
            }
        }

        fun validateEfiVarsSize(totalSize: Long): AndroidComponentValidation {
            return if (totalSize >= MIN_EFI_VARS_BYTES && totalSize <= PFLASH_TOTAL_BYTES && (totalSize % 4096L == 0L)) {
                if (totalSize == PFLASH_TOTAL_BYTES) {
                    AndroidComponentValidation(true, "UEFI PFlash Vars RAW (64 MB)")
                } else {
                    AndroidComponentValidation(
                        true,
                        "UEFI PFlash Vars RAW (\${DiskImageManager.formatBytes(totalSize)}) [pflash pads to 64 MB]"
                    )
                }
            } else {
                AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Invalid EFI vars",
                    reason = "Raw efi_vars.fd must be 4K-aligned (>= 64 KB, <= 64 MB) or valid QCOW2 NVRAM (got $totalSize bytes)."
                )
            }
        }

        fun alignRawEfiVarsToPflashSize(rawFile: File): Result<Long> {
            return try {
                if (!rawFile.exists() || !rawFile.isFile) {
                    return Result.failure(IOException("EFI vars file missing: \${rawFile.absolutePath}"))
                }
                val len = rawFile.length()
                if (len == PFLASH_TOTAL_BYTES) {
                    return Result.success(PFLASH_TOTAL_BYTES)
                }
                if (len > PFLASH_TOTAL_BYTES) {
                    return Result.failure(IllegalArgumentException("EFI vars raw size ($len) exceeds pflash capacity ($PFLASH_TOTAL_BYTES)"))
                }
                RandomAccessFile(rawFile, "rw").use { raf ->
                    raf.setLength(PFLASH_TOTAL_BYTES)
                }
                Result.success(PFLASH_TOTAL_BYTES)
            } catch (t: Throwable) {
                Result.failure(t)
            }
        }

        fun validateEfiVarsHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (isQcow2Header(header, readLen)) {
                val buf = ByteBuffer.wrap(header, 0, readLen).order(ByteOrder.BIG_ENDIAN)
                val version = buf.getInt(4)
                val virtualSize = buf.getLong(24)
                if ((version == 2 || version == 3) && virtualSize >= MIN_EFI_VARS_BYTES && virtualSize <= PFLASH_TOTAL_BYTES) {
                    return AndroidComponentValidation(
                        valid = true,
                        detectedFormat = "UEFI PFlash Vars QCOW2 v$version (\${DiskImageManager.formatBytes(totalSize)})"
                    )
                }
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Invalid QCOW2 EFI vars",
                    reason = "QCOW2 efi_vars.fd has invalid version=$version or virtualSize=$virtualSize."
                )
            }
            return validateEfiVarsSize(totalSize)
        }

        /**
         * Pure Android libsparse (simg2img) decompressor converting 0x3AFF26ED sparse images into raw ext4/EROFS/GPT images.
         */
        fun convertSparseToRaw(
            sparseFile: File,
            rawOutFile: File,
            availableFreeBytes: Long? = null,
            progress: ((Long, Long) -> Unit)? = null
        ): Result<Long> {
            return try {
                FileInputStream(sparseFile).use { fis ->
                    val bis = BufferedInputStream(fis, 131072)
                    val fileHdr = ByteArray(28)
                    var readHdr = 0
                    while (readHdr < 28) {
                        val n = bis.read(fileHdr, readHdr, 28 - readHdr)
                        if (n <= 0) break
                        readHdr += n
                    }
                    if (!isAndroidSparseHeader(fileHdr, readHdr)) {
                        return Result.failure(IllegalArgumentException("Not an Android sparse image"))
                    }
                    val bb = ByteBuffer.wrap(fileHdr).order(ByteOrder.LITTLE_ENDIAN)
                    val magic = bb.getInt(0)
                    val major = bb.getShort(4).toInt() and 0xFFFF
                    val minor = bb.getShort(6).toInt() and 0xFFFF
                    val fileHdrSz = bb.getShort(8).toInt() and 0xFFFF
                    val chunkHdrSz = bb.getShort(10).toInt() and 0xFFFF
                    val blkSz = bb.getInt(12).toLong() and 0xFFFFFFFFL
                    val totalBlks = bb.getInt(16).toLong() and 0xFFFFFFFFL
                    val totalChunks = bb.getInt(20).toLong() and 0xFFFFFFFFL

                    if (magic != SPARSE_HEADER_MAGIC || major != 1 || fileHdrSz < 28 || chunkHdrSz < 12 || blkSz < 512L || (blkSz % 4L) != 0L) {
                        return Result.failure(IllegalStateException("Unsupported sparse header v$major.$minor blkSz=$blkSz"))
                    }
                    if (fileHdrSz > 28) {
                        skipExact(bis, (fileHdrSz - 28).toLong())
                    }

                    val expectedRawSize = totalBlks * blkSz
                    if (expectedRawSize <= 0L) {
                        return Result.failure(IllegalStateException("Sparse image reports 0 output bytes"))
                    }
                    if (availableFreeBytes != null && availableFreeBytes < expectedRawSize + MIN_FREE_SPACE_MARGIN_BYTES) {
                        return Result.failure(
                            IOException("Insufficient storage for unpacked raw image: need \${DiskImageManager.formatBytes(expectedRawSize)}, free \${DiskImageManager.formatBytes(availableFreeBytes)}.")
                        )
                    }

                    if (rawOutFile.exists()) rawOutFile.delete()
                    RandomAccessFile(rawOutFile, "rw").use { raf ->
                        raf.setLength(expectedRawSize)
                        val chunkHdr = ByteArray(chunkHdrSz)
                        val copyBuf = ByteArray(131072)
                        var currentOutOffset = 0L

                        for (chunkIdx in 0L until totalChunks) {
                            readExact(bis, chunkHdr, chunkHdrSz)
                            val cbb = ByteBuffer.wrap(chunkHdr).order(ByteOrder.LITTLE_ENDIAN)
                            val chunkType = cbb.getShort(0).toInt() and 0xFFFF
                            val chunkBlks = cbb.getInt(4).toLong() and 0xFFFFFFFFL
                            val chunkTotalSz = cbb.getInt(8).toLong() and 0xFFFFFFFFL
                            val dataBytes = (chunkTotalSz - chunkHdrSz).coerceAtLeast(0L)
                            val outChunkBytes = chunkBlks * blkSz

                            when (chunkType) {
                                CHUNK_TYPE_RAW -> {
                                    if (dataBytes != outChunkBytes) {
                                        return Result.failure(IllegalStateException("Sparse RAW chunk size mismatch ($dataBytes != $outChunkBytes)"))
                                    }
                                    raf.seek(currentOutOffset)
                                    var rem = dataBytes
                                    while (rem > 0L) {
                                        val want = minOf(rem, copyBuf.size.toLong()).toInt()
                                        readExact(bis, copyBuf, want)
                                        raf.write(copyBuf, 0, want)
                                        rem -= want
                                    }
                                    currentOutOffset += outChunkBytes
                                }
                                CHUNK_TYPE_FILL -> {
                                    if (dataBytes != 4L) {
                                        return Result.failure(IllegalStateException("Sparse FILL chunk invalid payload size $dataBytes"))
                                    }
                                    val fillBytes = ByteArray(4)
                                    readExact(bis, fillBytes, 4)
                                    val isZero = fillBytes[0] == 0.toByte() && fillBytes[1] == 0.toByte() &&
                                        fillBytes[2] == 0.toByte() && fillBytes[3] == 0.toByte()
                                    if (!isZero) {
                                        raf.seek(currentOutOffset)
                                        val fillBlock = ByteArray(minOf(65536L, outChunkBytes).toInt())
                                        for (i in fillBlock.indices step 4) {
                                            fillBlock[i] = fillBytes[0]
                                            if (i + 1 < fillBlock.size) fillBlock[i + 1] = fillBytes[1]
                                            if (i + 2 < fillBlock.size) fillBlock[i + 2] = fillBytes[2]
                                            if (i + 3 < fillBlock.size) fillBlock[i + 3] = fillBytes[3]
                                        }
                                        var rem = outChunkBytes
                                        while (rem > 0L) {
                                            val w = minOf(rem, fillBlock.size.toLong()).toInt()
                                            raf.write(fillBlock, 0, w)
                                            rem -= w
                                        }
                                    }
                                    currentOutOffset += outChunkBytes
                                }
                                CHUNK_TYPE_DONT_CARE -> {
                                    if (dataBytes > 0L) skipExact(bis, dataBytes)
                                    currentOutOffset += outChunkBytes
                                }
                                CHUNK_TYPE_CRC32 -> {
                                    if (dataBytes > 0L) skipExact(bis, dataBytes)
                                }
                                else -> {
                                    return Result.failure(IllegalStateException("Unknown sparse chunk type 0x\${chunkType.toString(16)}"))
                                }
                            }
                            progress?.invoke(currentOutOffset, expectedRawSize)
                        }
                        raf.fd.sync()
                    }
                    Result.success(expectedRawSize)
                }
            } catch (t: Throwable) {
                if (rawOutFile.exists()) rawOutFile.delete()
                Result.failure(t)
            }
        }

        fun decompressGzipFile(gzFile: File, outFile: File): Result<Long> {
            return try {
                if (outFile.exists()) outFile.delete()
                var totalWritten = 0L
                GZIPInputStream(BufferedInputStream(FileInputStream(gzFile), 65536)).use { gzis ->
                    FileOutputStream(outFile).use { fos ->
                        val buf = ByteArray(131072)
                        while (true) {
                            val n = gzis.read(buf)
                            if (n <= 0) break
                            fos.write(buf, 0, n)
                            totalWritten += n
                        }
                        fos.flush()
                        fos.fd.sync()
                    }
                }
                Result.success(totalWritten)
            } catch (t: Throwable) {
                if (outFile.exists()) outFile.delete()
                Result.failure(t)
            }
        }

        /**
         * Unpacks Android boot.img (header versions 0..4) into uncompressed ARM64 Image and optional ramdisk.img.
         */
        fun unpackBootImage(bootImgFile: File, outKernelFile: File, outRamdiskFile: File): Result<Pair<Boolean, Boolean>> {
            return try {
                RandomAccessFile(bootImgFile, "r").use { raf ->
                    if (raf.length() < 4096) {
                        return Result.failure(IllegalArgumentException("boot.img smaller than 4096 bytes"))
                    }
                    val hdr = ByteArray(64)
                    raf.readFully(hdr)
                    if (!isAndroidBootImgHeader(hdr, hdr.size)) {
                        return Result.failure(IllegalArgumentException("Missing ANDROID! magic"))
                    }
                    val bb = ByteBuffer.wrap(hdr).order(ByteOrder.LITTLE_ENDIAN)
                    val kernelSize = bb.getInt(8).toLong() and 0xFFFFFFFFL
                    val ramdiskSize: Long
                    val pageSize: Long
                    val headerVersion: Int

                    // Compare boot_img_hdr v3+ (offset 40 = header_version) vs v0..v2 (offset 44 = header_version)
                    val verV3Plus = bb.getInt(40)
                    val maybeOsOrRamdiskAddr = bb.getInt(16)
                    if (verV3Plus in 3..4 && bb.getInt(20) in 0..4096) {
                        headerVersion = verV3Plus
                        ramdiskSize = bb.getInt(12).toLong() and 0xFFFFFFFFL
                        pageSize = 4096L
                    } else {
                        headerVersion = bb.getInt(44)
                        ramdiskSize = bb.getInt(16).toLong() and 0xFFFFFFFFL
                        pageSize = (bb.getInt(36).toLong() and 0xFFFFFFFFL).let { if (it in 2048..65536) it else 4096L }
                    }
                    if (kernelSize <= 0L) {
                        return Result.failure(
                            IllegalStateException("boot.img (v$headerVersion, hdr16=$maybeOsOrRamdiskAddr) contains kernelSize=0 (init_boot/vendor_boot cannot supply -kernel alone).")
                        )
                    }

                    fun alignUp(v: Long, align: Long): Long = ((v + align - 1L) / align) * align
                    val kernelOffset = pageSize
                    val ramdiskOffset = alignUp(kernelOffset + kernelSize, pageSize)
                    if (kernelOffset + kernelSize > raf.length()) {
                        return Result.failure(IllegalStateException("Truncated boot.img: kernel extends past EOF"))
                    }

                    val rawKernelTmp = File(outKernelFile.parentFile, "\${outKernelFile.name}.extracted")
                    raf.seek(kernelOffset)
                    copyRafBytes(raf, rawKernelTmp, kernelSize)

                    val kHdr = ByteArray(64)
                    val kRead = FileInputStream(rawKernelTmp).use { it.read(kHdr) }
                    if (isGzipHeader(kHdr, kRead)) {
                        val gunzip = decompressGzipFile(rawKernelTmp, outKernelFile)
                        rawKernelTmp.delete()
                        if (gunzip.isFailure) return Result.failure(gunzip.exceptionOrNull()!!)
                    } else {
                        if (outKernelFile.exists()) outKernelFile.delete()
                        if (!rawKernelTmp.renameTo(outKernelFile)) {
                            rawKernelTmp.delete()
                            return Result.failure(IOException("Failed saving unpacked kernel"))
                        }
                    }

                    var hasRamdisk = false
                    if (ramdiskSize > 0L && ramdiskOffset + ramdiskSize <= raf.length()) {
                        raf.seek(ramdiskOffset)
                        copyRafBytes(raf, outRamdiskFile, ramdiskSize)
                        hasRamdisk = true
                    }
                    Result.success(true to hasRamdisk)
                }
            } catch (t: Throwable) {
                Result.failure(t)
            }
        }

        private fun readExact(stream: BufferedInputStream, dst: ByteArray, len: Int) {
            var off = 0
            while (off < len) {
                val n = stream.read(dst, off, len - off)
                if (n <= 0) throw IOException("Unexpected EOF while decoding sparse image (read $off / $len)")
                off += n
            }
        }

        private fun skipExact(stream: BufferedInputStream, count: Long) {
            var rem = count
            val scratch = ByteArray(8192)
            while (rem > 0L) {
                val n = stream.read(scratch, 0, minOf(rem, scratch.size.toLong()).toInt())
                if (n <= 0) throw IOException("Unexpected EOF while skipping sparse header padding")
                rem -= n
            }
        }

        private fun copyRafBytes(raf: RandomAccessFile, outFile: File, length: Long) {
            if (outFile.exists()) outFile.delete()
            FileOutputStream(outFile).use { fos ->
                val buf = ByteArray(131072)
                var rem = length
                while (rem > 0L) {
                    val n = raf.read(buf, 0, minOf(rem, buf.size.toLong()).toInt())
                    if (n <= 0) throw IOException("Unexpected EOF copying $length bytes from boot.img")
                    fos.write(buf, 0, n)
                    rem -= n
                }
                fos.flush()
                fos.fd.sync()
            }
        }

        fun validateExtractedBundleCompleteness(componentTypes: Collection<AndroidComponentType>): Result<AndroidBootProfile> {
            val distinct = componentTypes.toSet()
            return when {
                distinct.contains(AndroidComponentType.UEFI_SYSTEM_DISK) ->
                    Result.success(AndroidBootProfile.UEFI_DISK)
                distinct.contains(AndroidComponentType.KERNEL) && distinct.contains(AndroidComponentType.SYSTEM) ->
                    Result.success(AndroidBootProfile.DIRECT_KERNEL)
                distinct.contains(AndroidComponentType.KERNEL) ->
                    Result.failure(
                        IllegalStateException(
                            "Incomplete Direct Kernel bundle: found ARM64 Image but missing system.img."
                        )
                    )
                distinct.contains(AndroidComponentType.SYSTEM) ->
                    Result.failure(
                        IllegalStateException(
                            "Incomplete Direct Kernel bundle: found system.img but missing ARM64 Image (or UEFI vda.qcow2)."
                        )
                    )
                else ->
                    Result.failure(
                        IllegalStateException(
                            "Incomplete Android bundle: expected bootable vda.qcow2 (LineageOS UEFI) or both Image + system.img."
                        )
                    )
            }
        }

        fun formatFilesShortStatus(
            readiness: AndroidReadinessReport?,
            isDownloading: Boolean = false,
            isVerifying: Boolean = false,
            isImporting: Boolean = false,
            isInitializingUserdata: Boolean = false
        ): String {
            return when {
                isDownloading -> "Downloading Android guest files..."
                isVerifying || isImporting || readiness?.state == AndroidReadinessState.VERIFYING_FILES ->
                    "Verifying Android system files..."
                isInitializingUserdata -> "Initializing persistent storage..."
                readiness == null -> "Checking Android guest files..."
                readiness.state == AndroidReadinessState.READY_TO_BOOT ->
                    "System files ready (\${readiness.importedFiles.size} verified)"
                readiness.state == AndroidReadinessState.USERDATA_REQUIRED ->
                    "OS ready — initialize Userdata (userdata.qcow2) in Setup"
                readiness.state == AndroidReadinessState.INCOMPATIBLE_FILES ->
                    readiness.incompatibleReasons.firstOrNull() ?: "Incompatible guest files"
                else -> {
                    val hasUefiDisk = readiness.uefiSystemDisk.valid
                    val hasEfiVars = readiness.efiVars.valid
                    val hasKernel = readiness.kernel.valid
                    val hasSystem = readiness.systemDisk.valid
                    val hasVendor = readiness.vendorDisk.valid
                    val hasRamdisk = readiness.initrd.valid
                    val hasDtb = readiness.dtb.valid
                    val hasUserdata = readiness.userdataDisk.valid

                    val anyUefi = hasUefiDisk || hasEfiVars
                    val anyDirect = hasKernel || hasSystem || hasVendor || hasRamdisk || hasDtb

                    when {
                        anyUefi && !hasUefiDisk -> {
                            val missing = buildList {
                                add("UEFI disk (vda.qcow2)")
                                if (!hasUserdata) add("userdata.qcow2")
                            }
                            "Missing bundle components: \${missing.joinToString(", ")}"
                        }
                        anyDirect -> {
                            val missingRequired = buildList {
                                if (!hasKernel) add("Kernel (Image)")
                                if (!hasSystem) add("System (system.img)")
                                if (!hasUserdata) add("userdata.qcow2")
                            }
                            val missingOptional = buildList {
                                if (!hasVendor) add("Vendor")
                                if (!hasRamdisk) add("Ramdisk")
                            }
                            val optSuffix = if (missingOptional.isNotEmpty()) {
                                "; optional: \${missingOptional.joinToString(", ")}"
                            } else {
                                ""
                            }
                            if (missingRequired.isNotEmpty()) {
                                "Missing \${missingRequired.joinToString(", ")}$optSuffix"
                            } else {
                                "Missing Android guest bundle or userdata.qcow2"
                            }
                        }
                        else -> {
                            val userdataNote = if (!hasUserdata) ", userdata.qcow2" else ""
                            "Missing Android bundle (vda.qcow2 or Kernel/System/Vendor/Ramdisk$userdataNote)"
                        }
                    }
                }
            }
        }
    }

    private val androidDir = File(context.filesDir, ANDROID_SUBDIR)
    private val downloadsDir = File(androidDir, "downloads")
    private val diskManager = DiskImageManager(context)

    fun getPaths(): AndroidGuestPaths {
        if (!androidDir.exists()) {
            androidDir.mkdirs()
        }
        val defaultUserdata = File(androidDir, USERDATA_DISK_FILENAME)
        val vdbUserdata = File(androidDir, "vdb.qcow2")
        val effectiveUserdata = if (!defaultUserdata.exists() && vdbUserdata.exists()) vdbUserdata else defaultUserdata
        return AndroidGuestPaths(
            baseDir = androidDir,
            kernelFile = File(androidDir, KERNEL_FILENAME),
            initrdFile = File(androidDir, INITRD_FILENAME),
            systemDiskFile = File(androidDir, SYSTEM_DISK_FILENAME),
            vendorDiskFile = File(androidDir, VENDOR_DISK_FILENAME),
            dtbFile = File(androidDir, DTB_FILENAME),
            uefiSystemDiskFile = File(androidDir, UEFI_SYSTEM_DISK_FILENAME),
            efiVarsFile = File(androidDir, EFI_VARS_FILENAME),
            userdataDiskFile = effectiveUserdata
        )
    }

    fun cleanupStaleStagingDirs() {
        if (!androidDir.exists()) return
        androidDir.listFiles()?.forEach { child ->
            if (child.isDirectory && (child.name.startsWith("staging-") || child.name.startsWith("staging_"))) {
                child.deleteRecursively()
            }
        }
    }

    fun getPeakDownloadStorageRequirement(existingPartBytes: Long = 0L): Long {
        val remainingZip = (LINEAGE_QEMU_BUNDLE_SIZE_BYTES - existingPartBytes).coerceAtLeast(0L)
        return remainingZip + LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES + DYNAMIC_SAFETY_MARGIN_BYTES
    }

    fun checkDownloadStorageAdequate(): Pair<Boolean, String> {
        val paths = getPaths()
        val partFile = File(downloadsDir, "$LINEAGE_QEMU_BUNDLE_FILENAME.downloading.part")
        val existing = if (partFile.exists()) partFile.length() else 0L
        val free = try {
            StatFs(paths.baseDir.absolutePath).availableBytes
        } catch (_: Exception) {
            0L
        }
        val peakNeeded = getPeakDownloadStorageRequirement(existing)
        return if (free >= peakNeeded) {
            true to "Storage OK: \${DiskImageManager.formatBytes(free)} free (peak required: \${DiskImageManager.formatBytes(peakNeeded)})."
        } else {
            false to "Insufficient storage: \${DiskImageManager.formatBytes(free)} free, need at least \${DiskImageManager.formatBytes(peakNeeded)} peak for download + extraction."
        }
    }

    fun alignRawEfiVarsToPflashSize(rawFile: File): Result<Long> {
        return Companion.alignRawEfiVarsToPflashSize(rawFile)
    }

    fun validateComponentFile(file: File, type: AndroidComponentType): AndroidComponentValidation {
        if (!file.exists() || !file.isFile || !file.canRead()) {
            return AndroidComponentValidation(false, "Missing", "\${type.fileName} is missing or unreadable.")
        }
        val total = file.length()
        if (total <= 0L) {
            return AndroidComponentValidation(false, "Empty", "\${type.fileName} is 0 bytes.")
        }
        val header = ByteArray(2048)
        val readLen = try {
            FileInputStream(file).use { input ->
                var acc = 0
                while (acc < header.size) {
                    val n = input.read(header, acc, header.size - acc)
                    if (n <= 0) break
                    acc += n
                }
                acc
            }
        } catch (e: IOException) {
            return AndroidComponentValidation(false, "Read error", "Cannot read \${type.fileName}: \${e.message}")
        }

        return when (type) {
            AndroidComponentType.KERNEL -> validateKernelHeader(header, readLen, total)
            AndroidComponentType.INITRD -> validateInitrdHeader(header, readLen, total)
            AndroidComponentType.SYSTEM,
            AndroidComponentType.VENDOR,
            AndroidComponentType.UEFI_SYSTEM_DISK -> {
                val baseCheck = validatePartitionHeader(header, readLen, total)
                if (baseCheck.valid && baseCheck.detectedFormat == "QCOW2 Disk Image") {
                    val qCheck = diskManager.validateQcow2File(file)
                    if (qCheck.valid) {
                        AndroidComponentValidation(true, "QCOW2 v\${qCheck.version} (\${DiskImageManager.formatBytes(qCheck.virtualSizeBytes)})")
                    } else {
                        AndroidComponentValidation(false, "Corrupted QCOW2", qCheck.errorMessage)
                    }
                } else {
                    baseCheck
                }
            }
            AndroidComponentType.USERDATA -> {
                val qCheck = diskManager.validateQcow2File(file)
                if (qCheck.valid) {
                    AndroidComponentValidation(true, "QCOW2 v\${qCheck.version} (\${DiskImageManager.formatBytes(qCheck.virtualSizeBytes)})")
                } else {
                    AndroidComponentValidation(false, "Corrupted Userdata QCOW2", qCheck.errorMessage)
                }
            }
            AndroidComponentType.DTB -> validateDtbHeader(header, readLen, total)
            AndroidComponentType.EFI_VARS -> {
                if (isQcow2Header(header, readLen)) {
                    val qCheck = diskManager.validateQcow2File(file)
                    if (qCheck.valid && qCheck.virtualSizeBytes >= MIN_EFI_VARS_BYTES && qCheck.virtualSizeBytes <= PFLASH_TOTAL_BYTES) {
                        AndroidComponentValidation(true, "UEFI PFlash Vars QCOW2 v\${qCheck.version} (\${DiskImageManager.formatBytes(total)})")
                    } else {
                        AndroidComponentValidation(false, "Corrupted QCOW2 EFI vars", qCheck.errorMessage ?: "Invalid QCOW2 efi_vars.fd")
                    }
                } else {
                    validateEfiVarsSize(total)
                }
            }
        }
    }

    fun evaluateReadiness(): AndroidReadinessReport {
        cleanupStaleStagingDirs()
        val paths = getPaths()

        fun inspect(name: String, file: File, type: AndroidComponentType?, desc: String): AndroidComponentStatus {
            val exists = file.exists() && file.length() > 0L
            if (!exists) {
                return AndroidComponentStatus(name, file, false, false, 0L, "Missing", null, desc)
            }
            if (type != null) {
                val res = validateComponentFile(file, type)
                return AndroidComponentStatus(name, file, true, res.valid, file.length(), res.detectedFormat, res.reason, desc)
            }
            val qcow = diskManager.validateQcow2File(file)
            return AndroidComponentStatus(
                name = name,
                file = file,
                exists = true,
                valid = qcow.valid,
                sizeBytes = file.length(),
                detectedFormat = if (qcow.valid) "QCOW2 v\${qcow.version}" else "Invalid QCOW2",
                validationError = qcow.errorMessage,
                description = desc
            )
        }

        val kernelStatus = inspect("Kernel (ARM64 virt)", paths.kernelFile, AndroidComponentType.KERNEL, "Uncompressed AArch64 Linux Image / ELF64")
        val initrdStatus = inspect("Ramdisk (Optional)", paths.initrdFile, AndroidComponentType.INITRD, "Android second-stage initramfs (ramdisk.img)")
        val systemStatus = inspect("System Partition", paths.systemDiskFile, AndroidComponentType.SYSTEM, "Raw ext4/EROFS/GPT or QCOW2 system.img")
        val vendorStatus = inspect("Vendor Partition (Optional)", paths.vendorDiskFile, AndroidComponentType.VENDOR, "VirtIO HAL & drivers (vendor.img)")
        val dtbStatus = inspect("Device Tree (Optional)", paths.dtbFile, AndroidComponentType.DTB, "Custom QEMU FDT blob")
        val uefiSystemStatus = inspect("LineageOS UEFI Disk (vda.qcow2)", paths.uefiSystemDiskFile, AndroidComponentType.UEFI_SYSTEM_DISK, "LineageOS 24.0 ARM64 bootable GPT/QCOW2 disk")
        val efiVarsStatus = inspect("UEFI Vars (efi_vars.fd)", paths.efiVarsFile, AndroidComponentType.EFI_VARS, "UEFI NVRAM variables for pflash unit 1")
        val userdataStatus = inspect("Userdata (Persistent)", paths.userdataDiskFile, null, "Persistent QCOW2 storage (\${USERDATA_DISK_FILENAME})")

        val incompatibleReasons = mutableListOf<String>()
        listOf(
            kernelStatus, initrdStatus, systemStatus, vendorStatus, dtbStatus,
            uefiSystemStatus, efiVarsStatus, userdataStatus
        ).forEach { st ->
            if (st.exists && !st.valid && !st.validationError.isNullOrBlank()) {
                incompatibleReasons += "\${st.name}: \${st.validationError}"
            }
        }

        // Guard: ensure userdata does not alias Ubuntu's disk path
        val ubuntuDiskPath = File(diskManager.getDefaultDiskPath()).canonicalPath
        if (userdataStatus.exists && paths.userdataDiskFile.canonicalPath == ubuntuDiskPath) {
            incompatibleReasons += "Userdata path cannot match Ubuntu Server disk."
        }

        val uefiProfileValid = uefiSystemStatus.valid &&
            (!efiVarsStatus.exists || efiVarsStatus.valid)
        val directKernelProfileValid = kernelStatus.valid &&
            systemStatus.valid &&
            (!initrdStatus.exists || initrdStatus.valid) &&
            (!vendorStatus.exists || vendorStatus.valid) &&
            (!dtbStatus.exists || dtbStatus.valid)

        val bootProfile = when {
            uefiProfileValid -> AndroidBootProfile.UEFI_DISK
            directKernelProfileValid -> AndroidBootProfile.DIRECT_KERNEL
            else -> AndroidBootProfile.NONE
        }

        val importedFiles = buildList {
            listOf(uefiSystemStatus, efiVarsStatus, kernelStatus, systemStatus, initrdStatus, vendorStatus, dtbStatus, userdataStatus)
                .filter { it.exists && it.valid }
                .forEach { add("\${it.file.name} (\${it.detectedFormat}, \${DiskImageManager.formatBytes(it.sizeBytes)})") }
        }

        val missingFiles = buildList {
            if (bootProfile == AndroidBootProfile.UEFI_DISK) {
                if (!efiVarsStatus.exists) add("efi_vars.fd (recommended from bundle)")
                if (!userdataStatus.exists) add("\${USERDATA_DISK_FILENAME} (Initialize Userdata)")
            } else if (bootProfile == AndroidBootProfile.DIRECT_KERNEL) {
                if (!userdataStatus.exists) add("\${USERDATA_DISK_FILENAME} (Initialize Userdata)")
            } else {
                add("Either \${UEFI_SYSTEM_DISK_FILENAME} (LineageOS 24.0 Bundle) OR (\${KERNEL_FILENAME} + \${SYSTEM_DISK_FILENAME})")
                if (!userdataStatus.exists) add(USERDATA_DISK_FILENAME)
            }
        }

        val mandatoryPresent = uefiSystemStatus.exists || (kernelStatus.exists && systemStatus.exists)
        val isBootable = (bootProfile != AndroidBootProfile.NONE) && userdataStatus.valid && incompatibleReasons.isEmpty()

        val state = when {
            incompatibleReasons.isNotEmpty() -> AndroidReadinessState.INCOMPATIBLE_FILES
            bootProfile == AndroidBootProfile.NONE || !mandatoryPresent -> AndroidReadinessState.MISSING_FILES
            !userdataStatus.valid -> AndroidReadinessState.USERDATA_REQUIRED
            isBootable -> AndroidReadinessState.READY_TO_BOOT
            else -> AndroidReadinessState.MISSING_FILES
        }

        val summary = when (state) {
            AndroidReadinessState.READY_TO_BOOT -> when (bootProfile) {
                AndroidBootProfile.UEFI_DISK ->
                    "System ready (\${bootProfile.displayName}): \${uefiSystemStatus.detectedFormat}, Userdata (\${userdataStatus.detectedFormat})."
                else ->
                    "System ready (\${bootProfile.displayName}): \${kernelStatus.detectedFormat}, \${systemStatus.detectedFormat}, Userdata (\${userdataStatus.detectedFormat})."
            }
            AndroidReadinessState.INCOMPATIBLE_FILES ->
                "Incompatible Android files: \${incompatibleReasons.first()}"
            AndroidReadinessState.USERDATA_REQUIRED ->
                "Verified \${bootProfile.displayName}. Tap 'Initialize Userdata' to format persistent QCOW2 storage."
            AndroidReadinessState.VERIFYING_FILES ->
                "Verifying Android bundle signatures..."
            AndroidReadinessState.MISSING_FILES ->
                "System files missing. Tap 'Download Android Guest Bundle' (LineageOS 24.0 QEMU ARM64) or 'Import Android Guest Bundle'."
        }

        return AndroidReadinessReport(
            bootProfile = bootProfile,
            kernel = kernelStatus,
            initrd = initrdStatus,
            systemDisk = systemStatus,
            vendorDisk = vendorStatus,
            dtb = dtbStatus,
            uefiSystemDisk = uefiSystemStatus,
            efiVars = efiVarsStatus,
            userdataDisk = userdataStatus,
            importedFiles = importedFiles,
            missingFiles = missingFiles,
            state = state,
            isBootable = isBootable,
            incompatibleReasons = incompatibleReasons,
            summary = summary
        )
    }

    fun initUserdataDisk(engine: GuestVmEngine, sizeGb: Int = DEFAULT_USERDATA_SIZE_GB): Pair<Boolean, String> {
        val effectiveSizeGb = sizeGb.coerceIn(2, MAX_USERDATA_SIZE_GB)
        val paths = getPaths()
        val ubuntuDiskCanonical = File(diskManager.getDefaultDiskPath()).canonicalPath
        if (paths.userdataDiskFile.canonicalPath == ubuntuDiskCanonical) {
            return false to "Refusing to modify Ubuntu disk path as Android userdata."
        }

        val readiness = evaluateReadiness()
        if (readiness.bootProfile == AndroidBootProfile.NONE) {
            return false to "Verify compatible Android system files first (LineageOS vda.qcow2 or ARM64 Image + system.img) before initializing userdata."
        }

        // Preserve valid existing userdata without wiping apps/settings
        if (paths.userdataDiskFile.exists()) {
            val validation = diskManager.validateQcow2File(paths.userdataDiskFile)
            if (validation.valid) {
                return true to "Existing persistent userdata QCOW2 preserved (\${DiskImageManager.formatBytes(paths.userdataDiskFile.length())}, virtual \${DiskImageManager.formatBytes(validation.virtualSizeBytes)})."
            }
            paths.userdataDiskFile.delete()
        }

        val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
        if (freeBytes < MIN_FREE_SPACE_MARGIN_BYTES) {
            return false to "Insufficient free storage (\${DiskImageManager.formatBytes(freeBytes)} available; need at least 32 MB free for sparse QCOW2 metadata)."
        }

        val (created, msg) = engine.createDiskImage(paths.userdataDiskFile.absolutePath, effectiveSizeGb)
        if (!created) {
            if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.delete()
            return false to "qemu-img failed creating userdata.qcow2: $msg"
        }

        val postCheck = diskManager.validateQcow2File(paths.userdataDiskFile)
        return if (postCheck.valid) {
            true to "Created sparse persistent \${effectiveSizeGb}GB QCOW2 userdata (\${DiskImageManager.formatBytes(paths.userdataDiskFile.length())} allocated)."
        } else {
            paths.userdataDiskFile.delete()
            false to "Created userdata failed QCOW2 verification: \${postCheck.errorMessage}"
        }
    }

    private fun normalizeAndValidateStagedComponent(
        stagedRawFile: File,
        targetType: AndroidComponentType,
        stagingDir: File,
        listener: DiskImportListener?
    ): Result<List<Pair<AndroidComponentType, File>>> {
        val hdr = ByteArray(2048)
        val readLen = FileInputStream(stagedRawFile).use { fis ->
            var acc = 0
            while (acc < hdr.size) {
                val n = fis.read(hdr, acc, hdr.size - acc)
                if (n <= 0) break
                acc += n
            }
            acc
        }

        val results = mutableListOf<Pair<AndroidComponentType, File>>()

        // 1. Handle Android boot.img ("ANDROID!") cleanly by extracting raw Image & optional ramdisk.img
        if ((targetType == AndroidComponentType.KERNEL || targetType == AndroidComponentType.INITRD) &&
            isAndroidBootImgHeader(hdr, readLen)
        ) {
            val kOut = File(stagingDir, KERNEL_FILENAME)
            val rOut = File(stagingDir, INITRD_FILENAME)
            val unpacked = unpackBootImage(stagedRawFile, kOut, rOut)
            if (unpacked.isFailure) {
                return Result.failure(unpacked.exceptionOrNull()!!)
            }
            val (_, hasRamdisk) = unpacked.getOrThrow()
            val kVal = validateComponentFile(kOut, AndroidComponentType.KERNEL)
            if (!kVal.valid) {
                return Result.failure(IllegalStateException("Extracted kernel from boot.img is invalid: \${kVal.reason}"))
            }
            results += AndroidComponentType.KERNEL to kOut
            if (hasRamdisk) {
                val rVal = validateComponentFile(rOut, AndroidComponentType.INITRD)
                if (!rVal.valid) {
                    return Result.failure(IllegalStateException("Extracted ramdisk from boot.img is invalid: \${rVal.reason}"))
                }
                results += AndroidComponentType.INITRD to rOut
            }
            return Result.success(results)
        }

        // 2. Handle gzipped ARM64 kernel (Image.gz)
        if (targetType == AndroidComponentType.KERNEL && isGzipHeader(hdr, readLen)) {
            val gunzipOut = File(stagingDir, KERNEL_FILENAME)
            val gzRes = decompressGzipFile(stagedRawFile, gunzipOut)
            if (gzRes.isFailure) {
                return Result.failure(gzRes.exceptionOrNull()!!)
            }
            val kVal = validateComponentFile(gunzipOut, AndroidComponentType.KERNEL)
            if (!kVal.valid) {
                return Result.failure(IllegalStateException("Decompressed Image.gz invalid: \${kVal.reason}"))
            }
            results += AndroidComponentType.KERNEL to gunzipOut
            return Result.success(results)
        }

        // 3. Handle Android Sparse Image (0x3AFF26ED) for system.img / vendor.img via pure simg2img decoder
        if ((targetType == AndroidComponentType.SYSTEM || targetType == AndroidComponentType.VENDOR) &&
            isAndroidSparseHeader(hdr, readLen)
        ) {
            val rawOut = File(stagingDir, "\${targetType.fileName}.raw")
            val avail = StatFs(stagingDir.absolutePath).availableBytes
            val sparseRes = convertSparseToRaw(stagedRawFile, rawOut, avail) { done, total ->
                listener?.onProgress("simg2img \${targetType.fileName}", done, total)
            }
            if (sparseRes.isFailure) {
                return Result.failure(sparseRes.exceptionOrNull()!!)
            }
            val pVal = validateComponentFile(rawOut, targetType)
            if (!pVal.valid) {
                rawOut.delete()
                return Result.failure(IllegalStateException("Unpacked \${targetType.fileName} failed validation: \${pVal.reason}"))
            }
            results += targetType to rawOut
            return Result.success(results)
        }

        // 4. Direct raw validation
        val directVal = validateComponentFile(stagedRawFile, targetType)
        if (!directVal.valid) {
            return Result.failure(
                IllegalStateException("Incompatible \${targetType.displayName}: \${directVal.reason ?: directVal.detectedFormat}")
            )
        }
        val finalStaged = File(stagingDir, targetType.fileName)
        if (stagedRawFile.canonicalPath != finalStaged.canonicalPath) {
            if (finalStaged.exists()) finalStaged.delete()
            if (!stagedRawFile.renameTo(finalStaged)) {
                return Result.failure(IOException("Failed staging \${targetType.fileName}"))
            }
        }
        results += targetType to finalStaged
        return Result.success(results)
    }

    private fun destinationForType(paths: AndroidGuestPaths, type: AndroidComponentType): File = when (type) {
        AndroidComponentType.KERNEL -> paths.kernelFile
        AndroidComponentType.INITRD -> paths.initrdFile
        AndroidComponentType.SYSTEM -> paths.systemDiskFile
        AndroidComponentType.VENDOR -> paths.vendorDiskFile
        AndroidComponentType.DTB -> paths.dtbFile
        AndroidComponentType.UEFI_SYSTEM_DISK -> paths.uefiSystemDiskFile
        AndroidComponentType.EFI_VARS -> paths.efiVarsFile
        AndroidComponentType.USERDATA -> paths.userdataDiskFile
    }

    private fun extractAndStageZipBundle(
        zipFile: File,
        stagingDir: File,
        listener: DiskImportListener?
    ): Result<List<Pair<AndroidComponentType, File>>> {
        val extracted = mutableListOf<Pair<AndroidComponentType, File>>()
        var preserveUserdataCandidate: File? = null

        return try {
            ZipInputStream(BufferedInputStream(FileInputStream(zipFile), 131072)).use { zis ->
                val buf = ByteArray(131072)
                while (true) {
                    val entry = zis.nextEntry ?: break
                    if (entry.isDirectory) {
                        zis.closeEntry()
                        continue
                    }
                    val rawEntryName = entry.name
                    val safeNameRes = validateZipEntryPath(rawEntryName)
                    if (safeNameRes.isFailure) {
                        zis.closeEntry()
                        return Result.failure(safeNameRes.exceptionOrNull()!!)
                    }
                    val baseName = safeNameRes.getOrNull()
                    if (baseName == null) {
                        zis.closeEntry()
                        continue
                    }
                    val lower = baseName.lowercase(Locale.US)

                    // vdb.qcow2 in LineageOS UTM bundle IS the empty-16G QCOW2 /data disk; map cleanly to userdata.qcow2
                    val isUserdataVdb = (lower == "vdb.qcow2" || lower == "userdata.qcow2")
                    val mappedType = classifyFilename(baseName)
                    if (!isUserdataVdb && mappedType == null) {
                        zis.closeEntry()
                        continue
                    }

                    val expectedSize = entry.size
                    if (expectedSize > 0L) {
                        val avail = StatFs(stagingDir.absolutePath).availableBytes
                        if (avail < expectedSize + MIN_FREE_SPACE_MARGIN_BYTES) {
                            return Result.failure(IOException("Insufficient space to extract $baseName (\${DiskImageManager.formatBytes(expectedSize)})."))
                        }
                    }

                    val outTmp = File(stagingDir, "$baseName.zippart")
                    val stagingCanonicalPrefix = stagingDir.canonicalPath.trimEnd(File.separatorChar) + File.separator
                    if (!outTmp.canonicalPath.startsWith(stagingCanonicalPrefix)) {
                        zis.closeEntry()
                        return Result.failure(SecurityException("Resolved path escapes staging directory: $rawEntryName"))
                    }
                    var copied = 0L
                    FileOutputStream(outTmp).use { fos ->
                        while (true) {
                            val n = zis.read(buf)
                            if (n <= 0) break
                            fos.write(buf, 0, n)
                            copied += n
                            listener?.onProgress(baseName, copied, expectedSize)
                        }
                        fos.flush()
                        fos.fd.sync()
                    }
                    zis.closeEntry()

                    if (isUserdataVdb) {
                        val qCheck = diskManager.validateQcow2File(outTmp)
                        if (!qCheck.valid) {
                            return Result.failure(IllegalStateException("Archive $baseName failed QCOW2 check: \${qCheck.errorMessage}"))
                        }
                        preserveUserdataCandidate = outTmp
                    } else if (mappedType != null) {
                        val normalized = normalizeAndValidateStagedComponent(outTmp, mappedType, stagingDir, listener)
                        if (outTmp.exists() && normalized.getOrNull()?.none { it.second.canonicalPath == outTmp.canonicalPath } == true) {
                            outTmp.delete()
                        }
                        if (normalized.isFailure) {
                            return Result.failure(normalized.exceptionOrNull()!!)
                        }
                        extracted += normalized.getOrThrow()
                    }
                }
            }

            val completeness = validateExtractedBundleCompleteness(extracted.map { it.first })
            if (completeness.isFailure) {
                return Result.failure(completeness.exceptionOrNull()!!)
            }

            // Commit atomically ONLY after all bundle entries passed validation (previous bundle stays untouched if any failed above)
            val paths = getPaths()
            preserveUserdataCandidate?.let { cand ->
                // Preserve existing persistent userdata.qcow2 (installed APKs & data); otherwise seed directly from bundle vdb.qcow2
                if (!paths.userdataDiskFile.exists() || !diskManager.validateQcow2File(paths.userdataDiskFile).valid) {
                    if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.delete()
                    if (!cand.renameTo(paths.userdataDiskFile)) {
                        return Result.failure(IOException("Unable to install \${paths.userdataDiskFile.name} from vdb.qcow2"))
                    }
                } else {
                    cand.delete()
                }
            }

            for ((type, stagedFile) in extracted) {
                val dest = destinationForType(paths, type)
                if (dest.exists() && !dest.delete()) {
                    return Result.failure(IOException("Unable to replace \${dest.name}"))
                }
                if (!stagedFile.renameTo(dest)) {
                    return Result.failure(IOException("Unable to commit \${dest.name}"))
                }
            }

            Result.success(extracted.map { it.first to destinationForType(paths, it.first) })
        } catch (t: Throwable) {
            Result.failure(t)
        }
    }

    fun importComponentFromUri(
        uri: Uri,
        type: AndroidComponentType,
        listener: DiskImportListener? = null,
        cancelled: AtomicBoolean? = null
    ): Result<File> {
        val paths = getPaths()
        val stagingDir = File(paths.baseDir, "staging-\${System.currentTimeMillis()}")
        stagingDir.mkdirs()

        try {
            if (cancelled?.get() == true) {
                return Result.failure(IOException("Import cancelled by user"))
            }
            try {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: SecurityException) {
            } catch (_: UnsupportedOperationException) {
            }

            val resolver = context.contentResolver
            var totalBytes = -1L
            resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        totalBytes = cursor.getLong(sizeIdx)
                    }
                }
            }

            if (totalBytes > 0L) {
                val free = StatFs(paths.baseDir.absolutePath).availableBytes
                if (free < totalBytes + MIN_FREE_SPACE_MARGIN_BYTES) {
                    return Result.failure(
                        IOException("Insufficient storage: need \${DiskImageManager.formatBytes(totalBytes)}, only \${DiskImageManager.formatBytes(free)} free.")
                    )
                }
            }

            val tmpInput = File(stagingDir, "\${type.fileName}.input")
            val input = resolver.openInputStream(uri)
                ?: return Result.failure(IllegalStateException("Could not open input stream for $uri"))

            input.use { inStream ->
                FileOutputStream(tmpInput).use { outStream ->
                    val buffer = ByteArray(131072)
                    var bytesCopied = 0L
                    var read: Int
                    while (inStream.read(buffer).also { read = it } != -1) {
                        if (cancelled?.get() == true) {
                            return Result.failure(IOException("Import cancelled by user"))
                        }
                        outStream.write(buffer, 0, read)
                        bytesCopied += read
                        listener?.onProgress(type.fileName, bytesCopied, totalBytes)
                    }
                    outStream.flush()
                    outStream.fd.sync()
                }
            }

            val hdr = ByteArray(8)
            val rHdr = FileInputStream(tmpInput).use { it.read(hdr) }
            if (isZipHeader(hdr, rHdr)) {
                val zipRes = extractAndStageZipBundle(tmpInput, stagingDir, listener)
                return if (zipRes.isSuccess) {
                    val primary = zipRes.getOrThrow().firstOrNull()?.second ?: paths.uefiSystemDiskFile
                    Result.success(primary)
                } else {
                    Result.failure(zipRes.exceptionOrNull()!!)
                }
            }

            val normalized = normalizeAndValidateStagedComponent(tmpInput, type, stagingDir, listener)
            if (normalized.isFailure) {
                return Result.failure(normalized.exceptionOrNull()!!)
            }
            val committed = mutableListOf<File>()
            for ((normType, stagedFile) in normalized.getOrThrow()) {
                val dest = destinationForType(paths, normType)
                if (dest.exists() && !dest.delete()) {
                    return Result.failure(IOException("Unable to replace \${dest.name}"))
                }
                if (!stagedFile.renameTo(dest)) {
                    return Result.failure(IOException("Failed moving verified file to \${dest.absolutePath}"))
                }
                committed += dest
            }
            return Result.success(committed.first())
        } catch (e: Exception) {
            return Result.failure(e)
        } finally {
            stagingDir.deleteRecursively()
        }
    }

    fun importBundleFromUris(
        uris: List<Uri>,
        listener: DiskImportListener? = null,
        cancelled: AtomicBoolean? = null
    ): AndroidBundleImportResult {
        val imported = mutableListOf<Pair<AndroidComponentType, String>>()
        val rejected = mutableListOf<Pair<String, String>>()
        val resolver = context.contentResolver
        val paths = getPaths()
        val looseStagingDir = File(paths.baseDir, "staging-bundle-\${System.currentTimeMillis()}")
        looseStagingDir.mkdirs()

        val stagedLoose = mutableListOf<Triple<AndroidComponentType, File, String>>()
        var looseComponentFailed = false

        try {
            for (uri in uris) {
                if (cancelled?.get() == true) {
                    rejected += "Bundle Import" to "Import cancelled by user"
                    return AndroidBundleImportResult(imported, rejected)
                }
                try {
                    resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (_: SecurityException) {
                } catch (_: UnsupportedOperationException) {
                }

                var fileName = uri.lastPathSegment?.substringAfterLast('/') ?: "unknown"
                resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) {
                            val name = cursor.getString(idx)
                            if (!name.isNullOrBlank()) fileName = name
                        }
                    }
                }

                val isNamedZip = fileName.lowercase(Locale.US).endsWith(".zip")
                val tmpInput = File(looseStagingDir, "\${System.nanoTime()}-$fileName")
                var sniffedZip = isNamedZip

                try {
                    val stream = resolver.openInputStream(uri)
                        ?: throw IOException("Cannot read $fileName")
                    stream.use { inS ->
                        FileOutputStream(tmpInput).use { outS ->
                            val buf = ByteArray(131072)
                            var copied = 0L
                            var checkedMagic = false
                            while (true) {
                                if (cancelled?.get() == true) {
                                    throw IOException("Import cancelled by user")
                                }
                                val n = inS.read(buf)
                                if (n < 0) break
                                if (!checkedMagic && n >= 4) {
                                    checkedMagic = true
                                    if (isZipHeader(buf, n)) sniffedZip = true
                                }
                                outS.write(buf, 0, n)
                                copied += n
                                listener?.onProgress(fileName, copied, -1L)
                            }
                            outS.flush()
                            outS.fd.sync()
                        }
                    }

                    if (sniffedZip) {
                        val zipStagingDir = File(looseStagingDir, "zip-\${System.nanoTime()}").apply { mkdirs() }
                        val zRes = extractAndStageZipBundle(tmpInput, zipStagingDir, listener)
                        tmpInput.delete()
                        zipStagingDir.deleteRecursively()
                        if (zRes.isSuccess) {
                            zRes.getOrThrow().forEach { (type, dest) ->
                                val v = validateComponentFile(dest, type)
                                imported += type to "\${dest.name} (\${v.detectedFormat})"
                            }
                        } else {
                            rejected += fileName to (zRes.exceptionOrNull()?.message ?: "Invalid Android ZIP bundle")
                        }
                        continue
                    }

                    val type = classifyFilename(fileName)
                    if (type == null) {
                        tmpInput.delete()
                        rejected += fileName to "Unrecognized Android filename (expected UTM-VM-*.zip, vda.qcow2, efi_vars.fd, Image/boot.img, ramdisk.img, system.img, vendor.img, or *.dtb)."
                        continue
                    }

                    val normalized = normalizeAndValidateStagedComponent(tmpInput, type, looseStagingDir, listener)
                    if (tmpInput.exists() && normalized.getOrNull()?.none { it.second.canonicalPath == tmpInput.canonicalPath } == true) {
                        tmpInput.delete()
                    }
                    if (normalized.isSuccess) {
                        normalized.getOrThrow().forEach { (normType, stagedFile) ->
                            stagedLoose += Triple(normType, stagedFile, fileName)
                        }
                    } else {
                        looseComponentFailed = true
                        rejected += fileName to (normalized.exceptionOrNull()?.message ?: "Validation failed")
                    }
                } catch (e: Exception) {
                    tmpInput.delete()
                    looseComponentFailed = true
                    rejected += fileName to (e.message ?: "Import failed")
                }
            }

            if (stagedLoose.isNotEmpty()) {
                val completeness = validateExtractedBundleCompleteness(stagedLoose.map { it.first })
                if (looseComponentFailed) {
                    rejected += "Bundle Selection" to "Aborted loose bundle commit because one or more selected components failed validation. Existing system files were preserved."
                } else if (completeness.isFailure) {
                    val names = stagedLoose.joinToString(", ") { it.third }
                    rejected += names to "\${completeness.exceptionOrNull()?.message} Select a complete .zip bundle, vda.qcow2, or both Image + system.img (use Advanced Importers for individual files)."
                } else {
                    for ((normType, stagedFile, origName) in stagedLoose) {
                        val dest = destinationForType(paths, normType)
                        if (normType == AndroidComponentType.USERDATA &&
                            dest.exists() &&
                            diskManager.validateQcow2File(dest).valid
                        ) {
                            stagedFile.delete()
                            imported += normType to "$origName -> \${dest.name} (Preserved existing userdata)"
                            continue
                        }
                        if (dest.exists() && !dest.delete()) {
                            throw IOException("Unable to replace \${dest.name}")
                        }
                        if (!stagedFile.renameTo(dest)) {
                            throw IOException("Failed committing \${dest.name}")
                        }
                        val validation = validateComponentFile(dest, normType)
                        imported += normType to "$origName -> \${dest.name} (\${validation.detectedFormat})"
                    }
                }
            }
        } catch (t: Throwable) {
            rejected += "Bundle Commit" to (t.message ?: "Failed committing Android bundle")
        } finally {
            looseStagingDir.deleteRecursively()
        }
        return AndroidBundleImportResult(imported, rejected)
    }

    /**
     * Downloads, verifies official GitHub SHA-256, extracts, and validates the verified
     * LineageOS 24.0 QEMU ARM64 bundle (v2026.11.29) without touching prior valid files on failure.
     */
    fun downloadVerifiedLineageBundle(
        listener: UbuntuDownloadListener,
        pauseRequested: AtomicBoolean,
        cancelRequested: AtomicBoolean
    ): AndroidBundleDownloadOutcome {
        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            return AndroidBundleDownloadOutcome.Failed("Cannot create download directory")
        }
        val paths = getPaths()
        val partFile = File(downloadsDir, "$LINEAGE_QEMU_BUNDLE_FILENAME.downloading.part")
        val stagingDir = File(paths.baseDir, "staging-dl-\${System.currentTimeMillis()}")
        listener.onProgress(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, LINEAGE_QEMU_BUNDLE_SIZE_BYTES, 0L, -1L))

        var conn: HttpURLConnection? = null
        try {
            var existingBytes = if (partFile.exists() && partFile.length() > 0L && partFile.length() < LINEAGE_QEMU_BUNDLE_SIZE_BYTES) {
                partFile.length()
            } else {
                if (partFile.exists()) partFile.delete()
                0L
            }

            val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
            val peakNeeded = getPeakDownloadStorageRequirement(existingBytes)
            if (freeBytes < peakNeeded) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Insufficient storage space (\${DiskImageManager.formatBytes(freeBytes)} free; need \${DiskImageManager.formatBytes(peakNeeded)} peak for download + unzip)."
                )
            }

            conn = (URL(LINEAGE_QEMU_BUNDLE_URL).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 25_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("Accept-Encoding", "identity")
                if (existingBytes > 0L) {
                    setRequestProperty("Range", "bytes=$existingBytes-")
                }
            }

            val code = conn.responseCode
            val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
            if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                return AndroidBundleDownloadOutcome.Failed("GitHub Release server returned HTTP $code")
            }
            if (!appendMode) existingBytes = 0L

            var downloaded = existingBytes
            var windowStartMs = System.currentTimeMillis()
            var windowBytes = 0L
            var emaSpeed = 0.0
            var lastEmitMs = 0L

            conn.inputStream.use { input ->
                FileOutputStream(partFile, appendMode).use { output ->
                    val buf = ByteArray(131072)
                    while (true) {
                        if (cancelRequested.get()) {
                            partFile.delete()
                            return AndroidBundleDownloadOutcome.Cancelled
                        }
                        if (pauseRequested.get()) {
                            output.flush()
                            output.fd.sync()
                            return AndroidBundleDownloadOutcome.Paused(downloaded, LINEAGE_QEMU_BUNDLE_SIZE_BYTES)
                        }
                        val n = input.read(buf)
                        if (n < 0) break
                        if (n == 0) continue
                        output.write(buf, 0, n)
                        downloaded += n
                        windowBytes += n

                        val now = System.currentTimeMillis()
                        val elapsedMs = now - windowStartMs
                        if (elapsedMs >= 500L) {
                            val inst = (windowBytes * 1000.0) / elapsedMs.toDouble()
                            emaSpeed = if (emaSpeed <= 0.0) inst else (0.35 * inst + 0.65 * emaSpeed)
                            windowStartMs = now
                            windowBytes = 0L
                        }
                        if (now - lastEmitMs >= 150L || downloaded >= LINEAGE_QEMU_BUNDLE_SIZE_BYTES) {
                            lastEmitMs = now
                            val spd = emaSpeed.toLong()
                            val eta = if (spd > 0L) ((LINEAGE_QEMU_BUNDLE_SIZE_BYTES - downloaded).coerceAtLeast(0L)) / spd else -1L
                            listener.onProgress(
                                DownloadProgress(DownloadPhase.DOWNLOADING, downloaded, LINEAGE_QEMU_BUNDLE_SIZE_BYTES, spd, eta)
                            )
                        }
                    }
                    output.flush()
                    output.fd.sync()
                }
            }

            if (partFile.length() != LINEAGE_QEMU_BUNDLE_SIZE_BYTES) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Incomplete download size (\${partFile.length()} / $LINEAGE_QEMU_BUNDLE_SIZE_BYTES bytes)."
                )
            }

            val digest = MessageDigest.getInstance("SHA-256")
            val hBuf = ByteArray(131072)
            var hashed = 0L
            FileInputStream(partFile).use { fis ->
                while (true) {
                    val n = fis.read(hBuf)
                    if (n <= 0) break
                    digest.update(hBuf, 0, n)
                    hashed += n
                    listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_SHA256, hashed, LINEAGE_QEMU_BUNDLE_SIZE_BYTES, 0L, -1L))
                }
            }
            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
            if (actualSha != LINEAGE_QEMU_BUNDLE_SHA256) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed(
                    "SHA-256 mismatch! Expected $LINEAGE_QEMU_BUNDLE_SHA256, got $actualSha"
                )
            }

            listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_QCOW2, 0L, LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES, 0L, -1L))
            stagingDir.mkdirs()
            val extractRes = extractAndStageZipBundle(
                partFile,
                stagingDir,
                object : DiskImportListener {
                    override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                        listener.onProgress(
                            DownloadProgress(DownloadPhase.VERIFYING_QCOW2, bytesCopied, totalBytes, 0L, -1L)
                        )
                    }
                }
            )
            if (extractRes.isFailure) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Extracted bundle failed validation: \${extractRes.exceptionOrNull()?.message}"
                )
            }
            partFile.delete()
            val summaryItems = extractRes.getOrThrow().map { (t, f) ->
                t to "\${f.name} (\${DiskImageManager.formatBytes(f.length())})"
            }
            return AndroidBundleDownloadOutcome.BundleCompleted(summaryItems, actualSha, evaluateReadiness())
        } catch (t: Throwable) {
            if (cancelRequested.get()) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Cancelled
            }
            if (pauseRequested.get()) {
                return AndroidBundleDownloadOutcome.Paused(partFile.length(), LINEAGE_QEMU_BUNDLE_SIZE_BYTES)
            }
            return AndroidBundleDownloadOutcome.Failed(t.message ?: t::class.java.simpleName)
        } finally {
            stagingDir.deleteRecursively()
            conn?.disconnect()
        }
    }

    fun downloadComponentFromUrl(
        urlString: String,
        type: AndroidComponentType,
        expectedSha256: String,
        listener: UbuntuDownloadListener,
        pauseRequested: AtomicBoolean,
        cancelRequested: AtomicBoolean
    ): AndroidBundleDownloadOutcome {
        val cleanUrl = urlString.trim()
        if (!cleanUrl.startsWith("https://", ignoreCase = true) && !cleanUrl.startsWith("http://", ignoreCase = true)) {
            return AndroidBundleDownloadOutcome.Failed("URL must start with https:// or http://")
        }
        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            return AndroidBundleDownloadOutcome.Failed("Cannot create download directory")
        }

        val paths = getPaths()
        val destFile = destinationForType(paths, type)
        val partFile = File(downloadsDir, "\${type.fileName}.downloading.part")
        val stagingDir = File(paths.baseDir, "staging-dl-\${System.currentTimeMillis()}")
        listener.onProgress(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L))

        var conn: HttpURLConnection? = null
        try {
            val headConn = (URL(cleanUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "HEAD"
                connectTimeout = 20_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("Accept-Encoding", "identity")
            }
            var totalBytes = -1L
            var supportsRange = false
            try {
                if (headConn.responseCode in 200..299) {
                    totalBytes = headConn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                    supportsRange = headConn.getHeaderField("Accept-Ranges")?.lowercase(Locale.US)?.contains("bytes") == true
                }
            } finally {
                headConn.disconnect()
            }

            var existingBytes = if (partFile.exists() && partFile.length() > 0L && (totalBytes <= 0L || partFile.length() < totalBytes)) {
                partFile.length()
            } else {
                if (partFile.exists()) partFile.delete()
                0L
            }

            val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
            val safetyMargin = if (totalBytes >= 64L * 1024L * 1024L) DYNAMIC_SAFETY_MARGIN_BYTES else MIN_FREE_SPACE_MARGIN_BYTES
            if (totalBytes > 0L && freeBytes < (totalBytes - existingBytes) + safetyMargin) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Insufficient storage space: \${DiskImageManager.formatBytes(freeBytes)} free, need \${DiskImageManager.formatBytes((totalBytes - existingBytes) + safetyMargin)}."
                )
            }
            if (totalBytes <= 0L && freeBytes < 256L * 1024L * 1024L) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Insufficient storage space (\${DiskImageManager.formatBytes(freeBytes)} free; need >= 256 MB when remote Content-Length is unknown)."
                )
            }

            conn = (URL(cleanUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 20_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("Accept-Encoding", "identity")
                if (existingBytes > 0L && supportsRange) {
                    setRequestProperty("Range", "bytes=$existingBytes-")
                }
            }

            val code = conn.responseCode
            val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
            if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                return AndroidBundleDownloadOutcome.Failed("Server returned HTTP $code")
            }
            if (!appendMode) existingBytes = 0L

            val expectedTotal = if (totalBytes > 0L) totalBytes else {
                val len = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                if (appendMode && len > 0L) existingBytes + len else len
            }

            var downloaded = existingBytes
            var windowStartMs = System.currentTimeMillis()
            var windowBytes = 0L
            var emaSpeed = 0.0
            var lastEmitMs = 0L

            conn.inputStream.use { input ->
                FileOutputStream(partFile, appendMode).use { output ->
                    val buf = ByteArray(131072)
                    while (true) {
                        if (cancelRequested.get()) {
                            partFile.delete()
                            return AndroidBundleDownloadOutcome.Cancelled
                        }
                        if (pauseRequested.get()) {
                            output.flush()
                            output.fd.sync()
                            return AndroidBundleDownloadOutcome.Paused(downloaded, expectedTotal)
                        }
                        val n = input.read(buf)
                        if (n < 0) break
                        if (n == 0) continue
                        output.write(buf, 0, n)
                        downloaded += n
                        windowBytes += n

                        val now = System.currentTimeMillis()
                        val elapsedMs = now - windowStartMs
                        if (elapsedMs >= 500L) {
                            val inst = (windowBytes * 1000.0) / elapsedMs.toDouble()
                            emaSpeed = if (emaSpeed <= 0.0) inst else (0.35 * inst + 0.65 * emaSpeed)
                            windowStartMs = now
                            windowBytes = 0L
                        }
                        if (now - lastEmitMs >= 150L || (expectedTotal > 0L && downloaded >= expectedTotal)) {
                            lastEmitMs = now
                            val spd = emaSpeed.toLong()
                            val eta = if (expectedTotal > 0L && spd > 0L) ((expectedTotal - downloaded).coerceAtLeast(0L)) / spd else -1L
                            listener.onProgress(DownloadProgress(DownloadPhase.DOWNLOADING, downloaded, expectedTotal, spd, eta))
                        }
                    }
                    output.flush()
                    output.fd.sync()
                }
            }

            if (expectedTotal > 0L && partFile.length() != expectedTotal) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Incomplete download size (\${partFile.length()} / $expectedTotal bytes)."
                )
            }

            val digest = MessageDigest.getInstance("SHA-256")
            val totalForHash = partFile.length()
            val hBuf = ByteArray(131072)
            var hashed = 0L
            FileInputStream(partFile).use { fis ->
                while (true) {
                    val n = fis.read(hBuf)
                    if (n <= 0) break
                    digest.update(hBuf, 0, n)
                    hashed += n
                    listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_SHA256, hashed, totalForHash, 0L, -1L))
                }
            }
            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
            val trimmedExpected = expectedSha256.trim().lowercase(Locale.US)
            if (trimmedExpected.isNotEmpty() && actualSha != trimmedExpected) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed("SHA-256 mismatch! Expected $trimmedExpected, got $actualSha")
            }

            listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_QCOW2, totalForHash, totalForHash, 0L, 0L))
            stagingDir.mkdirs()
            val normalized = normalizeAndValidateStagedComponent(partFile, type, stagingDir, null)
            if (normalized.isFailure) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed("Downloaded \${type.fileName} incompatible: \${normalized.exceptionOrNull()?.message}")
            }
            val committed = normalized.getOrThrow().first()
            val targetDest = destinationForType(paths, committed.first)
            if (targetDest.exists()) targetDest.delete()
            if (!committed.second.renameTo(targetDest)) {
                return AndroidBundleDownloadOutcome.Failed("Failed moving verified file to \${targetDest.absolutePath}")
            }
            partFile.delete()
            val v = validateComponentFile(targetDest, committed.first)
            return AndroidBundleDownloadOutcome.Completed(targetDest, committed.first, v.detectedFormat, actualSha)
        } catch (t: Throwable) {
            if (cancelRequested.get()) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Cancelled
            }
            if (pauseRequested.get()) {
                return AndroidBundleDownloadOutcome.Paused(partFile.length(), -1L)
            }
            return AndroidBundleDownloadOutcome.Failed(t.message ?: t::class.java.simpleName)
        } finally {
            stagingDir.deleteRecursively()
            conn?.disconnect()
        }
    }
}
`,

    [`app/src/main/java/${packagePath}/vm/GuestVmEngine.kt`]: `package com.droidforge.virtualphone.vm

import android.app.ActivityManager
import android.content.Context
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.os.Build
import android.os.Process
import android.os.StatFs
import android.util.Log
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

enum class GuestOsType {
    UBUNTU,
    ANDROID
}

enum class AndroidDisplayResolution(
    val width: Int,
    val height: Int,
    val label: String,
    val minHostRamMb: Long,
    val minGuestRamMb: Int
) {
    SD_540X960(540, 960, "540x960 (Low RAM)", 2048L, 2048),
    HD_720X1280(720, 1280, "720x1280 (HD Portrait)", 2048L, 2048),
    FHD_1080X1920(1080, 1920, "1080x1920 (FHD Portrait)", 6144L, 3072);

    fun isSupportedOn(compat: AndroidHostCompatibility, selectedRamMb: Int): Boolean {
        if (!compat.canLaunch) return false
        if (compat.totalHostRamMb > 0L && compat.totalHostRamMb < minHostRamMb) return false
        return selectedRamMb >= minGuestRamMb
    }
}

enum class VirtualDeviceStatus(val label: String) {
    NOT_CREATED("Not Created"),
    NOT_READY("Not Ready"),
    STARTING("Starting"),
    RUNNING("Running"),
    STOPPED("Stopped"),
    ERROR("Error")
}

data class AndroidGuestLaunchConfig(
    val bootProfile: AndroidBootProfile = AndroidBootProfile.DIRECT_KERNEL,
    val biosPath: String? = null,
    val efiVarsPath: String? = null,
    val uefiSystemDiskPath: String? = null,
    val kernelPath: String = "",
    val initrdPath: String? = null,
    val systemDiskPath: String = "",
    val systemDiskFormat: String = "raw",
    val vendorDiskPath: String? = null,
    val vendorDiskFormat: String = "raw",
    val dtbPath: String? = null,
    val userdataDiskPath: String? = null,
    val kernelAppend: String = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
    val displayWidth: Int = AndroidDisplayBridge.DEFAULT_GUEST_WIDTH,
    val displayHeight: Int = AndroidDisplayBridge.DEFAULT_GUEST_HEIGHT,
    val enableVirtioGpu: Boolean = true,
    val enableVirtioInput: Boolean = true
)

data class VmLaunchConfig(
    val name: String = "DroidForge-ARM64",
    val osType: GuestOsType = GuestOsType.UBUNTU,
    val cpuCores: Int = 4,
    val ramMb: Int = 2048,
    val diskPath: String = "",
    val diskFormat: String = "qcow2",
    val kernelPath: String? = null,
    val initrdPath: String? = null,
    val kernelAppend: String = "console=ttyAMA0 root=/dev/vda1 rw",
    val biosPath: String? = null,
    val seedIsoPath: String? = null,
    val androidConfig: AndroidGuestLaunchConfig? = null,
    val enableNetworking: Boolean = true,
    val useKvmIfAvailable: Boolean = false
)

sealed class QemuBinaryStatus {
    data object Checking : QemuBinaryStatus()
    data class Ready(val path: String, val versionBanner: String) : QemuBinaryStatus()
    data class Failed(val path: String, val reason: String) : QemuBinaryStatus()
}

enum class VmLifecycleState {
    MISSING_FILES,
    VERIFYING_FILES,
    PREPARING,
    BOOTING,
    RUNNING,
    PAUSED,
    STOPPED,
    ERROR
}

enum class AndroidBootStage {
    OFFLINE,
    STARTING_QEMU,
    QMP_CONNECTED,
    KERNEL_BOOTING,
    INIT_SECOND_STAGE,
    GRAPHICS_ACTIVE,
    SYSTEM_READY,
    BOOT_FAILED
}

interface VmEventListener {
    fun onOutput(line: String, isError: Boolean)
    fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?)
    fun onGuestConfirmed(pid: Int, qmpSummary: String?) {}
    fun onBootStageChanged(stage: AndroidBootStage, detail: String) {}
    fun onLifecycleStateChanged(state: VmLifecycleState, detail: String) {}
}

data class AndroidHostCompatibility(
    val hostAbi: String,
    val is64BitHost: Boolean,
    val canLaunch: Boolean,
    val recommendedRamMb: Int,
    val totalHostRamMb: Long,
    val availHostRamMb: Long,
    val freeStorageBytes: Long,
    val reason: String
)

class GuestVmEngine(private val context: Context) {
    companion object {
        private const val TAG = "GuestVmEngine"
        const val MAX_ARM32_HOST_RAM_MB = 768
        const val MIN_ANDROID_ARM64_RAM_MB = 2048
        const val COMFORTABLE_ANDROID_ARM64_RAM_MB = 3072
        const val MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES = 512L * 1024L * 1024L // 512 MB for QCOW2 runtime delta growth + temp sockets
        const val ANDROID_VNC_PORT = 5901
        const val ANDROID_VNC_DISPLAY_ARG = "127.0.0.1:1"
        private const val PROMPT_FLUSH_IDLE_MS = 180L

        private val nativeLibLoaded = AtomicBoolean(false)

        private fun ensureNativeLibraryLoaded() {
            if (nativeLibLoaded.compareAndSet(false, true)) {
                System.loadLibrary("qemu_native_bridge")
            }
        }

        fun evaluateAndroidHostCompatibilityMetrics(
            hostAbi: String,
            is64BitHost: Boolean,
            totalHostRamMb: Long,
            availHostRamMb: Long,
            lowMemory: Boolean,
            freeStorageBytes: Long,
            requiredMinRamMb: Int = MIN_ANDROID_ARM64_RAM_MB,
            requiredMinStorageBytes: Long = MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES
        ): AndroidHostCompatibility {
            if (!is64BitHost) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = false,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "LineageOS 24.0 ARM64 requires >= \${requiredMinRamMb} MB RAM & arm64-v8a (64-bit userspace); " +
                        "$hostAbi (32-bit userspace) caps QEMU 9.1 at $MAX_ARM32_HOST_RAM_MB MB & tcg,thread=single."
                )
            }
            if (freeStorageBytes in 0L until requiredMinStorageBytes) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = true,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "Insufficient free storage (\${DiskImageManager.formatBytes(freeStorageBytes)} free; need >= \${DiskImageManager.formatBytes(requiredMinStorageBytes)} for QCOW2 delta growth & QMP)."
                )
            }
            if (totalHostRamMb in 1L until requiredMinRamMb.toLong()) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = true,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "Host physical RAM (\${totalHostRamMb} MB) is below LineageOS 24.0 ARM64 minimum (\${requiredMinRamMb} MB)."
                )
            }
            if (lowMemory || (availHostRamMb in 1L until 768L)) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = true,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "Host available RAM too low (\${availHostRamMb} MB free, lowMemory=$lowMemory) to allocate \${requiredMinRamMb} MB guest RAM safely."
                )
            }
            val selectedRam = if (totalHostRamMb >= 6144L && availHostRamMb >= 3840L) {
                maxOf(COMFORTABLE_ANDROID_ARM64_RAM_MB, requiredMinRamMb)
            } else {
                requiredMinRamMb
            }
            return AndroidHostCompatibility(
                hostAbi = hostAbi,
                is64BitHost = true,
                canLaunch = true,
                recommendedRamMb = selectedRam,
                totalHostRamMb = totalHostRamMb,
                availHostRamMb = availHostRamMb,
                freeStorageBytes = freeStorageBytes,
                reason = "ARM64 host compatible: \${selectedRam} MB guest RAM (host \${availHostRamMb} MB free / \${totalHostRamMb} MB total), tcg,thread=multi."
            )
        }

        fun availableCpuCountsForHost(
            is64BitHost: Boolean,
            hostCores: Int = Runtime.getRuntime().availableProcessors()
        ): List<Int> {
            val cappedHost = hostCores.coerceIn(1, 8)
            val candidates = if (is64BitHost) {
                listOf(2, 4, 6, 8).filter { it <= cappedHost }
            } else {
                listOf(1, 2).filter { it <= cappedHost }
            }
            return candidates.ifEmpty { listOf(cappedHost) }
        }

        fun availableRamOptionsForHost(compat: AndroidHostCompatibility): List<Int> {
            if (!compat.is64BitHost) return emptyList()
            val maxSafeGuest = if (compat.totalHostRamMb > 0L) {
                (compat.totalHostRamMb - 512L).coerceAtLeast(0L)
            } else {
                4096L
            }
            return listOf(2048, 3072, 4096).filter { it.toLong() <= maxSafeGuest }
        }

        fun resolveVirtualDeviceStatus(
            isProcessAlive: Boolean,
            isGuestRunning: Boolean,
            lifecycleState: VmLifecycleState,
            bootStage: AndroidBootStage,
            hostCompatible: Boolean,
            readiness: AndroidReadinessReport?
        ): VirtualDeviceStatus {
            return when {
                lifecycleState == VmLifecycleState.ERROR || bootStage == AndroidBootStage.BOOT_FAILED ->
                    VirtualDeviceStatus.ERROR
                isProcessAlive && (
                    isGuestRunning ||
                        lifecycleState == VmLifecycleState.RUNNING ||
                        bootStage == AndroidBootStage.SYSTEM_READY
                    ) ->
                    VirtualDeviceStatus.RUNNING
                isProcessAlive ->
                    VirtualDeviceStatus.STARTING
                readiness?.state == AndroidReadinessState.INCOMPATIBLE_FILES ->
                    VirtualDeviceStatus.ERROR
                readiness == null || (readiness.importedFiles.isEmpty() && readiness.state == AndroidReadinessState.MISSING_FILES) ->
                    VirtualDeviceStatus.NOT_CREATED
                !hostCompatible ->
                    VirtualDeviceStatus.NOT_READY
                readiness.isBootable ->
                    VirtualDeviceStatus.STOPPED
                else ->
                    VirtualDeviceStatus.NOT_READY
            }
        }

        fun areAndroidGuestControlsEnabled(
            isProcessAlive: Boolean,
            isGuestRunning: Boolean,
            lifecycleState: VmLifecycleState,
            bootStage: AndroidBootStage,
            adbBootCompleted: Boolean = false
        ): Boolean {
            return isProcessAlive && (
                isGuestRunning ||
                    lifecycleState == VmLifecycleState.RUNNING ||
                    bootStage == AndroidBootStage.SYSTEM_READY ||
                    adbBootCompleted
                )
        }
    }

    init {
        ensureNativeLibraryLoaded()
    }

    private external fun nativeFileExistsExecutable(path: String): Boolean
    private external fun nativeStartQemu(qemuPath: String, args: Array<String>, tmpDir: String, homeDir: String): Int
    private external fun nativeIsProcessAlive(pid: Int): Boolean
    private external fun nativeGetLastExitCode(): Int
    private external fun nativeReadOutput(readStderr: Boolean): ByteArray?
    private external fun nativeWriteStdin(input: String): Boolean
    private external fun nativeStopQemu(pid: Int, forceKill: Boolean): Int

    private external fun nativeAttachSurface(surface: android.view.Surface): Boolean
    private external fun nativeDetachSurface()
    private external fun nativeSetSurfaceGeometry(width: Int, height: Int, format: Int): Boolean
    private external fun nativeRenderRgbaFrame(frameData: ByteArray, width: Int, height: Int): Boolean

    fun attachSurface(surface: android.view.Surface): Boolean = nativeAttachSurface(surface)
    fun detachSurface() = nativeDetachSurface()
    fun setSurfaceGeometry(width: Int, height: Int, format: Int = 2): Boolean = nativeSetSurfaceGeometry(width, height, format)
    fun renderRgbaFrame(frameData: ByteArray, width: Int, height: Int): Boolean = nativeRenderRgbaFrame(frameData, width, height)

    @Volatile
    var currentBootStage: AndroidBootStage = AndroidBootStage.OFFLINE
        private set

    @Volatile
    var currentLifecycleState: VmLifecycleState = VmLifecycleState.STOPPED
        private set

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val monitoring = AtomicBoolean(false)
    private val diskManager = DiskImageManager(context)
    private val qmpLock = Any()

    @Volatile
    var currentPid: Int = -1
        private set

    private fun updateLifecycle(state: VmLifecycleState, detail: String, listener: VmEventListener?) {
        currentLifecycleState = state
        listener?.onLifecycleStateChanged(state, detail)
    }

    fun isHost64Bit(): Boolean = Process.is64Bit()

    fun getRuntimeAbi(): String = if (isHost64Bit()) "arm64-v8a" else "armeabi-v7a"

    fun getSupportedAbisSummary(): String = Build.SUPPORTED_ABIS.joinToString(", ")

    fun evaluateAndroidHostCompatibility(
        requiredMinRamMb: Int = MIN_ANDROID_ARM64_RAM_MB,
        requiredMinStorageBytes: Long = MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES,
        storageDir: File? = File(context.filesDir, AndroidGuestManager.ANDROID_SUBDIR)
    ): AndroidHostCompatibility {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        var totalMb = 0L
        var availMb = 0L
        var lowMem = false
        if (am != null) {
            am.getMemoryInfo(memInfo)
            totalMb = memInfo.totalMem / (1024L * 1024L)
            availMb = memInfo.availMem / (1024L * 1024L)
            lowMem = memInfo.lowMemory
        }
        val checkDir = storageDir?.takeIf { it.exists() } ?: context.filesDir
        val freeStorage = try {
            StatFs(checkDir.absolutePath).availableBytes
        } catch (_: Exception) {
            0L
        }
        return evaluateAndroidHostCompatibilityMetrics(
            hostAbi = getRuntimeAbi(),
            is64BitHost = isHost64Bit(),
            totalHostRamMb = totalMb,
            availHostRamMb = availMb,
            lowMemory = lowMem,
            freeStorageBytes = freeStorage,
            requiredMinRamMb = requiredMinRamMb,
            requiredMinStorageBytes = requiredMinStorageBytes
        )
    }

    fun isQcow2FileHeader(file: File): Boolean {
        if (!file.exists() || !file.isFile || file.length() < 72L) return false
        return try {
            java.io.FileInputStream(file).use { fis ->
                val hdr = ByteArray(4)
                var acc = 0
                while (acc < 4) {
                    val n = fis.read(hdr, acc, 4 - acc)
                    if (n <= 0) break
                    acc += n
                }
                acc == 4 &&
                    hdr[0] == 'Q'.code.toByte() &&
                    hdr[1] == 'F'.code.toByte() &&
                    hdr[2] == 'I'.code.toByte() &&
                    hdr[3] == 0xFB.toByte()
            }
        } catch (_: Exception) {
            false
        }
    }

    fun getNativeQemuBinaryPath(): String {
        return File(context.applicationInfo.nativeLibraryDir, "libqemu-system-aarch64.so").absolutePath
    }

    fun getNativeQemuImgPath(): String {
        return File(context.applicationInfo.nativeLibraryDir, "libqemu-img.so").absolutePath
    }

    fun getQmpSocketPath(): String {
        return File(context.cacheDir, "droidforge-qmp.sock").absolutePath
    }

    fun isQemuBinaryInstalled(): Boolean {
        return nativeFileExistsExecutable(getNativeQemuBinaryPath())
    }

    /**
     * Executes the packaged QEMU binary with \`--version\` on the device CPU/linker
     * so "READY" is only reported after genuine native execution succeeds.
     */
    fun probeQemuBinary(): QemuBinaryStatus {
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            return QemuBinaryStatus.Failed(qemuBin, "Executable not found or missing +x in nativeLibraryDir")
        }

        return try {
            val pb = ProcessBuilder(qemuBin, "--version")
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath

            val proc = pb.start()
            val finished = proc.waitFor(5, TimeUnit.SECONDS)
            if (!finished) {
                proc.destroyForcibly()
                return QemuBinaryStatus.Failed(qemuBin, "Timed out executing --version on \${getRuntimeAbi()}")
            }
            val output = proc.inputStream.bufferedReader().readText().trim()
            val exitCode = proc.exitValue()
            if (exitCode == 0 && output.contains("QEMU")) {
                val firstLine = output.lineSequence().firstOrNull { it.isNotBlank() } ?: output
                QemuBinaryStatus.Ready(qemuBin, firstLine)
            } else {
                QemuBinaryStatus.Failed(
                    qemuBin,
                    "exit=$exitCode (\${output.ifBlank { "no output" }})"
                )
            }
        } catch (t: Throwable) {
            QemuBinaryStatus.Failed(qemuBin, t.message ?: t::class.java.simpleName)
        }
    }

    fun createDiskImage(outputPath: String, sizeGb: Int): Pair<Boolean, String> {
        val qemuImg = getNativeQemuImgPath()
        if (!nativeFileExistsExecutable(qemuImg)) {
            return false to "libqemu-img.so not found or not executable at $qemuImg"
        }
        return try {
            val pb = ProcessBuilder(qemuImg, "create", "-f", "qcow2", outputPath, "\${sizeGb}G")
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath
            val proc = pb.start()
            val out = proc.inputStream.bufferedReader().readText()
            val code = proc.waitFor()
            (code == 0) to out.ifBlank { "qemu-img exited with code $code" }
        } catch (e: Exception) {
            false to (e.message ?: "qemu-img execution failed")
        }
    }

    fun convertDiskImage(inputPath: String, outputPath: String, outFormat: String = "raw"): Pair<Boolean, String> {
        val qemuImg = getNativeQemuImgPath()
        if (!nativeFileExistsExecutable(qemuImg)) {
            return false to "libqemu-img.so not found or not executable at $qemuImg"
        }
        return try {
            val pb = ProcessBuilder(qemuImg, "convert", "-O", outFormat, inputPath, outputPath)
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath
            val proc = pb.start()
            val out = proc.inputStream.bufferedReader().readText()
            val code = proc.waitFor()
            (code == 0) to out.ifBlank { "qemu-img convert exited with code $code" }
        } catch (e: Exception) {
            false to (e.message ?: "qemu-img convert execution failed")
        }
    }

    fun buildQemuArguments(config: VmLaunchConfig): Array<String> {
        val args = mutableListOf<String>()
        val host64Bit = isHost64Bit()
        val kvmDevice = File("/dev/kvm")
        val useKvm = host64Bit && config.useKvmIfAvailable && kvmDevice.exists() && kvmDevice.canRead() && kvmDevice.canWrite()

        args += listOf("-name", config.name)
        args += listOf("-machine", "virt,gic-version=3")
        if (useKvm) {
            args += listOf("-accel", "kvm")
            args += listOf("-cpu", "host")
        } else {
            // QEMU 9.1.0 rejects -accel tcg,thread=multi on 32-bit hosts running 64-bit guests (TCG_OVERSIZED_GUEST)
            val tcgThreadMode = if (host64Bit) "multi" else "single"
            args += listOf("-accel", "tcg,thread=$tcgThreadMode")
            // Upstream LineageOS 24.0 QEMU TCG uses -cpu max,pauth-impdef=on; keep Ubuntu on cortex-a57 untouched
            val tcgCpu = if (config.osType == GuestOsType.ANDROID) "max,pauth-impdef=on" else "cortex-a57"
            args += listOf("-cpu", tcgCpu)
        }

        val effectiveCores = config.cpuCores.coerceIn(1, 8)
        val effectiveRamMb = if (host64Bit) {
            config.ramMb.coerceAtLeast(256)
        } else {
            config.ramMb.coerceIn(256, MAX_ARM32_HOST_RAM_MB)
        }

        args += listOf("-smp", effectiveCores.toString())
        args += listOf("-m", "\${effectiveRamMb}M")
        if (config.osType == GuestOsType.ANDROID) {
            args += listOf("-display", "none")
            args += listOf("-vnc", ANDROID_VNC_DISPLAY_ARG)
        } else {
            args += listOf("-nographic")
        }
        args += listOf("-monitor", "none")
        args += listOf("-serial", "stdio")
        args += listOf("-qmp", "unix:\${getQmpSocketPath()},server=on,wait=off")

        if (config.osType == GuestOsType.ANDROID && config.androidConfig != null) {
            val android = config.androidConfig
            if (android.bootProfile == AndroidBootProfile.UEFI_DISK) {
                // LineageOS 24.0 QEMU ARM64 (virtio_arm64only) UEFI GPT boot layout
                if (!android.biosPath.isNullOrBlank() && File(android.biosPath).exists()) {
                    args += listOf("-drive", "if=pflash,unit=0,file=\${android.biosPath},file.locking=off,format=raw,readonly=on")
                }
                if (!android.efiVarsPath.isNullOrBlank() && File(android.efiVarsPath).exists()) {
                    val varsFile = File(android.efiVarsPath)
                    val varsFormat = if (isQcow2FileHeader(varsFile)) "qcow2" else "raw"
                    args += listOf("-drive", "if=pflash,unit=1,file=\${android.efiVarsPath},format=$varsFormat")
                }
                if (!android.uefiSystemDiskPath.isNullOrBlank()) {
                    args += listOf(
                        "-drive", "if=none,id=vda,file=\${android.uefiSystemDiskPath},format=qcow2,discard=unmap,detect-zeroes=unmap",
                        "-device", "virtio-blk-pci,drive=vda,bootindex=0"
                    )
                }
                if (!android.userdataDiskPath.isNullOrBlank() && File(android.userdataDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=vdb,file=\${android.userdataDiskPath},format=qcow2,discard=unmap,detect-zeroes=unmap",
                        "-device", "virtio-blk-pci,drive=vdb,bootindex=1"
                    )
                }
                if (android.systemDiskPath.isNotBlank() && File(android.systemDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=vdc,file=\${android.systemDiskPath},format=\${android.systemDiskFormat}",
                        "-device", "virtio-blk-pci,drive=vdc"
                    )
                }
                if (android.enableVirtioGpu) {
                    val xres = android.displayWidth.coerceIn(320, 2560)
                    val yres = android.displayHeight.coerceIn(480, 2560)
                    args += listOf("-device", "virtio-gpu-pci,edid=on,xres=$xres,yres=$yres")
                }
                if (android.enableVirtioInput) {
                    // USB XHCI + HID works across UEFI GOP, GRUB boot menu, Linux kernel, and Android
                    args += listOf(
                        "-device", "qemu-xhci,id=usb-bus",
                        "-device", "usb-tablet,bus=usb-bus.0",
                        "-device", "usb-kbd,bus=usb-bus.0"
                    )
                }
                args += listOf("-device", "virtio-rng-pci", "-device", "virtio-serial")
            } else {
                // Direct Linux ARM64 Image + raw/qcow2 partitions
                args += listOf("-kernel", android.kernelPath)
                if (!android.initrdPath.isNullOrBlank() && File(android.initrdPath).exists()) {
                    args += listOf("-initrd", android.initrdPath)
                }
                if (!android.dtbPath.isNullOrBlank() && File(android.dtbPath).exists()) {
                    args += listOf("-dtb", android.dtbPath)
                }
                if (android.kernelAppend.isNotBlank()) {
                    args += listOf("-append", android.kernelAppend)
                }

                args += listOf(
                    "-drive", "if=none,id=sys0,file=\${android.systemDiskPath},format=\${android.systemDiskFormat},readonly=on",
                    "-device", "virtio-blk-pci,drive=sys0,bootindex=1"
                )

                if (!android.vendorDiskPath.isNullOrBlank() && File(android.vendorDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=ven0,file=\${android.vendorDiskPath},format=\${android.vendorDiskFormat},readonly=on",
                        "-device", "virtio-blk-pci,drive=ven0"
                    )
                }

                if (!android.userdataDiskPath.isNullOrBlank() && File(android.userdataDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=data0,file=\${android.userdataDiskPath},format=qcow2",
                        "-device", "virtio-blk-pci,drive=data0"
                    )
                }

                if (android.enableVirtioGpu) {
                    val xres = android.displayWidth.coerceIn(320, 2560)
                    val yres = android.displayHeight.coerceIn(480, 2560)
                    args += listOf("-device", "virtio-gpu-pci,edid=on,xres=$xres,yres=$yres")
                }

                if (android.enableVirtioInput) {
                    args += listOf(
                        "-device", "virtio-tablet-pci",
                        "-device", "virtio-keyboard-pci",
                        "-device", "virtio-rng-pci"
                    )
                }
            }
        } else {
            // Ubuntu Guest profile (preserved unchanged)
            if (!config.biosPath.isNullOrBlank() && File(config.biosPath).exists()) {
                args += listOf("-bios", config.biosPath)
            }

            if (!config.kernelPath.isNullOrBlank() && File(config.kernelPath).exists()) {
                args += listOf("-kernel", config.kernelPath)
                if (!config.initrdPath.isNullOrBlank() && File(config.initrdPath).exists()) {
                    args += listOf("-initrd", config.initrdPath)
                }
                if (config.kernelAppend.isNotBlank()) {
                    args += listOf("-append", config.kernelAppend)
                }
            }

            args += listOf(
                "-drive", "if=none,id=hd0,file=\${config.diskPath},format=\${config.diskFormat}",
                "-device", "virtio-blk-pci,drive=hd0,bootindex=1"
            )

            if (!config.seedIsoPath.isNullOrBlank() && File(config.seedIsoPath).exists()) {
                args += listOf(
                    "-drive", "if=none,id=cidata,file=\${config.seedIsoPath},format=raw,readonly=on",
                    "-device", "virtio-blk-pci,drive=cidata"
                )
            }
        }

        if (config.enableNetworking) {
            val netdevSpec = if (config.osType == GuestOsType.ANDROID) {
                "user,id=net0,hostfwd=tcp:127.0.0.1:5555-:5555,hostfwd=tcp:127.0.0.1:5554-:5554"
            } else {
                "user,id=net0"
            }
            args += listOf(
                "-netdev", netdevSpec,
                "-device", "virtio-net-pci,netdev=net0,romfile="
            )
        }

        return args.toTypedArray()
    }

    fun startVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        if (isRunning()) {
            val activePid = currentPid
            listener.onOutput("WARN: QEMU VM is already running (pid=$activePid).", false)
            return activePid
        }
        updateLifecycle(VmLifecycleState.VERIFYING_FILES, "Verifying QEMU binary and guest images...", listener)
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            val err = "ERROR: Compiled QEMU binary missing or non-executable at $qemuBin"
            listener.onOutput(err, true)
            updateLifecycle(VmLifecycleState.ERROR, err, listener)
            listener.onStateChanged(false, -1, -2)
            return -2
        }

        if (config.osType == GuestOsType.ANDROID) {
            val android = config.androidConfig
            if (android == null) {
                val err = "ERROR: Android launch configuration is missing."
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                listener.onStateChanged(false, -1, -20)
                return -20
            }
            val androidManager = AndroidGuestManager(context)

            if (android.bootProfile == AndroidBootProfile.UEFI_DISK) {
                val biosPath = android.biosPath
                if (biosPath.isNullOrBlank() || !File(biosPath).exists() || File(biosPath).length() < 1024L * 1024L) {
                    val err = "ERROR: UEFI firmware edk2-aarch64-code.fd missing for LineageOS UEFI boot."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -30)
                    return -30
                }
                val vdaPath = android.uefiSystemDiskPath
                if (vdaPath.isNullOrBlank() || !File(vdaPath).exists() || File(vdaPath).length() <= 0L) {
                    val err = "ERROR: LineageOS system disk vda.qcow2 missing."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -31)
                    return -31
                }
                val vdaCheck = androidManager.validateComponentFile(File(vdaPath), AndroidComponentType.UEFI_SYSTEM_DISK)
                if (!vdaCheck.valid) {
                    val err = "ERROR: Incompatible LineageOS disk vda.qcow2: \${vdaCheck.reason}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -32)
                    return -32
                }
                if (!android.efiVarsPath.isNullOrBlank() && File(android.efiVarsPath).exists()) {
                    val varsFile = File(android.efiVarsPath)
                    val varsCheck = androidManager.validateComponentFile(varsFile, AndroidComponentType.EFI_VARS)
                    if (!varsCheck.valid) {
                        val err = "ERROR: Invalid UEFI NVRAM file efi_vars.fd: \${varsCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -33)
                        return -33
                    }
                    if (!isQcow2FileHeader(varsFile) && varsFile.length() < AndroidGuestManager.PFLASH_TOTAL_BYTES) {
                        val alignRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(varsFile)
                        if (alignRes.isFailure) {
                            val err = "ERROR: Failed to pad raw efi_vars.fd to 64 MB pflash bank size: \${alignRes.exceptionOrNull()?.message}"
                            listener.onOutput(err, true)
                            updateLifecycle(VmLifecycleState.ERROR, err, listener)
                            listener.onStateChanged(false, -1, -33)
                            return -33
                        }
                        listener.onOutput("[UEFI] Padded raw efi_vars.fd to 64 MB pflash bank size.", false)
                    }
                }
                if (android.systemDiskPath.isNotBlank() && File(android.systemDiskPath).exists()) {
                    val gsiCheck = androidManager.validateComponentFile(File(android.systemDiskPath), AndroidComponentType.SYSTEM)
                    if (!gsiCheck.valid) {
                        val err = "ERROR: Incompatible GSI system.img: \${gsiCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -25)
                        return -25
                    }
                }
            } else {
                val kernelFile = File(android.kernelPath)
                if (android.kernelPath.isBlank() || !kernelFile.exists() || kernelFile.length() <= 0L) {
                    val err = "ERROR: Android kernel (Image) not found at \${android.kernelPath}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -21)
                    return -21
                }
                val kernelCheck = androidManager.validateComponentFile(kernelFile, AndroidComponentType.KERNEL)
                if (!kernelCheck.valid) {
                    val err = "ERROR: Incompatible Android kernel (\${kernelFile.name}): \${kernelCheck.reason}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -24)
                    return -24
                }

                val systemFile = File(android.systemDiskPath)
                if (android.systemDiskPath.isBlank() || !systemFile.exists() || systemFile.length() <= 0L) {
                    val err = "ERROR: Android system partition not found at \${android.systemDiskPath}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -22)
                    return -22
                }
                val sysCheck = androidManager.validateComponentFile(systemFile, AndroidComponentType.SYSTEM)
                if (!sysCheck.valid) {
                    val err = "ERROR: Incompatible Android system image (\${systemFile.name}): \${sysCheck.reason}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -25)
                    return -25
                }

                if (!android.initrdPath.isNullOrBlank()) {
                    val initrdCheck = androidManager.validateComponentFile(File(android.initrdPath), AndroidComponentType.INITRD)
                    if (!initrdCheck.valid) {
                        val err = "ERROR: Incompatible Android ramdisk: \${initrdCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -26)
                        return -26
                    }
                }

                if (!android.vendorDiskPath.isNullOrBlank()) {
                    val vendorCheck = androidManager.validateComponentFile(File(android.vendorDiskPath), AndroidComponentType.VENDOR)
                    if (!vendorCheck.valid) {
                        val err = "ERROR: Incompatible Android vendor image: \${vendorCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -27)
                        return -27
                    }
                }

                if (!android.dtbPath.isNullOrBlank()) {
                    val dtbCheck = androidManager.validateComponentFile(File(android.dtbPath), AndroidComponentType.DTB)
                    if (!dtbCheck.valid) {
                        val err = "ERROR: Incompatible DTB file: \${dtbCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -28)
                        return -28
                    }
                }
            }

            if (!android.userdataDiskPath.isNullOrBlank()) {
                val userdataFile = File(android.userdataDiskPath)
                if (!userdataFile.exists() || userdataFile.length() <= 0L) {
                    val err = "ERROR: Android userdata disk not found at \${android.userdataDiskPath}. Tap 'Initialize Userdata' first."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -23)
                    return -23
                }
                val ubuntuDiskCanonical = File(diskManager.getDefaultDiskPath()).canonicalPath
                if (userdataFile.canonicalPath == ubuntuDiskCanonical) {
                    val err = "ERROR: Android userdata cannot use Ubuntu disk path ($ubuntuDiskCanonical)."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -29)
                    return -29
                }
                val userdataValidation = diskManager.validateQcow2File(userdataFile)
                if (!userdataValidation.valid) {
                    val err = "ERROR: Invalid Android userdata QCOW2: \${userdataValidation.errorMessage}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -23)
                    return -23
                }
            }

            val hostCompat = evaluateAndroidHostCompatibility(
                requiredMinRamMb = config.ramMb.coerceAtLeast(MIN_ANDROID_ARM64_RAM_MB),
                requiredMinStorageBytes = MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES,
                storageDir = File(context.filesDir, AndroidGuestManager.ANDROID_SUBDIR)
            )
            if (!hostCompat.canLaunch) {
                val err = "ERROR: \${hostCompat.reason}"
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.ERROR, err, listener)
                listener.onStateChanged(false, -1, -34)
                return -34
            }
        } else {
            // Ubuntu Guest validation (preserved intact)
            if (config.diskPath.isBlank()) {
                val err = "ERROR: Guest disk image not configured. Tap 'Import Ubuntu Disk' or 'Download Ubuntu ARM64' first."
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                listener.onStateChanged(false, -1, -10)
                return -10
            }

            val diskFile = File(config.diskPath)
            if (!diskFile.exists() || !diskFile.isFile) {
                val err = "ERROR: Guest disk image not found at \${config.diskPath}"
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                listener.onStateChanged(false, -1, -10)
                return -10
            }
            if (!diskFile.canRead() || diskFile.length() <= 0L) {
                val err = "ERROR: Guest disk image cannot be read or is empty at \${config.diskPath}"
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.ERROR, err, listener)
                listener.onStateChanged(false, -1, -11)
                return -11
            }
            if (config.diskFormat.equals("qcow2", ignoreCase = true)) {
                val validation = diskManager.validateQcow2File(diskFile)
                if (!validation.valid) {
                    val err = "ERROR: Invalid QCOW2 disk image (\${diskFile.name}): \${validation.errorMessage}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -11)
                    return -11
                }
            }

            val hasBios = !config.biosPath.isNullOrBlank() && File(config.biosPath).exists()
            val hasKernel = !config.kernelPath.isNullOrBlank() && File(config.kernelPath).exists()
            if (!hasBios && !hasKernel) {
                listener.onOutput("WARN: Neither edk2-aarch64-code.fd BIOS nor -kernel found; UART may stay silent if disk relies on external firmware.", false)
            }
        }

        updateLifecycle(VmLifecycleState.PREPARING, "Preparing QEMU 9.1 sockets and runtime arguments...", listener)
        val qmpSocket = File(getQmpSocketPath())
        if (qmpSocket.exists()) qmpSocket.delete()

        if (!isHost64Bit()) {
            val clamped = config.ramMb.coerceIn(256, MAX_ARM32_HOST_RAM_MB)
            listener.onOutput(
                "[HOST] 32-bit \${getRuntimeAbi()} userspace (ABIs: \${getSupportedAbisSummary()}): using TCG thread=single, RAM capped at \${clamped}M.",
                false
            )
            if (config.osType == GuestOsType.ANDROID) {
                listener.onOutput(
                    "[WARN] Host ABI armeabi-v7a (32-bit userspace) caps QEMU 9.1 at \${clamped}M RAM & tcg,thread=single; " +
                        "LineageOS 24.0 ARM64 upstream requires >= 2048M RAM (arm64-v8a) and is expected to OOM/stall under 768M.",
                    true
                )
            }
        }

        val args = buildQemuArguments(config)
        Log.i(TAG, "Starting $qemuBin \${args.joinToString(" ")}")
        listener.onOutput("Exec: $qemuBin \${args.joinToString(" ")}", false)

        val pid = nativeStartQemu(
            qemuBin,
            args,
            context.cacheDir.absolutePath,
            context.filesDir.absolutePath
        )
        if (pid <= 0) {
            val err = "ERROR: nativeStartQemu failed with code $pid"
            listener.onOutput(err, true)
            updateLifecycle(VmLifecycleState.ERROR, err, listener)
            listener.onStateChanged(false, -1, pid)
            return pid
        }

        currentPid = pid
        if (nativeIsProcessAlive(pid)) {
            currentBootStage = AndroidBootStage.STARTING_QEMU
            updateLifecycle(VmLifecycleState.BOOTING, "QEMU pid=$pid started; awaiting guest kernel/boot completion", listener)
            listener.onBootStageChanged(AndroidBootStage.STARTING_QEMU, "QEMU pid=$pid alive")
            listener.onStateChanged(true, pid, null)
            startProcessMonitor(pid, listener)
        } else {
            val errOut = StringBuilder()
            val outRem = StringBuilder()
            drainStreams(listener, outRem, errOut)
            if (outRem.isNotEmpty()) listener.onOutput(outRem.toString(), false)
            if (errOut.isNotEmpty()) listener.onOutput(errOut.toString(), true)

            val exitCode = nativeGetLastExitCode()
            currentPid = -1
            val err = "ERROR: QEMU exited immediately with code $exitCode"
            listener.onOutput(err, true)
            updateLifecycle(VmLifecycleState.ERROR, err, listener)
            listener.onStateChanged(false, -1, exitCode)
            return -1
        }
        return pid
    }

    fun parseLineForBootStage(line: String, listener: VmEventListener) {
        val curr = currentBootStage
        val newStage = when {
            line.contains("Kernel panic") ||
                line.contains("end Kernel panic") ||
                line.contains("Out of memory: Killed process") ||
                line.contains("Internal error: Oops") ||
                line.contains("init: Failed to") ||
                line.contains("Unable to mount root fs") ||
                line.contains("VFS: Cannot open root device") ||
                line.contains("No bootable option or device was found") ||
                line.contains("Failed to start UEFI") ||
                line.contains("BdsDxe: failed to load Boot") ->
                AndroidBootStage.BOOT_FAILED

            line.contains("sys.boot_completed=1") ||
                line.contains("[sys.boot_completed]: [1]") ||
                line.contains("dev.bootcomplete=1") ||
                line.contains("ActivityManager: Displayed") ||
                line.contains("SystemServer: Boot complete") ||
                line.contains("virtio_arm64:/") ||
                line.contains("virt:/") ||
                line.contains("console:/") ||
                line.contains("login:") ->
                AndroidBootStage.SYSTEM_READY

            line.contains("SurfaceFlinger") ||
                line.contains("virtio_gpu") ||
                line.contains("drm_hwcomposer") ||
                line.contains("hwcomposer") ||
                line.contains("fb0:") ->
                AndroidBootStage.GRAPHICS_ACTIVE

            line.contains("init: init first stage") ||
                line.contains("init: init second stage") ||
                line.contains("init: Loaded") ||
                line.contains("init: starting service") ->
                AndroidBootStage.INIT_SECOND_STAGE

            line.contains("Booting Linux on physical CPU") ||
                line.contains("Linux version ") ||
                line.contains("[    0.000000]") ||
                line.contains("EFI stub: Booting Linux Kernel") ||
                line.contains("GNU GRUB") ->
                AndroidBootStage.KERNEL_BOOTING

            else -> null
        }
        if (newStage != null && (newStage == AndroidBootStage.BOOT_FAILED || newStage.ordinal > curr.ordinal)) {
            currentBootStage = newStage
            listener.onBootStageChanged(newStage, line)
            when (newStage) {
                AndroidBootStage.SYSTEM_READY -> updateLifecycle(VmLifecycleState.RUNNING, "Guest OS booted: $line", listener)
                AndroidBootStage.BOOT_FAILED -> updateLifecycle(VmLifecycleState.ERROR, "Guest kernel/init failure: $line", listener)
                else -> updateLifecycle(VmLifecycleState.BOOTING, "Boot stage: \${newStage.name}", listener)
            }
        }
    }

    private fun consumeTextChunk(
        chunk: String,
        partialBuffer: StringBuilder,
        isError: Boolean,
        listener: VmEventListener
    ) {
        for (ch in chunk) {
            if (ch == '\\r') continue
            if (ch == '\\n') {
                if (partialBuffer.isNotEmpty()) {
                    val line = partialBuffer.toString()
                    parseLineForBootStage(line, listener)
                    listener.onOutput(line, isError)
                    partialBuffer.setLength(0)
                }
            } else {
                partialBuffer.append(ch)
            }
        }
    }

    private fun drainStreams(
        listener: VmEventListener,
        stdoutPartial: StringBuilder,
        stderrPartial: StringBuilder
    ): Boolean {
        var receivedData = false

        val outBytes = nativeReadOutput(false)
        if (outBytes != null && outBytes.isNotEmpty()) {
            receivedData = true
            consumeTextChunk(outBytes.toString(Charsets.UTF_8), stdoutPartial, false, listener)
        }

        val errBytes = nativeReadOutput(true)
        if (errBytes != null && errBytes.isNotEmpty()) {
            receivedData = true
            consumeTextChunk(errBytes.toString(Charsets.UTF_8), stderrPartial, true, listener)
        }

        return receivedData
    }

    private fun startProcessMonitor(pid: Int, listener: VmEventListener) {
        monitoring.set(true)
        ioExecutor.execute {
            val stdoutPartial = StringBuilder()
            val stderrPartial = StringBuilder()
            var lastRxTimeMs = System.currentTimeMillis()
            var confirmedExecution = false
            var lastQmpProbeMs = 0L

            try {
                while (monitoring.get()) {
                    val gotData = drainStreams(listener, stdoutPartial, stderrPartial)
                    val now = System.currentTimeMillis()
                    if (gotData) {
                        lastRxTimeMs = now
                    } else if (now - lastRxTimeMs >= PROMPT_FLUSH_IDLE_MS) {
                        if (stdoutPartial.isNotEmpty()) {
                            val line = stdoutPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, false)
                            stdoutPartial.setLength(0)
                        }
                        if (stderrPartial.isNotEmpty()) {
                            val line = stderrPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, true)
                            stderrPartial.setLength(0)
                        }
                    }

                    if (!nativeIsProcessAlive(pid)) {
                        drainStreams(listener, stdoutPartial, stderrPartial)
                        if (stdoutPartial.isNotEmpty()) {
                            val line = stdoutPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, false)
                            stdoutPartial.setLength(0)
                        }
                        if (stderrPartial.isNotEmpty()) {
                            val line = stderrPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, true)
                            stderrPartial.setLength(0)
                        }
                        val exitCode = nativeGetLastExitCode()
                        currentPid = -1
                        monitoring.set(false)
                        currentBootStage = AndroidBootStage.OFFLINE
                        val exitState = if (exitCode == 0) VmLifecycleState.STOPPED else VmLifecycleState.ERROR
                        val exitMsg = "QEMU process pid=$pid terminated (exit=$exitCode)"
                        updateLifecycle(exitState, exitMsg, listener)
                        listener.onBootStageChanged(AndroidBootStage.OFFLINE, exitMsg)
                        listener.onOutput(exitMsg, exitCode != 0)
                        listener.onStateChanged(false, -1, exitCode)
                        break
                    }

                    if (!confirmedExecution && (now - lastQmpProbeMs >= 200L)) {
                        lastQmpProbeMs = now
                        val qmpFile = File(getQmpSocketPath())
                        if (qmpFile.exists()) {
                            val qmpReply = sendQmpCommand("query-status")
                            if (qmpReply.contains("\\"return\\"") && !qmpReply.contains("\\"error\\"")) {
                                confirmedExecution = true
                                if (currentBootStage == AndroidBootStage.STARTING_QEMU) {
                                    currentBootStage = AndroidBootStage.QMP_CONNECTED
                                    listener.onBootStageChanged(AndroidBootStage.QMP_CONNECTED, "QMP monitor verified live QEMU vCPU")
                                }
                                if (qmpReply.contains("\\"paused\\"")) {
                                    updateLifecycle(VmLifecycleState.PAUSED, "QMP reports VM paused", listener)
                                }
                                listener.onOutput("[QMP] Confirmed active VM: $qmpReply", false)
                                listener.onGuestConfirmed(pid, qmpReply)
                            }
                        }
                    }

                    Thread.sleep(60)
                }
            } catch (t: Throwable) {
                Log.e(TAG, "Monitor loop error", t)
                monitoring.set(false)
            }
        }
    }

    fun isRunning(): Boolean {
        val pid = currentPid
        return pid > 0 && nativeIsProcessAlive(pid)
    }

    fun sendSerialCommand(command: String): Boolean {
        if (!isRunning()) return false
        return nativeWriteStdin(if (command.endsWith("\\n")) command else "$command\\n")
    }

    fun buildQmpCommandJson(executeCommand: String, argumentsJson: String? = null): String {
        return if (argumentsJson.isNullOrBlank()) {
            "{\\"execute\\":\\"$executeCommand\\"}"
        } else {
            "{\\"execute\\":\\"$executeCommand\\",\\"arguments\\":$argumentsJson}"
        }
    }

    fun sendQmpCommand(executeCommand: String, argumentsJson: String? = null): String {
        if (!isRunning()) {
            return "{\\"error\\":\\"QEMU process is not running\\"}"
        }
        val sockPath = getQmpSocketPath()
        if (!File(sockPath).exists()) {
            return "{\\"error\\":\\"QMP socket not created at $sockPath\\"}"
        }
        synchronized(qmpLock) {
            return try {
                LocalSocket(LocalSocket.SOCKET_STREAM).use { socket ->
                    socket.connect(LocalSocketAddress(sockPath, LocalSocketAddress.Namespace.FILESYSTEM))
                    socket.soTimeout = 3000
                    val reader = BufferedReader(InputStreamReader(socket.inputStream))
                    val writer = socket.outputStream.bufferedWriter()
                    val greeting = reader.readLine()
                    writer.write("{\\"execute\\":\\"qmp_capabilities\\"}\\n")
                    writer.flush()
                    reader.readLine()
                    writer.write("\${buildQmpCommandJson(executeCommand, argumentsJson)}\\n")
                    writer.flush()
                    val response = reader.readLine() ?: ""
                    "greeting=$greeting | response=$response"
                }
            } catch (e: Exception) {
                "{\\"error\\":\\"\${e.message}\\"}"
            }
        }
    }

    fun stopVirtualMachine(force: Boolean = false, listener: VmEventListener? = null): Int {
        val pid = currentPid
        if (pid <= 0) return -1
        monitoring.set(false)
        val exitCode = try {
            nativeStopQemu(pid, force)
        } catch (_: Throwable) {
            -1
        }
        currentPid = -1
        currentBootStage = AndroidBootStage.OFFLINE
        val qmpSocket = File(getQmpSocketPath())
        if (qmpSocket.exists()) qmpSocket.delete()
        updateLifecycle(VmLifecycleState.STOPPED, "VM stopped by user (exit=$exitCode)", listener)
        listener?.onBootStageChanged(AndroidBootStage.OFFLINE, "VM stopped by user (exit=$exitCode)")
        listener?.onStateChanged(false, -1, exitCode)
        return exitCode
    }

    fun restartVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        stopVirtualMachine(force = false, listener = listener)
        try {
            Thread.sleep(250)
        } catch (_: InterruptedException) {
        }
        return startVirtualMachine(config, listener)
    }
}
`,

    'app/src/main/AndroidManifest.xml': `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />

    <application
        android:allowBackup="true"
        android:extractNativeLibs="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.VirtualPhone">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:theme="@style/Theme.VirtualPhone">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,

    'app/src/main/res/values/strings.xml': `<resources>
    <string name="app_name">${appName}</string>
</resources>
`,

    'app/src/main/res/values/themes.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.VirtualPhone" parent="android:Theme.Material.NoActionBar" />
</resources>
`,

    [`app/src/main/java/${packagePath}/vm/GuestAdbClient.kt`]: `package ${packageName}.vm

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.math.BigInteger
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger
import java.util.zip.ZipInputStream
import javax.crypto.Cipher

data class ApkInspectionResult(
    val valid: Boolean,
    val fileName: String,
    val sizeBytes: Long,
    val hasAndroidManifest: Boolean,
    val hasDex: Boolean,
    val nativeAbis: Set<String>,
    val reason: String? = null
) {
    val isUniversalPureDex: Boolean
        get() = valid && nativeAbis.isEmpty()

    fun isCompatibleWithGuestAbis(guestAbis: List<String>): Boolean {
        if (!valid) return false
        if (nativeAbis.isEmpty()) return true
        return nativeAbis.any { abi -> guestAbis.any { g -> g.equals(abi, ignoreCase = true) } }
    }
}

data class GuestAdbStatus(
    val connected: Boolean,
    val bootCompleted: Boolean,
    val abiList: List<String>,
    val installedPackages: List<String>,
    val detail: String
)

data class GuestApkInstallOutcome(
    val success: Boolean,
    val fileName: String,
    val nativeAbis: Set<String>,
    val message: String,
    val rawOutput: String = ""
)

class GuestAdbClient(private val context: Context) {
    companion object {
        const val DEFAULT_ADB_HOST = "127.0.0.1"
        const val DEFAULT_ADB_PORT = 5555
        const val ADB_VERSION = 0x01000000
        const val ADB_MAX_DATA = 256 * 1024
        const val SYNC_MAX_CHUNK = 64 * 1024

        const val CMD_SYNC = 0x434E5953 // "SYNC"
        const val CMD_CNXN = 0x4E584E43 // "CNXN"
        const val CMD_AUTH = 0x48545541 // "AUTH"
        const val CMD_OPEN = 0x4E45504F // "OPEN"
        const val CMD_OKAY = 0x59414B4F // "OKAY"
        const val CMD_CLSE = 0x45534C43 // "CLSE"
        const val CMD_WRTE = 0x45545257 // "WRTE"

        const val AUTH_TYPE_TOKEN = 1
        const val AUTH_TYPE_SIGNATURE = 2
        const val AUTH_TYPE_RSAPUBLICKEY = 3

        private const val ADB_RSA_MODULUS_WORDS = 64 // 2048 bits / 32 bits
        private const val ADB_RSA_KEY_BYTES = 524

        // ASN.1 DigestInfo prefix for SHA-1 (RFC 3447 Section 9.2): SHA-1(digestLength=20)
        private val SHA1_DIGEST_INFO_PREFIX = byteArrayOf(
            0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2B, 0x0E,
            0x03, 0x02, 0x1A, 0x05, 0x00, 0x04, 0x14
        )

        fun computePayloadChecksum(payload: ByteArray, offset: Int = 0, length: Int = payload.size): Int {
            var sum = 0
            for (i in offset until (offset + length)) {
                sum += payload[i].toInt() and 0xFF
            }
            return sum
        }

        fun encodePacket(
            command: Int,
            arg0: Int,
            arg1: Int,
            payload: ByteArray = ByteArray(0)
        ): ByteArray {
            val out = ByteBuffer.allocate(24 + payload.size).order(ByteOrder.LITTLE_ENDIAN)
            out.putInt(command)
            out.putInt(arg0)
            out.putInt(arg1)
            out.putInt(payload.size)
            out.putInt(computePayloadChecksum(payload))
            out.putInt(command.inv())
            if (payload.isNotEmpty()) {
                out.put(payload)
            }
            return out.array()
        }

        fun readFully(input: InputStream, dst: ByteArray, offset: Int = 0, len: Int = dst.size) {
            var pos = offset
            val end = offset + len
            while (pos < end) {
                val n = input.read(dst, pos, end - pos)
                if (n < 0) throw EOFException("ADB socket closed cleanly at $pos / $end")
                pos += n
            }
        }

        data class AdbPacket(
            val command: Int,
            val arg0: Int,
            val arg1: Int,
            val dataLength: Int,
            val dataChecksum: Int,
            val magic: Int,
            val payload: ByteArray
        )

        fun readPacket(input: InputStream): AdbPacket {
            val hdr = ByteArray(24)
            readFully(input, hdr, 0, 24)
            val bb = ByteBuffer.wrap(hdr).order(ByteOrder.LITTLE_ENDIAN)
            val cmd = bb.getInt(0)
            val arg0 = bb.getInt(4)
            val arg1 = bb.getInt(8)
            val dataLen = bb.getInt(12)
            val crc = bb.getInt(16)
            val magic = bb.getInt(20)
            if (cmd.inv() != magic) {
                throw IOException("Invalid ADB packet magic: cmd=0x\${cmd.toString(16)} magic=0x\${magic.toString(16)}")
            }
            if (dataLen < 0 || dataLen > 4 * 1024 * 1024) {
                throw IOException("Invalid ADB payload size: $dataLen")
            }
            val payload = ByteArray(dataLen)
            if (dataLen > 0) {
                readFully(input, payload, 0, dataLen)
            }
            return AdbPacket(cmd, arg0, arg1, dataLen, crc, magic, payload)
        }

        fun encodeAndroidRsaPublicKey(publicKey: RSAPublicKey): ByteArray {
            val r32 = BigInteger.ONE.shiftLeft(32)
            val n = publicKey.modulus
            val n0Inv = n.mod(r32).modInverse(r32).negate().mod(r32)
            val r = BigInteger.ONE.shiftLeft(ADB_RSA_MODULUS_WORDS * 32)
            val rr = r.multiply(r).mod(n)

            val buf = ByteBuffer.allocate(ADB_RSA_KEY_BYTES).order(ByteOrder.LITTLE_ENDIAN)
            buf.putInt(ADB_RSA_MODULUS_WORDS)
            buf.putInt(n0Inv.toInt())

            var tmpN = n
            val mask32 = r32.subtract(BigInteger.ONE)
            for (i in 0 until ADB_RSA_MODULUS_WORDS) {
                buf.putInt(tmpN.and(mask32).toInt())
                tmpN = tmpN.shiftRight(32)
            }

            var tmpRr = rr
            for (i in 0 until ADB_RSA_MODULUS_WORDS) {
                buf.putInt(tmpRr.and(mask32).toInt())
                tmpRr = tmpRr.shiftRight(32)
            }

            buf.putInt(publicKey.publicExponent.toInt())
            return buf.array()
        }

        fun signAdbToken(privateKey: PrivateKey, token: ByteArray): ByteArray {
            val digestInfo = ByteArray(SHA1_DIGEST_INFO_PREFIX.size + token.size)
            System.arraycopy(SHA1_DIGEST_INFO_PREFIX, 0, digestInfo, 0, SHA1_DIGEST_INFO_PREFIX.size)
            System.arraycopy(token, 0, digestInfo, SHA1_DIGEST_INFO_PREFIX.size, token.size)
            val cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding")
            cipher.init(Cipher.ENCRYPT_MODE, privateKey)
            return cipher.doFinal(digestInfo)
        }

        fun inspectApkArchive(apkFile: File, displayName: String = apkFile.name): ApkInspectionResult {
            if (!apkFile.exists() || !apkFile.isFile || apkFile.length() < 64L) {
                return ApkInspectionResult(
                    valid = false,
                    fileName = displayName,
                    sizeBytes = if (apkFile.exists()) apkFile.length() else 0L,
                    hasAndroidManifest = false,
                    hasDex = false,
                    nativeAbis = emptySet(),
                    reason = "APK file is missing or too small."
                )
            }
            val magic = ByteArray(4)
            val readLen = try {
                FileInputStream(apkFile).use { it.read(magic) }
            } catch (e: IOException) {
                return ApkInspectionResult(false, displayName, apkFile.length(), false, false, emptySet(), "Unreadable APK: \${e.message}")
            }
            if (readLen < 4 || magic[0] != 'P'.code.toByte() || magic[1] != 'K'.code.toByte() ||
                magic[2] != 3.toByte() || magic[3] != 4.toByte()
            ) {
                return ApkInspectionResult(
                    valid = false,
                    fileName = displayName,
                    sizeBytes = apkFile.length(),
                    hasAndroidManifest = false,
                    hasDex = false,
                    nativeAbis = emptySet(),
                    reason = "Selected file is not a valid APK/ZIP archive (missing PK header)."
                )
            }

            var hasManifest = false
            var hasDex = false
            val abis = linkedSetOf<String>()

            return try {
                ZipInputStream(BufferedInputStream(FileInputStream(apkFile), 65536)).use { zis ->
                    while (true) {
                        val entry = zis.nextEntry ?: break
                        val name = entry.name.replace('\\\\', '/')
                        if (name == "AndroidManifest.xml") {
                            hasManifest = true
                        } else if (name.endsWith(".dex") && !name.contains('/')) {
                            hasDex = true
                        } else if (name.startsWith("lib/") && name.endsWith(".so")) {
                            val parts = name.split('/')
                            if (parts.size >= 3 && parts[1].isNotBlank()) {
                                abis += parts[1]
                            }
                        }
                        zis.closeEntry()
                    }
                }
                if (!hasManifest) {
                    ApkInspectionResult(
                        valid = false,
                        fileName = displayName,
                        sizeBytes = apkFile.length(),
                        hasAndroidManifest = false,
                        hasDex = hasDex,
                        nativeAbis = abis,
                        reason = "ZIP archive does not contain AndroidManifest.xml."
                    )
                } else {
                    ApkInspectionResult(
                        valid = true,
                        fileName = displayName,
                        sizeBytes = apkFile.length(),
                        hasAndroidManifest = true,
                        hasDex = hasDex,
                        nativeAbis = abis,
                        reason = null
                    )
                }
            } catch (t: Throwable) {
                ApkInspectionResult(
                    valid = false,
                    fileName = displayName,
                    sizeBytes = apkFile.length(),
                    hasAndroidManifest = hasManifest,
                    hasDex = hasDex,
                    nativeAbis = abis,
                    reason = "Corrupt APK archive: \${t.message ?: t::class.java.simpleName}"
                )
            }
        }

        fun parseInstalledPackagesOutput(rawOutput: String): List<String> {
            return rawOutput.lineSequence()
                .map { it.trim() }
                .filter { it.startsWith("package:") }
                .map { it.removePrefix("package:").trim() }
                .filter { it.isNotBlank() && !it.contains(' ') }
                .distinct()
                .sorted()
                .toList()
        }

        fun buildSyncSendPayload(remotePathAndMode: String): ByteArray {
            val pathBytes = remotePathAndMode.toByteArray(Charsets.UTF_8)
            val buf = ByteBuffer.allocate(8 + pathBytes.size).order(ByteOrder.LITTLE_ENDIAN)
            buf.put("SEND".toByteArray(Charsets.US_ASCII))
            buf.putInt(pathBytes.size)
            buf.put(pathBytes)
            return buf.array()
        }

        fun buildSyncDataChunkHeader(chunkLen: Int): ByteArray {
            val buf = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN)
            buf.put("DATA".toByteArray(Charsets.US_ASCII))
            buf.putInt(chunkLen)
            return buf.array()
        }

        fun buildSyncDonePayload(mtimeSeconds: Int): ByteArray {
            val buf = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN)
            buf.put("DONE".toByteArray(Charsets.US_ASCII))
            buf.putInt(mtimeSeconds)
            return buf.array()
        }
    }

    private val localIdSeq = AtomicInteger(1)
    private val keyDir = File(context.filesDir, "adb")

    private fun loadOrCreateRsaKeyPair(): KeyPair {
        if (!keyDir.exists()) keyDir.mkdirs()
        val privFile = File(keyDir, "adbkey.pkcs8")
        val pubFile = File(keyDir, "adbkey.x509")
        if (privFile.exists() && pubFile.exists()) {
            try {
                val kf = KeyFactory.getInstance("RSA")
                val priv = kf.generatePrivate(PKCS8EncodedKeySpec(privFile.readBytes()))
                val pub = kf.generatePublic(X509EncodedKeySpec(pubFile.readBytes()))
                return KeyPair(pub, priv)
            } catch (_: Throwable) {
                privFile.delete()
                pubFile.delete()
            }
        }
        val kpg = KeyPairGenerator.getInstance("RSA")
        kpg.initialize(2048)
        val kp = kpg.generateKeyPair()
        privFile.writeBytes(kp.private.encoded)
        pubFile.writeBytes(kp.public.encoded)
        val rawStruct = encodeAndroidRsaPublicKey(kp.public as RSAPublicKey)
        val b64 = Base64.encodeToString(rawStruct, Base64.NO_WRAP)
        File(keyDir, "adbkey.pub").writeText("$b64 droidforge@virtualphone\\n")
        return kp
    }

    fun hasPersistentRsaKeypair(): Boolean {
        return File(keyDir, "adbkey.pkcs8").exists() && File(keyDir, "adbkey.pub").exists()
    }

    private class AdbSession(
        private val socket: Socket,
        private val input: InputStream,
        private val output: java.io.OutputStream,
        val banner: String,
        private val localIdSeq: AtomicInteger
    ) : AutoCloseable {

        fun sendPacket(command: Int, arg0: Int, arg1: Int, payload: ByteArray = ByteArray(0)) {
            output.write(encodePacket(command, arg0, arg1, payload))
            output.flush()
        }

        fun runShellCommand(cmd: String, timeoutMs: Int = 120_000): String {
            socket.soTimeout = timeoutMs
            val localId = localIdSeq.getAndIncrement()
            sendPacket(CMD_OPEN, localId, 0, "shell:$cmd\\u0000".toByteArray(Charsets.UTF_8))

            var remoteId = 0
            val out = ByteArrayOutputStream()
            while (true) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_OKAY -> {
                        if (pkt.arg1 == localId && remoteId == 0) {
                            remoteId = pkt.arg0
                        }
                    }
                    CMD_WRTE -> {
                        if (pkt.arg1 == localId) {
                            if (remoteId == 0) remoteId = pkt.arg0
                            if (pkt.payload.isNotEmpty()) {
                                out.write(pkt.payload)
                            }
                            sendPacket(CMD_OKAY, localId, remoteId)
                        }
                    }
                    CMD_CLSE -> {
                        if (pkt.arg1 == localId) {
                            if (remoteId == 0) remoteId = pkt.arg0
                            sendPacket(CMD_CLSE, localId, remoteId)
                            break
                        }
                    }
                    else -> {
                        // Ignore out-of-band banners
                    }
                }
            }
            return out.toString(Charsets.UTF_8.name())
        }

        private fun waitOkayOrClose(localId: Int): Int {
            while (true) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_OKAY -> if (pkt.arg1 == localId) return pkt.arg0
                    CMD_CLSE -> if (pkt.arg1 == localId) throw IOException("ADB remote stream closed unexpectedly")
                    CMD_WRTE -> if (pkt.arg1 == localId) sendPacket(CMD_OKAY, localId, pkt.arg0)
                }
            }
        }

        fun pushFileViaSync(
            sourceFile: File,
            remotePath: String,
            onProgress: ((Long, Long) -> Unit)? = null
        ) {
            socket.soTimeout = 120_000
            val localId = localIdSeq.getAndIncrement()
            sendPacket(CMD_OPEN, localId, 0, "sync:\\u0000".toByteArray(Charsets.UTF_8))
            val remoteId = waitOkayOrClose(localId)

            sendPacket(CMD_WRTE, localId, remoteId, buildSyncSendPayload("$remotePath,0644"))
            waitOkayOrClose(localId)

            val total = sourceFile.length()
            var sent = 0L
            val chunkBuf = ByteArray(SYNC_MAX_CHUNK)
            FileInputStream(sourceFile).use { fis ->
                while (true) {
                    val n = fis.read(chunkBuf)
                    if (n <= 0) break
                    val hdr = buildSyncDataChunkHeader(n)
                    val packetPayload = ByteArray(hdr.size + n)
                    System.arraycopy(hdr, 0, packetPayload, 0, hdr.size)
                    System.arraycopy(chunkBuf, 0, packetPayload, hdr.size, n)
                    sendPacket(CMD_WRTE, localId, remoteId, packetPayload)
                    waitOkayOrClose(localId)
                    sent += n
                    onProgress?.invoke(sent, total)
                }
            }

            val mtime = (System.currentTimeMillis() / 1000L).toInt()
            sendPacket(CMD_WRTE, localId, remoteId, buildSyncDonePayload(mtime))
            waitOkayOrClose(localId)

            // Wait for sync status reply ("OKAY" or "FAIL")
            var statusReply: ByteArray? = null
            while (statusReply == null) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_WRTE -> {
                        if (pkt.arg1 == localId) {
                            statusReply = pkt.payload
                            sendPacket(CMD_OKAY, localId, remoteId)
                        }
                    }
                    CMD_CLSE -> {
                        if (pkt.arg1 == localId) {
                            throw IOException("ADB sync closed before status response")
                        }
                    }
                }
            }

            val tag = if (statusReply.size >= 4) String(statusReply, 0, 4, Charsets.US_ASCII) else ""
            if (tag == "FAIL") {
                val errMsg = if (statusReply.size > 8) {
                    String(statusReply, 8, statusReply.size - 8, Charsets.UTF_8)
                } else {
                    "Unknown sync failure"
                }
                sendPacket(CMD_CLSE, localId, remoteId)
                throw IOException("ADB sync FAIL: $errMsg")
            } else if (tag != "OKAY") {
                sendPacket(CMD_CLSE, localId, remoteId)
                throw IOException("Unexpected ADB sync status: $tag")
            }

            sendPacket(CMD_WRTE, localId, remoteId, "QUIT\\u0000\\u0000\\u0000\\u0000".toByteArray(Charsets.US_ASCII))
            waitOkayOrClose(localId)
            sendPacket(CMD_CLSE, localId, remoteId)
        }

        override fun close() {
            try {
                socket.close()
            } catch (_: Throwable) {
            }
        }
    }

    private fun openSession(
        host: String = DEFAULT_ADB_HOST,
        port: Int = DEFAULT_ADB_PORT,
        connectTimeoutMs: Int = 5000
    ): AdbSession {
        val sock = Socket()
        try {
            sock.connect(InetSocketAddress(host, port), connectTimeoutMs)
            sock.soTimeout = 10_000
            val input = sock.getInputStream()
            val output = sock.getOutputStream()

            val kp = loadOrCreateRsaKeyPair()
            val bannerPayload = "host::features=shell_v2,cmd\\u0000".toByteArray(Charsets.UTF_8)
            output.write(encodePacket(CMD_CNXN, ADB_VERSION, ADB_MAX_DATA, bannerPayload))
            output.flush()

            var sentPubKey = false
            var authAttempts = 0
            while (authAttempts < 4) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_CNXN -> {
                        val remoteBanner = String(pkt.payload, Charsets.UTF_8).trimEnd('\\u0000')
                        return AdbSession(sock, input, output, remoteBanner, localIdSeq)
                    }
                    CMD_AUTH -> {
                        if (pkt.arg0 == AUTH_TYPE_TOKEN) {
                            authAttempts++
                            if (!sentPubKey && authAttempts == 1) {
                                val sig = signAdbToken(kp.private, pkt.payload)
                                output.write(encodePacket(CMD_AUTH, AUTH_TYPE_SIGNATURE, 0, sig))
                                output.flush()
                            } else if (!sentPubKey) {
                                sentPubKey = true
                                val pubStruct = encodeAndroidRsaPublicKey(kp.public as RSAPublicKey)
                                val b64 = Base64.encodeToString(pubStruct, Base64.NO_WRAP)
                                val pubBytes = "$b64 droidforge@virtualphone\\u0000".toByteArray(Charsets.UTF_8)
                                // Give user time to tap Allow USB Debugging on guest display if secure adb is enabled
                                sock.soTimeout = 30_000
                                output.write(encodePacket(CMD_AUTH, AUTH_TYPE_RSAPUBLICKEY, 0, pubBytes))
                                output.flush()
                            } else {
                                throw IOException("Guest ADB rejected RSA authentication")
                            }
                        } else {
                            throw IOException("Unsupported ADB AUTH type \${pkt.arg0}")
                        }
                    }
                    else -> throw IOException("Unexpected ADB handshake response 0x\${pkt.command.toString(16)}")
                }
            }
            throw IOException("ADB authentication failed after repeated attempts")
        } catch (t: Throwable) {
            try {
                sock.close()
            } catch (_: Throwable) {
            }
            throw t
        }
    }

    fun probeGuestStatus(host: String = DEFAULT_ADB_HOST, port: Int = DEFAULT_ADB_PORT): GuestAdbStatus {
        return try {
            openSession(host, port, 3000).use { session ->
                val bootProp = session.runShellCommand("getprop sys.boot_completed", 8000).trim()
                val abiProp = session.runShellCommand("getprop ro.product.cpu.abilist", 8000).trim()
                val fallbackAbi = if (abiProp.isBlank()) {
                    session.runShellCommand("getprop ro.product.cpu.abi", 8000).trim()
                } else abiProp
                val abis = fallbackAbi.split(',').map { it.trim() }.filter { it.isNotEmpty() }
                val pkgsRaw = session.runShellCommand("pm list packages -3", 15_000)
                val pkgs = parseInstalledPackagesOutput(pkgsRaw)
                val booted = bootProp == "1"
                GuestAdbStatus(
                    connected = true,
                    bootCompleted = booted,
                    abiList = abis,
                    installedPackages = pkgs,
                    detail = if (booted) {
                        "Guest ADB connected (\${session.banner}); ABIs=\${abis.joinToString(",")}; \${pkgs.size} user app(s)."
                    } else {
                        "ADB daemon reachable (\${session.banner}), waiting for sys.boot_completed=1 (current='$bootProp')."
                    }
                )
            }
        } catch (t: Throwable) {
            GuestAdbStatus(
                connected = false,
                bootCompleted = false,
                abiList = emptyList(),
                installedPackages = emptyList(),
                detail = "Guest ADB offline: \${t.message ?: t::class.java.simpleName}"
            )
        }
    }

    private fun queryDisplayName(uri: Uri): String {
        if (uri.scheme == "file") {
            uri.path?.let { return File(it).name }
        }
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) {
                    val v = c.getString(idx)
                    if (!v.isNullOrBlank()) return v
                }
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "guest-app.apk"
    }

    fun installApkFromUri(
        uri: Uri,
        host: String = DEFAULT_ADB_HOST,
        port: Int = DEFAULT_ADB_PORT,
        onStatus: ((String) -> Unit)? = null
    ): GuestApkInstallOutcome {
        val displayName = queryDisplayName(uri)
        val tmpApk = File(context.cacheDir, "adb-install-\${System.currentTimeMillis()}.apk")
        var remoteTmpPath: String? = null

        return try {
            onStatus?.invoke("Copying & inspecting $displayName...")
            val input = context.contentResolver.openInputStream(uri)
                ?: return GuestApkInstallOutcome(false, displayName, emptySet(), "Cannot open selected APK URI.")
            input.use { ins ->
                FileOutputStream(tmpApk).use { outs ->
                    val buf = ByteArray(131072)
                    while (true) {
                        val n = ins.read(buf)
                        if (n < 0) break
                        if (n == 0) continue
                        outs.write(buf, 0, n)
                    }
                    outs.flush()
                    outs.fd.sync()
                }
            }

            val inspection = inspectApkArchive(tmpApk, displayName)
            if (!inspection.valid) {
                return GuestApkInstallOutcome(
                    success = false,
                    fileName = displayName,
                    nativeAbis = inspection.nativeAbis,
                    message = inspection.reason ?: "Invalid APK file."
                )
            }

            onStatus?.invoke("Connecting to guest adbd ($host:$port)...")
            openSession(host, port, 5000).use { session ->
                val bootProp = session.runShellCommand("getprop sys.boot_completed", 8000).trim()
                if (bootProp != "1") {
                    return GuestApkInstallOutcome(
                        success = false,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Android guest is still booting (sys.boot_completed='$bootProp'). Wait until boot completes before installing APKs."
                    )
                }

                val guestAbisRaw = session.runShellCommand("getprop ro.product.cpu.abilist", 8000).trim()
                    .ifBlank { session.runShellCommand("getprop ro.product.cpu.abi", 8000).trim() }
                val guestAbis = guestAbisRaw.split(',').map { it.trim() }.filter { it.isNotEmpty() }
                if (guestAbis.isNotEmpty() && !inspection.isCompatibleWithGuestAbis(guestAbis)) {
                    return GuestApkInstallOutcome(
                        success = false,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Incompatible APK native ABIs [\${inspection.nativeAbis.joinToString(",")}]; booted guest supports [\${guestAbis.joinToString(",")}]."
                    )
                }

                val sanitizedRemote = "/data/local/tmp/droidforge_\${System.currentTimeMillis()}.apk"
                remoteTmpPath = sanitizedRemote
                onStatus?.invoke("Pushing $displayName (\${DiskImageManager.formatBytes(tmpApk.length())}) into guest /data/local/tmp...")
                var lastPct = -1
                session.pushFileViaSync(tmpApk, sanitizedRemote) { done, total ->
                    if (total > 0L) {
                        val pct = ((done * 100L) / total).toInt().coerceIn(0, 100)
                        if (pct >= lastPct + 20 || pct == 100) {
                            lastPct = pct
                            onStatus?.invoke("Pushing $displayName into guest VM: $pct%")
                        }
                    }
                }

                onStatus?.invoke("Running guest pm install -r -d ...")
                val installOut = session.runShellCommand("pm install -r -d $sanitizedRemote", 180_000).trim()
                try {
                    session.runShellCommand("rm -f $sanitizedRemote", 8000)
                } catch (_: Throwable) {
                }

                val ok = installOut.lines().any { it.trim().equals("Success", ignoreCase = true) }
                val abiTag = if (inspection.nativeAbis.isEmpty()) "universal/pure-DEX" else inspection.nativeAbis.joinToString(",")
                if (ok) {
                    GuestApkInstallOutcome(
                        success = true,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Installed $displayName [$abiTag] inside Android ARM64 guest VM.",
                        rawOutput = installOut
                    )
                } else {
                    GuestApkInstallOutcome(
                        success = false,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Guest pm install failed: \${installOut.ifBlank { "no output" }}",
                        rawOutput = installOut
                    )
                }
            }
        } catch (t: Throwable) {
            GuestApkInstallOutcome(
                success = false,
                fileName = displayName,
                nativeAbis = emptySet(),
                message = "ADB APK install failed: \${t.message ?: t::class.java.simpleName}"
            )
        } finally {
            if (tmpApk.exists()) {
                tmpApk.delete()
            }
            if (remoteTmpPath != null) {
                try {
                    openSession(host, port, 2000).use { s ->
                        s.runShellCommand("rm -f $remoteTmpPath", 3000)
                    }
                } catch (_: Throwable) {
                }
            }
        }
    }

    fun launchGuestPackage(
        packageName: String,
        host: String = DEFAULT_ADB_HOST,
        port: Int = DEFAULT_ADB_PORT
    ): Pair<Boolean, String> {
        val safePkg = packageName.trim()
        if (!safePkg.matches(Regex("[A-Za-z0-9._]+"))) {
            return false to "Invalid package name: $packageName"
        }
        return try {
            openSession(host, port, 4000).use { session ->
                val resolved = session.runShellCommand(
                    "cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $safePkg",
                    8000
                ).trim()
                val component = resolved.lineSequence()
                    .map { it.trim() }
                    .lastOrNull { it.contains('/') && !it.startsWith("priority=") }
                if (!component.isNullOrBlank()) {
                    val amOut = session.runShellCommand("am start -n $component", 15_000).trim()
                    if (!amOut.lowercase(Locale.US).contains("error")) {
                        return true to "Launched $component inside Android guest."
                    }
                }
                val monkeyOut = session.runShellCommand(
                    "monkey -p $safePkg -c android.intent.category.LAUNCHER 1",
                    15_000
                ).trim()
                val ok = monkeyOut.contains("Events injected: 1")
                if (ok) {
                    true to "Launched $safePkg inside Android guest."
                } else {
                    false to "Failed launching $safePkg: \${monkeyOut.ifBlank { resolved }}"
                }
            }
        } catch (t: Throwable) {
            false to "ADB launch error for $safePkg: \${t.message ?: t::class.java.simpleName}"
        }
    }
}
`,

    [`app/src/main/java/${packagePath}/MainActivity.kt`]: `package com.droidforge.virtualphone

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.view.MotionEvent
import android.view.SurfaceView
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.droidforge.virtualphone.vm.AndroidBootProfile
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidBundleDownloadOutcome
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidDisplayResolution
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.AndroidReadinessReport
import com.droidforge.virtualphone.vm.AndroidReadinessState
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.DiskImportListener
import com.droidforge.virtualphone.vm.DiskStatus
import com.droidforge.virtualphone.vm.DisplayStats
import com.droidforge.virtualphone.vm.DisplayStatsListener
import com.droidforge.virtualphone.vm.DownloadPhase
import com.droidforge.virtualphone.vm.DownloadProgress
import com.droidforge.virtualphone.vm.GuestAdbClient
import com.droidforge.virtualphone.vm.GuestAdbStatus
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.PendingDownloadState
import com.droidforge.virtualphone.vm.QemuBinaryStatus
import com.droidforge.virtualphone.vm.UbuntuDownloadListener
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.UbuntuDownloadOutcome
import com.droidforge.virtualphone.vm.VirtualDeviceStatus
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import com.droidforge.virtualphone.vm.VmLifecycleState
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.delay

private enum class AndroidStudioTab(val label: String) {
    HOME("Home"),
    CONTROLS("Controls"),
    SETUP("Setup"),
    DIAGNOSTICS("Logs")
}

private enum class UiFeedbackLevel {
    INFO,
    SUCCESS,
    ERROR
}

private data class UiFeedbackBanner(
    val message: String,
    val level: UiFeedbackLevel
)

private val DroidForgeDarkColors = darkColorScheme(
    primary = Color(0xFF4F8CFF),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFF1A325C),
    onPrimaryContainer = Color(0xFFD6E4FF),
    secondary = Color(0xFF22C55E),
    onSecondary = Color(0xFF052E16),
    secondaryContainer = Color(0xFF143D26),
    onSecondaryContainer = Color(0xFFBBF7D0),
    tertiary = Color(0xFFF59E0B),
    onTertiary = Color(0xFF261600),
    background = Color(0xFF0A0F18),
    onBackground = Color(0xFFE6ECF5),
    surface = Color(0xFF121926),
    onSurface = Color(0xFFE6ECF5),
    surfaceVariant = Color(0xFF1B2537),
    onSurfaceVariant = Color(0xFF9FB0C8),
    outline = Color(0xFF2C3A52),
    error = Color(0xFFEF4444),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFF45161B),
    onErrorContainer = Color(0xFFFECACA)
)

class MainActivity : ComponentActivity() {
    private lateinit var vmEngine: GuestVmEngine
    private lateinit var diskManager: DiskImageManager
    private lateinit var downloadManager: UbuntuDownloadManager
    private lateinit var cloudInitGenerator: CloudInitSeedGenerator
    private lateinit var androidGuestManager: AndroidGuestManager
    private lateinit var displayBridge: AndroidDisplayBridge
    private lateinit var guestAdbClient: GuestAdbClient
    private val workerExecutor = Executors.newCachedThreadPool()
    private val importCancelled = AtomicBoolean(false)
    private val downloadPauseRequested = AtomicBoolean(false)
    private val downloadCancelRequested = AtomicBoolean(false)

    private fun extractAssetIfNeeded(assetPath: String, destFile: File, minExpectedBytes: Long = 1024L * 1024L) {
        if (destFile.exists() && destFile.length() >= minExpectedBytes) return
        val tmpFile = File(destFile.parentFile, "\${destFile.name}.tmp")
        try {
            assets.open(assetPath).use { input ->
                tmpFile.outputStream().use { output ->
                    input.copyTo(output)
                    output.flush()
                }
            }
            if (tmpFile.exists() && tmpFile.length() >= minExpectedBytes) {
                if (destFile.exists()) destFile.delete()
                tmpFile.renameTo(destFile)
            } else {
                tmpFile.delete()
            }
        } catch (_: Exception) {
            tmpFile.delete()
        }
    }

    @OptIn(ExperimentalLayoutApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        vmEngine = GuestVmEngine(applicationContext)
        diskManager = DiskImageManager(applicationContext)
        downloadManager = UbuntuDownloadManager(applicationContext)
        cloudInitGenerator = CloudInitSeedGenerator(applicationContext)
        androidGuestManager = AndroidGuestManager(applicationContext)
        displayBridge = AndroidDisplayBridge(vmEngine)
        guestAdbClient = GuestAdbClient(applicationContext)
        extractAssetIfNeeded("qemu/edk2-aarch64-code.fd", File(filesDir, "edk2-aarch64-code.fd"))
        enableEdgeToEdge()

        setContent {
            MaterialTheme(colorScheme = DroidForgeDarkColors) {
                var selectedOs by remember { mutableStateOf(GuestOsType.ANDROID) }
                var activeTab by remember { mutableStateOf(AndroidStudioTab.HOME) }
                var showAdvancedImporters by remember { mutableStateOf(false) }

                var androidReadiness by remember { mutableStateOf<AndroidReadinessReport?>(null) }
                var isInitializingUserdata by remember { mutableStateOf(false) }

                var bootStage by remember { mutableStateOf(AndroidBootStage.OFFLINE) }
                var lifecycleState by remember { mutableStateOf(VmLifecycleState.MISSING_FILES) }
                var lifecycleDetail by remember { mutableStateOf("") }
                var displayStats by remember { mutableStateOf(DisplayStats()) }
                var pendingImportType by remember { mutableStateOf<AndroidComponentType?>(null) }
                var androidTextInput by remember { mutableStateOf("") }
                var showAndroidDownloadDialog by remember { mutableStateOf(false) }
                var showVerifiedBundleDialog by remember { mutableStateOf(false) }
                var dlTargetType by remember { mutableStateOf(AndroidComponentType.KERNEL) }
                var dlUrlInput by remember { mutableStateOf("") }
                var dlShaInput by remember { mutableStateOf("") }
                var isVerifyingAndroidFiles by remember { mutableStateOf(false) }

                var isProcessAlive by remember { mutableStateOf(false) }
                var isGuestRunning by remember { mutableStateOf(false) }
                var isVmTransitioning by remember { mutableStateOf(false) }
                var isQueryingQmp by remember { mutableStateOf(false) }
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }
                var feedbackBanner by remember { mutableStateOf<UiFeedbackBanner?>(null) }

                var binaryStatus by remember { mutableStateOf<QemuBinaryStatus>(QemuBinaryStatus.Checking) }
                var diskStatus by remember { mutableStateOf<DiskStatus>(diskManager.resolveActiveDisk()) }

                var isImporting by remember { mutableStateOf(false) }
                var importFileName by remember { mutableStateOf("") }
                var importCopiedBytes by remember { mutableLongStateOf(0L) }
                var importTotalBytes by remember { mutableLongStateOf(-1L) }

                var isDownloading by remember { mutableStateOf(false) }
                var downloadProgress by remember {
                    mutableStateOf(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L))
                }
                var pendingDownload by remember { mutableStateOf<PendingDownloadState?>(downloadManager.getPendingDownloadState()) }

                val runtimeAbi = remember { vmEngine.getRuntimeAbi() }
                val is64BitHost = remember { vmEngine.isHost64Bit() }
                var androidHostCompat by remember {
                    mutableStateOf(
                        vmEngine.evaluateAndroidHostCompatibility(
                            requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                            storageDir = androidGuestManager.getPaths().baseDir
                        )
                    )
                }

                val uiPrefs = remember { getSharedPreferences("droidforge_vm_ui_prefs", Context.MODE_PRIVATE) }
                val supportedCpuCounts = remember(is64BitHost) {
                    GuestVmEngine.availableCpuCountsForHost(is64BitHost)
                }
                val supportedRamOptions = remember(androidHostCompat) {
                    GuestVmEngine.availableRamOptionsForHost(androidHostCompat)
                }

                var selectedCores by remember {
                    val saved = uiPrefs.getInt("cpu_cores", if (is64BitHost) 4 else 2)
                    mutableIntStateOf(
                        if (saved in supportedCpuCounts) saved else supportedCpuCounts.last()
                    )
                }
                var selectedRamMb by remember {
                    val fallbackRam = supportedRamOptions.firstOrNull() ?: GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB
                    val saved = uiPrefs.getInt("ram_mb", androidHostCompat.recommendedRamMb.takeIf { it in supportedRamOptions } ?: fallbackRam)
                    mutableIntStateOf(if (saved in supportedRamOptions) saved else fallbackRam)
                }
                var selectedUserdataGb by remember {
                    mutableIntStateOf(uiPrefs.getInt("userdata_gb", AndroidGuestManager.DEFAULT_USERDATA_SIZE_GB).coerceIn(2, 64))
                }
                var selectedResolution by remember {
                    val savedName = uiPrefs.getString("display_resolution", AndroidDisplayResolution.HD_720X1280.name)
                    val initialRes = AndroidDisplayResolution.entries.firstOrNull { it.name == savedName }
                        ?: AndroidDisplayResolution.HD_720X1280
                    mutableStateOf(
                        if (androidHostCompat.canLaunch && !initialRes.isSupportedOn(androidHostCompat, selectedRamMb)) {
                            AndroidDisplayResolution.HD_720X1280
                        } else {
                            initialRes
                        }
                    )
                }

                var adbStatus by remember {
                    mutableStateOf(
                        GuestAdbStatus(
                            connected = false,
                            bootCompleted = false,
                            abiList = emptyList(),
                            installedPackages = emptyList(),
                            detail = "ADB offline until Android guest finishes booting."
                        )
                    )
                }
                var isInstallingApk by remember { mutableStateOf(false) }
                var isQueryingAdb by remember { mutableStateOf(false) }
                var launchingPackageName by remember { mutableStateOf<String?>(null) }
                var copyLogStatus by remember { mutableStateOf("") }

                val kernelPath = File(filesDir, "vmlinuz-arm64").absolutePath
                val initrdPath = File(filesDir, "initrd-arm64").absolutePath
                val biosPath = File(filesDir, "edk2-aarch64-code.fd").absolutePath

                fun appendLog(line: String, isError: Boolean = false) {
                    runOnUiThread {
                        logs.add(0, if (isError) "[ERR] $line" else line)
                        if (logs.size > 300) logs.removeAt(logs.lastIndex)
                    }
                }

                fun setFeedback(message: String, level: UiFeedbackLevel) {
                    runOnUiThread {
                        feedbackBanner = UiFeedbackBanner(message, level)
                    }
                }

                fun syncLifecycleFromReadiness(report: AndroidReadinessReport) {
                    if (isProcessAlive) return
                    lifecycleState = when (report.state) {
                        AndroidReadinessState.READY_TO_BOOT -> VmLifecycleState.STOPPED
                        AndroidReadinessState.INCOMPATIBLE_FILES -> {
                            lifecycleDetail = report.incompatibleReasons.firstOrNull() ?: report.summary
                            VmLifecycleState.ERROR
                        }
                        AndroidReadinessState.VERIFYING_FILES -> VmLifecycleState.VERIFYING_FILES
                        AndroidReadinessState.MISSING_FILES,
                        AndroidReadinessState.USERDATA_REQUIRED -> VmLifecycleState.MISSING_FILES
                    }
                }

                // Keep SurfaceView geometry synchronized with configured resolution before launch
                LaunchedEffect(selectedResolution) {
                    displayBridge.setPreferredResolution(selectedResolution.width, selectedResolution.height)
                }

                // Keep resolution supported if selected RAM drops below FHD threshold
                LaunchedEffect(selectedRamMb, androidHostCompat) {
                    if (androidHostCompat.canLaunch && !selectedResolution.isSupportedOn(androidHostCompat, selectedRamMb)) {
                        val fallback = AndroidDisplayResolution.entries.firstOrNull {
                            it.isSupportedOn(androidHostCompat, selectedRamMb)
                        } ?: AndroidDisplayResolution.HD_720X1280
                        selectedResolution = fallback
                        uiPrefs.edit().putString("display_resolution", fallback.name).apply()
                    }
                }

                // Genuine ADB boot_completed background check so Controls unlock accurately once Android is booted
                LaunchedEffect(selectedOs, isProcessAlive, bootStage) {
                    if (selectedOs == GuestOsType.ANDROID && isProcessAlive && !isGuestRunning) {
                        while (isProcessAlive && !isGuestRunning) {
                            delay(4000L)
                            if (!isProcessAlive || isGuestRunning) break
                            if (bootStage.ordinal >= AndroidBootStage.QMP_CONNECTED.ordinal) {
                                workerExecutor.execute {
                                    val probed = guestAdbClient.probeGuestStatus()
                                    runOnUiThread {
                                        adbStatus = probed
                                        if (probed.bootCompleted && isProcessAlive) {
                                            isGuestRunning = true
                                            bootStage = AndroidBootStage.SYSTEM_READY
                                            lifecycleState = VmLifecycleState.RUNNING
                                            lifecycleDetail = "Android boot completed (ADB verified)"
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                val listener = remember {
                    object : VmEventListener {
                        override fun onOutput(line: String, isError: Boolean) {
                            appendLog(line, isError)
                        }

                        override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                            runOnUiThread {
                                isProcessAlive = running
                                isVmTransitioning = false
                                if (!running) {
                                    isGuestRunning = false
                                    displayBridge.stop()
                                    adbStatus = GuestAdbStatus(
                                        connected = false,
                                        bootCompleted = false,
                                        abiList = emptyList(),
                                        installedPackages = emptyList(),
                                        detail = "ADB offline (Virtual phone powered off)."
                                    )
                                }
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=$exitCode)")
                                    if (logs.size > 300) logs.removeAt(logs.lastIndex)
                                    if (exitCode != 0 && selectedOs == GuestOsType.ANDROID) {
                                        feedbackBanner = UiFeedbackBanner(
                                            "Virtual phone stopped with error code $exitCode. Check Diagnostics for details.",
                                            UiFeedbackLevel.ERROR
                                        )
                                    }
                                }
                            }
                        }

                        override fun onGuestConfirmed(pid: Int, qmpSummary: String?) {
                            runOnUiThread {
                                if (selectedOs == GuestOsType.UBUNTU && isProcessAlive && activePid == pid) {
                                    isGuestRunning = true
                                    isVmTransitioning = false
                                }
                            }
                        }

                        override fun onBootStageChanged(stage: AndroidBootStage, detail: String) {
                            runOnUiThread {
                                bootStage = stage
                                if (stage == AndroidBootStage.SYSTEM_READY) {
                                    isGuestRunning = true
                                    isVmTransitioning = false
                                    feedbackBanner = UiFeedbackBanner(
                                        "Android ARM64 Virtual Phone is running.",
                                        UiFeedbackLevel.SUCCESS
                                    )
                                } else if (stage == AndroidBootStage.BOOT_FAILED) {
                                    isGuestRunning = false
                                    isVmTransitioning = false
                                    feedbackBanner = UiFeedbackBanner("Boot failed: $detail", UiFeedbackLevel.ERROR)
                                } else if (stage == AndroidBootStage.OFFLINE) {
                                    isGuestRunning = false
                                    isVmTransitioning = false
                                }
                                appendLog("[STAGE: \${stage.name}] $detail", isError = (stage == AndroidBootStage.BOOT_FAILED))
                            }
                            if (stage == AndroidBootStage.SYSTEM_READY) {
                                workerExecutor.execute {
                                    val probedAdb = guestAdbClient.probeGuestStatus()
                                    runOnUiThread { adbStatus = probedAdb }
                                    appendLog("[ADB] \${probedAdb.detail}", isError = !probedAdb.connected)
                                }
                            }
                        }

                        override fun onLifecycleStateChanged(state: VmLifecycleState, detail: String) {
                            runOnUiThread {
                                lifecycleState = state
                                lifecycleDetail = detail
                                isGuestRunning = (state == VmLifecycleState.RUNNING)
                                if (state == VmLifecycleState.ERROR) {
                                    isVmTransitioning = false
                                    feedbackBanner = UiFeedbackBanner(detail, UiFeedbackLevel.ERROR)
                                }
                            }
                        }
                    }
                }

                val guestApkPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    if (!isProcessAlive || !isGuestRunning) {
                        val msg = "Start Android Virtual Phone and wait for boot completion before installing APKs."
                        appendLog("[ADB ERR] $msg", isError = true)
                        setFeedback(msg, UiFeedbackLevel.ERROR)
                        return@rememberLauncherForActivityResult
                    }
                    isInstallingApk = true
                    setFeedback("Inspecting & installing APK via ADB...", UiFeedbackLevel.INFO)
                    appendLog("[ADB] Inspecting & installing selected APK inside Android guest VM...")
                    workerExecutor.execute {
                        try {
                            val outcome = guestAdbClient.installApkFromUri(uri) { statusLine ->
                                appendLog("[ADB] $statusLine")
                            }
                            val refreshed = if (outcome.success) guestAdbClient.probeGuestStatus() else null
                            runOnUiThread {
                                isInstallingApk = false
                                if (refreshed != null) adbStatus = refreshed
                                appendLog(
                                    if (outcome.success) "[ADB OK] \${outcome.message}" else "[ADB ERR] \${outcome.message}",
                                    isError = !outcome.success
                                )
                                setFeedback(
                                    outcome.message,
                                    if (outcome.success) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.ERROR
                                )
                            }
                        } catch (t: Throwable) {
                            runOnUiThread {
                                isInstallingApk = false
                                val err = "APK install failed: \${t.message}"
                                appendLog("[ADB ERR] $err", isError = true)
                                setFeedback(err, UiFeedbackLevel.ERROR)
                            }
                        }
                    }
                }

                val androidImportPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    val target = pendingImportType ?: return@rememberLauncherForActivityResult
                    importCancelled.set(false)
                    isImporting = true
                    isVerifyingAndroidFiles = true
                    lifecycleState = VmLifecycleState.VERIFYING_FILES
                    importFileName = target.displayName
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    setFeedback("Importing & verifying \${target.displayName}...", UiFeedbackLevel.INFO)
                    appendLog("[IMPORT] Importing & validating \${target.displayName} from SAF URI: $uri")
                    workerExecutor.execute {
                        val res = androidGuestManager.importComponentFromUri(
                            uri,
                            target,
                            object : DiskImportListener {
                                override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                                    runOnUiThread {
                                        importCopiedBytes = bytesCopied
                                        importTotalBytes = totalBytes
                                    }
                                }
                            },
                            importCancelled
                        )
                        val report = androidGuestManager.evaluateReadiness()
                        runOnUiThread {
                            isImporting = false
                            isVerifyingAndroidFiles = false
                            androidReadiness = report
                            syncLifecycleFromReadiness(report)
                            if (res.isSuccess) {
                                val okMsg = "Imported \${target.displayName} (\${DiskImageManager.formatBytes(res.getOrThrow().length())})."
                                appendLog("[ANDROID] $okMsg -> \${res.getOrThrow().name}")
                                setFeedback(okMsg, UiFeedbackLevel.SUCCESS)
                            } else {
                                val errMsg = "Rejected \${target.displayName}: \${res.exceptionOrNull()?.message}"
                                appendLog("[ANDROID ERR] $errMsg", isError = true)
                                setFeedback(errMsg, UiFeedbackLevel.ERROR)
                            }
                        }
                    }
                }

                val androidBundlePickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenMultipleDocuments()
                ) { uris: List<Uri> ->
                    if (uris.isEmpty()) return@rememberLauncherForActivityResult
                    importCancelled.set(false)
                    isImporting = true
                    isVerifyingAndroidFiles = true
                    lifecycleState = VmLifecycleState.VERIFYING_FILES
                    importFileName = "Android Guest Bundle (\${uris.size} file\${if (uris.size == 1) "" else "s"})"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    setFeedback("Verifying complete Android Guest Bundle...", UiFeedbackLevel.INFO)
                    appendLog("[BUNDLE] Verifying \${uris.size} selected Android bundle file(s)...")
                    workerExecutor.execute {
                        val bundleResult = androidGuestManager.importBundleFromUris(
                            uris,
                            object : DiskImportListener {
                                override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                                    runOnUiThread {
                                        importFileName = fileName
                                        importCopiedBytes = bytesCopied
                                        importTotalBytes = totalBytes
                                    }
                                }
                            },
                            importCancelled
                        )
                        val report = androidGuestManager.evaluateReadiness()
                        runOnUiThread {
                            isImporting = false
                            isVerifyingAndroidFiles = false
                            androidReadiness = report
                            syncLifecycleFromReadiness(report)
                            bundleResult.imported.forEach { (type, summaryText) ->
                                appendLog("[BUNDLE OK] \${type.fileName}: $summaryText")
                            }
                            bundleResult.rejected.forEach { (file, reason) ->
                                appendLog("[BUNDLE REJECTED] $file: $reason", isError = true)
                            }
                            if (bundleResult.rejected.isEmpty() && bundleResult.imported.isNotEmpty()) {
                                setFeedback(
                                    "Bundle imported (\${bundleResult.imported.size} verified component(s)).",
                                    UiFeedbackLevel.SUCCESS
                                )
                            } else if (bundleResult.rejected.isNotEmpty()) {
                                setFeedback(
                                    bundleResult.rejected.first().second,
                                    UiFeedbackLevel.ERROR
                                )
                            }
                        }
                    }
                }

                // Real startup verification of QEMU binary execution, disk state, and Android bundle state
                LaunchedEffect(Unit) {
                    displayBridge.statsListener = object : DisplayStatsListener {
                        override fun onStatsUpdated(stats: DisplayStats) {
                            displayStats = stats
                        }
                    }
                    workerExecutor.execute {
                        val probed = vmEngine.probeQemuBinary()
                        val resolvedDisk = diskManager.resolveActiveDisk()
                        val pending = downloadManager.getPendingDownloadState()
                        val aReadiness = androidGuestManager.evaluateReadiness()
                        val aHostCompat = vmEngine.evaluateAndroidHostCompatibility(
                            requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                            storageDir = androidGuestManager.getPaths().baseDir
                        )
                        runOnUiThread {
                            binaryStatus = probed
                            diskStatus = resolvedDisk
                            pendingDownload = pending
                            androidReadiness = aReadiness
                            androidHostCompat = aHostCompat
                            syncLifecycleFromReadiness(aReadiness)
                        }
                        when (probed) {
                            is QemuBinaryStatus.Ready ->
                                appendLog("[HOST] Verified QEMU execution: \${probed.versionBanner}")
                            is QemuBinaryStatus.Failed ->
                                appendLog("QEMU binary verification failed ($runtimeAbi): \${probed.reason}", isError = true)
                            QemuBinaryStatus.Checking -> Unit
                        }
                        when (resolvedDisk) {
                            is DiskStatus.Ready ->
                                appendLog(
                                    "[DISK] Verified \${resolvedDisk.displayName} " +
                                        "(\${DiskImageManager.formatBytes(resolvedDisk.fileSizeBytes)}, " +
                                        "QCOW2 v\${resolvedDisk.qcow2Version}) at \${resolvedDisk.path}"
                                )
                            is DiskStatus.Invalid ->
                                appendLog("Ubuntu disk invalid (\${resolvedDisk.displayName}): \${resolvedDisk.reason}", isError = true)
                            DiskStatus.Missing -> Unit
                        }
                        if (pending != null) {
                            val totalDesc = if (pending.totalBytes > 0L) DiskImageManager.formatBytes(pending.totalBytes) else "unknown"
                            appendLog(
                                "[DOWNLOAD] Saved partial Ubuntu image: \${DiskImageManager.formatBytes(pending.bytesDownloaded)} / $totalDesc."
                            )
                        }
                    }
                }

                val importPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) {
                        appendLog("[DISK] Ubuntu disk selection cancelled.")
                        return@rememberLauncherForActivityResult
                    }
                    if (isProcessAlive || isImporting || isDownloading) {
                        setFeedback("Cannot import Ubuntu disk while VM or transfer is active.", UiFeedbackLevel.ERROR)
                        return@rememberLauncherForActivityResult
                    }

                    importCancelled.set(false)
                    isImporting = true
                    importFileName = uri.lastPathSegment?.substringAfterLast('/') ?: "ubuntu.qcow2"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    setFeedback("Importing Ubuntu QCOW2 image...", UiFeedbackLevel.INFO)
                    appendLog("[DISK] Copying Ubuntu image via Storage Access Framework...")

                    workerExecutor.execute {
                        val result = diskManager.importFromUri(
                            uri = uri,
                            listener = object : DiskImportListener {
                                override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                                    runOnUiThread {
                                        importFileName = fileName
                                        importCopiedBytes = bytesCopied
                                        importTotalBytes = totalBytes
                                    }
                                }
                            },
                            cancelled = importCancelled
                        )

                        runOnUiThread {
                            isImporting = false
                            result.onSuccess { ready ->
                                diskStatus = ready
                                val msg = "Ubuntu disk ready (\${DiskImageManager.formatBytes(ready.fileSizeBytes)}, QCOW2 v\${ready.qcow2Version})."
                                appendLog("[DISK] $msg -> \${ready.path}")
                                setFeedback(msg, UiFeedbackLevel.SUCCESS)
                            }.onFailure { err ->
                                diskStatus = diskManager.resolveActiveDisk()
                                val msg = "Ubuntu disk import failed: \${err.message ?: "Unknown error"}"
                                appendLog(msg, isError = true)
                                setFeedback(msg, UiFeedbackLevel.ERROR)
                            }
                        }
                    }
                }

                fun startUbuntuDownload() {
                    if (isProcessAlive || isImporting || isDownloading) return
                    downloadPauseRequested.set(false)
                    downloadCancelRequested.set(false)
                    isDownloading = true
                    downloadProgress = DownloadProgress(
                        phase = DownloadPhase.FETCHING_METADATA,
                        bytesDownloaded = pendingDownload?.bytesDownloaded ?: 0L,
                        totalBytes = pendingDownload?.totalBytes ?: -1L,
                        speedBytesPerSec = 0L,
                        etaSeconds = -1L
                    )
                    setFeedback("Downloading Ubuntu Server 24.04 ARM64 image...", UiFeedbackLevel.INFO)
                    appendLog("[DOWNLOAD] Requesting official Ubuntu 24.04 ARM64 image from \${UbuntuDownloadManager.CANONICAL_BASE_URL}")

                    workerExecutor.execute {
                        val outcome = downloadManager.downloadAndVerify(
                            listener = object : UbuntuDownloadListener {
                                override fun onProgress(progress: DownloadProgress) {
                                    runOnUiThread { downloadProgress = progress }
                                }
                            },
                            pauseRequested = downloadPauseRequested,
                            cancelRequested = downloadCancelRequested
                        )

                        runOnUiThread {
                            isDownloading = false
                            when (outcome) {
                                is UbuntuDownloadOutcome.Completed -> {
                                    pendingDownload = null
                                    diskStatus = outcome.diskStatus
                                    val ok = "Verified Ubuntu 24.04 QCOW2 (\${DiskImageManager.formatBytes(outcome.diskStatus.fileSizeBytes)})."
                                    appendLog("[DOWNLOAD] $ok sha256=\${outcome.verifiedSha256.take(16)}...")
                                    setFeedback(ok, UiFeedbackLevel.SUCCESS)
                                }
                                is UbuntuDownloadOutcome.Paused -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    val totalText = if (outcome.totalBytes > 0L) DiskImageManager.formatBytes(outcome.totalBytes) else "unknown"
                                    val msg = "Ubuntu download paused at \${DiskImageManager.formatBytes(outcome.bytesDownloaded)} / $totalText."
                                    appendLog("[DOWNLOAD] $msg")
                                    setFeedback(msg, UiFeedbackLevel.INFO)
                                }
                                UbuntuDownloadOutcome.Cancelled -> {
                                    pendingDownload = null
                                    diskStatus = diskManager.resolveActiveDisk()
                                    appendLog("[DOWNLOAD] Cancelled and partial file removed.")
                                    setFeedback("Ubuntu download cancelled.", UiFeedbackLevel.INFO)
                                }
                                is UbuntuDownloadOutcome.Failed -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    diskStatus = diskManager.resolveActiveDisk()
                                    val msg = "Ubuntu download failed: \${outcome.reason}"
                                    appendLog(msg, isError = true)
                                    setFeedback(msg, UiFeedbackLevel.ERROR)
                                }
                            }
                        }
                    }
                }

                fun buildAndroidVmConfig(): VmLaunchConfig {
                    val paths = androidGuestManager.getPaths()
                    val report = androidReadiness
                    val effectiveProfile = report?.bootProfile ?: AndroidBootProfile.DIRECT_KERNEL
                    val launchRamMb = if (is64BitHost) {
                        selectedRamMb.coerceAtLeast(GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB)
                    } else {
                        GuestVmEngine.MAX_ARM32_HOST_RAM_MB
                    }
                    return VmLaunchConfig(
                        name = "DroidForge-Android-ARM64",
                        osType = GuestOsType.ANDROID,
                        cpuCores = selectedCores,
                        ramMb = launchRamMb,
                        androidConfig = AndroidGuestLaunchConfig(
                            bootProfile = effectiveProfile,
                            biosPath = biosPath,
                            efiVarsPath = if (paths.efiVarsFile.exists()) paths.efiVarsFile.absolutePath else null,
                            uefiSystemDiskPath = if (paths.uefiSystemDiskFile.exists()) paths.uefiSystemDiskFile.absolutePath else null,
                            kernelPath = if (paths.kernelFile.exists()) paths.kernelFile.absolutePath else "",
                            initrdPath = if (paths.initrdFile.exists()) paths.initrdFile.absolutePath else null,
                            systemDiskPath = if (paths.systemDiskFile.exists()) paths.systemDiskFile.absolutePath else "",
                            systemDiskFormat = if (paths.systemDiskFile.name.endsWith(".qcow2")) "qcow2" else "raw",
                            vendorDiskPath = if (paths.vendorDiskFile.exists()) paths.vendorDiskFile.absolutePath else null,
                            vendorDiskFormat = if (paths.vendorDiskFile.name.endsWith(".qcow2")) "qcow2" else "raw",
                            dtbPath = if (paths.dtbFile.exists()) paths.dtbFile.absolutePath else null,
                            userdataDiskPath = if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.absolutePath else null,
                            kernelAppend = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
                            displayWidth = selectedResolution.width,
                            displayHeight = selectedResolution.height,
                            enableVirtioGpu = true,
                            enableVirtioInput = true
                        )
                    )
                }

                val isBusyStorage = isImporting || isDownloading || isInitializingUserdata || isVerifyingAndroidFiles
                val deviceStatus = GuestVmEngine.resolveVirtualDeviceStatus(
                    isProcessAlive = isProcessAlive,
                    isGuestRunning = isGuestRunning,
                    lifecycleState = lifecycleState,
                    bootStage = bootStage,
                    hostCompatible = androidHostCompat.canLaunch,
                    readiness = androidReadiness
                )
                val controlsEnabled = GuestVmEngine.areAndroidGuestControlsEnabled(
                    isProcessAlive = isProcessAlive,
                    isGuestRunning = isGuestRunning,
                    lifecycleState = lifecycleState,
                    bootStage = bootStage,
                    adbBootCompleted = adbStatus.bootCompleted
                )

                val binaryShortLabel = when (val b = binaryStatus) {
                    QemuBinaryStatus.Checking -> "QEMU Checking"
                    is QemuBinaryStatus.Ready -> "QEMU 9.1 Ready"
                    is QemuBinaryStatus.Failed -> "QEMU Unavailable"
                }
                val binaryHealthy = binaryStatus is QemuBinaryStatus.Ready

                Scaffold(
                    containerColor = MaterialTheme.colorScheme.background
                ) { innerPadding ->
                    Column(
                        modifier = Modifier
                            .padding(innerPadding)
                            .fillMaxSize()
                            .padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        // Top App Bar: Brand Identity + Compact QEMU Pill
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "DroidForge Pro",
                                    style = MaterialTheme.typography.titleLarge,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = if (selectedOs == GuestOsType.ANDROID) {
                                        "ARM64 Virtual Smartphone"
                                    } else {
                                        "Ubuntu Server 24.04 ARM64"
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Surface(
                                shape = RoundedCornerShape(20.dp),
                                color = if (binaryHealthy) Color(0xFF143D26) else MaterialTheme.colorScheme.surfaceVariant,
                                border = BorderStroke(1.dp, if (binaryHealthy) Color(0xFF22C55E).copy(alpha = 0.5f) else MaterialTheme.colorScheme.outline)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(
                                                when (binaryStatus) {
                                                    is QemuBinaryStatus.Ready -> Color(0xFF22C55E)
                                                    is QemuBinaryStatus.Failed -> Color(0xFFEF4444)
                                                    QemuBinaryStatus.Checking -> Color(0xFFF59E0B)
                                                }
                                            )
                                    )
                                    Text(
                                        text = binaryShortLabel,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Medium
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        // OS Switcher: Primary = Virtual Phone (Android ARM64), Secondary = Ubuntu Server 24.04
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                        ) {
                            Row(
                                modifier = Modifier.padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                val switchAllowed = !isProcessAlive && !isVmTransitioning && !isBusyStorage
                                val isAndroidSelected = selectedOs == GuestOsType.ANDROID
                                Surface(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable(enabled = switchAllowed && !isAndroidSelected) {
                                            selectedOs = GuestOsType.ANDROID
                                            workerExecutor.execute {
                                                val r = androidGuestManager.evaluateReadiness()
                                                val hc = vmEngine.evaluateAndroidHostCompatibility(
                                                    requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                                                    storageDir = androidGuestManager.getPaths().baseDir
                                                )
                                                runOnUiThread {
                                                    androidReadiness = r
                                                    androidHostCompat = hc
                                                    syncLifecycleFromReadiness(r)
                                                }
                                            }
                                        },
                                    color = if (isAndroidSelected) MaterialTheme.colorScheme.primary else Color.Transparent,
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Box(
                                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 6.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = "Android ARM64",
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = if (isAndroidSelected) FontWeight.SemiBold else FontWeight.Normal,
                                            color = if (isAndroidSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                Surface(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable(enabled = switchAllowed && isAndroidSelected) {
                                            selectedOs = GuestOsType.UBUNTU
                                        },
                                    color = if (!isAndroidSelected) MaterialTheme.colorScheme.primary else Color.Transparent,
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Box(
                                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 6.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = "Ubuntu 24.04",
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = if (!isAndroidSelected) FontWeight.SemiBold else FontWeight.Normal,
                                            color = if (!isAndroidSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }

                        // Action Feedback Banner (concise single-bar outcome / errors)
                        feedbackBanner?.let { banner ->
                            Spacer(modifier = Modifier.height(8.dp))
                            val bg = when (banner.level) {
                                UiFeedbackLevel.SUCCESS -> Color(0xFF143D26)
                                UiFeedbackLevel.ERROR -> MaterialTheme.colorScheme.errorContainer
                                UiFeedbackLevel.INFO -> MaterialTheme.colorScheme.primaryContainer
                            }
                            val border = when (banner.level) {
                                UiFeedbackLevel.SUCCESS -> Color(0xFF22C55E).copy(alpha = 0.6f)
                                UiFeedbackLevel.ERROR -> MaterialTheme.colorScheme.error.copy(alpha = 0.6f)
                                UiFeedbackLevel.INFO -> MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)
                            }
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                color = bg,
                                border = BorderStroke(1.dp, border)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = banner.message,
                                        modifier = Modifier.weight(1f),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                    Text(
                                        text = "Dismiss",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.clickable { feedbackBanner = null }
                                    )
                                }
                            }
                        }

                        // Active Download / Import Transfer Progress (visible regardless of tab so user always sees real progress)
                        if (isDownloading || isImporting) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f))
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (isDownloading) {
                                        val p = downloadProgress
                                        val hasRatio = p.totalBytes > 0L && (p.phase == DownloadPhase.DOWNLOADING || p.phase == DownloadPhase.VERIFYING_SHA256)
                                        if (hasRatio) {
                                            val frac = (p.bytesDownloaded.toFloat() / p.totalBytes.toFloat()).coerceIn(0f, 1f)
                                            LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth())
                                            val detail = if (p.phase == DownloadPhase.VERIFYING_SHA256) {
                                                "Verifying SHA-256 (\${(frac * 100).toInt()}%)"
                                            } else {
                                                val spd = if (p.speedBytesPerSec > 0L) "\${DiskImageManager.formatBytes(p.speedBytesPerSec)}/s" else "--"
                                                val eta = UbuntuDownloadManager.formatDuration(p.etaSeconds)
                                                "\${DiskImageManager.formatBytes(p.bytesDownloaded)} / \${DiskImageManager.formatBytes(p.totalBytes)} · $spd · ETA $eta"
                                            }
                                            Text(text = detail, style = MaterialTheme.typography.bodySmall)
                                        } else {
                                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                            Text(
                                                text = when (p.phase) {
                                                    DownloadPhase.FETCHING_METADATA -> "Connecting & checking remote metadata..."
                                                    DownloadPhase.DOWNLOADING -> "Downloading: \${DiskImageManager.formatBytes(p.bytesDownloaded)}"
                                                    DownloadPhase.VERIFYING_SHA256 -> "Verifying SHA-256 integrity..."
                                                    DownloadPhase.VERIFYING_QCOW2 -> "Extracting & verifying guest images..."
                                                },
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(
                                                onClick = { downloadPauseRequested.set(true) },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                            ) { Text("Pause") }
                                            TextButton(
                                                onClick = { downloadCancelRequested.set(true) },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                            ) { Text("Cancel") }
                                        }
                                    } else {
                                        if (importTotalBytes > 0L) {
                                            val frac = (importCopiedBytes.toFloat() / importTotalBytes.toFloat()).coerceIn(0f, 1f)
                                            LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth())
                                            Text(
                                                text = "Importing $importFileName: \${DiskImageManager.formatBytes(importCopiedBytes)} / \${DiskImageManager.formatBytes(importTotalBytes)} (\${(frac * 100).toInt()}%)",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        } else {
                                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                            Text(
                                                text = "Verifying $importFileName (\${DiskImageManager.formatBytes(importCopiedBytes)})...",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        }
                                        TextButton(
                                            onClick = { importCancelled.set(true) },
                                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp)
                                        ) { Text("Cancel Import") }
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        if (selectedOs == GuestOsType.ANDROID) {
                            // Clean 4-Tab Section Switcher keeping Home clutter-free
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                AndroidStudioTab.entries.forEach { tab ->
                                    val selected = activeTab == tab
                                    Surface(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable { activeTab = tab },
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                                        border = BorderStroke(
                                            1.dp,
                                            if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                                        )
                                    ) {
                                        Box(
                                            modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                text = tab.label,
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1
                                            )
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            when (activeTab) {
                                AndroidStudioTab.HOME -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        // Derived in outer Home Column scope so both the Virtual Phone Card and Display Preview read the same validated state
                                        val filesShortStatus = AndroidGuestManager.formatFilesShortStatus(
                                            readiness = androidReadiness,
                                            isDownloading = isDownloading,
                                            isVerifying = isVerifyingAndroidFiles,
                                            isImporting = isImporting,
                                            isInitializingUserdata = isInitializingUserdata
                                        )

                                        // 1. Virtual Phone Card
                                        val statusBadgeBg = when (deviceStatus) {
                                            VirtualDeviceStatus.RUNNING -> Color(0xFF143D26)
                                            VirtualDeviceStatus.STARTING -> Color(0xFF3F2B07)
                                            VirtualDeviceStatus.ERROR -> MaterialTheme.colorScheme.errorContainer
                                            VirtualDeviceStatus.STOPPED -> MaterialTheme.colorScheme.primaryContainer
                                            VirtualDeviceStatus.NOT_CREATED,
                                            VirtualDeviceStatus.NOT_READY -> MaterialTheme.colorScheme.surfaceVariant
                                        }
                                        val statusBadgeFg = when (deviceStatus) {
                                            VirtualDeviceStatus.RUNNING -> Color(0xFF4ADE80)
                                            VirtualDeviceStatus.STARTING -> Color(0xFFFBBF24)
                                            VirtualDeviceStatus.ERROR -> Color(0xFFF87171)
                                            VirtualDeviceStatus.STOPPED -> Color(0xFF93C5FD)
                                            VirtualDeviceStatus.NOT_CREATED,
                                            VirtualDeviceStatus.NOT_READY -> MaterialTheme.colorScheme.onSurfaceVariant
                                        }

                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(
                                                            text = "Android ARM64 Phone",
                                                            style = MaterialTheme.typography.titleMedium,
                                                            fontWeight = FontWeight.SemiBold
                                                        )
                                                        Text(
                                                            text = when (androidReadiness?.bootProfile) {
                                                                AndroidBootProfile.UEFI_DISK -> "LineageOS 24.0 ARM64 (UEFI GPT)"
                                                                AndroidBootProfile.DIRECT_KERNEL -> "Direct Kernel ARM64"
                                                                else -> "No Android guest image installed"
                                                            },
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                        )
                                                    }
                                                    Surface(
                                                        shape = RoundedCornerShape(16.dp),
                                                        color = statusBadgeBg
                                                    ) {
                                                        Text(
                                                            text = deviceStatus.label,
                                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                            style = MaterialTheme.typography.labelMedium,
                                                            fontWeight = FontWeight.Bold,
                                                            color = statusBadgeFg
                                                        )
                                                    }
                                                }

                                                // Concise CPU / RAM / Storage / Display summary tiles
                                                val displayRamSummary = if (is64BitHost) {
                                                    "\${selectedRamMb} MB"
                                                } else {
                                                    "Max \${GuestVmEngine.MAX_ARM32_HOST_RAM_MB} MB"
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    SpecMetricTile("CPU", "$selectedCores vCPU", Modifier.weight(1f))
                                                    SpecMetricTile("RAM", displayRamSummary, Modifier.weight(1f))
                                                    SpecMetricTile("Storage", "$selectedUserdataGb GB", Modifier.weight(1f))
                                                    SpecMetricTile("Screen", "\${selectedResolution.width}×\${selectedResolution.height}", Modifier.weight(1f))
                                                }

                                                // Concise Android System Files status row
                                                Text(
                                                    text = "System Files: $filesShortStatus",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = if (androidReadiness?.state == AndroidReadinessState.INCOMPATIBLE_FILES) {
                                                        MaterialTheme.colorScheme.error
                                                    } else if (androidReadiness?.isBootable == true) {
                                                        Color(0xFF4ADE80)
                                                    } else {
                                                        MaterialTheme.colorScheme.onSurfaceVariant
                                                    }
                                                )

                                                // Clear Host Compatibility Gate notice when blocked (e.g. armeabi-v7a 32-bit host)
                                                if (!androidHostCompat.canLaunch) {
                                                    Surface(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        shape = RoundedCornerShape(10.dp),
                                                        color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.7f),
                                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.5f))
                                                    ) {
                                                        Text(
                                                            text = "Device Compatibility Gate: \${androidHostCompat.reason}",
                                                            modifier = Modifier.padding(10.dp),
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = MaterialTheme.colorScheme.onErrorContainer
                                                        )
                                                    }
                                                }

                                                // Primary Start / Stop / Restart Action Buttons
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    val canStart = androidHostCompat.canLaunch &&
                                                        !isProcessAlive &&
                                                        !isVmTransitioning &&
                                                        !isBusyStorage &&
                                                        (androidReadiness?.isBootable == true)
                                                    Button(
                                                        modifier = Modifier.weight(1.3f),
                                                        enabled = canStart,
                                                        onClick = {
                                                            isVmTransitioning = true
                                                            val vmCfg = buildAndroidVmConfig()
                                                            setFeedback("Starting Android ARM64 Virtual Phone...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                appendLog(
                                                                    "[ANDROID] Launching \${vmCfg.androidConfig?.bootProfile?.displayName} " +
                                                                        "(\${vmCfg.cpuCores} vCPU, \${vmCfg.ramMb}M RAM, \${selectedResolution.width}x\${selectedResolution.height})"
                                                                )
                                                                val resPid = vmEngine.startVirtualMachine(vmCfg, listener)
                                                                if (resPid <= 0) {
                                                                    runOnUiThread { isVmTransitioning = false }
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(
                                                            when {
                                                                !androidHostCompat.canLaunch -> "Unsupported Host"
                                                                isVmTransitioning && !isProcessAlive -> "Starting..."
                                                                else -> "Start"
                                                            },
                                                            maxLines = 1
                                                        )
                                                    }

                                                    Button(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = isProcessAlive && !isVmTransitioning,
                                                        colors = ButtonDefaults.buttonColors(
                                                            containerColor = MaterialTheme.colorScheme.error,
                                                            contentColor = Color.White
                                                        ),
                                                        onClick = {
                                                            isVmTransitioning = true
                                                            setFeedback("Stopping Android Virtual Phone...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                vmEngine.stopVirtualMachine(listener = listener)
                                                                runOnUiThread {
                                                                    isVmTransitioning = false
                                                                    feedbackBanner = UiFeedbackBanner("Virtual phone stopped.", UiFeedbackLevel.INFO)
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(if (isVmTransitioning && isProcessAlive) "Stopping..." else "Stop", maxLines = 1)
                                                    }

                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = androidHostCompat.canLaunch && isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                        onClick = {
                                                            isVmTransitioning = true
                                                            val vmCfg = buildAndroidVmConfig()
                                                            setFeedback("Restarting Android Virtual Phone...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                displayBridge.stop()
                                                                appendLog("[ANDROID] Restarting Android ARM64 VM...")
                                                                val resPid = vmEngine.restartVirtualMachine(vmCfg, listener)
                                                                if (resPid <= 0) {
                                                                    runOnUiThread { isVmTransitioning = false }
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text("Restart", maxLines = 1)
                                                    }
                                                }

                                                if ((deviceStatus == VirtualDeviceStatus.NOT_CREATED || deviceStatus == VirtualDeviceStatus.NOT_READY) && androidHostCompat.canLaunch) {
                                                    FilledTonalButton(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        onClick = { activeTab = AndroidStudioTab.SETUP }
                                                    ) {
                                                        Text("Open System Setup to Download or Import Bundle")
                                                    }
                                                }
                                            }
                                        }

                                        // 2. Virtual Phone Display Preview (clean bezel, honest screen states)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(14.dp),
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = "Virtual Phone Screen",
                                                        style = MaterialTheme.typography.titleSmall,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Text(
                                                        text = if (isProcessAlive && displayStats.connected && displayStats.framesRendered > 0L) {
                                                            "\${displayStats.guestWidth}×\${displayStats.guestHeight} · \${displayStats.fps} FPS"
                                                        } else {
                                                            selectedResolution.label
                                                        },
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = if (displayStats.connected && displayStats.framesRendered > 0L) {
                                                            Color(0xFF4ADE80)
                                                        } else {
                                                            MaterialTheme.colorScheme.onSurfaceVariant
                                                        }
                                                    )
                                                }

                                                // Clean phone bezel container holding SurfaceView + real overlays
                                                Box(
                                                    modifier = Modifier
                                                        .fillMaxWidth(0.76f)
                                                        .heightIn(min = 320.dp, max = 380.dp)
                                                        .clip(RoundedCornerShape(18.dp))
                                                        .background(Color(0xFF05070B))
                                                        .padding(2.dp)
                                                ) {
                                                    AndroidView(
                                                        factory = { ctx ->
                                                            SurfaceView(ctx).apply {
                                                                holder.addCallback(displayBridge)
                                                                setOnTouchListener { v, event ->
                                                                    when (event.actionMasked) {
                                                                        MotionEvent.ACTION_DOWN -> v.parent?.requestDisallowInterceptTouchEvent(true)
                                                                        MotionEvent.ACTION_UP -> {
                                                                            v.parent?.requestDisallowInterceptTouchEvent(false)
                                                                            v.performClick()
                                                                        }
                                                                        MotionEvent.ACTION_CANCEL -> v.parent?.requestDisallowInterceptTouchEvent(false)
                                                                    }
                                                                    if (isProcessAlive) {
                                                                        displayBridge.handleTouchEvent(event, v.width, v.height)
                                                                    } else {
                                                                        false
                                                                    }
                                                                }
                                                            }
                                                        },
                                                        modifier = Modifier
                                                            .fillMaxSize()
                                                            .clip(RoundedCornerShape(16.dp))
                                                    )

                                                    val hasLiveFrames = isProcessAlive && displayStats.connected && displayStats.framesRendered > 0L
                                                    if (!hasLiveFrames) {
                                                        Box(
                                                            modifier = Modifier
                                                                .fillMaxSize()
                                                                .clip(RoundedCornerShape(16.dp))
                                                                .background(Color(0xFF070B12).copy(alpha = 0.94f))
                                                                .padding(20.dp),
                                                            contentAlignment = Alignment.Center
                                                        ) {
                                                            Column(
                                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                                            ) {
                                                                when {
                                                                    isProcessAlive -> {
                                                                        CircularProgressIndicator(
                                                                            modifier = Modifier.size(32.dp),
                                                                            strokeWidth = 3.dp
                                                                        )
                                                                        Text(
                                                                            text = "Booting Android ARM64...",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold
                                                                        )
                                                                        Text(
                                                                            text = when (bootStage) {
                                                                                AndroidBootStage.STARTING_QEMU -> "Starting QEMU 9.1 ARM64 VM..."
                                                                                AndroidBootStage.QMP_CONNECTED -> "Initializing UEFI & VirtIO hardware..."
                                                                                AndroidBootStage.KERNEL_BOOTING -> "Booting Linux ARM64 kernel..."
                                                                                AndroidBootStage.INIT_SECOND_STAGE -> "Starting Android init & system services..."
                                                                                AndroidBootStage.GRAPHICS_ACTIVE -> "Waiting for VirtIO-GPU framebuffer..."
                                                                                AndroidBootStage.SYSTEM_READY -> "Connected; awaiting first display frame..."
                                                                                AndroidBootStage.BOOT_FAILED -> "Boot failure detected."
                                                                                AndroidBootStage.OFFLINE -> "Waiting for display..."
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                    deviceStatus == VirtualDeviceStatus.ERROR -> {
                                                                        Text(
                                                                            text = "Boot / Image Error",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.Bold,
                                                                            color = MaterialTheme.colorScheme.error
                                                                        )
                                                                        Text(
                                                                            text = lifecycleDetail.ifBlank {
                                                                                androidReadiness?.incompatibleReasons?.firstOrNull()
                                                                                    ?: "Check guest files or Diagnostics log."
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onErrorContainer
                                                                        )
                                                                    }
                                                                    deviceStatus == VirtualDeviceStatus.NOT_CREATED -> {
                                                                        Text(
                                                                            text = "Virtual Phone Not Created",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold
                                                                        )
                                                                        Text(
                                                                            text = if (androidHostCompat.canLaunch) {
                                                                                "Go to Setup to download or import an Android ARM64 guest bundle."
                                                                            } else {
                                                                                "Android ARM64 guest requires an arm64-v8a device with >= 2048 MB RAM."
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                    deviceStatus == VirtualDeviceStatus.NOT_READY -> {
                                                                        Text(
                                                                            text = "Not Ready",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold,
                                                                            color = Color(0xFFFBBF24)
                                                                        )
                                                                        Text(
                                                                            text = if (!androidHostCompat.canLaunch) {
                                                                                "Blocked by device compatibility gate (\${runtimeAbi})."
                                                                            } else {
                                                                                filesShortStatus
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                    else -> {
                                                                        Text(
                                                                            text = "Powered Off",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold
                                                                        )
                                                                        Text(
                                                                            text = "Tap Start to boot Android ARM64.",
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                AndroidStudioTab.CONTROLS -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        // 1. Hardware Navigation & Input (strictly locked until Android guest has booted!)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Phone Hardware Controls",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                if (!controlsEnabled) {
                                                    Surface(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        shape = RoundedCornerShape(10.dp),
                                                        color = MaterialTheme.colorScheme.surfaceVariant
                                                    ) {
                                                        Text(
                                                            text = if (isProcessAlive) {
                                                                "Controls locked while Android is still booting (\${bootStage.name}). They unlock automatically once Android finishes booting."
                                                            } else {
                                                                "Controls locked. Boot Android Virtual Phone first."
                                                            },
                                                            modifier = Modifier.padding(10.dp),
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                        )
                                                    }
                                                }

                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressBack() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Back", maxLines = 1) }
                                                    Button(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressHome() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Home", maxLines = 1) }
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressMenu() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Recents", maxLines = 1) }
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressPower() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Power", maxLines = 1) }
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressVolumeDown() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Vol -", maxLines = 1) }
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressVolumeUp() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Vol +", maxLines = 1) }
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    OutlinedTextField(
                                                        value = androidTextInput,
                                                        onValueChange = { androidTextInput = it },
                                                        enabled = controlsEnabled,
                                                        modifier = Modifier.weight(1f),
                                                        label = { Text("Keyboard Input") },
                                                        singleLine = true
                                                    )
                                                    Button(
                                                        enabled = controlsEnabled && androidTextInput.isNotEmpty(),
                                                        onClick = {
                                                            val payload = androidTextInput
                                                            androidTextInput = ""
                                                            displayBridge.sendTextInput(payload)
                                                            appendLog("[INPUT] Typed \${payload.length} chars (\${displayStats.inputPath})")
                                                        }
                                                    ) { Text("Send") }
                                                }
                                            }
                                        }

                                        // 2. Virtual Phone Apps (In-Guest ADB 127.0.0.1:5555)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Guest Apps & ARM64 APK Installer",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = adbStatus.detail,
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = if (adbStatus.bootCompleted) Color(0xFF4ADE80) else MaterialTheme.colorScheme.onSurfaceVariant
                                                )
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    Button(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = controlsEnabled && !isInstallingApk && !isBusyStorage,
                                                        onClick = { guestApkPickerLauncher.launch(arrayOf("application/vnd.android.package-archive", "*/*")) }
                                                    ) {
                                                        Text(if (isInstallingApk) "Installing..." else "Install APK")
                                                    }
                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = isProcessAlive && !isQueryingAdb,
                                                        onClick = {
                                                            isQueryingAdb = true
                                                            workerExecutor.execute {
                                                                val st = guestAdbClient.probeGuestStatus()
                                                                runOnUiThread {
                                                                    isQueryingAdb = false
                                                                    adbStatus = st
                                                                    if (st.bootCompleted && isProcessAlive) {
                                                                        isGuestRunning = true
                                                                        bootStage = AndroidBootStage.SYSTEM_READY
                                                                        lifecycleState = VmLifecycleState.RUNNING
                                                                    }
                                                                    appendLog("[ADB] \${st.detail}", isError = !st.connected)
                                                                    setFeedback(
                                                                        st.detail,
                                                                        if (st.connected) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.INFO
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(if (isQueryingAdb) "Refreshing..." else "Refresh Apps")
                                                    }
                                                }
                                                if (adbStatus.installedPackages.isNotEmpty()) {
                                                    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                                                    adbStatus.installedPackages.forEach { pkg ->
                                                        Row(
                                                            modifier = Modifier.fillMaxWidth(),
                                                            horizontalArrangement = Arrangement.SpaceBetween,
                                                            verticalAlignment = Alignment.CenterVertically
                                                        ) {
                                                            Text(
                                                                text = pkg,
                                                                modifier = Modifier.weight(1f),
                                                                style = MaterialTheme.typography.bodySmall,
                                                                fontFamily = FontFamily.Monospace
                                                            )
                                                            OutlinedButton(
                                                                enabled = isProcessAlive && adbStatus.bootCompleted && launchingPackageName == null,
                                                                onClick = {
                                                                    launchingPackageName = pkg
                                                                    workerExecutor.execute {
                                                                        val (ok, msg) = guestAdbClient.launchGuestPackage(pkg)
                                                                        runOnUiThread {
                                                                            launchingPackageName = null
                                                                            appendLog(if (ok) "[ADB] $msg" else "[ADB ERR] $msg", isError = !ok)
                                                                            setFeedback(msg, if (ok) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.ERROR)
                                                                        }
                                                                    }
                                                                },
                                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                                            ) {
                                                                Text(if (launchingPackageName == pkg) "Opening..." else "Launch")
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                AndroidStudioTab.SETUP -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        // 1. Device Hardware Settings (supported host values only)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Device Hardware Settings",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = if (isProcessAlive) {
                                                        "Stop the virtual phone to change hardware settings."
                                                    } else {
                                                        "Only hardware profiles genuinely supported on this device are selectable."
                                                    },
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )

                                                Text("vCPU Cores", style = MaterialTheme.typography.labelLarge)
                                                FlowRow(
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    supportedCpuCounts.forEach { cores ->
                                                        FilterChip(
                                                            selected = selectedCores == cores,
                                                            enabled = !isProcessAlive && !isVmTransitioning,
                                                            onClick = {
                                                                selectedCores = cores
                                                                uiPrefs.edit().putInt("cpu_cores", cores).apply()
                                                            },
                                                            label = { Text("$cores vCPU") }
                                                        )
                                                    }
                                                }

                                                Text("Guest RAM", style = MaterialTheme.typography.labelLarge)
                                                if (supportedRamOptions.isEmpty()) {
                                                    Text(
                                                        text = if (!is64BitHost) {
                                                            "32-bit $runtimeAbi caps QEMU at \${GuestVmEngine.MAX_ARM32_HOST_RAM_MB} MB; Android ARM64 requires >= 2048 MB on arm64-v8a."
                                                        } else {
                                                            "Host RAM too low for Android ARM64 profiles (>= 2048 MB required)."
                                                        },
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.error
                                                    )
                                                } else {
                                                    FlowRow(
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                                    ) {
                                                        supportedRamOptions.forEach { ramOpt ->
                                                            FilterChip(
                                                                selected = selectedRamMb == ramOpt,
                                                                enabled = !isProcessAlive && !isVmTransitioning,
                                                                onClick = {
                                                                    selectedRamMb = ramOpt
                                                                    uiPrefs.edit().putInt("ram_mb", ramOpt).apply()
                                                                },
                                                                label = { Text("$ramOpt MB") }
                                                            )
                                                        }
                                                    }
                                                }

                                                Text("Data Storage Size (userdata.qcow2)", style = MaterialTheme.typography.labelLarge)
                                                FlowRow(
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    listOf(4, 8, 16).forEach { gbOpt ->
                                                        FilterChip(
                                                            selected = selectedUserdataGb == gbOpt,
                                                            enabled = !isProcessAlive && !isVmTransitioning,
                                                            onClick = {
                                                                selectedUserdataGb = gbOpt
                                                                uiPrefs.edit().putInt("userdata_gb", gbOpt).apply()
                                                            },
                                                            label = { Text("$gbOpt GB") }
                                                        )
                                                    }
                                                }

                                                Text("Display Resolution", style = MaterialTheme.typography.labelLarge)
                                                FlowRow(
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    val effectiveGuestRam = if (is64BitHost) selectedRamMb else GuestVmEngine.MAX_ARM32_HOST_RAM_MB
                                                    AndroidDisplayResolution.entries.forEach { res ->
                                                        val resSupported = res.isSupportedOn(androidHostCompat, effectiveGuestRam)
                                                        FilterChip(
                                                            selected = selectedResolution == res,
                                                            enabled = !isProcessAlive && !isVmTransitioning && resSupported,
                                                            onClick = {
                                                                selectedResolution = res
                                                                uiPrefs.edit().putString("display_resolution", res.name).apply()
                                                            },
                                                            label = { Text(res.label) }
                                                        )
                                                    }
                                                }
                                            }
                                        }

                                        // 2. Android System Setup (Import Android Guest Bundle positioned LAST cleanly)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Android System Setup",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = androidReadiness?.summary ?: "Checking Android guest files...",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )

                                                // Step 1: Download official verified LineageOS ARM64 Bundle
                                                Button(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                    onClick = { showVerifiedBundleDialog = true }
                                                ) {
                                                    Text("Download Android Guest Bundle (LineageOS 24.0)")
                                                }

                                                // Step 2: Download verified individual HTTPS file
                                                OutlinedButton(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                    onClick = { showAndroidDownloadDialog = true }
                                                ) {
                                                    Text("Download Verified File (HTTPS)")
                                                }

                                                // Step 3: Initialize Userdata & Verify Compatibility
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    val osReadyForUserdata = (androidReadiness?.bootProfile ?: AndroidBootProfile.NONE) != AndroidBootProfile.NONE
                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage && !isInitializingUserdata && osReadyForUserdata,
                                                        onClick = {
                                                            isInitializingUserdata = true
                                                            lifecycleState = VmLifecycleState.PREPARING
                                                            val sizeGb = selectedUserdataGb
                                                            setFeedback("Formatting \${sizeGb} GB persistent userdata...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                val (ok, msg) = androidGuestManager.initUserdataDisk(vmEngine, sizeGb)
                                                                val report = androidGuestManager.evaluateReadiness()
                                                                runOnUiThread {
                                                                    isInitializingUserdata = false
                                                                    androidReadiness = report
                                                                    syncLifecycleFromReadiness(report)
                                                                    appendLog(if (ok) "[ANDROID] $msg" else "[ANDROID ERR] $msg", isError = !ok)
                                                                    setFeedback(msg, if (ok) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.ERROR)
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(
                                                            if (isInitializingUserdata) "Formatting..." else "Initialize Userdata",
                                                            maxLines = 1
                                                        )
                                                    }
                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = !isProcessAlive && !isVmTransitioning && !isVerifyingAndroidFiles && !isBusyStorage,
                                                        onClick = {
                                                            isVerifyingAndroidFiles = true
                                                            lifecycleState = VmLifecycleState.VERIFYING_FILES
                                                            workerExecutor.execute {
                                                                val report = androidGuestManager.evaluateReadiness()
                                                                val hc = vmEngine.evaluateAndroidHostCompatibility(
                                                                    requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                                                                    storageDir = androidGuestManager.getPaths().baseDir
                                                                )
                                                                runOnUiThread {
                                                                    isVerifyingAndroidFiles = false
                                                                    androidReadiness = report
                                                                    androidHostCompat = hc
                                                                    syncLifecycleFromReadiness(report)
                                                                    appendLog("[ANDROID] Verified (\${report.bootProfile.name}): \${report.summary}")
                                                                    appendLog("[HOST] \${hc.reason}", isError = !hc.canLaunch)
                                                                    setFeedback(
                                                                        if (hc.canLaunch) report.summary else hc.reason,
                                                                        if (hc.canLaunch && report.isBootable) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.INFO
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(if (isVerifyingAndroidFiles) "Checking..." else "Verify Compatibility", maxLines = 1)
                                                    }
                                                }

                                                HorizontalDivider(color = MaterialTheme.colorScheme.outline)

                                                // Final Highlighted Action in System Setup: Complete Bundle Import
                                                Text(
                                                    text = "Imports a complete Android guest bundle (.zip archive, vda.qcow2, or both Image + system.img) — not single partial files.",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )
                                                FilledTonalButton(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                    onClick = { androidBundlePickerLauncher.launch(arrayOf("*/*")) }
                                                ) {
                                                    Text("Import Android Guest Bundle")
                                                }
                                            }
                                        }

                                        // 3. Advanced Importers (Collapsed secondary section)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable { showAdvancedImporters = !showAdvancedImporters },
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = "Advanced Importers (Individual Files)",
                                                        style = MaterialTheme.typography.titleSmall,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Text(
                                                        text = if (showAdvancedImporters) "Hide" else "Show",
                                                        style = MaterialTheme.typography.labelLarge,
                                                        color = MaterialTheme.colorScheme.primary
                                                    )
                                                }
                                                if (showAdvancedImporters) {
                                                    Text(
                                                        text = "Optional manual component replacement. Not needed when your Android Guest Bundle already contains these images.",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                    FlowRow(
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                                    ) {
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.KERNEL
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import Kernel (Image)") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.SYSTEM
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import System (system.img)") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.VENDOR
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import Vendor") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.INITRD
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import Ramdisk") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.DTB
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import DTB") }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                AndroidStudioTab.DIAGNOSTICS -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                Text(
                                                    text = "Advanced Diagnostics",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = "Host ABI: $runtimeAbi (\${if (is64BitHost) "64-bit" else "32-bit"}) | ABIs: \${vmEngine.getSupportedAbisSummary()}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                val binDetail = when (val b = binaryStatus) {
                                                    QemuBinaryStatus.Checking -> "Checking..."
                                                    is QemuBinaryStatus.Ready -> b.versionBanner
                                                    is QemuBinaryStatus.Failed -> b.reason
                                                }
                                                Text(
                                                    text = "QEMU Binary: $binDetail",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                Text(
                                                    text = "Status: \${deviceStatus.label} | Lifecycle: \${lifecycleState.name} | Stage: \${bootStage.name} | PID: \${if (activePid > 0) activePid else "--"}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                Text(
                                                    text = "Display: \${if (displayStats.connected) "CONNECTED (\${displayStats.guestWidth}x\${displayStats.guestHeight}, \${displayStats.fps} FPS)" else displayStats.lastError ?: "IDLE"}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                androidReadiness?.importedFiles?.takeIf { it.isNotEmpty() }?.let { files ->
                                                    Text(
                                                        text = "Verified Files: \${files.joinToString(", ")}",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        fontFamily = FontFamily.Monospace
                                                    )
                                                }
                                                androidReadiness?.missingFiles?.takeIf { it.isNotEmpty() }?.let { missing ->
                                                    Text(
                                                        text = "Missing: \${missing.joinToString(", ")}",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        fontFamily = FontFamily.Monospace,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                }

                                                Spacer(modifier = Modifier.height(4.dp))
                                                OutlinedButton(
                                                    enabled = isProcessAlive && !isQueryingQmp,
                                                    onClick = {
                                                        isQueryingQmp = true
                                                        workerExecutor.execute {
                                                            val status = vmEngine.sendQmpCommand("query-status")
                                                            val stillAlive = vmEngine.isRunning()
                                                            runOnUiThread {
                                                                isQueryingQmp = false
                                                                isProcessAlive = stillAlive
                                                                if (!stillAlive) {
                                                                    isGuestRunning = false
                                                                    activePid = -1
                                                                } else if (status.contains("\\"paused\\"")) {
                                                                    lifecycleState = VmLifecycleState.PAUSED
                                                                    isGuestRunning = false
                                                                }
                                                            }
                                                            appendLog("[QMP] $status", isError = status.contains("\\"error\\""))
                                                        }
                                                    }
                                                ) {
                                                    Text(if (isQueryingQmp) "Querying QMP..." else "QMP Status")
                                                }

                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    OutlinedTextField(
                                                        value = uartInput,
                                                        onValueChange = { uartInput = it },
                                                        modifier = Modifier.weight(1f),
                                                        label = { Text("UART Command") },
                                                        singleLine = true
                                                    )
                                                    Button(
                                                        enabled = isProcessAlive && uartInput.isNotBlank(),
                                                        onClick = {
                                                            val cmd = uartInput
                                                            uartInput = ""
                                                            workerExecutor.execute {
                                                                val sent = vmEngine.sendSerialCommand(cmd)
                                                                if (sent) {
                                                                    appendLog("[UART TX] $cmd")
                                                                } else {
                                                                    val stillAlive = vmEngine.isRunning()
                                                                    runOnUiThread {
                                                                        isProcessAlive = stillAlive
                                                                        if (!stillAlive) {
                                                                            isGuestRunning = false
                                                                            activePid = -1
                                                                        }
                                                                    }
                                                                    appendLog("UART channel not ready or QEMU process exited.", isError = true)
                                                                }
                                                            }
                                                        }
                                                    ) { Text("Send") }
                                                }
                                            }
                                        }

                                        // Diagnostic Log Viewer
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(modifier = Modifier.padding(14.dp)) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = if (copyLogStatus.isNotBlank()) "Diagnostic Log ($copyLogStatus)" else "Diagnostic Log (\${logs.size})",
                                                        style = MaterialTheme.typography.titleSmall,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                                        TextButton(
                                                            enabled = logs.isNotEmpty(),
                                                            onClick = {
                                                                try {
                                                                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                    val text = logs.asReversed().joinToString("\\n")
                                                                    cm?.setPrimaryClip(ClipData.newPlainText("DroidForge Diagnostic Log", text))
                                                                    copyLogStatus = "Copied \${logs.size}"
                                                                } catch (_: Throwable) {
                                                                    copyLogStatus = "Copy failed"
                                                                }
                                                            }
                                                        ) { Text("Copy Log") }
                                                        TextButton(
                                                            enabled = logs.isNotEmpty(),
                                                            onClick = {
                                                                logs.clear()
                                                                copyLogStatus = ""
                                                            }
                                                        ) { Text("Clear") }
                                                    }
                                                }
                                                Spacer(modifier = Modifier.height(6.dp))
                                                LazyColumn(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .height(260.dp)
                                                ) {
                                                    items(logs) { line ->
                                                        Text(
                                                            text = line,
                                                            fontFamily = FontFamily.Monospace,
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = if (line.startsWith("[ERR]") || line.contains(" ERR]")) {
                                                                MaterialTheme.colorScheme.error
                                                            } else {
                                                                MaterialTheme.colorScheme.onSurface
                                                            }
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            // Ubuntu Server 24.04 ARM64 View (preserved 100% functional)
                            val buildUbuntuConfig: (String) -> Triple<Boolean, Boolean, String?> = { _ ->
                                val hasBios = File(biosPath).exists() && File(biosPath).length() >= 1024L * 1024L
                                val hasKernel = File(kernelPath).exists() && File(initrdPath).exists()
                                val seedPath = try {
                                    val seed = cloudInitGenerator.ensureSeedIso()
                                    appendLog("[CLOUD-INIT] CIDATA seed ready (\${seed.isoSizeBytes} B) -> login: user='\${seed.username}' pass='\${seed.password}'")
                                    seed.isoPath
                                } catch (e: Exception) {
                                    appendLog("Failed creating cloud-init seed ISO: \${e.message}", isError = true)
                                    null
                                }
                                Triple(hasBios, hasKernel, seedPath)
                            }

                            val ubuntuStatusLabel = when {
                                isProcessAlive && isGuestRunning -> "Running"
                                isProcessAlive -> "Starting"
                                diskStatus is DiskStatus.Ready -> "Stopped"
                                diskStatus is DiskStatus.Invalid -> "Error"
                                else -> "Not Created"
                            }

                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Ubuntu Server 24.04 ARM64", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                            Text(
                                                text = when (val d = diskStatus) {
                                                    is DiskStatus.Ready -> "Disk: \${d.displayName} (\${DiskImageManager.formatBytes(d.fileSizeBytes)}, QCOW2 v\${d.qcow2Version})"
                                                    is DiskStatus.Invalid -> "Invalid disk (\${d.displayName}): \${d.reason}"
                                                    DiskStatus.Missing -> pendingDownload?.let {
                                                        val tot = if (it.totalBytes > 0L) DiskImageManager.formatBytes(it.totalBytes) else "unknown"
                                                        "Download paused (\${DiskImageManager.formatBytes(it.bytesDownloaded)} / $tot)"
                                                    } ?: "Disk missing: Download or import QCOW2 image"
                                                },
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(16.dp),
                                            color = MaterialTheme.colorScheme.primaryContainer
                                        ) {
                                            Text(
                                                text = ubuntuStatusLabel,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }

                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Button(
                                            enabled = !isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = {
                                                val resolved = diskManager.resolveActiveDisk()
                                                diskStatus = resolved
                                                when (resolved) {
                                                    DiskStatus.Missing -> {
                                                        val msg = "Ubuntu disk image missing. Download or import a QCOW2 image first."
                                                        appendLog(msg, isError = true)
                                                        setFeedback(msg, UiFeedbackLevel.ERROR)
                                                    }
                                                    is DiskStatus.Invalid -> {
                                                        val msg = "Invalid Ubuntu disk '\${resolved.displayName}': \${resolved.reason}"
                                                        appendLog(msg, isError = true)
                                                        setFeedback(msg, UiFeedbackLevel.ERROR)
                                                    }
                                                    is DiskStatus.Ready -> {
                                                        isVmTransitioning = true
                                                        workerExecutor.execute {
                                                            val (hasBios, hasKernel, seedPath) = buildUbuntuConfig(resolved.path)
                                                            if (!hasBios && !hasKernel) {
                                                                val msg = "Cannot boot Ubuntu ARM64: missing UEFI firmware and kernel/initrd."
                                                                appendLog(msg, isError = true)
                                                                setFeedback(msg, UiFeedbackLevel.ERROR)
                                                                runOnUiThread { isVmTransitioning = false }
                                                                return@execute
                                                            }
                                                            val pid = vmEngine.startVirtualMachine(
                                                                VmLaunchConfig(
                                                                    cpuCores = if (is64BitHost) 4 else 2,
                                                                    ramMb = if (is64BitHost) 2048 else 768,
                                                                    diskPath = resolved.path,
                                                                    kernelPath = if (hasKernel) kernelPath else null,
                                                                    initrdPath = if (hasKernel) initrdPath else null,
                                                                    biosPath = if (hasBios) biosPath else null,
                                                                    seedIsoPath = seedPath
                                                                ),
                                                                listener
                                                            )
                                                            if (pid <= 0) runOnUiThread { isVmTransitioning = false }
                                                        }
                                                    }
                                                }
                                            }
                                        ) { Text("Start VM") }

                                        Button(
                                            enabled = isProcessAlive && !isVmTransitioning,
                                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = Color.White),
                                            onClick = {
                                                isVmTransitioning = true
                                                workerExecutor.execute {
                                                    vmEngine.stopVirtualMachine(listener = listener)
                                                    runOnUiThread { isVmTransitioning = false }
                                                }
                                            }
                                        ) { Text("Stop VM") }

                                        OutlinedButton(
                                            enabled = isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = {
                                                val resolved = diskManager.resolveActiveDisk()
                                                if (resolved is DiskStatus.Ready) {
                                                    isVmTransitioning = true
                                                    workerExecutor.execute {
                                                        val (hasBios, hasKernel, seedPath) = buildUbuntuConfig(resolved.path)
                                                        val pid = vmEngine.restartVirtualMachine(
                                                            VmLaunchConfig(
                                                                cpuCores = if (is64BitHost) 4 else 2,
                                                                ramMb = if (is64BitHost) 2048 else 768,
                                                                diskPath = resolved.path,
                                                                kernelPath = if (hasKernel) kernelPath else null,
                                                                initrdPath = if (hasKernel) initrdPath else null,
                                                                biosPath = if (hasBios) biosPath else null,
                                                                seedIsoPath = seedPath
                                                            ),
                                                            listener
                                                        )
                                                        if (pid <= 0) runOnUiThread { isVmTransitioning = false }
                                                    }
                                                }
                                            }
                                        ) { Text("Restart VM") }

                                        OutlinedButton(
                                            enabled = isProcessAlive && !isQueryingQmp,
                                            onClick = {
                                                isQueryingQmp = true
                                                workerExecutor.execute {
                                                    val status = vmEngine.sendQmpCommand("query-status")
                                                    val stillAlive = vmEngine.isRunning()
                                                    runOnUiThread {
                                                        isQueryingQmp = false
                                                        isProcessAlive = stillAlive
                                                        if (!stillAlive) {
                                                            isGuestRunning = false
                                                            activePid = -1
                                                        } else if (status.contains("\\"running\\"")) {
                                                            isGuestRunning = true
                                                        }
                                                    }
                                                    appendLog("[QMP] $status", isError = status.contains("\\"error\\""))
                                                }
                                            }
                                        ) { Text("QMP Status") }
                                    }

                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Button(
                                            enabled = !isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = { startUbuntuDownload() }
                                        ) { Text(if (pendingDownload != null) "Resume Ubuntu Download" else "Download Ubuntu ARM64") }
                                        OutlinedButton(
                                            enabled = !isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = { importPickerLauncher.launch(arrayOf("*/*")) }
                                        ) { Text("Import Ubuntu Disk") }
                                        if (!isDownloading && pendingDownload != null) {
                                            TextButton(onClick = {
                                                downloadManager.discardPendingDownload()
                                                pendingDownload = null
                                                appendLog("[DOWNLOAD] Discarded partial download.")
                                            }) { Text("Discard Partial") }
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = uartInput,
                                    onValueChange = { uartInput = it },
                                    modifier = Modifier.weight(1f),
                                    label = { Text("UART Command") },
                                    singleLine = true
                                )
                                Button(
                                    enabled = isProcessAlive && uartInput.isNotBlank(),
                                    onClick = {
                                        val cmd = uartInput
                                        uartInput = ""
                                        workerExecutor.execute {
                                            val sent = vmEngine.sendSerialCommand(cmd)
                                            if (sent) {
                                                appendLog("[UART TX] $cmd")
                                            } else {
                                                val stillAlive = vmEngine.isRunning()
                                                runOnUiThread {
                                                    isProcessAlive = stillAlive
                                                    if (!stillAlive) {
                                                        isGuestRunning = false
                                                        activePid = -1
                                                    }
                                                }
                                                appendLog("UART channel not ready or QEMU process exited.", isError = true)
                                            }
                                        }
                                    }
                                ) { Text("Send") }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = if (copyLogStatus.isNotBlank()) "Serial Console ($copyLogStatus)" else "Serial Console (\${logs.size})",
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    TextButton(
                                        enabled = logs.isNotEmpty(),
                                        onClick = {
                                            try {
                                                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                val text = logs.asReversed().joinToString("\\n")
                                                cm?.setPrimaryClip(ClipData.newPlainText("DroidForge Serial Console", text))
                                                copyLogStatus = "Copied \${logs.size}"
                                            } catch (_: Throwable) {
                                                copyLogStatus = "Copy failed"
                                            }
                                        }
                                    ) { Text("Copy Log") }
                                    TextButton(
                                        enabled = logs.isNotEmpty(),
                                        onClick = {
                                            logs.clear()
                                            copyLogStatus = ""
                                        }
                                    ) { Text("Clear") }
                                }
                            }
                            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                items(logs) { line ->
                                    Text(
                                        text = line,
                                        fontFamily = FontFamily.Monospace,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = if (line.startsWith("[ERR]") || line.contains(" ERR]")) {
                                            MaterialTheme.colorScheme.error
                                        } else {
                                            MaterialTheme.colorScheme.onSurface
                                        }
                                    )
                                }
                            }
                        }

                        // Verified HTTPS Single File Dialog
                        if (showAndroidDownloadDialog) {
                            AlertDialog(
                                onDismissRequest = { showAndroidDownloadDialog = false },
                                title = { Text("Download Verified Android File") },
                                text = {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(
                                            text = "Requires QEMU virt-compatible ARM64 artifacts (e.g., AOSP GKI android14-6.1 Image or VirtIO system.img).",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            AndroidComponentType.entries.forEach { t ->
                                                FilterChip(
                                                    selected = dlTargetType == t,
                                                    onClick = { dlTargetType = t },
                                                    label = { Text(t.fileName) }
                                                )
                                            }
                                        }
                                        OutlinedTextField(
                                            value = dlUrlInput,
                                            onValueChange = { dlUrlInput = it },
                                            label = { Text("Direct HTTPS URL") },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        OutlinedTextField(
                                            value = dlShaInput,
                                            onValueChange = { dlShaInput = it },
                                            label = { Text("Expected SHA-256 (Optional)") },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                    }
                                },
                                confirmButton = {
                                    Button(
                                        enabled = dlUrlInput.isNotBlank() && !isDownloading,
                                        onClick = {
                                            val url = dlUrlInput.trim()
                                            val sha = dlShaInput.trim()
                                            val type = dlTargetType
                                            showAndroidDownloadDialog = false
                                            downloadPauseRequested.set(false)
                                            downloadCancelRequested.set(false)
                                            isDownloading = true
                                            downloadProgress = DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L)
                                            setFeedback("Downloading \${type.fileName}...", UiFeedbackLevel.INFO)
                                            appendLog("[ANDROID DL] Fetching \${type.fileName} from $url")
                                            workerExecutor.execute {
                                                val outcome = androidGuestManager.downloadComponentFromUrl(
                                                    url,
                                                    type,
                                                    sha,
                                                    object : UbuntuDownloadListener {
                                                        override fun onProgress(progress: DownloadProgress) {
                                                            runOnUiThread { downloadProgress = progress }
                                                        }
                                                    },
                                                    downloadPauseRequested,
                                                    downloadCancelRequested
                                                )
                                                val report = androidGuestManager.evaluateReadiness()
                                                runOnUiThread {
                                                    isDownloading = false
                                                    androidReadiness = report
                                                    syncLifecycleFromReadiness(report)
                                                    when (outcome) {
                                                        is AndroidBundleDownloadOutcome.Completed -> {
                                                            val msg = "Downloaded & verified \${outcome.componentType.fileName}."
                                                            appendLog("[ANDROID DL OK] $msg (\${outcome.detectedFormat})")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.BundleCompleted -> {
                                                            val msg = "Downloaded & verified complete Android bundle."
                                                            appendLog("[ANDROID BUNDLE OK] \${outcome.imported.joinToString { it.second }}")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Paused -> {
                                                            appendLog("[ANDROID DL] Paused at \${DiskImageManager.formatBytes(outcome.bytesDownloaded)}")
                                                            setFeedback("Download paused.", UiFeedbackLevel.INFO)
                                                        }
                                                        AndroidBundleDownloadOutcome.Cancelled -> {
                                                            appendLog("[ANDROID DL] Cancelled.")
                                                            setFeedback("Download cancelled.", UiFeedbackLevel.INFO)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Failed -> {
                                                            appendLog("[ANDROID DL ERR] \${outcome.reason}", isError = true)
                                                            setFeedback(outcome.reason, UiFeedbackLevel.ERROR)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    ) { Text("Download & Verify") }
                                },
                                dismissButton = {
                                    TextButton(onClick = { showAndroidDownloadDialog = false }) { Text("Close") }
                                }
                            )
                        }

                        // Verified LineageOS 24.0 Bundle Download Dialog
                        if (showVerifiedBundleDialog) {
                            val (storageAdequate, storageCheckMsg) = androidGuestManager.checkDownloadStorageAdequate()
                            AlertDialog(
                                onDismissRequest = { showVerifiedBundleDialog = false },
                                title = { Text("Download LineageOS 24.0 ARM64 Bundle") },
                                text = {
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(
                                            text = "Release: \${AndroidGuestManager.LINEAGE_QEMU_VERSION}",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            text = "Package: \${DiskImageManager.formatBytes(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES)} ZIP -> \${DiskImageManager.formatBytes(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES)} extracted (~3.4 GB peak required).",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            text = storageCheckMsg,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (storageAdequate) Color(0xFF4ADE80) else MaterialTheme.colorScheme.error
                                        )
                                        Text(
                                            text = "SHA-256: \${AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SHA256.take(24)}...",
                                            style = MaterialTheme.typography.bodySmall,
                                            fontFamily = FontFamily.Monospace
                                        )
                                        if (!is64BitHost) {
                                            Text(
                                                text = "Warning: Host ABI is $runtimeAbi (32-bit userspace). Launching Android ARM64 is blocked on 32-bit hosts because QEMU caps RAM at \${GuestVmEngine.MAX_ARM32_HOST_RAM_MB} MB.",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.error
                                            )
                                        }
                                    }
                                },
                                confirmButton = {
                                    Button(
                                        enabled = !isDownloading && storageAdequate,
                                        onClick = {
                                            showVerifiedBundleDialog = false
                                            downloadPauseRequested.set(false)
                                            downloadCancelRequested.set(false)
                                            isDownloading = true
                                            lifecycleState = VmLifecycleState.PREPARING
                                            downloadProgress = DownloadProgress(
                                                DownloadPhase.FETCHING_METADATA,
                                                0L,
                                                AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES,
                                                0L,
                                                -1L
                                            )
                                            setFeedback("Downloading LineageOS 24.0 ARM64 Bundle...", UiFeedbackLevel.INFO)
                                            appendLog("[ANDROID BUNDLE] Downloading \${AndroidGuestManager.LINEAGE_QEMU_VERSION}")
                                            workerExecutor.execute {
                                                val outcome = androidGuestManager.downloadVerifiedLineageBundle(
                                                    object : UbuntuDownloadListener {
                                                        override fun onProgress(progress: DownloadProgress) {
                                                            runOnUiThread { downloadProgress = progress }
                                                        }
                                                    },
                                                    downloadPauseRequested,
                                                    downloadCancelRequested
                                                )
                                                val report = androidGuestManager.evaluateReadiness()
                                                runOnUiThread {
                                                    isDownloading = false
                                                    androidReadiness = report
                                                    syncLifecycleFromReadiness(report)
                                                    when (outcome) {
                                                        is AndroidBundleDownloadOutcome.BundleCompleted -> {
                                                            val msg = "Verified & installed LineageOS 24.0 ARM64 bundle."
                                                            appendLog("[ANDROID BUNDLE OK] \${outcome.imported.joinToString { it.second }}")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Completed -> {
                                                            val msg = "Downloaded \${outcome.componentType.fileName}."
                                                            appendLog("[ANDROID BUNDLE OK] $msg")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Paused -> {
                                                            val msg = "Bundle download paused (\${DiskImageManager.formatBytes(outcome.bytesDownloaded)})."
                                                            appendLog("[ANDROID BUNDLE] $msg")
                                                            setFeedback(msg, UiFeedbackLevel.INFO)
                                                        }
                                                        AndroidBundleDownloadOutcome.Cancelled -> {
                                                            appendLog("[ANDROID BUNDLE] Cancelled & partial removed.")
                                                            setFeedback("Bundle download cancelled.", UiFeedbackLevel.INFO)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Failed -> {
                                                            appendLog("[ANDROID BUNDLE ERR] \${outcome.reason}", isError = true)
                                                            setFeedback(outcome.reason, UiFeedbackLevel.ERROR)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    ) { Text("Start Download") }
                                },
                                dismissButton = {
                                    TextButton(onClick = { showVerifiedBundleDialog = false }) { Text("Cancel") }
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        importCancelled.set(true)
        downloadPauseRequested.set(true)
        try {
            displayBridge.release()
        } catch (_: Throwable) {
        }
        try {
            vmEngine.stopVirtualMachine(force = true)
        } catch (_: Throwable) {
        }
        workerExecutor.shutdownNow()
    }
}

@Composable
private fun SpecMetricTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
            Text(
                text = value,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
`,

    [`app/src/test/java/${packagePath}/DualOsVmUnitTest.kt`]: `package com.droidforge.virtualphone

import com.droidforge.virtualphone.vm.AndroidBootProfile
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidComponentStatus
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidDisplayResolution
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.AndroidHostCompatibility
import com.droidforge.virtualphone.vm.AndroidReadinessReport
import com.droidforge.virtualphone.vm.AndroidReadinessState
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.GuestAdbClient
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.InputRoute
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VirtualDeviceStatus
import com.droidforge.virtualphone.vm.VmLaunchConfig
import com.droidforge.virtualphone.vm.VmLifecycleState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPublicKey
import java.util.zip.GZIPOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class DualOsVmUnitTest {

    @Test
    fun ubuntuSha256SumsParsingAndDurationFormattingWork() {
        val sampleSums = """
            50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e *noble-server-cloudimg-arm64.img
            1111111111111111111111111111111111111111111111111111111111111111 *noble-server-cloudimg-amd64.img
        """.trimIndent()

        assertEquals(
            "50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e",
            UbuntuDownloadManager.parseSha256FromSums(sampleSums)
        )
        assertNull(UbuntuDownloadManager.parseSha256FromSums(sampleSums, "missing.img"))
        assertEquals("45s", UbuntuDownloadManager.formatDuration(45))
        assertEquals("2m 05s", UbuntuDownloadManager.formatDuration(125))
        assertEquals("1h 01m", UbuntuDownloadManager.formatDuration(3660))
        assertEquals("--", UbuntuDownloadManager.formatDuration(-1))
        assertEquals("512 B", DiskImageManager.formatBytes(512))
        assertEquals("2.00 GB", DiskImageManager.formatBytes(2L * 1024L * 1024L * 1024L))
    }

    @Test
    fun cloudInitCidataIsoBuilderProducesValidIso() {
        val userData = "#cloud-config\\nusers:\\n  - name: ubuntu\\n".toByteArray(Charsets.UTF_8)
        val metaData = "instance-id: test-1\\nlocal-hostname: droidforge-arm64\\n".toByteArray(Charsets.UTF_8)
        val bytes = CloudInitSeedGenerator.buildIso9660JolietBytes(
            CloudInitSeedGenerator.VOLUME_LABEL,
            listOf("user-data" to userData, "meta-data" to metaData)
        )

        val tempIso = File.createTempFile("cidata-unit-", ".iso")
        try {
            tempIso.writeBytes(bytes)
            assertTrue("Generated CIDATA ISO must pass validation", CloudInitSeedGenerator.validateCidataIso(tempIso))
        } finally {
            tempIso.delete()
        }
    }

    @Test
    fun androidGuestConstantsLifecycleAndLaunchProfileAreSeparatedFromUbuntu() {
        assertEquals("Image", AndroidComponentType.KERNEL.fileName)
        assertEquals("ramdisk.img", AndroidComponentType.INITRD.fileName)
        assertEquals("system.img", AndroidComponentType.SYSTEM.fileName)
        assertEquals("vendor.img", AndroidComponentType.VENDOR.fileName)
        assertEquals("virt.dtb", AndroidComponentType.DTB.fileName)
        assertEquals("vda.qcow2", AndroidComponentType.UEFI_SYSTEM_DISK.fileName)
        assertEquals("efi_vars.fd", AndroidComponentType.EFI_VARS.fileName)
        assertEquals("userdata.qcow2", AndroidComponentType.USERDATA.fileName)

        assertTrue(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_URL.startsWith("https://github.com/jqssun/android-lineage-qemu/"))
        assertEquals(1122574226L, AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES)
        assertEquals(2231249901L, AndroidGuestManager.LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES)
        assertEquals(64L * 1024L * 1024L, AndroidGuestManager.PFLASH_TOTAL_BYTES)
        assertEquals(512L * 1024L * 1024L, GuestVmEngine.MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES)
        assertEquals(5901, GuestVmEngine.ANDROID_VNC_PORT)
        assertEquals("127.0.0.1:1", GuestVmEngine.ANDROID_VNC_DISPLAY_ARG)
        assertEquals(64, AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SHA256.length)
        assertEquals(8, VmLifecycleState.entries.size)
        assertTrue(VmLifecycleState.entries.containsAll(listOf(
            VmLifecycleState.MISSING_FILES,
            VmLifecycleState.VERIFYING_FILES,
            VmLifecycleState.PREPARING,
            VmLifecycleState.BOOTING,
            VmLifecycleState.RUNNING,
            VmLifecycleState.PAUSED,
            VmLifecycleState.STOPPED,
            VmLifecycleState.ERROR
        )))

        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("console=ttyAMA0"))
        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("androidboot.hardware=virt"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_DRM_VIRTIO_GPU=y"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_VIRTIO_INPUT=y"))

        val ubuntuConfig = VmLaunchConfig(osType = GuestOsType.UBUNTU, diskPath = "/tmp/ubuntu.qcow2")
        val androidConfig = VmLaunchConfig(
            osType = GuestOsType.ANDROID,
            androidConfig = AndroidGuestLaunchConfig(
                bootProfile = AndroidBootProfile.UEFI_DISK,
                uefiSystemDiskPath = "/tmp/vda.qcow2"
            )
        )
        assertEquals(GuestOsType.UBUNTU, ubuntuConfig.osType)
        assertEquals(GuestOsType.ANDROID, androidConfig.osType)
        assertEquals(AndroidBootProfile.UEFI_DISK, androidConfig.androidConfig?.bootProfile)
        assertNull(ubuntuConfig.androidConfig)
        assertTrue(androidConfig.androidConfig?.enableVirtioGpu == true)
        assertTrue(androidConfig.androidConfig?.enableVirtioInput == true)
        assertTrue(AndroidBootStage.SYSTEM_READY.ordinal > AndroidBootStage.KERNEL_BOOTING.ordinal)
    }

    @Test
    fun androidBinaryValidatorsAcceptGenuineHeadersAndRejectFakeOrSparseFiles() {
        // 1. ARM64 Linux Image magic "ARM\\x64" at 0x38 passes
        val validArm64Kernel = ByteArray(128)
        validArm64Kernel[0x38] = 0x41
        validArm64Kernel[0x39] = 0x52
        validArm64Kernel[0x3A] = 0x4D
        validArm64Kernel[0x3B] = 0x64
        assertTrue(AndroidGuestManager.validateKernelHeader(validArm64Kernel, 128, 16L * 1024L * 1024L).valid)

        // 2. Android boot.img ("ANDROID!") must be rejected for direct -kernel without unpack
        val bootImgHeader = ByteArray(128)
        "ANDROID!".toByteArray(Charsets.US_ASCII).copyInto(bootImgHeader, 0)
        val bootRes = AndroidGuestManager.validateKernelHeader(bootImgHeader, 128, 16L * 1024L * 1024L)
        assertFalse(bootRes.valid)
        assertTrue(bootRes.reason?.contains("boot.img") == true)

        // 3. Random dummy text pretending to be kernel must be rejected
        val dummyBytes = "FAKE KERNEL CONTENT".toByteArray(Charsets.US_ASCII)
        assertFalse(AndroidGuestManager.validateKernelHeader(dummyBytes, dummyBytes.size, 2L * 1024L * 1024L).valid)

        // 4. Android sparse system.img (0x3AFF26ED) rejected directly; raw ext4 (0xEF53 at 1080) passes
        val sparseHeader = ByteArray(2048)
        sparseHeader[0] = 0x3A
        sparseHeader[1] = 0xFF.toByte()
        sparseHeader[2] = 0x26
        sparseHeader[3] = 0xED.toByte()
        val sparseRes = AndroidGuestManager.validatePartitionHeader(sparseHeader, 2048, 512L * 1024L * 1024L)
        assertFalse(sparseRes.valid)
        assertTrue(sparseRes.reason?.contains("simg2img") == true)

        val ext4Header = ByteArray(2048)
        ext4Header[1080] = 0x53
        ext4Header[1081] = 0xEF.toByte()
        assertTrue(AndroidGuestManager.validatePartitionHeader(ext4Header, 2048, 512L * 1024L * 1024L).valid)

        // 5. Gzip ramdisk, FDT DTB, EFI vars, and filename classification
        val gzHeader = ByteArray(64).also { it[0] = 0x1F; it[1] = 0x8B.toByte() }
        assertTrue(AndroidGuestManager.validateInitrdHeader(gzHeader, 64, 1024L * 1024L).valid)
        assertFalse(AndroidGuestManager.validateInitrdHeader("NOT_CPIO".toByteArray(), 8, 8192L).valid)
        assertTrue(AndroidGuestManager.validateEfiVarsSize(768L * 1024L).valid)
        assertFalse(AndroidGuestManager.validateEfiVarsSize(1234L).valid)

        // Test safe alignment of raw EFI vars to QEMU 64MB pflash bank size
        val tempRawEfi = File.createTempFile("efi-raw-align-", ".fd")
        try {
            // Case 1: RAW file smaller than PFlash (e.g. 64 KB -> padded to 64 MB)
            tempRawEfi.writeBytes(ByteArray(64 * 1024))
            val alignRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(tempRawEfi)
            assertTrue("Raw EFI vars padding should succeed: \${alignRes.exceptionOrNull()?.message}", alignRes.isSuccess)
            assertEquals(64L * 1024L * 1024L, tempRawEfi.length())
            assertTrue(AndroidGuestManager.validateEfiVarsSize(tempRawEfi.length()).valid)

            // Case 2: RAW file already at required PFlash size (64 MB -> success, remains unchanged)
            val alreadyPaddedRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(tempRawEfi)
            assertTrue(alreadyPaddedRes.isSuccess)
            assertEquals(64L * 1024L * 1024L, tempRawEfi.length())

            // Case 3: RAW file exceeds maximum capacity (e.g. 64 MB + 4096 bytes -> fails with IllegalArgumentException)
            val oversizedFile = File.createTempFile("efi-oversized-", ".fd")
            try {
                java.io.RandomAccessFile(oversizedFile, "rw").use { it.setLength(64L * 1024L * 1024L + 4096L) }
                val overRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(oversizedFile)
                assertTrue("Oversized EFI vars must fail", overRes.isFailure)
                assertTrue(overRes.exceptionOrNull() is IllegalArgumentException)
            } finally {
                oversizedFile.delete()
            }

            // Case 4: Expansion or write failure (e.g. missing / non-existent file -> fails with IOException)
            val missingFile = File(tempRawEfi.parentFile, "non-existent-efi-" + System.currentTimeMillis() + ".fd")
            val missingRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(missingFile)
            assertTrue("Missing file must fail", missingRes.isFailure)
            assertTrue(missingRes.exceptionOrNull() is java.io.IOException)
        } finally {
            tempRawEfi.delete()
        }

        // Official LineageOS bundle efi_vars.fd is QCOW2 v3 (334,848 bytes, non-4K-aligned)
        val qcowEfiVars = ByteArray(104).apply {
            this[0] = 'Q'.code.toByte()
            this[1] = 'F'.code.toByte()
            this[2] = 'I'.code.toByte()
            this[3] = 0xFB.toByte()
            ByteBuffer.wrap(this).order(ByteOrder.BIG_ENDIAN).apply {
                putInt(4, 3) // version 3
                putInt(20, 16) // cluster_bits
                putLong(24, 64L * 1024L * 1024L) // 64 MB virtual pflash size
                putInt(100, 104) // header_length
            }
        }
        assertTrue(AndroidGuestManager.validateEfiVarsHeader(qcowEfiVars, qcowEfiVars.size, 334848L).valid)
        assertEquals(AndroidComponentType.KERNEL, AndroidGuestManager.classifyFilename("Image"))
        assertEquals(AndroidComponentType.SYSTEM, AndroidGuestManager.classifyFilename("system.img"))
        assertEquals(AndroidComponentType.UEFI_SYSTEM_DISK, AndroidGuestManager.classifyFilename("vda.qcow2"))
        assertEquals(AndroidComponentType.EFI_VARS, AndroidGuestManager.classifyFilename("efi_vars.fd"))
        assertEquals(AndroidComponentType.USERDATA, AndroidGuestManager.classifyFilename("vdb.qcow2"))
        assertEquals(AndroidComponentType.USERDATA, AndroidGuestManager.classifyFilename("userdata.qcow2"))
    }

    @Test
    fun androidSparseToRawGzipAndBootImgUnpackWorkAccurately() {
        // 1. Test sparse-to-raw decoder (0x3AFF26ED -> RAW chunk carrying ext4 superblock magic 0xEF53 + DONT_CARE)
        val rawBlock = ByteArray(4096)
        rawBlock[1080] = 0x53
        rawBlock[1081] = 0xEF.toByte()

        val sparseFile = File.createTempFile("sparse-test-", ".img")
        val rawOut = File.createTempFile("raw-out-", ".img")
        try {
            val fileHdr = ByteBuffer.allocate(28).order(ByteOrder.LITTLE_ENDIAN).apply {
                putInt(0xED26FF3A.toInt())
                putShort(1)
                putShort(0)
                putShort(28)
                putShort(12)
                putInt(4096)
                putInt(2) // 8192 raw bytes
                putInt(2) // 2 chunks
            }.array()
            val rawChunkHdr = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN).apply {
                putShort(0xCAC1.toShort())
                putShort(0)
                putInt(1)
                putInt(12 + 4096)
            }.array()
            val dontCareHdr = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN).apply {
                putShort(0xCAC3.toShort())
                putShort(0)
                putInt(1)
                putInt(12)
            }.array()

            sparseFile.outputStream().use { fos ->
                fos.write(fileHdr)
                fos.write(rawChunkHdr)
                fos.write(rawBlock)
                fos.write(dontCareHdr)
            }
            val res = AndroidGuestManager.convertSparseToRaw(sparseFile, rawOut)
            assertTrue("Sparse decoder should succeed: \${res.exceptionOrNull()?.message}", res.isSuccess)
            assertEquals(8192L, rawOut.length())
            val unpacked = rawOut.readBytes()
            assertEquals(0x53.toByte(), unpacked[1080])
            assertEquals(0xEF.toByte(), unpacked[1081])
        } finally {
            sparseFile.delete()
            rawOut.delete()
        }

        // 2. Test Image.gz decompression and boot.img unpack
        val gzFile = File.createTempFile("image-gz-", ".gz")
        val imgOut = File.createTempFile("image-raw-", ".bin")
        val bootImgFile = File.createTempFile("boot-test-", ".img")
        val unpackedKernel = File.createTempFile("unpacked-k-", ".bin")
        val unpackedRamdisk = File.createTempFile("unpacked-r-", ".img")
        try {
            val kernelPayload = ByteArray(4096)
            kernelPayload[0x38] = 0x41
            kernelPayload[0x39] = 0x52
            kernelPayload[0x3A] = 0x4D
            kernelPayload[0x3B] = 0x64
            GZIPOutputStream(gzFile.outputStream()).use { it.write(kernelPayload) }

            val gzRes = AndroidGuestManager.decompressGzipFile(gzFile, imgOut)
            assertTrue(gzRes.isSuccess)
            assertEquals(4096L, imgOut.length())
            assertEquals(0x64.toByte(), imgOut.readBytes()[0x3B])

            val ramdiskPayload = ByteArray(4096).also { it[0] = 0x1F; it[1] = 0x8B.toByte() }
            val bootHdr = ByteArray(4096)
            "ANDROID!".toByteArray(Charsets.US_ASCII).copyInto(bootHdr, 0)
            ByteBuffer.wrap(bootHdr).order(ByteOrder.LITTLE_ENDIAN).apply {
                putInt(8, kernelPayload.size)
                putInt(16, ramdiskPayload.size)
                putInt(36, 4096)
            }
            bootImgFile.outputStream().use { fos ->
                fos.write(bootHdr)
                fos.write(kernelPayload)
                fos.write(ramdiskPayload)
            }
            val bootRes = AndroidGuestManager.unpackBootImage(bootImgFile, unpackedKernel, unpackedRamdisk)
            assertTrue("boot.img unpack failed: \${bootRes.exceptionOrNull()?.message}", bootRes.isSuccess)
            assertEquals(true to true, bootRes.getOrThrow())
            assertEquals(4096L, unpackedKernel.length())
            assertEquals(4096L, unpackedRamdisk.length())
        } finally {
            gzFile.delete()
            imgOut.delete()
            bootImgFile.delete()
            unpackedKernel.delete()
            unpackedRamdisk.delete()
        }
    }

    @Test
    fun singleInputRouteNeverDuplicatesEventsAndMapsText() {
        assertEquals(
            InputRoute.VNC_RFB,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = true, qmpAvailable = true, hasRfbRepresentation = true)
        )
        assertEquals(
            InputRoute.QMP_VIRTIO,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = true, qmpAvailable = true, hasRfbRepresentation = false)
        )
        assertEquals(
            InputRoute.QMP_VIRTIO,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = false, qmpAvailable = true, hasRfbRepresentation = true)
        )
        assertEquals(
            InputRoute.NONE,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = false, qmpAvailable = false, hasRfbRepresentation = true)
        )
        assertEquals("a" to 'a'.code, AndroidDisplayBridge.mapAsciiCharToQcodeAndKeySym('a'))
        assertEquals("ret" to 0xff0d, AndroidDisplayBridge.mapAsciiCharToQcodeAndKeySym('\\n'))
        assertEquals("1" to 0x0021, AndroidDisplayBridge.mapAsciiCharToQcodeAndKeySym('!'))
        assertTrue(AndroidDisplayBridge.needsShiftForAscii('A'))
        assertTrue(AndroidDisplayBridge.needsShiftForAscii('!'))
        assertFalse(AndroidDisplayBridge.needsShiftForAscii('a'))
    }

    @Test
    fun zipEntrySafetyAndAbiRamCompatibilityRulesAreEnforced() {
        // 1. Zip Slip & AppleDouble protection for UTM .zip bundles
        assertTrue(AndroidGuestManager.validateZipEntryPath("../evil.qcow2").isFailure)
        assertTrue(AndroidGuestManager.validateZipEntryPath("LineageOS.utm/Data/../../evil.qcow2").isFailure)
        assertTrue(AndroidGuestManager.validateZipEntryPath("/abs/path/vda.qcow2").isFailure)
        assertTrue(AndroidGuestManager.validateZipEntryPath("C:\\\\Windows\\\\vda.qcow2").isFailure)
        assertNull(AndroidGuestManager.validateZipEntryPath("__MACOSX/LineageOS.utm/Data/._vda.qcow2").getOrNull())
        assertNull(AndroidGuestManager.validateZipEntryPath("LineageOS.utm/Data/._efi_vars.fd").getOrNull())
        assertEquals(
            "vda.qcow2",
            AndroidGuestManager.validateZipEntryPath("LineageOS_on_virtio_arm64only.utm/Data/vda.qcow2").getOrNull()
        )
        assertEquals(
            "vdb.qcow2",
            AndroidGuestManager.validateZipEntryPath("LineageOS_on_virtio_arm64only.utm/Data/vdb.qcow2").getOrNull()
        )

        // 2. Host ABI & RAM/Storage gate: ARM32 (armeabi-v7a) is rejected cleanly for LineageOS 24.0 ARM64
        val arm32Compat = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "armeabi-v7a",
            is64BitHost = false,
            totalHostRamMb = 4096L,
            availHostRamMb = 2500L,
            lowMemory = false,
            freeStorageBytes = 8L * 1024L * 1024L * 1024L
        )
        assertFalse(arm32Compat.canLaunch)
        assertEquals(0, arm32Compat.recommendedRamMb)
        assertTrue(arm32Compat.reason.contains("768"))
        assertTrue(arm32Compat.reason.contains("2048"))

        // 3. ARM64 with insufficient storage or RAM fails cleanly; 4 GB / 8 GB ARM64 selects 2048 MB / 3072 MB
        val arm64LowStorage = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 6144L,
            availHostRamMb = 4096L,
            lowMemory = false,
            freeStorageBytes = 10L * 1024L * 1024L
        )
        assertFalse(arm64LowStorage.canLaunch)

        val arm64LowRam = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 1536L,
            availHostRamMb = 900L,
            lowMemory = false,
            freeStorageBytes = 8L * 1024L * 1024L * 1024L
        )
        assertFalse(arm64LowRam.canLaunch)

        val arm64Medium = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 4096L,
            availHostRamMb = 2200L,
            lowMemory = false,
            freeStorageBytes = 8L * 1024L * 1024L * 1024L
        )
        assertTrue(arm64Medium.canLaunch)
        assertEquals(2048, arm64Medium.recommendedRamMb)

        val arm64Large = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 8192L,
            availHostRamMb = 5000L,
            lowMemory = false,
            freeStorageBytes = 12L * 1024L * 1024L * 1024L
        )
        assertTrue(arm64Large.canLaunch)
        assertEquals(3072, arm64Large.recommendedRamMb)
    }

    @Test
    fun guestAdbProtocolRsaAndApkAbiInspectionWorkAccurately() {
        // 1. ADB packet encoding/decoding roundtrip + checksum + magic
        val banner = "host::features=shell_v2\\u0000".toByteArray(Charsets.UTF_8)
        val encoded = GuestAdbClient.encodePacket(GuestAdbClient.CMD_CNXN, GuestAdbClient.ADB_VERSION, GuestAdbClient.ADB_MAX_DATA, banner)
        val parsed = GuestAdbClient.readPacket(ByteArrayInputStream(encoded))
        assertEquals(GuestAdbClient.CMD_CNXN, parsed.command)
        assertEquals(GuestAdbClient.ADB_VERSION, parsed.arg0)
        assertEquals(GuestAdbClient.ADB_MAX_DATA, parsed.arg1)
        assertEquals(banner.size, parsed.dataLength)
        assertEquals(GuestAdbClient.CMD_CNXN.inv(), parsed.magic)
        assertEquals(GuestAdbClient.computePayloadChecksum(banner), parsed.dataChecksum)

        // 2. RSA-2048 Android public key 524-byte struct + token signature
        val kpg = KeyPairGenerator.getInstance("RSA")
        kpg.initialize(2048)
        val kp = kpg.generateKeyPair()
        val pubStruct = GuestAdbClient.encodeAndroidRsaPublicKey(kp.public as RSAPublicKey)
        assertEquals(524, pubStruct.size)
        val pubBb = ByteBuffer.wrap(pubStruct).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals(64, pubBb.getInt(0))
        assertEquals(65537, pubBb.getInt(520))
        val sig = GuestAdbClient.signAdbToken(kp.private, ByteArray(20) { it.toByte() })
        assertEquals(256, sig.size)

        // 3. ADB sync wire headers + package parser
        val remoteSpec = "/data/local/tmp/test.apk,0644"
        val sendHdr = GuestAdbClient.buildSyncSendPayload(remoteSpec)
        assertEquals(8 + remoteSpec.toByteArray(Charsets.UTF_8).size, sendHdr.size)
        assertEquals("SEND", String(sendHdr, 0, 4, Charsets.US_ASCII))
        assertEquals(remoteSpec.toByteArray(Charsets.UTF_8).size, ByteBuffer.wrap(sendHdr).order(ByteOrder.LITTLE_ENDIAN).getInt(4))

        val dataHdr = GuestAdbClient.buildSyncDataChunkHeader(4096)
        assertEquals(8, dataHdr.size)
        assertEquals("DATA", String(dataHdr, 0, 4, Charsets.US_ASCII))
        assertEquals(0x00.toByte(), dataHdr[4])
        assertEquals(0x10.toByte(), dataHdr[5])
        assertEquals(0x00.toByte(), dataHdr[6])
        assertEquals(0x00.toByte(), dataHdr[7])
        assertEquals(4096, ByteBuffer.wrap(dataHdr).order(ByteOrder.LITTLE_ENDIAN).getInt(4))
        assertEquals(4096, ByteBuffer.wrap(dataHdr, 4, 4).slice().order(ByteOrder.LITTLE_ENDIAN).getInt(0))

        val doneHdr = GuestAdbClient.buildSyncDonePayload(0x12345678)
        assertEquals(8, doneHdr.size)
        assertEquals("DONE", String(doneHdr, 0, 4, Charsets.US_ASCII))
        assertEquals(0x12345678, ByteBuffer.wrap(doneHdr).order(ByteOrder.LITTLE_ENDIAN).getInt(4))

        val pkgs = GuestAdbClient.parseInstalledPackagesOutput("package:com.z.app\\npackage:com.a.app\\npackage:com.a.app\\n")
        assertEquals(listOf("com.a.app", "com.z.app"), pkgs)

        // 4. APK archive ABI inspection: ARM64, ARM32-only, Pure-DEX, and non-APK
        val arm64Apk = File.createTempFile("arm64-test-", ".apk")
        val arm32Apk = File.createTempFile("arm32-test-", ".apk")
        val pureDexApk = File.createTempFile("pure-dex-", ".apk")
        val bogusFile = File.createTempFile("not-an-apk-", ".apk")
        try {
            ZipOutputStream(arm64Apk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("classes.dex")); zos.write(byteArrayOf(1, 2, 3, 4)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("lib/arm64-v8a/libapp.so")); zos.write(byteArrayOf(0x7F, 'E'.code.toByte())); zos.closeEntry()
            }
            val r64 = GuestAdbClient.inspectApkArchive(arm64Apk, "arm64-app.apk")
            assertTrue(r64.valid)
            assertTrue(r64.hasAndroidManifest)
            assertTrue(r64.hasDex)
            assertEquals(setOf("arm64-v8a"), r64.nativeAbis)
            assertTrue(r64.isCompatibleWithGuestAbis(listOf("arm64-v8a")))
            assertFalse(r64.isCompatibleWithGuestAbis(listOf("x86_64")))

            ZipOutputStream(arm32Apk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("lib/armeabi-v7a/liblegacy.so")); zos.write(byteArrayOf(0x7F, 'E'.code.toByte())); zos.closeEntry()
            }
            val r32 = GuestAdbClient.inspectApkArchive(arm32Apk, "arm32-only.apk")
            assertTrue(r32.valid)
            assertFalse("ARM32-only APK must not claim arm64-v8a compatibility", r32.isCompatibleWithGuestAbis(listOf("arm64-v8a")))

            ZipOutputStream(pureDexApk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("classes.dex")); zos.write(byteArrayOf(1, 2, 3, 4)); zos.closeEntry()
            }
            val rPure = GuestAdbClient.inspectApkArchive(pureDexApk, "pure.apk")
            assertTrue(rPure.valid)
            assertTrue(rPure.isUniversalPureDex)
            assertTrue(rPure.isCompatibleWithGuestAbis(listOf("arm64-v8a")))

            bogusFile.writeText("NOT_A_ZIP_OR_APK_ARCHIVE_CONTENT_PADDING_FOR_SIZE_CHECK_0123456789ABCDEF")
            val rBogus = GuestAdbClient.inspectApkArchive(bogusFile, "bogus.apk")
            assertFalse(rBogus.valid)
        } finally {
            arm64Apk.delete()
            arm32Apk.delete()
            pureDexApk.delete()
            bogusFile.delete()
        }
    }

    @Test
    fun bundleCompletenessUiStateControlGatingAndResolutionFilteringWorkAccurately() {
        // 1. Bundle completeness validation must reject partial Direct Kernel / optional-only bundles
        val partialKernelOnly = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.KERNEL, AndroidComponentType.INITRD)
        )
        assertTrue("Kernel without system.img must be rejected", partialKernelOnly.isFailure)
        assertTrue(partialKernelOnly.exceptionOrNull()?.message?.contains("system.img") == true)

        val partialSystemOnly = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.SYSTEM, AndroidComponentType.VENDOR)
        )
        assertTrue("System without Image or vda.qcow2 must be rejected", partialSystemOnly.isFailure)
        assertTrue(partialSystemOnly.exceptionOrNull()?.message?.contains("Image") == true)

        val optionalOnly = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.VENDOR, AndroidComponentType.EFI_VARS)
        )
        assertTrue("Optional-only archive must be rejected", optionalOnly.isFailure)

        val completeDirect = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.KERNEL, AndroidComponentType.SYSTEM)
        )
        assertEquals(AndroidBootProfile.DIRECT_KERNEL, completeDirect.getOrThrow())

        val completeUefi = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.UEFI_SYSTEM_DISK, AndroidComponentType.EFI_VARS, AndroidComponentType.USERDATA)
        )
        assertEquals(AndroidBootProfile.UEFI_DISK, completeUefi.getOrThrow())

        // 2. Virtual phone UI status state mapping
        val missingComp = AndroidComponentStatus("Missing", File("/tmp/none"), false, false, 0L, "Missing", null, "")
        val emptyReport = AndroidReadinessReport(
            bootProfile = AndroidBootProfile.NONE,
            kernel = missingComp,
            initrd = missingComp,
            systemDisk = missingComp,
            vendorDisk = missingComp,
            dtb = missingComp,
            uefiSystemDisk = missingComp,
            efiVars = missingComp,
            userdataDisk = missingComp,
            importedFiles = emptyList(),
            missingFiles = listOf("vda.qcow2"),
            state = AndroidReadinessState.MISSING_FILES,
            isBootable = false,
            incompatibleReasons = emptyList(),
            summary = "System files missing"
        )
        val bootableReport = emptyReport.copy(
            bootProfile = AndroidBootProfile.UEFI_DISK,
            importedFiles = listOf("vda.qcow2", "userdata.qcow2"),
            missingFiles = emptyList(),
            state = AndroidReadinessState.READY_TO_BOOT,
            isBootable = true
        )
        val incompatibleReport = emptyReport.copy(
            importedFiles = emptyList(),
            state = AndroidReadinessState.INCOMPATIBLE_FILES,
            incompatibleReasons = listOf("Corrupted vda.qcow2")
        )

        assertEquals(
            VirtualDeviceStatus.NOT_CREATED,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.MISSING_FILES, AndroidBootStage.OFFLINE, true, emptyReport)
        )
        assertEquals(
            VirtualDeviceStatus.NOT_READY,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.STOPPED, AndroidBootStage.OFFLINE, false, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.STOPPED,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.STOPPED, AndroidBootStage.OFFLINE, true, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.STARTING,
            GuestVmEngine.resolveVirtualDeviceStatus(true, false, VmLifecycleState.BOOTING, AndroidBootStage.KERNEL_BOOTING, true, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.RUNNING,
            GuestVmEngine.resolveVirtualDeviceStatus(true, true, VmLifecycleState.RUNNING, AndroidBootStage.SYSTEM_READY, true, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.ERROR,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.ERROR, AndroidBootStage.BOOT_FAILED, true, incompatibleReport)
        )

        // 3. Hardware controls (Power/Home/Back/Vol/Keyboard) must stay locked until Android finishes booting
        assertFalse(GuestVmEngine.areAndroidGuestControlsEnabled(false, false, VmLifecycleState.STOPPED, AndroidBootStage.OFFLINE))
        assertFalse(GuestVmEngine.areAndroidGuestControlsEnabled(true, false, VmLifecycleState.BOOTING, AndroidBootStage.KERNEL_BOOTING))
        assertFalse(GuestVmEngine.areAndroidGuestControlsEnabled(true, false, VmLifecycleState.BOOTING, AndroidBootStage.GRAPHICS_ACTIVE))
        assertTrue(GuestVmEngine.areAndroidGuestControlsEnabled(true, true, VmLifecycleState.RUNNING, AndroidBootStage.SYSTEM_READY))
        assertTrue(GuestVmEngine.areAndroidGuestControlsEnabled(true, false, VmLifecycleState.BOOTING, AndroidBootStage.GRAPHICS_ACTIVE, adbBootCompleted = true))

        // 4. Device hardware & resolution options adapt strictly to genuinely supported host profiles
        val compatArm32 = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics("armeabi-v7a", false, 4096L, 2200L, false, 8L * 1024L * 1024L * 1024L)
        assertTrue(GuestVmEngine.availableRamOptionsForHost(compatArm32).isEmpty())
        assertFalse(AndroidDisplayResolution.HD_720X1280.isSupportedOn(compatArm32, 768))

        val compat4GbArm64 = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics("arm64-v8a", true, 4096L, 2200L, false, 8L * 1024L * 1024L * 1024L)
        assertEquals(listOf(2048, 3072), GuestVmEngine.availableRamOptionsForHost(compat4GbArm64))
        assertTrue(AndroidDisplayResolution.SD_540X960.isSupportedOn(compat4GbArm64, 2048))
        assertTrue(AndroidDisplayResolution.HD_720X1280.isSupportedOn(compat4GbArm64, 2048))
        assertFalse("FHD requires >= 6 GB host RAM", AndroidDisplayResolution.FHD_1080X1920.isSupportedOn(compat4GbArm64, 3072))

        val compat8GbArm64 = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics("arm64-v8a", true, 8192L, 5000L, false, 12L * 1024L * 1024L * 1024L)
        assertTrue(AndroidDisplayResolution.FHD_1080X1920.isSupportedOn(compat8GbArm64, 3072))
        assertEquals(listOf(2, 4, 6), GuestVmEngine.availableCpuCountsForHost(is64BitHost = true, hostCores = 6))
        assertEquals(listOf(1, 2), GuestVmEngine.availableCpuCountsForHost(is64BitHost = false, hostCores = 4))

        // 5. System file status formatting accurately reflects missing Kernel, System, Vendor, Ramdisk, userdata, or bundle components
        val validComp = AndroidComponentStatus("Valid", File("/tmp/ok"), true, true, 1024L, "Valid", null, "")
        assertTrue(AndroidGuestManager.formatFilesShortStatus(emptyReport).contains("vda.qcow2"))
        assertTrue(AndroidGuestManager.formatFilesShortStatus(emptyReport).contains("userdata.qcow2"))

        val kernelOnlyReport = emptyReport.copy(kernel = validComp)
        val kernelOnlyMsg = AndroidGuestManager.formatFilesShortStatus(kernelOnlyReport)
        assertTrue(kernelOnlyMsg.contains("System (system.img)"))
        assertTrue(kernelOnlyMsg.contains("userdata.qcow2"))
        assertTrue(kernelOnlyMsg.contains("Vendor"))
        assertTrue(kernelOnlyMsg.contains("Ramdisk"))

        val systemVendorReport = emptyReport.copy(systemDisk = validComp, vendorDisk = validComp, userdataDisk = validComp)
        val systemVendorMsg = AndroidGuestManager.formatFilesShortStatus(systemVendorReport)
        assertTrue(systemVendorMsg.contains("Kernel (Image)"))
        assertFalse(systemVendorMsg.contains("Vendor"))
        assertTrue(systemVendorMsg.contains("Ramdisk"))

        val uefiPartialReport = emptyReport.copy(efiVars = validComp)
        val uefiPartialMsg = AndroidGuestManager.formatFilesShortStatus(uefiPartialReport)
        assertTrue(uefiPartialMsg.contains("vda.qcow2"))
        assertTrue(uefiPartialMsg.contains("userdata.qcow2"))

        val userdataMissingReport = emptyReport.copy(
            bootProfile = AndroidBootProfile.UEFI_DISK,
            uefiSystemDisk = validComp,
            state = AndroidReadinessState.USERDATA_REQUIRED
        )
        assertTrue(AndroidGuestManager.formatFilesShortStatus(userdataMissingReport).contains("userdata.qcow2"))
        assertTrue(AndroidGuestManager.formatFilesShortStatus(bootableReport).contains("ready"))
        assertEquals("Corrupted vda.qcow2", AndroidGuestManager.formatFilesShortStatus(incompatibleReport))
    }
}
`,

    [`app/src/androidTest/java/${packagePath}/QemuNativeInstrumentationTest.kt`]: `package com.droidforge.virtualphone

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.DiskImportListener
import com.droidforge.virtualphone.vm.DiskStatus
import com.droidforge.virtualphone.vm.GuestAdbClient
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.QemuBinaryStatus
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@RunWith(AndroidJUnit4::class)
class QemuNativeInstrumentationTest {

    private fun extractBiosIfPresent(context: android.content.Context): String? {
        val dest = File(context.filesDir, "edk2-aarch64-code.fd")
        if (!dest.exists() || dest.length() < 1024L * 1024L) {
            try {
                context.assets.open("qemu/edk2-aarch64-code.fd").use { input ->
                    dest.outputStream().use { output -> input.copyTo(output) }
                }
            } catch (_: Exception) {
                return null
            }
        }
        return if (dest.exists() && dest.length() >= 1024L * 1024L) dest.absolutePath else null
    }

    @Test
    fun verifyNativeQemuBinariesAndQcow2Creation() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        assertTrue(
            "libqemu-system-aarch64.so must exist and be executable in nativeLibraryDir",
            engine.isQemuBinaryInstalled()
        )
        assertTrue(
            "libqemu-img.so must exist and be executable in nativeLibraryDir",
            File(engine.getNativeQemuImgPath()).canExecute()
        )

        val probed = engine.probeQemuBinary()
        assertTrue(
            "Expected QEMU --version execution probe to succeed, got: $probed",
            probed is QemuBinaryStatus.Ready && probed.versionBanner.contains("9.1")
        )

        val testDisk = File(context.cacheDir, "instrumentation-test-disk.qcow2")
        if (testDisk.exists()) testDisk.delete()

        val (created, msg) = engine.createDiskImage(testDisk.absolutePath, 1)
        assertTrue("qemu-img failed to create qcow2 disk: $msg", created)
        assertTrue("qcow2 file should exist and be non-empty", testDisk.exists() && testDisk.length() > 0)

        val validation = DiskImageManager(context).validateQcow2File(testDisk)
        assertTrue("qemu-img generated file must pass QCOW2 header validation: \${validation.errorMessage}", validation.valid)
        testDisk.delete()
    }

    @Test
    fun verifyCanonicalSha256SumsParsingAndHashVerification() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val dlManager = UbuntuDownloadManager(context)

        val sampleSums = """
            50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e *noble-server-cloudimg-arm64.img
            aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa *noble-server-cloudimg-amd64.img
        """.trimIndent()

        val parsed = UbuntuDownloadManager.parseSha256FromSums(sampleSums)
        assertEquals("50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e", parsed)
        assertNull(UbuntuDownloadManager.parseSha256FromSums(sampleSums, "nonexistent.img"))

        val tempSample = File(context.cacheDir, "sha256-test-sample.bin")
        try {
            tempSample.writeBytes("droidforge-qemu-9.1-arm64".toByteArray(Charsets.UTF_8))
            val digest1 = dlManager.computeFileSha256(tempSample)
            assertEquals(64, digest1.length)
            assertEquals(digest1, dlManager.computeFileSha256(tempSample))

            // Mutate 1 byte and verify hash detects corruption
            tempSample.writeBytes("droidforge-qemu-9.1-arm32".toByteArray(Charsets.UTF_8))
            val digest2 = dlManager.computeFileSha256(tempSample)
            assertNotEquals(digest1, digest2)
        } finally {
            tempSample.delete()
        }
    }

    @Test
    fun verifyCloudInitSeedIsoGenerationAndCidataHeader() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val generator = CloudInitSeedGenerator(context)
        val first = generator.ensureSeedIso()
        val isoFile = File(first.isoPath)

        assertTrue("Seed ISO must exist at \${first.isoPath}", isoFile.exists())
        assertTrue("Seed ISO must pass CIDATA ISO-9660 + Joliet validation", CloudInitSeedGenerator.validateCidataIso(isoFile))
        assertEquals("ubuntu", first.username)
        assertTrue("Generated password must be >= 12 chars", first.password.length >= 12)

        val rawBytes = isoFile.readBytes()
        val utf16UserData = "user-data".toByteArray(Charsets.UTF_16BE)
        val utf16MetaData = "meta-data".toByteArray(Charsets.UTF_16BE)
        assertTrue("ISO Joliet directory must include user-data", containsSubarray(rawBytes, utf16UserData))
        assertTrue("ISO Joliet directory must include meta-data", containsSubarray(rawBytes, utf16MetaData))

        val second = generator.ensureSeedIso()
        assertEquals("Password must persist across repeated calls", first.password, second.password)
    }

    private fun containsSubarray(haystack: ByteArray, needle: ByteArray): Boolean {
        if (needle.isEmpty() || haystack.size < needle.size) return false
        outer@ for (i in 0..(haystack.size - needle.size)) {
            for (j in needle.indices) {
                if (haystack[i + j] != needle[j]) continue@outer
            }
            return true
        }
        return false
    }

    @Test
    fun verifyDiskImportPersistenceAndMissingInvalidRejection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)
        val diskManager = DiskImageManager(context)
        val logs = Collections.synchronizedList(mutableListOf<String>())

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                logs.add(if (isError) "[ERR] $line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
        }

        // 1. Verify missing disk rejection without starting QEMU
        val missingPid = engine.startVirtualMachine(
            VmLaunchConfig(diskPath = File(context.cacheDir, "does-not-exist.qcow2").absolutePath),
            listener
        )
        assertEquals(-10, missingPid)
        assertFalse(engine.isRunning())
        assertTrue(logs.any { it.contains("Guest disk image not found") })

        // 2. Verify invalid non-QCOW2 file rejection during import AND launch
        val fakeDisk = File(context.cacheDir, "fake-disk.qcow2")
        fakeDisk.writeText("THIS IS NOT A VALID QCOW2 FILE HEADER EVEN IF PADDED WITH EXTRA BYTES FOR TESTING PURPOSES 1234567890")
        try {
            val badImport = diskManager.importFromLocalFile(fakeDisk)
            assertTrue("Non-QCOW2 file must be rejected on import", badImport.isFailure)

            val invalidPid = engine.startVirtualMachine(
                VmLaunchConfig(diskPath = fakeDisk.absolutePath),
                listener
            )
            assertEquals(-11, invalidPid)
            assertFalse(engine.isRunning())
            assertTrue(logs.any { it.contains("Invalid QCOW2") })
        } finally {
            fakeDisk.delete()
        }

        // 3. Verify genuine QCOW2 import preserves original file, emits progress, and persists across reopen
        val sourceDisk = File(context.cacheDir, "ubuntu-test-import.qcow2")
        if (sourceDisk.exists()) sourceDisk.delete()
        val (created, msg) = engine.createDiskImage(sourceDisk.absolutePath, 1)
        assertTrue("Failed to create source QCOW2 image: $msg", created)

        val progressCallbacks = AtomicInteger(0)
        var importedPath: String? = null
        try {
            val importResult = diskManager.importFromLocalFile(
                sourceDisk,
                object : DiskImportListener {
                    override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                        progressCallbacks.incrementAndGet()
                    }
                }
            )
            assertTrue("Valid QCOW2 import should succeed: \${importResult.exceptionOrNull()?.message}", importResult.isSuccess)
            val ready = importResult.getOrThrow()
            importedPath = ready.path

            assertTrue("Import progress callback should fire", progressCallbacks.get() > 0)
            assertTrue("Original source file must NOT be deleted", sourceDisk.exists())
            assertTrue("Imported copy must exist in app filesDir", File(ready.path).exists())
            assertEquals(sourceDisk.length(), File(ready.path).length())

            // Re-instantiate DiskImageManager to verify persistence across app restart
            val reopenedStatus = DiskImageManager(context).resolveActiveDisk()
            assertTrue("Expected DiskStatus.Ready after reopen, got $reopenedStatus", reopenedStatus is DiskStatus.Ready)
            assertEquals(ready.path, (reopenedStatus as DiskStatus.Ready).path)
        } finally {
            sourceDisk.delete()
            importedPath?.let { File(it).delete() }
            diskManager.clearActiveDiskPreference()
        }
    }

    @Test
    fun verifyRealQemuStartStdoutQmpStopAndRestart() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        val testDisk = File(context.cacheDir, "qemu-lifecycle-test.qcow2")
        if (testDisk.exists()) testDisk.delete()
        val (created, msg) = engine.createDiskImage(testDisk.absolutePath, 1)
        assertTrue("Failed to create test disk via qemu-img: $msg", created)

        val biosPath = extractBiosIfPresent(context)
        val seedInfo = CloudInitSeedGenerator(context).ensureSeedIso()
        val capturedOutput = Collections.synchronizedList(mutableListOf<String>())
        val qmpReadyLatch = CountDownLatch(1)
        val guestConfirmedLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                capturedOutput.add(if (isError) "[ERR] $line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                if (running && pid > 0) {
                    qmpReadyLatch.countDown()
                }
            }

            override fun onGuestConfirmed(pid: Int, qmpSummary: String?) {
                guestConfirmedLatch.countDown()
            }
        }

        val args = engine.buildQemuArguments(
            VmLaunchConfig(
                cpuCores = 2,
                ramMb = 2048,
                diskPath = testDisk.absolutePath,
                seedIsoPath = seedInfo.isoPath
            )
        ).toList()
        assertTrue("Args must attach primary virtio-blk drive", args.any { it.contains("drive=hd0,bootindex=1") })
        assertTrue("Args must attach cloud-init CIDATA drive", args.any { it.contains("id=cidata") })
        assertTrue("Ubuntu TCG args must stay on cortex-a57", args.contains("cortex-a57"))
        assertTrue("Ubuntu args must stay -nographic", args.contains("-nographic"))
        assertFalse("Ubuntu args must NOT attach Android vdb userdata", args.any { it.contains("id=vdb") })
        assertFalse("Ubuntu args must NOT open Android VNC", args.contains("-vnc"))
        if (engine.isHost64Bit()) {
            assertTrue("64-bit host should enable tcg,thread=multi", args.contains("tcg,thread=multi"))
            assertTrue("64-bit host should allow 2048M RAM", args.contains("2048M"))
        } else {
            assertTrue("32-bit host must use tcg,thread=single (TCG_OVERSIZED_GUEST)", args.contains("tcg,thread=single"))
            assertTrue("32-bit host must clamp RAM <= 768M", args.contains("768M"))
        }

        val config = VmLaunchConfig(
            name = "DroidForge-Test-\${engine.getRuntimeAbi()}",
            cpuCores = 2,
            ramMb = 512,
            diskPath = testDisk.absolutePath,
            biosPath = biosPath,
            seedIsoPath = seedInfo.isoPath,
            enableNetworking = true,
            useKvmIfAvailable = false
        )

        try {
            val pid1 = engine.startVirtualMachine(config, listener)
            assertTrue("Expected real QEMU pid > 0, got $pid1", pid1 > 0)
            assertTrue("QEMU state latch should signal starting", qmpReadyLatch.await(3, TimeUnit.SECONDS))
            assertTrue("QEMU monitor must confirm live QMP execution", guestConfirmedLatch.await(6, TimeUnit.SECONDS))
            assertTrue("nativeIsProcessAlive must report true for live QEMU process", engine.isRunning())

            val qmpStatus = engine.sendQmpCommand("query-status")
            assertNotNull(qmpStatus)
            assertTrue(
                "Expected real QMP JSON response containing return/QMP, got: $qmpStatus",
                qmpStatus.contains("QMP") && qmpStatus.contains("\\"return\\"") && !qmpStatus.contains("\\"error\\"")
            )

            // Verify real stdout/stderr lines (Exec line + any firmware/serial output)
            assertTrue("Captured output should contain real execution/process lines", capturedOutput.isNotEmpty())

            // Stop and verify termination
            engine.stopVirtualMachine(force = false, listener = listener)
            assertFalse("QEMU process must no longer be alive after stop", engine.isRunning())
            assertEquals(-1, engine.currentPid)

            // Restart and verify a new PID is spawned
            val pid2 = engine.restartVirtualMachine(config, listener)
            assertTrue("Expected new real QEMU pid > 0 after restart, got $pid2", pid2 > 0)
            assertNotEquals("Restarted QEMU must receive a new OS PID", pid1, pid2)
            assertTrue("Restarted QEMU must be alive", engine.isRunning())
        } finally {
            engine.stopVirtualMachine(force = true, listener = listener)
            testDisk.delete()
        }
    }

    @Test
    fun verifyRealArm64GuestBootUnameMWhenImagesPresent() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val diskStatus = DiskImageManager(context).resolveActiveDisk()
        val biosPath = extractBiosIfPresent(context)
        val kernelFile = File(context.filesDir, "vmlinuz-arm64")
        val initrdFile = File(context.filesDir, "initrd-arm64")

        // Executes full Ubuntu ARM64 boot whenever disk + (UEFI BIOS or kernel+initrd) are present
        assumeTrue(
            "Skipping full Ubuntu guest boot test: download or import QCOW2 disk and ensure edk2-aarch64-code.fd exists",
            diskStatus is DiskStatus.Ready && (biosPath != null || (kernelFile.exists() && initrdFile.exists()))
        )
        val diskPath = (diskStatus as DiskStatus.Ready).path
        val seedInfo = CloudInitSeedGenerator(context).ensureSeedIso()

        val engine = GuestVmEngine(context)
        val uartLines = Collections.synchronizedList(mutableListOf<String>())
        val loginPromptLatch = CountDownLatch(1)
        val passwordPromptLatch = CountDownLatch(1)
        val shellPromptLatch = CountDownLatch(1)
        val unameLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                uartLines.add(line)
                if (line.contains("login:")) {
                    loginPromptLatch.countDown()
                }
                if (line.contains("Password:")) {
                    passwordPromptLatch.countDown()
                }
                if (line.contains("# ") || line.contains("$ ") || line.contains(":~$")) {
                    shellPromptLatch.countDown()
                }
                if (line.trim() == "aarch64") {
                    unameLatch.countDown()
                }
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
        }

        try {
            val pid = engine.startVirtualMachine(
                VmLaunchConfig(
                    cpuCores = if (engine.isHost64Bit()) 4 else 2,
                    ramMb = if (engine.isHost64Bit()) 2048 else 768,
                    diskPath = diskPath,
                    kernelPath = if (kernelFile.exists()) kernelFile.absolutePath else null,
                    initrdPath = if (initrdFile.exists()) initrdFile.absolutePath else null,
                    biosPath = biosPath,
                    seedIsoPath = seedInfo.isoPath
                ),
                listener
            )
            assertTrue("Guest boot requires pid > 0", pid > 0)

            val sawLoginOrShell = loginPromptLatch.await(240, TimeUnit.SECONDS) || shellPromptLatch.getCount() == 0L
            assertTrue("Timed out waiting for Ubuntu UART login/shell prompt", sawLoginOrShell)

            if (shellPromptLatch.getCount() > 0L) {
                assertTrue("Failed sending cloud-init username over UART", engine.sendSerialCommand(seedInfo.username))
                assertTrue("Timed out waiting for UART Password prompt", passwordPromptLatch.await(20, TimeUnit.SECONDS))
                assertTrue("Failed sending cloud-init password over UART", engine.sendSerialCommand(seedInfo.password))
                assertTrue("Timed out waiting for authenticated Ubuntu bash prompt", shellPromptLatch.await(30, TimeUnit.SECONDS))
            }

            assertTrue("Failed to send uname -m over UART stdin", engine.sendSerialCommand("uname -m"))
            assertTrue("Expected guest uname -m UART output to contain aarch64", unameLatch.await(15, TimeUnit.SECONDS))
        } finally {
            engine.stopVirtualMachine(force = true, listener = listener)
        }
    }

    @Test
    fun verifyAndroidGuestReadinessAndArgumentGeneration() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)
        val androidManager = AndroidGuestManager(context)

        val paths = androidManager.getPaths()
        assertNotNull("Android guest baseDir should be defined", paths.baseDir)
        assertEquals("Image", paths.kernelFile.name)
        assertEquals("ramdisk.img", paths.initrdFile.name)
        assertEquals("system.img", paths.systemDiskFile.name)
        assertEquals("vda.qcow2", paths.uefiSystemDiskFile.name)
        assertEquals("efi_vars.fd", paths.efiVarsFile.name)
        assertEquals("userdata.qcow2", paths.userdataDiskFile.name)
        assertNotEquals(
            "Android userdata path must stay separated from Ubuntu QCOW2 path",
            File(DiskImageManager(context).getDefaultDiskPath()).canonicalPath,
            paths.userdataDiskFile.canonicalPath
        )

        // 1. Initial readiness report without files
        val initialReport = androidManager.evaluateReadiness()
        assertFalse("Guest should not be bootable when kernel/system/vda.qcow2 are missing", initialReport.isBootable)
        assertFalse(initialReport.kernel.exists)
        assertFalse(initialReport.systemDisk.exists)
        assertFalse(initialReport.uefiSystemDisk.exists)
        assertTrue(initialReport.summary.contains("missing") || initialReport.summary.contains("Bundle"))

        // 2. Userdata init requires verified Android system image first; after placing valid UEFI QCOW2 vda.qcow2 it succeeds & persists
        val (blockedInit, blockedMsg) = androidManager.initUserdataDisk(engine, sizeGb = 2)
        assertFalse("initUserdataDisk should refuse before system image exists", blockedInit)
        assertTrue(blockedMsg.contains("Verify compatible"))

        val (_, vdaMsg) = engine.createDiskImage(paths.uefiSystemDiskFile.absolutePath, 1)
        assertTrue("vda.qcow2 creation failed: $vdaMsg", paths.uefiSystemDiskFile.exists())
        val (created, msg) = androidManager.initUserdataDisk(engine, sizeGb = 2)
        assertTrue("Userdata disk creation failed: $msg", created)
        assertTrue(paths.userdataDiskFile.exists() && paths.userdataDiskFile.length() > 0L)

        val validation = DiskImageManager(context).validateQcow2File(paths.userdataDiskFile)
        assertTrue("Userdata disk must be valid QCOW2: \${validation.errorMessage}", validation.valid)

        val (reinitSuccess, reinitMsg) = androidManager.initUserdataDisk(engine, sizeGb = 2)
        assertTrue("Re-initializing valid userdata disk should succeed: $reinitMsg", reinitSuccess)
        assertTrue(reinitMsg.contains("Existing persistent userdata QCOW2 preserved"))

        // 3. Reject fake/incompatible files even if named Image / system.img / ramdisk.img + check UEFI_DISK args
        val fakeKernel = File(context.cacheDir, "fake-kernel-Image")
        val fakeSystem = File(context.cacheDir, "fake-system.img")
        val fakeInitrd = File(context.cacheDir, "fake-ramdisk.img")
        try {
            fakeKernel.writeText("NOT_AN_ARM64_KERNEL")
            fakeSystem.writeText("NOT_AN_EXT4_SYSTEM")
            fakeInitrd.writeText("NOT_A_RAMDISK")

            assertFalse(androidManager.validateComponentFile(fakeKernel, com.droidforge.virtualphone.vm.AndroidComponentType.KERNEL).valid)
            assertFalse(androidManager.validateComponentFile(fakeSystem, com.droidforge.virtualphone.vm.AndroidComponentType.SYSTEM).valid)
            assertFalse(androidManager.validateComponentFile(fakeInitrd, com.droidforge.virtualphone.vm.AndroidComponentType.INITRD).valid)

            val biosPath = extractBiosIfPresent(context)
            val testEfiVarsQcow = File(context.cacheDir, "test-efi-vars.fd")
            val qcowEfiBytes = ByteArray(104).apply {
                this[0] = 'Q'.code.toByte()
                this[1] = 'F'.code.toByte()
                this[2] = 'I'.code.toByte()
                this[3] = 0xFB.toByte()
                java.nio.ByteBuffer.wrap(this).order(java.nio.ByteOrder.BIG_ENDIAN).apply {
                    putInt(4, 3)
                    putInt(20, 16)
                    putLong(24, 64L * 1024L * 1024L)
                    putInt(100, 104)
                }
            }
            testEfiVarsQcow.writeBytes(qcowEfiBytes)
            try {
                assertTrue(
                    "QCOW2 efi_vars.fd must pass EFI_VARS validation",
                    androidManager.validateComponentFile(testEfiVarsQcow, com.droidforge.virtualphone.vm.AndroidComponentType.EFI_VARS).valid
                )
                if (biosPath != null) {
                    val uefiArgs = engine.buildQemuArguments(
                        VmLaunchConfig(
                            name = "Android-UEFI-Test",
                            osType = GuestOsType.ANDROID,
                            cpuCores = 4,
                            ramMb = 2048,
                            androidConfig = AndroidGuestLaunchConfig(
                                bootProfile = com.droidforge.virtualphone.vm.AndroidBootProfile.UEFI_DISK,
                                biosPath = biosPath,
                                efiVarsPath = testEfiVarsQcow.absolutePath,
                                uefiSystemDiskPath = paths.uefiSystemDiskFile.absolutePath,
                                userdataDiskPath = paths.userdataDiskFile.absolutePath,
                                enableVirtioGpu = true,
                                enableVirtioInput = true
                            )
                        )
                    ).toList()
                    assertTrue("UEFI args must attach pflash0 BIOS with file.locking=off", uefiArgs.any { it.contains("if=pflash,unit=0") && it.contains("file.locking=off") })
                    assertTrue("UEFI args must detect QCOW2 efi_vars.fd format=qcow2 on pflash1", uefiArgs.any { it.contains("if=pflash,unit=1") && it.contains("format=qcow2") })
                    assertTrue("UEFI args must attach vda.qcow2 with discard=unmap", uefiArgs.any { it.contains("id=vda") && it.contains("discard=unmap,detect-zeroes=unmap") })
                    assertTrue("UEFI args must attach vda.qcow2 bootindex=0", uefiArgs.any { it.contains("drive=vda,bootindex=0") })
                    assertTrue("UEFI args must attach vdb userdata with discard=unmap", uefiArgs.any { it.contains("id=vdb") && it.contains("discard=unmap,detect-zeroes=unmap") })
                    assertTrue("UEFI args must attach vdb userdata bootindex=1", uefiArgs.any { it.contains("drive=vdb,bootindex=1") })
                    assertTrue("Android TCG args must use -cpu max,pauth-impdef=on", uefiArgs.contains("max,pauth-impdef=on"))
                    assertTrue("UEFI args must attach virtio-gpu-pci with EDID resolution", uefiArgs.any { it.startsWith("virtio-gpu-pci") && it.contains("xres=720") && it.contains("yres=1280") })
                    assertTrue("UEFI args must attach usb-tablet", uefiArgs.any { it.startsWith("usb-tablet") })
                }
            } finally {
                testEfiVarsQcow.delete()
            }

            val androidConfig = AndroidGuestLaunchConfig(
                bootProfile = com.droidforge.virtualphone.vm.AndroidBootProfile.DIRECT_KERNEL,
                kernelPath = fakeKernel.absolutePath,
                initrdPath = fakeInitrd.absolutePath,
                systemDiskPath = fakeSystem.absolutePath,
                systemDiskFormat = "raw",
                vendorDiskPath = null,
                userdataDiskPath = paths.userdataDiskFile.absolutePath,
                kernelAppend = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
                enableVirtioGpu = true,
                enableVirtioInput = true
            )

            val vmConfig = VmLaunchConfig(
                name = "Android-Test-VM",
                osType = GuestOsType.ANDROID,
                cpuCores = 4,
                ramMb = 2048,
                androidConfig = androidConfig
            )

            val args = engine.buildQemuArguments(vmConfig).toList()
            assertTrue("Args must contain -kernel", args.contains("-kernel") && args.contains(fakeKernel.absolutePath))
            assertTrue("Args must contain -initrd", args.contains("-initrd") && args.contains(fakeInitrd.absolutePath))
            assertTrue("Args must contain -append with recommended append", args.contains("-append") && args.contains(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND))
            assertTrue("Args must configure VirtIO system drive sys0", args.any { it.contains("id=sys0") } && args.any { it.contains("drive=sys0,bootindex=1") })
            assertTrue("Args must configure VirtIO userdata drive data0", args.any { it.contains("id=data0") } && args.any { it.contains("drive=data0") })
            assertTrue("Args must attach virtio-gpu-pci with EDID resolution", args.any { it.startsWith("virtio-gpu-pci") && it.contains("xres=720") && it.contains("yres=1280") })
            assertTrue("Args must attach virtio-tablet-pci", args.contains("virtio-tablet-pci"))
            assertTrue("Args must attach virtio-keyboard-pci", args.contains("virtio-keyboard-pci"))
            assertTrue("Args must specify -display none for Android", args.contains("-display") && args.contains("none"))
            assertTrue("Args must specify -vnc 127.0.0.1:1 for Android display server", args.contains("-vnc") && args.contains("127.0.0.1:1"))

            // Launch with fake kernel must be rejected (-24) without spawning QEMU
            val logs = mutableListOf<String>()
            val rejectPid = engine.startVirtualMachine(vmConfig, object : VmEventListener {
                override fun onOutput(line: String, isError: Boolean) {
                    logs.add(line)
                }
                override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
            })
            assertEquals("Start should fail with code -24 when kernel header is invalid", -24, rejectPid)
            assertTrue("Error log must mention incompatible kernel", logs.any { it.contains("Incompatible Android kernel") })
        } finally {
            fakeKernel.delete()
            fakeSystem.delete()
            fakeInitrd.delete()
            paths.uefiSystemDiskFile.delete()
            paths.userdataDiskFile.delete()
        }
    }

    @Test
    fun verifyAndroidDisplayBridgeAndBootStageDetection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        // 1. Test Boot Stage & Lifecycle parsing transitions
        val recordedStages = mutableListOf<AndroidBootStage>()
        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {}
            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
            override fun onBootStageChanged(stage: AndroidBootStage, detail: String) {
                recordedStages.add(stage)
            }
        }

        engine.parseLineForBootStage("[    0.000000] Linux version 6.1.0-android14 (gcc)", listener)
        assertEquals(AndroidBootStage.KERNEL_BOOTING, engine.currentBootStage)
        assertEquals(com.droidforge.virtualphone.vm.VmLifecycleState.BOOTING, engine.currentLifecycleState)

        engine.parseLineForBootStage("init: init first stage started", listener)
        assertEquals(AndroidBootStage.INIT_SECOND_STAGE, engine.currentBootStage)

        engine.parseLineForBootStage("init: starting service 'adbd'...", listener)
        assertEquals(AndroidBootStage.INIT_SECOND_STAGE, engine.currentBootStage)

        engine.parseLineForBootStage("SurfaceFlinger is starting...", listener)
        assertEquals(AndroidBootStage.GRAPHICS_ACTIVE, engine.currentBootStage)

        engine.parseLineForBootStage("[sys.boot_completed]: [1]", listener)
        assertEquals(AndroidBootStage.SYSTEM_READY, engine.currentBootStage)
        assertEquals(com.droidforge.virtualphone.vm.VmLifecycleState.RUNNING, engine.currentLifecycleState)

        engine.parseLineForBootStage("Kernel panic - not syncing: Fatal exception", listener)
        assertEquals(AndroidBootStage.BOOT_FAILED, engine.currentBootStage)
        assertEquals(com.droidforge.virtualphone.vm.VmLifecycleState.ERROR, engine.currentLifecycleState)

        // 2. Test QMP JSON payload formatting for input-send-event & query-status
        assertEquals("{\\"execute\\":\\"query-status\\"}", engine.buildQmpCommandJson("query-status"))
        assertEquals(
            "{\\"execute\\":\\"input-send-event\\",\\"arguments\\":{\\"events\\":[{\\"type\\":\\"btn\\",\\"data\\":{\\"down\\":true,\\"button\\":\\"left\\"}}]}}",
            engine.buildQmpCommandJson(
                "input-send-event",
                "{\\"events\\":[{\\"type\\":\\"btn\\",\\"data\\":{\\"down\\":true,\\"button\\":\\"left\\"}}]}"
            )
        )

        // 3. Test AndroidDisplayBridge instantiation, navigation methods, and text input
        val bridge = AndroidDisplayBridge(engine)
        assertEquals(AndroidDisplayBridge.DEFAULT_GUEST_WIDTH, bridge.guestWidth)
        assertEquals(AndroidDisplayBridge.DEFAULT_GUEST_HEIGHT, bridge.guestHeight)
        assertFalse("Bridge socket should initially be disconnected", bridge.stats.connected)

        bridge.pressBack()
        bridge.pressHome()
        bridge.pressMenu()
        bridge.pressPower()
        bridge.pressVolumeUp()
        bridge.pressVolumeDown()
        bridge.sendTextInput("hello\\n")
        bridge.release()
    }

    @Test
    fun verifyGuestAdbApkInspectorAndQcow2VersionRejection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val diskManager = DiskImageManager(context)

        // Verify corrupt QCOW2 header version mismatch is rejected cleanly
        val badHdr = ByteArray(104).apply {
            this[0] = 'Q'.code.toByte()
            this[1] = 'F'.code.toByte()
            this[2] = 'I'.code.toByte()
            this[3] = 0xFB.toByte()
            java.nio.ByteBuffer.wrap(this).order(java.nio.ByteOrder.BIG_ENDIAN).putInt(4, 99)
        }
        val badQcowRes = diskManager.validateQcow2Header(badHdr, badHdr.size, badHdr.size.toLong())
        assertFalse("Unsupported QCOW2 version 99 must be rejected", badQcowRes.valid)
        assertTrue(badQcowRes.errorMessage?.contains("version") == true)

        // Verify GuestAdbClient inspects ARM64 APK inside app cache
        val sampleApk = File(context.cacheDir, "inst-arm64-test.apk")
        try {
            ZipOutputStream(sampleApk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("classes.dex")); zos.write(byteArrayOf(1, 2, 3, 4)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("lib/arm64-v8a/libdummy.so")); zos.write(byteArrayOf(0x7F, 'E'.code.toByte())); zos.closeEntry()
            }
            val inspection = GuestAdbClient.inspectApkArchive(sampleApk, "inst-arm64-test.apk")
            assertTrue(inspection.valid)
            assertTrue(inspection.isCompatibleWithGuestAbis(listOf("arm64-v8a")))

            val adbClient = GuestAdbClient(context)
            val status = adbClient.probeGuestStatus("127.0.0.1", 59999)
            assertFalse("Probing closed port must return offline cleanly without throwing", status.connected)
        } finally {
            sampleApk.delete()
        }
    }
}


`,

    'scripts/build-qemu-android.sh': `#!/usr/bin/env bash
set -Eeuo pipefail

# Reproducible Android NDK cross-compilation script for official QEMU 9.1.0 (aarch64-softmmu)
# Supported Android ABIs:
#   - arm64-v8a    (64-bit Android, API 29+, /system/bin/linker64) [default]
#   - armeabi-v7a  (32-bit Android, API 29+, /system/bin/linker)
#
# Usage:
#   bash scripts/build-qemu-android.sh [ANDROID_DIR] [TARGET_ABI]
#   TARGET_ABI=armeabi-v7a bash scripts/build-qemu-android.sh android

ROOT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="\${1:-$([[ -d "$ROOT_DIR/android/app" ]] && echo "$ROOT_DIR/android" || echo "$ROOT_DIR")}"
TARGET_ABI="\${2:-\${TARGET_ABI:-arm64-v8a}}"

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

BUILD_DIR="\${BUILD_DIR:-$ROOT_DIR/.qemu-build-\${ABI_DIR_TAG}}"
SYSROOT="$BUILD_DIR/sysroot"
SRC_DIR="$BUILD_DIR/src"
CROSS_BIN="$BUILD_DIR/cross-bin"
JNILIBS_DIR="$ANDROID_DIR/app/src/main/jniLibs/$TARGET_ABI"
ASSETS_QEMU_DIR="$ANDROID_DIR/app/src/main/assets/qemu"

QEMU_VERSION="9.1.0"
QEMU_URL="https://download.qemu.org/qemu-\${QEMU_VERSION}.tar.xz"
QEMU_SHA256="816b7022a8ba7c2ac30e2e0cf973e826f6bcc8505339603212c5ede8e94d7834"

ZLIB_VERSION="1.3.1"
LIBFFI_VERSION="3.4.6"
PCRE2_VERSION="10.44"
GLIB_VERSION="2.80.5"
PIXMAN_VERSION="0.43.4"
LIBSLIRP_VERSION="4.8.0"

API_LEVEL="\${ANDROID_API_LEVEL:-29}"
JOBS="\${JOBS:-$(nproc 2>/dev/null || echo 4)}"

# Deterministic Android NDK discovery
resolve_ndk() {
  if [[ -n "\${ANDROID_NDK_HOME:-}" && -d "$ANDROID_NDK_HOME" ]]; then
    echo "$ANDROID_NDK_HOME"
    return 0
  fi
  for sdk_root in "\${ANDROID_HOME:-}" "\${ANDROID_SDK_ROOT:-}" "/usr/local/lib/android/sdk"; do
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
  HOST_TAG="\${HOST_OS}-\${HOST_ARCH}"
fi

TOOLCHAIN="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/$HOST_TAG"
if [[ ! -d "$TOOLCHAIN" ]]; then
  echo "ERROR: NDK LLVM toolchain not found at $TOOLCHAIN" >&2
  exit 1
fi

TARGET_CC="$TOOLCHAIN/bin/\${NDK_TRIPLE}\${API_LEVEL}-clang"
TARGET_CXX="$TOOLCHAIN/bin/\${NDK_TRIPLE}\${API_LEVEL}-clang++"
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
exec pkg-config "\\$@"
EOF
chmod +x "$ANDROID_PKG_CONFIG"

# Cross-prefix wrapper directory so QEMU configure finds NDK llvm-* tools
PREFIX_NO_DASH="\${QEMU_CROSS_PREFIX%-}"
ln -sf "$TARGET_CC" "$CROSS_BIN/\${PREFIX_NO_DASH}-cc"
ln -sf "$TARGET_CC" "$CROSS_BIN/\${PREFIX_NO_DASH}-gcc"
ln -sf "$TARGET_CXX" "$CROSS_BIN/\${PREFIX_NO_DASH}-cxx"
ln -sf "$TARGET_CXX" "$CROSS_BIN/\${PREFIX_NO_DASH}-g++"
ln -sf "$NDK_AR" "$CROSS_BIN/\${PREFIX_NO_DASH}-ar"
ln -sf "$NDK_RANLIB" "$CROSS_BIN/\${PREFIX_NO_DASH}-ranlib"
ln -sf "$NDK_STRIP" "$CROSS_BIN/\${PREFIX_NO_DASH}-strip"
ln -sf "$NDK_NM" "$CROSS_BIN/\${PREFIX_NO_DASH}-nm"
ln -sf "$NDK_OBJCOPY" "$CROSS_BIN/\${PREFIX_NO_DASH}-objcopy"
ln -sf "$ANDROID_PKG_CONFIG" "$CROSS_BIN/\${PREFIX_NO_DASH}-pkg-config"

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
  MESON_C_ARGS="['-O2', '-fPIC', \${MESON_ARCH_CFLAGS_ARRAY}'-I$SYSROOT/include']"
else
  MESON_C_ARGS="['-O2', '-fPIC', '-I$SYSROOT/include']"
fi

if [[ -n "$ARCH_LDFLAGS" ]]; then
  MESON_ARCH_LDFLAGS_ARRAY=""
  for flag in $ARCH_LDFLAGS; do
    MESON_ARCH_LDFLAGS_ARRAY+="'$flag', "
  done
  MESON_LINK_ARGS="[\${MESON_ARCH_LDFLAGS_ARRAY}'-L$SYSROOT/lib']"
else
  MESON_LINK_ARGS="['-L$SYSROOT/lib']"
fi

# Target cross-file for Meson (omit -D__ANDROID_API__ so Clang does not emit -Wmacro-redefined under -Werror)
CROSS_FILE="$BUILD_DIR/android-\${ABI_DIR_TAG}-cross.txt"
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
  local expected_sha256="\${3:-}"
  local archive="$BUILD_DIR/$(basename "$url")"
  if [[ ! -d "$SRC_DIR/$name" ]]; then
    if [[ ! -f "$archive" ]]; then
      echo "==> Downloading $url"
      curl -fSL --retry 3 -o "$archive" "$url"
    fi
    if [[ -n "$expected_sha256" ]]; then
      echo "==> Verifying SHA256 for $(basename "$archive")"
      echo "\${expected_sha256}  $archive" | sha256sum -c -
    fi
    echo "==> Extracting $archive"
    mkdir -p "$SRC_DIR/$name"
    tar -xf "$archive" -C "$SRC_DIR/$name" --strip-components=1
  fi
}

verify_static_target_archive() {
  local lib_path="$1"
  local pkg_name="\${2:-}"
  if [[ ! -f "$lib_path" ]]; then
    echo "ERROR: Expected static archive missing: $lib_path" >&2
    exit 1
  fi
  local first_obj=""
  first_obj="$("$NDK_AR" t "$lib_path" | awk '/\\.o$/ { print; exit }')"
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

COMMON_CFLAGS="-O2 -fPIC\${ARCH_CFLAGS:+ $ARCH_CFLAGS}"

# 1. zlib (static)
if [[ ! -f "$SYSROOT/lib/libz.a" ]]; then
  download_and_extract "zlib" "https://github.com/madler/zlib/releases/download/v\${ZLIB_VERSION}/zlib-\${ZLIB_VERSION}.tar.gz"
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
  download_and_extract "libffi" "https://github.com/libffi/libffi/releases/download/v\${LIBFFI_VERSION}/libffi-\${LIBFFI_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/libffi"
    sed -i 's/\`$CC[^\`]*-print-multi-os-directory\`/./g' configure
    export CC="$TARGET_CC" CXX="$TARGET_CXX" AR="$NDK_AR" RANLIB="$NDK_RANLIB" STRIP="$NDK_STRIP"
    export CFLAGS="$COMMON_CFLAGS"
    export CXXFLAGS="$COMMON_CFLAGS"
    ./configure \\
      --host="$AUTOTOOLS_HOST" \\
      --prefix="$SYSROOT" \\
      --libdir="$SYSROOT/lib" \\
      --enable-static \\
      --disable-shared \\
      --disable-docs \\
      --with-pic
    make -j"$JOBS"
    make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libffi.a" "libffi"

# 3. pcre2 (static)
if [[ ! -f "$SYSROOT/lib/libpcre2-8.a" ]]; then
  download_and_extract "pcre2" "https://github.com/PCRE2Project/pcre2/releases/download/pcre2-\${PCRE2_VERSION}/pcre2-\${PCRE2_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/pcre2"
    export CC="$TARGET_CC" CXX="$TARGET_CXX" AR="$NDK_AR" RANLIB="$NDK_RANLIB" STRIP="$NDK_STRIP"
    export CFLAGS="$COMMON_CFLAGS"
    ./configure \\
      --host="$AUTOTOOLS_HOST" \\
      --prefix="$SYSROOT" \\
      --libdir="$SYSROOT/lib" \\
      --enable-static \\
      --disable-shared \\
      --enable-pcre2-8 \\
      --disable-pcre2grep-jit \\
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
  download_and_extract "glib" "https://download.gnome.org/sources/glib/2.80/glib-\${GLIB_VERSION}.tar.xz"
  rm -rf "$BUILD_DIR/build-glib"
  meson setup "$BUILD_DIR/build-glib" "$SRC_DIR/glib" \\
    --native-file "$NATIVE_FILE" \\
    --cross-file "$CROSS_FILE" \\
    --prefix="$SYSROOT" \\
    --libdir=lib \\
    --default-library=static \\
    -Dlibmount=disabled \\
    -Dselinux=disabled \\
    -Dtests=false \\
    -Dglib_debug=disabled \\
    -Dman-pages=disabled \\
    -Dnls=disabled
  ninja -C "$BUILD_DIR/build-glib" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-glib"
fi
verify_static_target_archive "$SYSROOT/lib/libglib-2.0.a" "glib-2.0"

# 5. pixman (static)
if [[ ! -f "$SYSROOT/lib/libpixman-1.a" ]]; then
  download_and_extract "pixman" "https://www.cairographics.org/releases/pixman-\${PIXMAN_VERSION}.tar.gz"
  rm -rf "$BUILD_DIR/build-pixman"
  PIXMAN_EXTRA_OPTS=()
  if [[ "$TARGET_ABI" == "armeabi-v7a" ]]; then
    # Disable legacy GAS ARMv6/NEON .S intrinsics on 32-bit Clang so pixman builds purely in portable C
    PIXMAN_EXTRA_OPTS+=(-Darm-simd=disabled -Dneon=disabled -Diwmmxt=disabled)
  fi
  meson setup "$BUILD_DIR/build-pixman" "$SRC_DIR/pixman" \\
    --native-file "$NATIVE_FILE" \\
    --cross-file "$CROSS_FILE" \\
    --prefix="$SYSROOT" \\
    --libdir=lib \\
    --default-library=static \\
    -Dlibpng=disabled \\
    -Dtests=disabled \\
    -Dopenmp=disabled \\
    "\${PIXMAN_EXTRA_OPTS[@]}"
  ninja -C "$BUILD_DIR/build-pixman" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-pixman"
fi
verify_static_target_archive "$SYSROOT/lib/libpixman-1.a" "pixman-1"

# 6. libslirp (static user-mode networking)
if [[ ! -f "$SYSROOT/lib/libslirp.a" ]]; then
  download_and_extract "libslirp" "https://gitlab.freedesktop.org/slirp/libslirp/-/archive/v\${LIBSLIRP_VERSION}/libslirp-v\${LIBSLIRP_VERSION}.tar.gz"
  rm -rf "$BUILD_DIR/build-slirp"
  meson setup "$BUILD_DIR/build-slirp" "$SRC_DIR/libslirp" \\
    --native-file "$NATIVE_FILE" \\
    --cross-file "$CROSS_FILE" \\
    --prefix="$SYSROOT" \\
    --libdir=lib \\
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
    "#include \\"qemu/osdep.h\\"\\n#include \\"sysemu/hostmem.h\\"\\n#include \\"qapi/error.h\\"",
    "#include \\"qemu/osdep.h\\"\\n#include \\"sysemu/hostmem.h\\"\\n#include \\"qapi/error.h\\"\\n#ifdef __ANDROID__\\n#include <sys/syscall.h>\\n#include <linux/memfd.h>\\n#endif",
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
        hits = re.findall(r"\\b(st_atime_nsec|st_mtime_nsec|st_ctime_nsec)\\b", content)
        if hits:
            raise RuntimeError(f"Unpatched conflicting identifier(s) {hits} found in {sub}/{fname}")

print("Verified: 0 conflicting st_{a,m,c}time_nsec occurrences remain in fsdev/ or hw/9pfs/.")
PYEOF

# Real NDK compiler verification: compile fsdev/9p-marshal.h alongside real Android NDK <sys/stat.h>
echo "==> Verifying patched fsdev/9p-marshal.h against real Android NDK <sys/stat.h> macros ($TARGET_ABI)..."
VERIFY_9P_DIR="$BUILD_DIR/verify-9p"
mkdir -p "$VERIFY_9P_DIR"
sed 's|#include "p9array.h"|#define P9ARRAY_DECLARE_TYPE(T) typedef struct { T *data; } T##Array|' \\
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

QEMU_EXTRA_CFLAGS="-O2 -fPIE\${ARCH_CFLAGS:+ $ARCH_CFLAGS} -I$SYSROOT/include"
QEMU_EXTRA_LDFLAGS="-pie -L$SYSROOT/lib\${ARCH_LDFLAGS:+ $ARCH_LDFLAGS}"

(
  cd "$QEMU_BUILD"
  export PATH="$CROSS_BIN:$PATH"
  export PKG_CONFIG="$ANDROID_PKG_CONFIG"
  export PKG_CONFIG_LIBDIR="$SYSROOT/lib/pkgconfig:$SYSROOT/share/pkgconfig"
  unset PKG_CONFIG_PATH

  "$SRC_DIR/qemu/configure" \\
    --cross-prefix="$QEMU_CROSS_PREFIX" \\
    --cc="$TARGET_CC" \\
    --cxx="$TARGET_CXX" \\
    --host-cc=gcc \\
    --prefix="$SYSROOT/qemu-out" \\
    --target-list=aarch64-softmmu \\
    --with-coroutine=sigaltstack \\
    --enable-tcg \\
    --enable-tools \\
    --enable-slirp \\
    --enable-fdt=internal \\
    --disable-kvm \\
    --disable-sdl \\
    --disable-gtk \\
    --disable-dbus-display \\
    --disable-curses \\
    --disable-brlapi \\
    --disable-guest-agent \\
    --disable-vhost-user \\
    --disable-docs \\
    --disable-werror \\
    --extra-cflags="$QEMU_EXTRA_CFLAGS" \\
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
  echo "$local_interp" | grep -qE ": \${ANDROID_LINKER_EXPECTED}\\]"
  echo "--- Dynamic NEEDED dependencies for $(basename "$out_bin") ---"
  NEEDED_DEPS="$("$NDK_READELF" -d "$out_bin" | grep "NEEDED")"
  echo "$NEEDED_DEPS"
  echo "$NEEDED_DEPS" | grep -q "libc\\.so"
  if echo "$NEEDED_DEPS" | grep -qE "libc\\.so\\.6|libpthread\\.so\\.0|libglib-2\\.0|libpixman"; then
    echo "ERROR: Non-Android host shared library dependency detected in $out_bin!" >&2
    exit 1
  fi
  sha256sum "$out_bin"
done

ls -lh "$JNILIBS_DIR" "$ASSETS_QEMU_DIR"
`,

    '.github/workflows/build-apks.yml': `name: Build Native QEMU 9.1 ARM64 & ARM32 Android APKs

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  verify-parity:
    name: Verify TypeScript & APK Generator Parity
    runs-on: ubuntu-24.04
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js 22
        if: hashFiles('package.json') != ''
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - name: Install npm dependencies cleanly
        if: hashFiles('package.json') != ''
        run: |
          set -Eeuo pipefail
          npm ci

      - name: Run TypeScript type check
        if: hashFiles('package.json') != ''
        run: |
          set -Eeuo pipefail
          npx tsc --noEmit

      - name: Verify APK generator byte-for-byte parity
        if: hashFiles('package.json') != ''
        run: |
          set -Eeuo pipefail
          npx tsx -e "
            import fs from 'node:fs';
            import path from 'node:path';
            import { generateVirtualPhoneAndroidProject } from './src/utils/apkGenerator';
            import { DEFAULT_VM_CONFIG } from './src/data/vmProfiles';
            const generated = generateVirtualPhoneAndroidProject(DEFAULT_VM_CONFIG);
            let mismatches = 0;
            for (const [relPath, expected] of Object.entries(generated)) {
              const diskPath = (relPath.startsWith('scripts/') || relPath.startsWith('.github/') || relPath === 'README.md')
                ? relPath
                : path.join('android', relPath);
              if (!fs.existsSync(diskPath)) {
                console.error('MISSING ON DISK:', diskPath);
                mismatches++;
                continue;
              }
              const actual = fs.readFileSync(diskPath, 'utf8');
              if (actual !== expected) {
                console.error('PARITY MISMATCH:', diskPath);
                mismatches++;
              }
            }
            if (mismatches > 0) process.exit(1);
            console.log('Verified 100% byte-for-byte parity across', Object.keys(generated).length, 'files.');
          "

  build-arm64:
    name: Cross-Compile QEMU 9.1.0 (arm64-v8a) & Build APK
    runs-on: ubuntu-24.04
    steps:
      - name: Checkout repository and submodules
        uses: actions/checkout@v4
        with:
          submodules: recursive

      - name: Install native build dependencies
        run: |
          set -Eeuo pipefail
          sudo apt-get update
          sudo apt-get install -y --no-install-recommends \\
            build-essential curl xz-utils bzip2 git pkg-config \\
            meson ninja-build cmake python3 python3-pip python3-setuptools python3-tomli \\
            flex bison autoconf automake libtool gettext texinfo binutils file unzip

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          java-version: '17'
          distribution: 'temurin'

      - name: Setup Android SDK & NDK r27c
        uses: android-actions/setup-android@v3
        with:
          packages: 'platforms;android-35 build-tools;35.0.0 ndk;27.2.12479018 cmake;3.22.1'

      - name: Resolve deterministic Android SDK & NDK paths
        shell: bash
        run: |
          set -Eeuo pipefail
          SDK_DIR="\${ANDROID_HOME:-\${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
          NDK_DIR="$SDK_DIR/ndk/27.2.12479018"
          if [ ! -d "$NDK_DIR" ]; then
            NDK_DIR="$(find "$SDK_DIR/ndk" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -n 1)"
          fi
          test -n "$NDK_DIR"
          test -d "$NDK_DIR"
          echo "ANDROID_HOME=$SDK_DIR" >> "$GITHUB_ENV"
          echo "ANDROID_SDK_ROOT=$SDK_DIR" >> "$GITHUB_ENV"
          echo "ANDROID_NDK_HOME=$NDK_DIR" >> "$GITHUB_ENV"
          echo "Resolved ANDROID_NDK_HOME=$NDK_DIR"

      - name: Cache verified QEMU 9.1.0 arm64-v8a static sysroot
        uses: actions/cache@v4
        with:
          path: .qemu-build-arm64/sysroot
          key: qemu-9.1.0-arm64-v8a-sysroot-v1-\${{ hashFiles('scripts/build-qemu-android.sh') }}

      - name: Cross-compile official QEMU 9.1.0 for Android arm64-v8a
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          chmod +x "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh"
          bash "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh" "$ANDROID_DIR" arm64-v8a 2>&1 | tee "$GITHUB_WORKSPACE/qemu-build-verification-arm64.txt"

      - name: Verify compiled ARM64 QEMU binaries exist before Gradle
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          JNI_DIR="$ANDROID_DIR/app/src/main/jniLibs/arm64-v8a"
          for bin in libqemu-system-aarch64.so libqemu-img.so; do
            if [ ! -s "$JNI_DIR/$bin" ] || [ ! -x "$JNI_DIR/$bin" ]; then
              echo "ERROR: Required ARM64 JNI binary missing or not executable: $JNI_DIR/$bin" >&2
              exit 1
            fi
          done
          BIOS_FILE="$ANDROID_DIR/app/src/main/assets/qemu/edk2-aarch64-code.fd"
          if [ ! -s "$BIOS_FILE" ]; then
            echo "ERROR: Required UEFI firmware missing or empty: $BIOS_FILE" >&2
            exit 1
          fi

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.9'

      - name: Run Unit Tests, Lint, and Build ARM64 APK & Test APK
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          cd "$ANDROID_DIR"
          gradle wrapper --gradle-version 8.9
          chmod +x gradlew
          ./gradlew testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest \\
            -PREQUIRE_QEMU_BINARY=ON -PTARGET_ABI=arm64-v8a 2>&1 | tee "$GITHUB_WORKSPACE/gradle-build-arm64.log"

      - name: Verify ARM64 APK exists, JNI libs present, Manifest, ELF64/AArch64 headers, and checksums
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          mkdir -p "$GITHUB_WORKSPACE/output_apks" "$GITHUB_WORKSPACE/apk-verify-arm64"
          APK_PATH="$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
          TEST_APK_PATH="$ANDROID_DIR/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
          if [ ! -s "$APK_PATH" ]; then
            echo "ERROR: ARM64 APK was not created at $APK_PATH" >&2
            exit 1
          fi
          if [ ! -s "$TEST_APK_PATH" ]; then
            echo "ERROR: ARM64 instrumentation test APK was not created at $TEST_APK_PATH" >&2
            exit 1
          fi

          unzip -l "$APK_PATH" | tee "$GITHUB_WORKSPACE/apk-contents-arm64.txt"
          for req_lib in \\
            "lib/arm64-v8a/libqemu_native_bridge.so" \\
            "lib/arm64-v8a/libqemu-system-aarch64.so" \\
            "lib/arm64-v8a/libqemu-img.so" \\
            "lib/arm64-v8a/libc++_shared.so"; do
            if ! grep -q "$req_lib" "$GITHUB_WORKSPACE/apk-contents-arm64.txt"; then
              echo "ERROR: Required JNI library missing from ARM64 APK: $req_lib" >&2
              exit 1
            fi
          done
          grep -q "assets/qemu/edk2-aarch64-code.fd" "$GITHUB_WORKSPACE/apk-contents-arm64.txt"
          if grep -q "lib/armeabi-v7a/" "$GITHUB_WORKSPACE/apk-contents-arm64.txt"; then
            echo "ERROR: ARM64 APK unexpectedly contains armeabi-v7a libraries!" >&2
            exit 1
          fi

          AAPT2="$ANDROID_HOME/build-tools/35.0.0/aapt2"
          test -x "$AAPT2"
          "$AAPT2" dump xmltree --file AndroidManifest.xml "$APK_PATH" | tee "$GITHUB_WORKSPACE/apk-manifest-arm64.txt"
          grep -q "extractNativeLibs" "$GITHUB_WORKSPACE/apk-manifest-arm64.txt"

          unzip -oq "$APK_PATH" "lib/arm64-v8a/*.so" -d "$GITHUB_WORKSPACE/apk-verify-arm64"
          READELF="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
          {
            echo "=== Extracted ARM64 APK Native Library Verification ==="
            for so in "$GITHUB_WORKSPACE/apk-verify-arm64/lib/arm64-v8a/"*.so; do
              test -s "$so"
              file "$so"
              "$READELF" -h "$so" | grep -E "Class:|Machine:|Type:"
              "$READELF" -h "$so" | grep -q "ELF64"
              "$READELF" -h "$so" | grep -q "AArch64"
              "$READELF" -h "$so" | grep -q "DYN"
              "$READELF" -d "$so" | grep "NEEDED"
              sha256sum "$so"
            done
            echo "--- JNI Bridge NEEDED check (libandroid.so & liblog.so) ---"
            "$READELF" -d "$GITHUB_WORKSPACE/apk-verify-arm64/lib/arm64-v8a/libqemu_native_bridge.so" | grep "libandroid.so"
            "$READELF" -d "$GITHUB_WORKSPACE/apk-verify-arm64/lib/arm64-v8a/libqemu_native_bridge.so" | grep "liblog.so"
            for exec_so in \\
              "$GITHUB_WORKSPACE/apk-verify-arm64/lib/arm64-v8a/libqemu-system-aarch64.so" \\
              "$GITHUB_WORKSPACE/apk-verify-arm64/lib/arm64-v8a/libqemu-img.so"; do
              echo "--- PT_INTERP check for $(basename "$exec_so") ---"
              "$READELF" -l "$exec_so" | grep "Requesting program interpreter" | grep -qE ": /system/bin/linker64\\]"
            done
          } | tee "$GITHUB_WORKSPACE/apk-elf-verification-arm64.txt"

          OUT_APK="$GITHUB_WORKSPACE/output_apks/Virtual-Phone-ARM64.apk"
          OUT_TEST_APK="$GITHUB_WORKSPACE/output_apks/Virtual-Phone-ARM64-androidTest.apk"
          cp "$APK_PATH" "$OUT_APK"
          cp "$TEST_APK_PATH" "$OUT_TEST_APK"
          test -s "$OUT_APK"
          test -s "$OUT_TEST_APK"
          ls -lh "$OUT_APK" "$OUT_TEST_APK" | tee "$GITHUB_WORKSPACE/apk-metadata-arm64.txt"
          sha256sum "$OUT_APK" "$OUT_TEST_APK" | tee -a "$GITHUB_WORKSPACE/apk-metadata-arm64.txt"

      - name: Collect ARM64 Meson, QEMU, Lint & APK diagnostic logs
        if: always()
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          mkdir -p "$GITHUB_WORKSPACE/diagnostics-arm64"
          for diag in \\
            "$GITHUB_WORKSPACE/qemu-build-verification-arm64.txt" \\
            "$GITHUB_WORKSPACE/gradle-build-arm64.log" \\
            "$GITHUB_WORKSPACE/apk-contents-arm64.txt" \\
            "$GITHUB_WORKSPACE/apk-manifest-arm64.txt" \\
            "$GITHUB_WORKSPACE/apk-elf-verification-arm64.txt" \\
            "$GITHUB_WORKSPACE/apk-metadata-arm64.txt" \\
            "$ANDROID_DIR/app/build/reports/lint-results-debug.txt"; do
            if [ -f "$diag" ]; then
              cp "$diag" "$GITHUB_WORKSPACE/diagnostics-arm64/"
            fi
          done
          for log in "$GITHUB_WORKSPACE"/.qemu-build-arm64/build-*/meson-logs/meson-log.txt; do
            if [ -f "$log" ]; then
              dir_tag="$(basename "$(dirname "$(dirname "$log")")")"
              cp "$log" "$GITHUB_WORKSPACE/diagnostics-arm64/\${dir_tag}-meson-log.txt"
            fi
          done
          if [ -f "$GITHUB_WORKSPACE/.qemu-build-arm64/build-qemu/config.log" ]; then
            cp "$GITHUB_WORKSPACE/.qemu-build-arm64/build-qemu/config.log" "$GITHUB_WORKSPACE/diagnostics-arm64/qemu-config.log"
          fi

      - name: Upload ARM64 Diagnostic Logs
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: diagnostics-arm64-v8a
          if-no-files-found: warn
          path: diagnostics-arm64/

      - name: Upload Verified ARM64 APK Artifact
        if: success()
        uses: actions/upload-artifact@v4
        with:
          name: Virtual-Phone-ARM64
          if-no-files-found: error
          path: |
            output_apks/Virtual-Phone-ARM64.apk
            output_apks/Virtual-Phone-ARM64-androidTest.apk

  build-arm32:
    name: Cross-Compile QEMU 9.1.0 (armeabi-v7a) & Build APK
    runs-on: ubuntu-24.04
    steps:
      - name: Checkout repository and submodules
        uses: actions/checkout@v4
        with:
          submodules: recursive

      - name: Install native build dependencies
        run: |
          set -Eeuo pipefail
          sudo apt-get update
          sudo apt-get install -y --no-install-recommends \\
            build-essential curl xz-utils bzip2 git pkg-config \\
            meson ninja-build cmake python3 python3-pip python3-setuptools python3-tomli \\
            flex bison autoconf automake libtool gettext texinfo binutils file unzip

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          java-version: '17'
          distribution: 'temurin'

      - name: Setup Android SDK & NDK r27c
        uses: android-actions/setup-android@v3
        with:
          packages: 'platforms;android-35 build-tools;35.0.0 ndk;27.2.12479018 cmake;3.22.1'

      - name: Resolve deterministic Android SDK & NDK paths
        shell: bash
        run: |
          set -Eeuo pipefail
          SDK_DIR="\${ANDROID_HOME:-\${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
          NDK_DIR="$SDK_DIR/ndk/27.2.12479018"
          if [ ! -d "$NDK_DIR" ]; then
            NDK_DIR="$(find "$SDK_DIR/ndk" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -n 1)"
          fi
          test -n "$NDK_DIR"
          test -d "$NDK_DIR"
          echo "ANDROID_HOME=$SDK_DIR" >> "$GITHUB_ENV"
          echo "ANDROID_SDK_ROOT=$SDK_DIR" >> "$GITHUB_ENV"
          echo "ANDROID_NDK_HOME=$NDK_DIR" >> "$GITHUB_ENV"
          echo "Resolved ANDROID_NDK_HOME=$NDK_DIR"

      - name: Cache verified QEMU 9.1.0 armeabi-v7a static sysroot
        uses: actions/cache@v4
        with:
          path: .qemu-build-armeabi-v7a/sysroot
          key: qemu-9.1.0-armeabi-v7a-sysroot-v1-\${{ hashFiles('scripts/build-qemu-android.sh') }}

      - name: Cross-compile official QEMU 9.1.0 for Android armeabi-v7a
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          chmod +x "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh"
          bash "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh" "$ANDROID_DIR" armeabi-v7a 2>&1 | tee "$GITHUB_WORKSPACE/qemu-build-verification-arm32.txt"

      - name: Verify compiled ARM32 QEMU binaries exist before Gradle
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          JNI_DIR="$ANDROID_DIR/app/src/main/jniLibs/armeabi-v7a"
          for bin in libqemu-system-aarch64.so libqemu-img.so; do
            if [ ! -s "$JNI_DIR/$bin" ] || [ ! -x "$JNI_DIR/$bin" ]; then
              echo "ERROR: Required ARM32 JNI binary missing or not executable: $JNI_DIR/$bin" >&2
              exit 1
            fi
          done
          BIOS_FILE="$ANDROID_DIR/app/src/main/assets/qemu/edk2-aarch64-code.fd"
          if [ ! -s "$BIOS_FILE" ]; then
            echo "ERROR: Required UEFI firmware missing or empty: $BIOS_FILE" >&2
            exit 1
          fi

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.9'

      - name: Run Unit Tests, Lint, and Build ARM32 APK & Test APK
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          cd "$ANDROID_DIR"
          gradle wrapper --gradle-version 8.9
          chmod +x gradlew
          ./gradlew testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest \\
            -PREQUIRE_QEMU_BINARY=ON -PTARGET_ABI=armeabi-v7a 2>&1 | tee "$GITHUB_WORKSPACE/gradle-build-arm32.log"

      - name: Verify ARM32 APK exists, JNI libs present, Manifest, ELF32/ARM headers, /system/bin/linker, and checksums
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          mkdir -p "$GITHUB_WORKSPACE/output_apks" "$GITHUB_WORKSPACE/apk-verify-arm32"
          APK_PATH="$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
          TEST_APK_PATH="$ANDROID_DIR/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
          if [ ! -s "$APK_PATH" ]; then
            echo "ERROR: ARM32 APK was not created at $APK_PATH" >&2
            exit 1
          fi
          if [ ! -s "$TEST_APK_PATH" ]; then
            echo "ERROR: ARM32 instrumentation test APK was not created at $TEST_APK_PATH" >&2
            exit 1
          fi

          unzip -l "$APK_PATH" | tee "$GITHUB_WORKSPACE/apk-contents-arm32.txt"
          for req_lib in \\
            "lib/armeabi-v7a/libqemu_native_bridge.so" \\
            "lib/armeabi-v7a/libqemu-system-aarch64.so" \\
            "lib/armeabi-v7a/libqemu-img.so" \\
            "lib/armeabi-v7a/libc++_shared.so"; do
            if ! grep -q "$req_lib" "$GITHUB_WORKSPACE/apk-contents-arm32.txt"; then
              echo "ERROR: Required JNI library missing from ARM32 APK: $req_lib" >&2
              exit 1
            fi
          done
          grep -q "assets/qemu/edk2-aarch64-code.fd" "$GITHUB_WORKSPACE/apk-contents-arm32.txt"
          if grep -q "lib/arm64-v8a/" "$GITHUB_WORKSPACE/apk-contents-arm32.txt"; then
            echo "ERROR: ARM32 APK unexpectedly contains arm64-v8a libraries!" >&2
            exit 1
          fi

          AAPT2="$ANDROID_HOME/build-tools/35.0.0/aapt2"
          test -x "$AAPT2"
          "$AAPT2" dump xmltree --file AndroidManifest.xml "$APK_PATH" | tee "$GITHUB_WORKSPACE/apk-manifest-arm32.txt"
          grep -q "extractNativeLibs" "$GITHUB_WORKSPACE/apk-manifest-arm32.txt"

          unzip -oq "$APK_PATH" "lib/armeabi-v7a/*.so" -d "$GITHUB_WORKSPACE/apk-verify-arm32"
          READELF="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
          {
            echo "=== Extracted ARM32 APK Native Library Verification ==="
            for so in "$GITHUB_WORKSPACE/apk-verify-arm32/lib/armeabi-v7a/"*.so; do
              test -s "$so"
              file "$so"
              "$READELF" -h "$so" | grep -E "Class:|Machine:|Type:"
              "$READELF" -h "$so" | grep -q "ELF32"
              "$READELF" -h "$so" | grep -q "ARM"
              "$READELF" -h "$so" | grep -q "DYN"
              "$READELF" -d "$so" | grep "NEEDED"
              sha256sum "$so"
            done
            echo "--- JNI Bridge NEEDED check (libandroid.so & liblog.so) ---"
            "$READELF" -d "$GITHUB_WORKSPACE/apk-verify-arm32/lib/armeabi-v7a/libqemu_native_bridge.so" | grep "libandroid.so"
            "$READELF" -d "$GITHUB_WORKSPACE/apk-verify-arm32/lib/armeabi-v7a/libqemu_native_bridge.so" | grep "liblog.so"
            for exec_so in \\
              "$GITHUB_WORKSPACE/apk-verify-arm32/lib/armeabi-v7a/libqemu-system-aarch64.so" \\
              "$GITHUB_WORKSPACE/apk-verify-arm32/lib/armeabi-v7a/libqemu-img.so"; do
              echo "--- PT_INTERP check for $(basename "$exec_so") ---"
              interp_line="$("$READELF" -l "$exec_so" | grep "Requesting program interpreter")"
              echo "$interp_line"
              echo "$interp_line" | grep -qE ": /system/bin/linker\\]"
              if echo "$interp_line" | grep -q "linker64"; then
                echo "ERROR: ARM32 executable requests linker64!" >&2
                exit 1
              fi
            done
          } | tee "$GITHUB_WORKSPACE/apk-elf-verification-arm32.txt"

          OUT_APK="$GITHUB_WORKSPACE/output_apks/Virtual-Phone-ARM32.apk"
          OUT_TEST_APK="$GITHUB_WORKSPACE/output_apks/Virtual-Phone-ARM32-androidTest.apk"
          cp "$APK_PATH" "$OUT_APK"
          cp "$TEST_APK_PATH" "$OUT_TEST_APK"
          test -s "$OUT_APK"
          test -s "$OUT_TEST_APK"
          ls -lh "$OUT_APK" "$OUT_TEST_APK" | tee "$GITHUB_WORKSPACE/apk-metadata-arm32.txt"
          sha256sum "$OUT_APK" "$OUT_TEST_APK" | tee -a "$GITHUB_WORKSPACE/apk-metadata-arm32.txt"

      - name: Collect ARM32 Meson, QEMU, Lint & APK diagnostic logs
        if: always()
        shell: bash
        run: |
          set -Eeuo pipefail
          ANDROID_DIR="$GITHUB_WORKSPACE"
          if [ -d "$GITHUB_WORKSPACE/android/app" ]; then ANDROID_DIR="$GITHUB_WORKSPACE/android"; fi
          mkdir -p "$GITHUB_WORKSPACE/diagnostics-arm32"
          for diag in \\
            "$GITHUB_WORKSPACE/qemu-build-verification-arm32.txt" \\
            "$GITHUB_WORKSPACE/gradle-build-arm32.log" \\
            "$GITHUB_WORKSPACE/apk-contents-arm32.txt" \\
            "$GITHUB_WORKSPACE/apk-manifest-arm32.txt" \\
            "$GITHUB_WORKSPACE/apk-elf-verification-arm32.txt" \\
            "$GITHUB_WORKSPACE/apk-metadata-arm32.txt" \\
            "$ANDROID_DIR/app/build/reports/lint-results-debug.txt"; do
            if [ -f "$diag" ]; then
              cp "$diag" "$GITHUB_WORKSPACE/diagnostics-arm32/"
            fi
          done
          for log in "$GITHUB_WORKSPACE"/.qemu-build-armeabi-v7a/build-*/meson-logs/meson-log.txt; do
            if [ -f "$log" ]; then
              dir_tag="$(basename "$(dirname "$(dirname "$log")")")"
              cp "$log" "$GITHUB_WORKSPACE/diagnostics-arm32/\${dir_tag}-meson-log.txt"
            fi
          done
          if [ -f "$GITHUB_WORKSPACE/.qemu-build-armeabi-v7a/build-qemu/config.log" ]; then
            cp "$GITHUB_WORKSPACE/.qemu-build-armeabi-v7a/build-qemu/config.log" "$GITHUB_WORKSPACE/diagnostics-arm32/qemu-config.log"
          fi

      - name: Upload ARM32 Diagnostic Logs
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: diagnostics-armeabi-v7a
          if-no-files-found: warn
          path: diagnostics-arm32/

      - name: Upload Verified ARM32 APK Artifact
        if: success()
        uses: actions/upload-artifact@v4
        with:
          name: Virtual-Phone-ARM32
          if-no-files-found: error
          path: |
            output_apks/Virtual-Phone-ARM32.apk
            output_apks/Virtual-Phone-ARM32-androidTest.apk
`,

    'README.md': `# DroidForge Pro — Native QEMU 9.1 ARM64 & ARM32 Virtual Smartphone

Real Android NDK C++ JNI integration launching compiled QEMU 9.1.0 (\`libqemu-system-aarch64.so\`) from \`applicationInfo.nativeLibraryDir\`, with TCG software emulation, UART stdio pipe streaming, and QMP Unix socket control.

## Supported ABIs

- **arm64-v8a (64-bit Android)**: Compiles official QEMU 9.1.0 ELF64 AArch64 PIE binaries (\`/system/bin/linker64\`) with \`tcg,thread=multi\`, packaged into \`Virtual-Phone-ARM64.apk\`.
- **armeabi-v7a (32-bit Android 12+ userspace, e.g. Realme RMX3690)**: Independently compiles official QEMU 9.1.0 ELF32 ARM PIE binaries (\`/system/bin/linker\`) with \`tcg,thread=single\` and safe \`<= 768M\` guest RAM ceiling, packaged into \`Virtual-Phone-ARM32.apk\`.

## Build Real APKs via GitHub Actions

1. Push this project to GitHub.
2. Open the **Actions** tab and run **Build Native QEMU 9.1 ARM64 & ARM32 Android APKs**.
3. Download **Virtual-Phone-ARM64** (\`Virtual-Phone-ARM64.apk\`) and/or **Virtual-Phone-ARM32** (\`Virtual-Phone-ARM32.apk\`) plus per-ABI diagnostic artifacts.
`,
  };
}

export async function downloadApkProjectZip(config: VmConfig) {
  const files = generateVirtualPhoneAndroidProject(config);
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'DroidForge-Native-QEMU-Android-Project.zip';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
