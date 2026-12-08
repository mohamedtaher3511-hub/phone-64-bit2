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
-keep class com.droidforge.virtualphone.vm.GuestVmEngine { *; }
-keep class com.droidforge.virtualphone.vm.VmEventListener { *; }
-keep class com.droidforge.virtualphone.vm.AndroidBootStage { *; }
-keep class com.droidforge.virtualphone.vm.AndroidDisplayBridge { *; }
-keep class com.droidforge.virtualphone.vm.AndroidGuestManager { *; }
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
            if (bytes < 1024L) return "\$bytes B"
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
                errorMessage = "Unsupported QCOW2 version: \$version (expected 2 or 3)"
            )
        }

        val clusterBits = buf.getInt(20)
        if (clusterBits !in 9..21) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                clusterBits = clusterBits,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 cluster_bits=\$clusterBits (expected 9..21)"
            )
        }

        val virtualSize = buf.getLong(24)
        if (virtualSize <= 0L) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                clusterBits = clusterBits,
                virtualSizeBytes = virtualSize,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 virtual size: \$virtualSize"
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
            val headerLength = buf.getInt(100)
            if (headerLength < MIN_QCOW2_V3_HEADER_BYTES) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Invalid QCOW2 v3 header_length=\$headerLength (expected >= 104)"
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
            "\$nonEmpty.qcow2"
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

        val tempFile = File(disksDir, "\$safeName\$TMP_SUFFIX")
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
                        "Incomplete copy: expected \${formatBytes(expectedSizeBytes)} (\$expectedSizeBytes bytes), " +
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

    [`app/src/main/java/${packagePath}/vm/AndroidDisplayBridge.kt`]: `package ${packageName}.vm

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
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

data class DisplayStats(
    val connected: Boolean = false,
    val guestWidth: Int = 0,
    val guestHeight: Int = 0,
    val framesRendered: Long = 0L,
    val fps: Int = 0,
    val lastError: String? = null
)

interface DisplayStatsListener {
    fun onStatsUpdated(stats: DisplayStats)
}

class AndroidDisplayBridge(
    private val engine: GuestVmEngine,
    private val vncHost: String = "127.0.0.1",
    private val vncPort: Int = 5901
) : SurfaceHolder.Callback {

    companion object {
        private const val TAG = "AndroidDisplayBridge"
        const val DEFAULT_GUEST_WIDTH = 720
        const val DEFAULT_GUEST_HEIGHT = 1280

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

        private const val MOVE_THROTTLE_MS = 28L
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

    fun start() {
        if (isRunning.getAndSet(true)) return
        displayExecutor.execute { runDisplayLoop() }
    }

    fun stop() {
        isRunning.set(false)
        closeSocket()
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        val attached = engine.attachSurface(holder.surface)
        isSurfaceAttached.set(attached)
        if (attached && guestWidth > 0 && guestHeight > 0) {
            engine.setSurfaceGeometry(guestWidth, guestHeight, 1)
        }
        Log.i(TAG, "surfaceCreated: attached=$attached")
        start()
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        Log.i(TAG, "surfaceChanged: format=$format, width=$width, height=$height")
        if (isSurfaceAttached.get() && guestWidth > 0 && guestHeight > 0) {
            engine.setSurfaceGeometry(guestWidth, guestHeight, 1)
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
        // Explicit 32bpp little-endian RGBA_8888 matching ANativeWindow WINDOW_FORMAT_RGBA_8888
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
                updateStats { copy(connected = false, fps = 0, lastError = "VM engine is offline") }
                try {
                    Thread.sleep(500)
                } catch (_: InterruptedException) {
                    break
                }
                continue
            }

            var socket: Socket? = null
            try {
                updateStats { copy(connected = false, lastError = "Connecting to QEMU display on $vncHost:$vncPort...") }
                socket = Socket()
                socket.connect(InetSocketAddress(vncHost, vncPort), 3000)
                socket.tcpNoDelay = true
                vncSocket = socket

                val input = DataInputStream(BufferedInputStream(socket.getInputStream(), 65536))
                val output = DataOutputStream(BufferedOutputStream(socket.getOutputStream(), 4096))
                dataOut = output

                // 1. RFB ProtocolVersion handshake
                val versionBuf = ByteArray(12)
                input.readFully(versionBuf)
                val versionStr = String(versionBuf, Charsets.US_ASCII)
                if (!versionStr.startsWith("RFB")) {
                    throw IllegalStateException("Invalid RFB banner: $versionStr")
                }
                output.write(versionBuf)
                output.flush()

                // 2. RFB Security handshake
                val numSecTypes = input.readUnsignedByte()
                if (numSecTypes == 0) {
                    val reasonLen = input.readInt()
                    val reasonBytes = ByteArray(reasonLen.coerceIn(0, 4096))
                    input.readFully(reasonBytes)
                    throw IllegalStateException("VNC auth failed: \${String(reasonBytes)}")
                }
                val secTypes = ByteArray(numSecTypes)
                input.readFully(secTypes)
                // Select security type 1 (None)
                output.writeByte(1)
                output.flush()

                // SecurityResult for RFB >= 3.8
                val secResult = input.readInt()
                if (secResult != 0) {
                    throw IllegalStateException("Security result failed: code=$secResult")
                }

                // 3. ClientInit (shared-flag = 1)
                output.writeByte(1)
                output.flush()

                // 4. ServerInit
                val sWidth = input.readUnsignedShort()
                val sHeight = input.readUnsignedShort()
                val pixelFormat = ByteArray(16)
                input.readFully(pixelFormat)
                val nameLen = input.readInt()
                val nameBytes = ByteArray(nameLen.coerceIn(0, 4096))
                input.readFully(nameBytes)
                val desktopName = String(nameBytes, Charsets.UTF_8)

                guestWidth = if (sWidth in 1..4096) sWidth else DEFAULT_GUEST_WIDTH
                guestHeight = if (sHeight in 1..4096) sHeight else DEFAULT_GUEST_HEIGHT

                val requiredBufSize = guestWidth * guestHeight * 4
                if (rawFrameBuffer.size < requiredBufSize) {
                    rawFrameBuffer = ByteArray(requiredBufSize)
                }

                if (isSurfaceAttached.get()) {
                    engine.setSurfaceGeometry(guestWidth, guestHeight, 1)
                }

                Log.i(TAG, "VNC negotiated: $guestWidth x $guestHeight ('$desktopName')")
                updateStats {
                    copy(
                        connected = true,
                        guestWidth = this@AndroidDisplayBridge.guestWidth,
                        guestHeight = this@AndroidDisplayBridge.guestHeight,
                        lastError = null
                    )
                }

                // 5. Force exact RGBA_8888 pixel format & Raw encoding
                sendRgba8888PixelFormat(output)
                synchronized(output) {
                    output.writeByte(RFB_SET_ENCODINGS)
                    output.writeByte(0) // padding
                    output.writeShort(1) // 1 encoding
                    output.writeInt(0) // Raw
                    output.flush()
                }

                // Initial full framebuffer request
                requestFramebufferUpdate(output, incremental = false)

                var framesCount = 0L
                var lastFpsCalc = System.currentTimeMillis()
                var fpsCounter = 0

                // Main frame receive loop
                while (isRunning.get() && engine.isRunning()) {
                    when (val msgType = input.readUnsignedByte()) {
                        RFB_FRAMEBUFFER_UPDATE -> {
                            input.readByte() // padding
                            val numRects = input.readUnsignedShort()
                            for (r in 0 until numRects) {
                                val rx = input.readUnsignedShort()
                                val ry = input.readUnsignedShort()
                                val rw = input.readUnsignedShort()
                                val rh = input.readUnsignedShort()
                                val encoding = input.readInt()

                                if (encoding == 0) { // Raw encoding
                                    val rectBytes = rw * rh * 4
                                    val tempRect = ByteArray(rectBytes)
                                    input.readFully(tempRect)

                                    val bpp = 4
                                    val frameStride = guestWidth * bpp
                                    val rectStride = rw * bpp
                                    for (row in 0 until rh) {
                                        val srcOffset = row * rectStride
                                        val dstOffset = ((ry + row) * frameStride) + (rx * bpp)
                                        if (dstOffset + rectStride <= rawFrameBuffer.size && srcOffset + rectStride <= tempRect.size) {
                                            System.arraycopy(tempRect, srcOffset, rawFrameBuffer, dstOffset, rectStride)
                                        }
                                    }
                                } else {
                                    Log.w(TAG, "Unhandled RFB encoding: $encoding")
                                }
                            }

                            // Push frame to NativeWindow if surface is attached
                            if (isSurfaceAttached.get()) {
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
                            }

                            requestFramebufferUpdate(output, incremental = true)
                        }
                        RFB_SET_COLOUR_MAP_ENTRIES -> {
                            input.readByte() // padding
                            input.readUnsignedShort() // first-colour
                            val numColours = input.readUnsignedShort()
                            input.skipBytes(numColours * 6)
                        }
                        RFB_BELL -> {
                            // No extra payload bytes
                        }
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
                    updateStats { copy(connected = false, lastError = e.message ?: "Display stream disconnected") }
                }
            } finally {
                closeSocket()
            }

            if (isRunning.get()) {
                try {
                    Thread.sleep(1000)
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
     * Translates Android touch event on SurfaceView into background-dispatched:
     * 1. RFB PointerEvent over display socket
     * 2. Valid QMP input-send-event JSON for VirtIO Tablet kernel delivery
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
        val isDown = (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_MOVE)

        inputExecutor.execute {
            // 1. Send via RFB socket if connected (runs safely off UI thread)
            val out = dataOut
            if (out != null && stats.connected) {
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
                } catch (_: Exception) {}
            }

            // 2. Also send valid QMP input-send-event JSON for VirtIO Tablet
            if (engine.isRunning()) {
                val absX = (normX * 32767f).toInt().coerceIn(0, 32767)
                val absY = (normY * 32767f).toInt().coerceIn(0, 32767)
                val argsJson =
                    """{"events":[{"type":"abs","data":{"axis":"x","value":$absX}},{"type":"abs","data":{"axis":"y","value":$absY}},{"type":"btn","data":{"down":$isDown,"button":"left"}}]}"""
                engine.sendQmpCommand("input-send-event", argsJson)
            }
        }
        return true
    }

    /**
     * Injects key press into VirtIO Keyboard via valid QMP JSON and RFB KeyEvent
     */
    fun sendKeyEvent(qcode: String, keySym: Int = 0) {
        inputExecutor.execute {
            val out = dataOut
            if (out != null && keySym != 0) {
                try {
                    synchronized(out) {
                        out.writeByte(RFB_KEY_EVENT)
                        out.writeByte(1) // down
                        out.writeShort(0) // padding
                        out.writeInt(keySym)
                        out.flush()
                    }
                    Thread.sleep(40)
                    synchronized(out) {
                        out.writeByte(RFB_KEY_EVENT)
                        out.writeByte(0) // up
                        out.writeShort(0) // padding
                        out.writeInt(keySym)
                        out.flush()
                    }
                } catch (_: Exception) {}
            }

            if (engine.isRunning()) {
                val qmpDownArgs = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":true}}]}"""
                val qmpUpArgs = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":false}}]}"""
                engine.sendQmpCommand("input-send-event", qmpDownArgs)
                Thread.sleep(40)
                engine.sendQmpCommand("input-send-event", qmpUpArgs)
            }
        }
    }

    // Android Navigation Shortcuts
    fun pressBack() = sendKeyEvent("ac_back", 0xff1b)
    fun pressHome() = sendKeyEvent("ac_home", 0xff50)
    fun pressMenu() = sendKeyEvent("menu", 0xff67)
    fun pressPower() = sendKeyEvent("power", 0)
    fun pressVolumeUp() = sendKeyEvent("volumeup", 0)
    fun pressVolumeDown() = sendKeyEvent("volumedown", 0)
}
`,

    [`app/src/main/java/${packagePath}/vm/AndroidGuestManager.kt`]: `package ${packageName}.vm

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.InputStream
import java.io.OutputStream

data class AndroidGuestPaths(
    val baseDir: File,
    val kernelFile: File,
    val initrdFile: File,
    val systemDiskFile: File,
    val vendorDiskFile: File,
    val userdataDiskFile: File
)

data class AndroidComponentStatus(
    val name: String,
    val file: File,
    val exists: Boolean,
    val sizeBytes: Long,
    val description: String
)

data class AndroidReadinessReport(
    val kernel: AndroidComponentStatus,
    val initrd: AndroidComponentStatus,
    val systemDisk: AndroidComponentStatus,
    val vendorDisk: AndroidComponentStatus,
    val userdataDisk: AndroidComponentStatus,
    val isBootable: Boolean,
    val summary: String
)

enum class AndroidComponentType(val fileName: String, val displayName: String) {
    KERNEL("Image", "Android ARM64 Kernel (Image)"),
    INITRD("ramdisk.img", "Android Ramdisk (ramdisk.img)"),
    SYSTEM("system.img", "Android System (system.img)"),
    VENDOR("vendor.img", "Android Vendor (vendor.img)")
}

class AndroidGuestManager(private val context: Context) {
    companion object {
        const val ANDROID_SUBDIR = "android-guest"
        const val KERNEL_FILENAME = "Image"
        const val INITRD_FILENAME = "ramdisk.img"
        const val SYSTEM_DISK_FILENAME = "system.img"
        const val VENDOR_DISK_FILENAME = "vendor.img"
        const val USERDATA_DISK_FILENAME = "userdata.qcow2"

        const val DEFAULT_USERDATA_SIZE_GB = 8

        // Official AOSP & Cuttlefish reference endpoints
        const val OFFICIAL_AOSP_KERNEL_URL = "https://android.googlesource.com/kernel/common/"
        const val OFFICIAL_AOSP_KERNEL_BRANCH = "android14-6.1"
        const val OFFICIAL_AOSP_KERNEL_CI_GRID = "https://ci.android.com/builds/branches/aosp_kernel-common-android14-6.1/grid?head=kernel_aarch64"

        const val OFFICIAL_AOSP_CUTTLEFISH_TARGET = "aosp_cf_arm64_phone-userdebug"
        const val OFFICIAL_AOSP_CUTTLEFISH_CI_URL = "https://ci.android.com/builds/branches/aosp-master/grid?head=aosp_cf_arm64_phone-userdebug"
        const val OFFICIAL_AOSP_GSI_URL = "https://developer.android.com/topic/generic-system-image/releases"

        const val REQUIRED_KERNEL_CONFIGS =
            "CONFIG_ARM64=y, CONFIG_ARCH_VIRT=y, CONFIG_VIRTIO_PCI=y, CONFIG_VIRTIO_BLK=y, " +
            "CONFIG_DRM_VIRTIO_GPU=y, CONFIG_VIRTIO_INPUT=y, CONFIG_ANDROID_BINDER_IPC=y"

        const val RECOMMENDED_KERNEL_APPEND =
            "console=ttyAMA0 androidboot.hardware=virt androidboot.selinux=permissive androidboot.use_memfd=true root=/dev/vda rw"
    }

    private val androidDir = File(context.filesDir, ANDROID_SUBDIR)
    private val diskManager = DiskImageManager(context)

    fun getPaths(): AndroidGuestPaths {
        if (!androidDir.exists()) {
            androidDir.mkdirs()
        }
        return AndroidGuestPaths(
            baseDir = androidDir,
            kernelFile = File(androidDir, KERNEL_FILENAME),
            initrdFile = File(androidDir, INITRD_FILENAME),
            systemDiskFile = File(androidDir, SYSTEM_DISK_FILENAME),
            vendorDiskFile = File(androidDir, VENDOR_DISK_FILENAME),
            userdataDiskFile = File(androidDir, USERDATA_DISK_FILENAME)
        )
    }

    fun evaluateReadiness(): AndroidReadinessReport {
        val paths = getPaths()

        val kernelStatus = AndroidComponentStatus(
            name = "Kernel (AArch64 virt)",
            file = paths.kernelFile,
            exists = paths.kernelFile.exists() && paths.kernelFile.length() > 0L,
            sizeBytes = if (paths.kernelFile.exists()) paths.kernelFile.length() else 0L,
            description = "AOSP GKI / VirtIO Linux AArch64 kernel (Image)"
        )

        val initrdStatus = AndroidComponentStatus(
            name = "Initrd (Android ramdisk)",
            file = paths.initrdFile,
            exists = paths.initrdFile.exists() && paths.initrdFile.length() > 0L,
            sizeBytes = if (paths.initrdFile.exists()) paths.initrdFile.length() else 0L,
            description = "Android second-stage initramfs (ramdisk.img)"
        )

        val systemStatus = AndroidComponentStatus(
            name = "System Partition",
            file = paths.systemDiskFile,
            exists = paths.systemDiskFile.exists() && paths.systemDiskFile.length() > 0L,
            sizeBytes = if (paths.systemDiskFile.exists()) paths.systemDiskFile.length() else 0L,
            description = "Android AOSP / Cuttlefish ARM64 system.img"
        )

        val vendorStatus = AndroidComponentStatus(
            name = "Vendor Partition (Optional)",
            file = paths.vendorDiskFile,
            exists = paths.vendorDiskFile.exists() && paths.vendorDiskFile.length() > 0L,
            sizeBytes = if (paths.vendorDiskFile.exists()) paths.vendorDiskFile.length() else 0L,
            description = "VirtIO hardware abstraction & drivers (vendor.img)"
        )

        val userdataStatus = AndroidComponentStatus(
            name = "Userdata Partition (Persistent)",
            file = paths.userdataDiskFile,
            exists = paths.userdataDiskFile.exists() && paths.userdataDiskFile.length() > 0L,
            sizeBytes = if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.length() else 0L,
            description = "Persistent read-write storage for apps and settings (QCOW2)"
        )

        val isBootable = kernelStatus.exists && systemStatus.exists && userdataStatus.exists

        val summary = when {
            isBootable -> "All mandatory Android components present and ready for QEMU launch."
            !kernelStatus.exists && !systemStatus.exists -> "Android Kernel (Image) and System (system.img) are missing."
            !kernelStatus.exists -> "Android Kernel (Image) is missing in \${paths.baseDir.name}."
            !systemStatus.exists -> "Android System partition (system.img) is missing."
            !userdataStatus.exists -> "Userdata disk not initialized. Tap 'Initialize Userdata' to format."
            else -> "Incomplete Android environment."
        }

        return AndroidReadinessReport(
            kernel = kernelStatus,
            initrd = initrdStatus,
            systemDisk = systemStatus,
            vendorDisk = vendorStatus,
            userdataDisk = userdataStatus,
            isBootable = isBootable,
            summary = summary
        )
    }

    fun initUserdataDisk(engine: GuestVmEngine, sizeGb: Int = DEFAULT_USERDATA_SIZE_GB): Pair<Boolean, String> {
        val paths = getPaths()
        if (paths.userdataDiskFile.exists()) {
            val validation = diskManager.validateQcow2File(paths.userdataDiskFile)
            if (validation.valid) {
                return true to "Existing userdata QCOW2 disk is valid (\${DiskImageManager.formatBytes(paths.userdataDiskFile.length())})"
            }
            paths.userdataDiskFile.delete()
        }
        val (created, msg) = engine.createDiskImage(paths.userdataDiskFile.absolutePath, sizeGb)
        if (!created) {
            return false to "Failed creating userdata disk: \$msg"
        }
        val postCheck = diskManager.validateQcow2File(paths.userdataDiskFile)
        return if (postCheck.valid) {
            true to "Created persistent \${sizeGb}GB QCOW2 userdata disk at \${paths.userdataDiskFile.name}"
        } else {
            false to "Created userdata disk failed QCOW2 validation: \${postCheck.errorMessage}"
        }
    }

    fun importComponentFromUri(
        uri: Uri,
        type: AndroidComponentType,
        listener: DiskImportListener? = null
    ): Result<File> {
        val paths = getPaths()
        val destFile = when (type) {
            AndroidComponentType.KERNEL -> paths.kernelFile
            AndroidComponentType.INITRD -> paths.initrdFile
            AndroidComponentType.SYSTEM -> paths.systemDiskFile
            AndroidComponentType.VENDOR -> paths.vendorDiskFile
        }
        val tmpFile = File(paths.baseDir, "\${type.fileName}.tmp")

        return try {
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

            val input: InputStream = resolver.openInputStream(uri)
                ?: return Result.failure(IllegalStateException("Could not open input stream for \$uri"))

            input.use { inStream ->
                val output: OutputStream = tmpFile.outputStream()
                output.use { outStream ->
                    val buffer = ByteArray(65536)
                    var bytesCopied = 0L
                    var read: Int
                    while (inStream.read(buffer).also { read = it } != -1) {
                        outStream.write(buffer, 0, read)
                        bytesCopied += read
                        listener?.onProgress(type.fileName, bytesCopied, totalBytes)
                    }
                    outStream.flush()
                }
            }

            if (!tmpFile.exists() || tmpFile.length() <= 0L) {
                tmpFile.delete()
                return Result.failure(IllegalStateException("Imported component is empty"))
            }

            if (destFile.exists()) destFile.delete()
            if (!tmpFile.renameTo(destFile)) {
                return Result.failure(IllegalStateException("Failed to move imported file to \${destFile.absolutePath}"))
            }

            Result.success(destFile)
        } catch (e: Exception) {
            if (tmpFile.exists()) tmpFile.delete()
            Result.failure(e)
        }
    }
}
`,

    [`app/src/main/java/${packagePath}/vm/GuestVmEngine.kt`]: `package ${packageName}.vm

import android.content.Context
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.os.Build
import android.os.Process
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

data class AndroidGuestLaunchConfig(
    val kernelPath: String,
    val initrdPath: String? = null,
    val systemDiskPath: String,
    val systemDiskFormat: String = "raw",
    val vendorDiskPath: String? = null,
    val vendorDiskFormat: String = "raw",
    val userdataDiskPath: String? = null,
    val kernelAppend: String = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
    val enableVirtioGpu: Boolean = true,
    val enableVirtioInput: Boolean = true
)

data class VmLaunchConfig(
    val name: String = "DroidForge-ARM64",
    val osType: GuestOsType = GuestOsType.UBUNTU,
    val cpuCores: Int = ${config.cpuCores},
    val ramMb: Int = ${config.ramMb},
    val diskPath: String = "",
    val diskFormat: String = "qcow2",
    val kernelPath: String? = null,
    val initrdPath: String? = null,
    val kernelAppend: String = "console=ttyAMA0 root=/dev/vda1 rw",
    val biosPath: String? = null,
    val seedIsoPath: String? = null,
    val androidConfig: AndroidGuestLaunchConfig? = null,
    val enableNetworking: Boolean = ${config.enableNetworking},
    val useKvmIfAvailable: Boolean = ${config.accelerator === 'kvm'}
)

sealed class QemuBinaryStatus {
    data object Checking : QemuBinaryStatus()
    data class Ready(val path: String, val versionBanner: String) : QemuBinaryStatus()
    data class Failed(val path: String, val reason: String) : QemuBinaryStatus()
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
}

class GuestVmEngine(private val context: Context) {
    companion object {
        private const val TAG = "GuestVmEngine"
        private const val MAX_ARM32_HOST_RAM_MB = 768
        private const val PROMPT_FLUSH_IDLE_MS = 180L

        init {
            System.loadLibrary("qemu_native_bridge")
        }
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
    fun setSurfaceGeometry(width: Int, height: Int, format: Int = 1): Boolean = nativeSetSurfaceGeometry(width, height, format)
    fun renderRgbaFrame(frameData: ByteArray, width: Int, height: Int): Boolean = nativeRenderRgbaFrame(frameData, width, height)

    @Volatile
    var currentBootStage: AndroidBootStage = AndroidBootStage.OFFLINE
        private set

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val monitoring = AtomicBoolean(false)
    private val diskManager = DiskImageManager(context)
    private val qmpLock = Any()

    @Volatile
    var currentPid: Int = -1
        private set

    fun isHost64Bit(): Boolean = Process.is64Bit()

    fun getRuntimeAbi(): String = if (isHost64Bit()) "arm64-v8a" else "armeabi-v7a"

    fun getSupportedAbisSummary(): String = Build.SUPPORTED_ABIS.joinToString(", ")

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
            args += listOf("-cpu", "cortex-a57")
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
            args += listOf("-vnc", "127.0.0.1:1")
        } else {
            args += listOf("-nographic")
        }
        args += listOf("-monitor", "none")
        args += listOf("-serial", "stdio")
        args += listOf("-qmp", "unix:\${getQmpSocketPath()},server=on,wait=off")

        if (config.osType == GuestOsType.ANDROID && config.androidConfig != null) {
            val android = config.androidConfig
            args += listOf("-kernel", android.kernelPath)
            if (!android.initrdPath.isNullOrBlank() && File(android.initrdPath).exists()) {
                args += listOf("-initrd", android.initrdPath)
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
                args += listOf("-device", "virtio-gpu-pci")
            }

            if (android.enableVirtioInput) {
                args += listOf(
                    "-device", "virtio-tablet-pci",
                    "-device", "virtio-keyboard-pci"
                )
            }
        } else {
            // Ubuntu Guest profile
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
            args += listOf(
                "-netdev", "user,id=net0",
                "-device", "virtio-net-pci,netdev=net0,romfile="
            )
        }

        return args.toTypedArray()
    }

    fun startVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            listener.onOutput("ERROR: Compiled QEMU binary missing or non-executable at $qemuBin", true)
            listener.onStateChanged(false, -1, -2)
            return -2
        }

        if (config.osType == GuestOsType.ANDROID) {
            val android = config.androidConfig
            if (android == null) {
                listener.onOutput("ERROR: Android launch configuration is missing.", true)
                listener.onStateChanged(false, -1, -20)
                return -20
            }
            val kernelFile = File(android.kernelPath)
            if (!kernelFile.exists() || kernelFile.length() <= 0L) {
                listener.onOutput("ERROR: Android kernel (Image) not found at \${android.kernelPath}", true)
                listener.onStateChanged(false, -1, -21)
                return -21
            }
            val systemFile = File(android.systemDiskPath)
            if (!systemFile.exists() || systemFile.length() <= 0L) {
                listener.onOutput("ERROR: Android system partition not found at \${android.systemDiskPath}", true)
                listener.onStateChanged(false, -1, -22)
                return -22
            }
            if (!android.userdataDiskPath.isNullOrBlank()) {
                val userdataFile = File(android.userdataDiskPath)
                if (!userdataFile.exists() || userdataFile.length() <= 0L) {
                    listener.onOutput("ERROR: Android userdata disk not found at \${android.userdataDiskPath}. Tap 'Initialize Userdata' first.", true)
                    listener.onStateChanged(false, -1, -23)
                    return -23
                }
            }
        } else {
            // Ubuntu Guest validation
            if (config.diskPath.isBlank()) {
                listener.onOutput("ERROR: Guest disk image not configured. Tap 'Import Ubuntu Disk' or 'Download Ubuntu ARM64' first.", true)
                listener.onStateChanged(false, -1, -10)
                return -10
            }

            val diskFile = File(config.diskPath)
            if (!diskFile.exists() || !diskFile.isFile) {
                listener.onOutput("ERROR: Guest disk image not found at \${config.diskPath}", true)
                listener.onStateChanged(false, -1, -10)
                return -10
            }
            if (!diskFile.canRead() || diskFile.length() <= 0L) {
                listener.onOutput("ERROR: Guest disk image cannot be read or is empty at \${config.diskPath}", true)
                listener.onStateChanged(false, -1, -11)
                return -11
            }
            if (config.diskFormat.equals("qcow2", ignoreCase = true)) {
                val validation = diskManager.validateQcow2File(diskFile)
                if (!validation.valid) {
                    listener.onOutput("ERROR: Invalid QCOW2 disk image (\${diskFile.name}): \${validation.errorMessage}", true)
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

        val qmpSocket = File(getQmpSocketPath())
        if (qmpSocket.exists()) qmpSocket.delete()

        if (!isHost64Bit()) {
            val clamped = config.ramMb.coerceIn(256, MAX_ARM32_HOST_RAM_MB)
            listener.onOutput(
                "[HOST] 32-bit \${getRuntimeAbi()} userspace (ABIs: \${getSupportedAbisSummary()}): using TCG thread=single, RAM capped at \${clamped}M.",
                false
            )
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
            listener.onOutput("ERROR: nativeStartQemu failed with code $pid", true)
            listener.onStateChanged(false, -1, pid)
            return pid
        }

        currentPid = pid
        if (nativeIsProcessAlive(pid)) {
            currentBootStage = AndroidBootStage.STARTING_QEMU
            listener.onBootStageChanged(AndroidBootStage.STARTING_QEMU, "QEMU pid=$pid alive")
            listener.onStateChanged(true, pid, null)
            startProcessMonitor(pid, listener)
        } else {
            // Drain any immediate execve/QEMU stderr before reporting exit
            val errOut = StringBuilder()
            val outRem = StringBuilder()
            drainStreams(listener, outRem, errOut)
            if (outRem.isNotEmpty()) listener.onOutput(outRem.toString(), false)
            if (errOut.isNotEmpty()) listener.onOutput(errOut.toString(), true)

            val exitCode = nativeGetLastExitCode()
            currentPid = -1
            listener.onOutput("ERROR: QEMU exited immediately with code $exitCode", true)
            listener.onStateChanged(false, -1, exitCode)
            return -1
        }
        return pid
    }

    fun parseLineForBootStage(line: String, listener: VmEventListener) {
        val curr = currentBootStage
        val newStage = when {
            line.contains("Kernel panic") || line.contains("Internal error: Oops") || line.contains("init: Failed to") -> AndroidBootStage.BOOT_FAILED
            line.contains("boot_completed") || line.contains("sys.boot_completed=1") || line.contains("Android Runtime") || line.contains("login:") -> AndroidBootStage.SYSTEM_READY
            line.contains("SurfaceFlinger") || line.contains("virtio_gpu") || line.contains("hwcomposer") -> AndroidBootStage.GRAPHICS_ACTIVE
            line.contains("init: init first stage") || line.contains("init: init second stage") || line.contains("init: Loaded") -> AndroidBootStage.INIT_SECOND_STAGE
            line.contains("Booting Linux on physical CPU") || line.contains("Linux version") || line.contains("[    0.000000]") -> AndroidBootStage.KERNEL_BOOTING
            else -> null
        }
        if (newStage != null && (newStage == AndroidBootStage.BOOT_FAILED || newStage.ordinal > curr.ordinal)) {
            currentBootStage = newStage
            listener.onBootStageChanged(newStage, line)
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
                        listener.onBootStageChanged(AndroidBootStage.OFFLINE, "QEMU process pid=$pid terminated (exit=$exitCode)")
                        listener.onOutput("QEMU process pid=$pid terminated (exit=$exitCode)", exitCode != 0)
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
                                    listener.onBootStageChanged(AndroidBootStage.QMP_CONNECTED, "QMP monitor verified live VM")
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
        val exitCode = nativeStopQemu(pid, force)
        currentPid = -1
        currentBootStage = AndroidBootStage.OFFLINE
        listener?.onBootStageChanged(AndroidBootStage.OFFLINE, "VM stopped by user (exit=$exitCode)")
        listener?.onStateChanged(false, -1, exitCode)
        return exitCode
    }

    fun restartVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        stopVirtualMachine(force = false, listener = listener)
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
    <style name="Theme.VirtualPhone" parent="android:Theme.Material.Light.NoActionBar" />
</resources>
`,

    [`app/src/main/java/${packagePath}/MainActivity.kt`]: `package ${packageName}

import android.net.Uri
import android.os.Bundle
import android.view.MotionEvent
import android.view.SurfaceView
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import ${packageName}.vm.AndroidBootStage
import ${packageName}.vm.AndroidComponentType
import ${packageName}.vm.AndroidDisplayBridge
import ${packageName}.vm.AndroidGuestLaunchConfig
import ${packageName}.vm.AndroidGuestManager
import ${packageName}.vm.AndroidReadinessReport
import ${packageName}.vm.CloudInitSeedGenerator
import ${packageName}.vm.DiskImageManager
import ${packageName}.vm.DiskImportListener
import ${packageName}.vm.DiskStatus
import ${packageName}.vm.DisplayStats
import ${packageName}.vm.DisplayStatsListener
import ${packageName}.vm.DownloadPhase
import ${packageName}.vm.DownloadProgress
import ${packageName}.vm.GuestOsType
import ${packageName}.vm.GuestVmEngine
import ${packageName}.vm.PendingDownloadState
import ${packageName}.vm.QemuBinaryStatus
import ${packageName}.vm.UbuntuDownloadListener
import ${packageName}.vm.UbuntuDownloadManager
import ${packageName}.vm.UbuntuDownloadOutcome
import ${packageName}.vm.VmEventListener
import ${packageName}.vm.VmLaunchConfig
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : ComponentActivity() {
    private lateinit var vmEngine: GuestVmEngine
    private lateinit var diskManager: DiskImageManager
    private lateinit var downloadManager: UbuntuDownloadManager
    private lateinit var cloudInitGenerator: CloudInitSeedGenerator
    private lateinit var androidGuestManager: AndroidGuestManager
    private lateinit var displayBridge: AndroidDisplayBridge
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
        extractAssetIfNeeded("qemu/edk2-aarch64-code.fd", File(filesDir, "edk2-aarch64-code.fd"))
        enableEdgeToEdge()

        setContent {
            MaterialTheme {
                var selectedOs by remember { mutableStateOf(GuestOsType.UBUNTU) }
                var androidReadiness by remember { mutableStateOf<AndroidReadinessReport?>(null) }
                var isInitializingUserdata by remember { mutableStateOf(false) }

                var bootStage by remember { mutableStateOf(AndroidBootStage.OFFLINE) }
                var displayStats by remember { mutableStateOf(DisplayStats()) }
                var pendingImportType by remember { mutableStateOf<AndroidComponentType?>(null) }

                var isProcessAlive by remember { mutableStateOf(false) }
                var isGuestRunning by remember { mutableStateOf(false) }
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }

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

                val kernelPath = File(filesDir, "vmlinuz-arm64").absolutePath
                val initrdPath = File(filesDir, "initrd-arm64").absolutePath
                val biosPath = File(filesDir, "edk2-aarch64-code.fd").absolutePath

                fun appendLog(line: String, isError: Boolean = false) {
                    runOnUiThread {
                        logs.add(0, if (isError) "[ERR] $line" else line)
                        if (logs.size > 300) logs.removeAt(logs.lastIndex)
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
                                if (!running) {
                                    isGuestRunning = false
                                }
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=$exitCode)")
                                    if (logs.size > 300) logs.removeAt(logs.lastIndex)
                                }
                            }
                        }

                        override fun onGuestConfirmed(pid: Int, qmpSummary: String?) {
                            runOnUiThread {
                                if (isProcessAlive && activePid == pid) {
                                    isGuestRunning = true
                                }
                            }
                        }

                        override fun onBootStageChanged(stage: AndroidBootStage, detail: String) {
                            runOnUiThread {
                                bootStage = stage
                                if (stage == AndroidBootStage.SYSTEM_READY) {
                                    isGuestRunning = true
                                } else if (stage == AndroidBootStage.BOOT_FAILED || stage == AndroidBootStage.OFFLINE) {
                                    isGuestRunning = false
                                }
                                appendLog("[STAGE: \${stage.name}] $detail", isError = (stage == AndroidBootStage.BOOT_FAILED))
                            }
                        }
                    }
                }

                val androidImportPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    val target = pendingImportType ?: return@rememberLauncherForActivityResult
                    isImporting = true
                    importFileName = target.displayName
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    appendLog("[IMPORT] Importing \${target.displayName} from SAF URI: $uri")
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
                            }
                        )
                        val report = androidGuestManager.evaluateReadiness()
                        runOnUiThread {
                            isImporting = false
                            androidReadiness = report
                            if (res.isSuccess) {
                                appendLog("[ANDROID] Verified & imported \${target.displayName} (\${DiskImageManager.formatBytes(res.getOrThrow().length())}) -> \${res.getOrThrow().name}")
                            } else {
                                appendLog("[ANDROID ERR] Import failed: \${res.exceptionOrNull()?.message}", isError = true)
                            }
                        }
                    }
                }

                // Real startup verification of QEMU binary execution, disk state, and paused downloads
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
                        runOnUiThread {
                            binaryStatus = probed
                            diskStatus = resolvedDisk
                            pendingDownload = pending
                            androidReadiness = aReadiness
                        }
                        when (probed) {
                            is QemuBinaryStatus.Ready ->
                                appendLog("[HOST] Verified QEMU execution: \${probed.versionBanner}")
                            is QemuBinaryStatus.Failed ->
                                appendLog("QEMU binary verification failed (\${runtimeAbi}): \${probed.reason}", isError = true)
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
                                appendLog("Disk image invalid (\${resolvedDisk.displayName}): \${resolvedDisk.reason}", isError = true)
                            DiskStatus.Missing -> Unit
                        }
                        if (pending != null) {
                            val totalDesc = if (pending.totalBytes > 0L) DiskImageManager.formatBytes(pending.totalBytes) else "unknown"
                            appendLog(
                                "[DOWNLOAD] Saved partial Ubuntu image: \${DiskImageManager.formatBytes(pending.bytesDownloaded)} / $totalDesc. " +
                                    "Tap 'Download Ubuntu ARM64' to resume."
                            )
                        }
                    }
                }

                val importPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) {
                        appendLog("[DISK] File selection cancelled.")
                        return@rememberLauncherForActivityResult
                    }
                    if (isProcessAlive || isImporting || isDownloading) {
                        appendLog("Cannot import disk while VM is active or download/import is running.", isError = true)
                        return@rememberLauncherForActivityResult
                    }

                    importCancelled.set(false)
                    isImporting = true
                    importFileName = uri.lastPathSegment?.substringAfterLast('/') ?: "ubuntu.qcow2"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    appendLog("[DISK] Copying selected image via Storage Access Framework into app storage...")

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
                                appendLog(
                                    "[DISK] Ready: \${ready.displayName} " +
                                        "(\${DiskImageManager.formatBytes(ready.fileSizeBytes)}, " +
                                        "QCOW2 v\${ready.qcow2Version}, virtual \${DiskImageManager.formatBytes(ready.virtualSizeBytes)}) " +
                                        "-> \${ready.path}"
                                )
                            }.onFailure { err ->
                                diskStatus = diskManager.resolveActiveDisk()
                                appendLog("Disk import failed: \${err.message ?: "Unknown error"}", isError = true)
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
                    appendLog("[DOWNLOAD] Requesting official Ubuntu 24.04 ARM64 image from \${UbuntuDownloadManager.CANONICAL_BASE_URL}")

                    workerExecutor.execute {
                        val outcome = downloadManager.downloadAndVerify(
                            listener = object : UbuntuDownloadListener {
                                override fun onProgress(progress: DownloadProgress) {
                                    runOnUiThread {
                                        downloadProgress = progress
                                    }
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
                                    appendLog(
                                        "[DOWNLOAD] Verified SHA-256=\${outcome.verifiedSha256.take(16)}... & QCOW2 v\${outcome.diskStatus.qcow2Version} " +
                                            "(\${DiskImageManager.formatBytes(outcome.diskStatus.fileSizeBytes)}) -> \${outcome.diskStatus.path}"
                                    )
                                }
                                is UbuntuDownloadOutcome.Paused -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    val totalText = if (outcome.totalBytes > 0L) DiskImageManager.formatBytes(outcome.totalBytes) else "unknown"
                                    appendLog("[DOWNLOAD] Paused at \${DiskImageManager.formatBytes(outcome.bytesDownloaded)} / $totalText (saved in app storage).")
                                }
                                UbuntuDownloadOutcome.Cancelled -> {
                                    pendingDownload = null
                                    diskStatus = diskManager.resolveActiveDisk()
                                    appendLog("[DOWNLOAD] Cancelled and partial file removed.")
                                }
                                is UbuntuDownloadOutcome.Failed -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    diskStatus = diskManager.resolveActiveDisk()
                                    appendLog("Ubuntu download failed: \${outcome.reason}", isError = true)
                                }
                            }
                        }
                    }
                }

                val binaryText = when (val b = binaryStatus) {
                    QemuBinaryStatus.Checking -> "Binary (\${vmEngine.getNativeQemuBinaryPath()}): CHECKING..."
                    is QemuBinaryStatus.Ready -> "Binary (\${vmEngine.getNativeQemuBinaryPath()}): READY (\${b.versionBanner})"
                    is QemuBinaryStatus.Failed -> "Binary (\${vmEngine.getNativeQemuBinaryPath()}): FAILED (\${b.reason})"
                }

                val diskText = if (isDownloading) {
                    when (downloadProgress.phase) {
                        DownloadPhase.FETCHING_METADATA ->
                            "Disk (\${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): CONNECTING..."
                        DownloadPhase.DOWNLOADING -> {
                            val pct = if (downloadProgress.totalBytes > 0L) {
                                ((downloadProgress.bytesDownloaded * 100L) / downloadProgress.totalBytes).coerceIn(0L, 100L)
                            } else null
                            val pctText = if (pct != null) "$pct%" else DiskImageManager.formatBytes(downloadProgress.bytesDownloaded)
                            "Disk (\${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): DOWNLOADING ($pctText)"
                        }
                        DownloadPhase.VERIFYING_SHA256 ->
                            "Disk (\${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): VERIFYING SHA-256..."
                        DownloadPhase.VERIFYING_QCOW2 ->
                            "Disk (\${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): VERIFYING QCOW2..."
                    }
                } else if (isImporting) {
                    val pct = if (importTotalBytes > 0L) {
                        ((importCopiedBytes * 100L) / importTotalBytes).coerceIn(0L, 100L)
                    } else null
                    val pctText = if (pct != null) "$pct%" else DiskImageManager.formatBytes(importCopiedBytes)
                    "Disk ($importFileName): IMPORTING ($pctText)"
                } else {
                    when (val d = diskStatus) {
                        is DiskStatus.Ready ->
                            "Disk (\${d.displayName}): READY (\${DiskImageManager.formatBytes(d.fileSizeBytes)}, QCOW2 v\${d.qcow2Version})"
                        is DiskStatus.Invalid ->
                            "Disk (\${d.displayName}): INVALID (\${d.reason})"
                        DiskStatus.Missing -> {
                            val p = pendingDownload
                            if (p != null) {
                                val totalDesc = if (p.totalBytes > 0L) DiskImageManager.formatBytes(p.totalBytes) else "unknown"
                                "Disk (\${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): PAUSED (\${DiskImageManager.formatBytes(p.bytesDownloaded)} / $totalDesc)"
                            } else {
                                "Disk (ubuntu-24.04-arm64.qcow2): MISSING"
                            }
                        }
                    }
                }

                val processText = when {
                    !isProcessAlive -> "Process: STOPPED"
                    isGuestRunning -> "Process: RUNNING (PID $activePid)"
                    else -> "Process: STARTING (PID $activePid)"
                }

                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(
                        modifier = Modifier
                            .systemBarsPadding()
                            .padding(16.dp)
                            .fillMaxSize()
                    ) {
                        Text("DroidForge Pro — Native QEMU 9.1", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(8.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            if (selectedOs == GuestOsType.UBUNTU) {
                                Button(
                                    modifier = Modifier.weight(1f),
                                    onClick = {}
                                ) {
                                    Text("Ubuntu Server 24.04")
                                }
                                OutlinedButton(
                                    modifier = Modifier.weight(1f),
                                    enabled = !isProcessAlive,
                                    onClick = {
                                        selectedOs = GuestOsType.ANDROID
                                        workerExecutor.execute {
                                            val r = androidGuestManager.evaluateReadiness()
                                            runOnUiThread { androidReadiness = r }
                                        }
                                    }
                                ) {
                                    Text("Android ARM64 Guest")
                                }
                            } else {
                                OutlinedButton(
                                    modifier = Modifier.weight(1f),
                                    enabled = !isProcessAlive,
                                    onClick = { selectedOs = GuestOsType.UBUNTU }
                                ) {
                                    Text("Ubuntu Server 24.04")
                                }
                                Button(
                                    modifier = Modifier.weight(1f),
                                    onClick = {}
                                ) {
                                    Text("Android ARM64 Guest")
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Host ABI: $runtimeAbi (\${if (is64BitHost) "64-bit" else "32-bit"}, ABIs=\${vmEngine.getSupportedAbisSummary()})",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = binaryText,
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )

                        if (selectedOs == GuestOsType.UBUNTU) {
                            Text(
                                text = diskText,
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = processText,
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Spacer(modifier = Modifier.height(12.dp))

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = {
                                        val resolved = diskManager.resolveActiveDisk()
                                        diskStatus = resolved
                                        when (resolved) {
                                            DiskStatus.Missing -> {
                                                appendLog(
                                                    "Guest disk image not found. Tap 'Download Ubuntu ARM64' or 'Import Ubuntu Disk' first.",
                                                    isError = true
                                                )
                                            }
                                            is DiskStatus.Invalid -> {
                                                appendLog(
                                                    "Cannot start VM: disk image '\${resolved.displayName}' is invalid (\${resolved.reason}).",
                                                    isError = true
                                                )
                                            }
                                            is DiskStatus.Ready -> {
                                                workerExecutor.execute {
                                                    val hasBios = File(biosPath).exists() && File(biosPath).length() >= 1024L * 1024L
                                                    val hasKernel = File(kernelPath).exists() && File(initrdPath).exists()
                                                    if (!hasBios && !hasKernel) {
                                                        appendLog(
                                                            "Cannot boot Ubuntu ARM64: missing UEFI firmware (edk2-aarch64-code.fd) and kernel/initrd.",
                                                            isError = true
                                                        )
                                                        return@execute
                                                    }
                                                    val seedPath = try {
                                                        val seed = cloudInitGenerator.ensureSeedIso()
                                                        appendLog(
                                                            "[CLOUD-INIT] CIDATA seed ready (\${seed.isoSizeBytes} B) -> login: user='\${seed.username}' pass='\${seed.password}'"
                                                        )
                                                        seed.isoPath
                                                    } catch (e: Exception) {
                                                        appendLog("Failed creating cloud-init seed ISO: \${e.message}", isError = true)
                                                        null
                                                    }
                                                    vmEngine.startVirtualMachine(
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
                                                }
                                            }
                                        }
                                    }
                                ) {
                                    Text("Start VM")
                                }
                                Button(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            vmEngine.stopVirtualMachine(listener = listener)
                                        }
                                    }
                                ) {
                                    Text("Stop VM")
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            val status = vmEngine.sendQmpCommand("query-status")
                                            val stillAlive = vmEngine.isRunning()
                                            runOnUiThread {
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
                                ) {
                                    Text("QMP Status")
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { importPickerLauncher.launch(arrayOf("*/*")) }
                                ) {
                                    Text("Import Ubuntu Disk")
                                }
                                Button(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { startUbuntuDownload() }
                                ) {
                                    Text("Download Ubuntu ARM64")
                                }
                                if (isImporting) {
                                    TextButton(onClick = { importCancelled.set(true) }) {
                                        Text("Cancel")
                                    }
                                }
                                if (isDownloading) {
                                    OutlinedButton(onClick = { downloadPauseRequested.set(true) }) {
                                        Text("Pause")
                                    }
                                    TextButton(onClick = { downloadCancelRequested.set(true) }) {
                                        Text("Cancel")
                                    }
                                } else if (pendingDownload != null) {
                                    TextButton(onClick = {
                                        downloadManager.discardPendingDownload()
                                        pendingDownload = null
                                        appendLog("[DOWNLOAD] Discarded partial download.")
                                    }) {
                                        Text("Discard Partial")
                                    }
                                }
                            }
                        } else {
                            // Android Guest Profile UI (scrollable so SurfaceView, buttons, and UART logs fit on all screens)
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxWidth()
                                    .verticalScroll(rememberScrollState())
                            ) {
                            Text(
                                text = "Android Readiness: \${androidReadiness?.summary ?: "Checking..."}",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = "Boot Stage: \${bootStage.name} | Process: $processText",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace,
                                color = when (bootStage) {
                                    AndroidBootStage.SYSTEM_READY -> MaterialTheme.colorScheme.primary
                                    AndroidBootStage.GRAPHICS_ACTIVE, AndroidBootStage.INIT_SECOND_STAGE -> MaterialTheme.colorScheme.tertiary
                                    AndroidBootStage.BOOT_FAILED -> MaterialTheme.colorScheme.error
                                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                                }
                            )
                            Text(
                                text = "Kernel: \${if (androidReadiness?.kernel?.exists == true) "READY (\${DiskImageManager.formatBytes(androidReadiness?.kernel?.sizeBytes ?: 0L)})" else "MISSING (\${AndroidGuestManager.KERNEL_FILENAME})"}",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = "System: \${if (androidReadiness?.systemDisk?.exists == true) "READY (\${DiskImageManager.formatBytes(androidReadiness?.systemDisk?.sizeBytes ?: 0L)})" else "MISSING (\${AndroidGuestManager.SYSTEM_DISK_FILENAME})"}",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = "Userdata: \${if (androidReadiness?.userdataDisk?.exists == true) "READY (\${DiskImageManager.formatBytes(androidReadiness?.userdataDisk?.sizeBytes ?: 0L)})" else "NOT INITIALIZED"}",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Spacer(modifier = Modifier.height(8.dp))

                            // Real-time Android Guest Graphical Display
                            Card(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(280.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                            ) {
                                Box(modifier = Modifier.fillMaxSize()) {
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
                                                    displayBridge.handleTouchEvent(event, v.width, v.height)
                                                }
                                            }
                                        },
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    Row(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .background(Color.Black.copy(alpha = 0.7f), RoundedCornerShape(bottomStart = 8.dp))
                                            .padding(horizontal = 8.dp, vertical = 4.dp),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Text(
                                            text = if (displayStats.connected) "LIVE (\${displayStats.fps} FPS)" else "DISPLAY STANDBY",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (displayStats.connected) Color.Green else Color.Yellow,
                                            fontFamily = FontFamily.Monospace
                                        )
                                        if (displayStats.guestWidth > 0) {
                                            Text(
                                                text = "\${displayStats.guestWidth}x\${displayStats.guestHeight}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = Color.White,
                                                fontFamily = FontFamily.Monospace
                                            )
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))

                            // Hardware Navigation Buttons (VirtIO Keyboard / QMP Input)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressBack() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("◀ BACK", style = MaterialTheme.typography.labelSmall)
                                }
                                Button(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressHome() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("⌂ HOME", style = MaterialTheme.typography.labelSmall)
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressMenu() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("▢ RECENTS", style = MaterialTheme.typography.labelSmall)
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressPower() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("⚡ PWR", style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressVolumeDown() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("🔉 VOL-", style = MaterialTheme.typography.labelSmall)
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressVolumeUp() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("🔊 VOL+", style = MaterialTheme.typography.labelSmall)
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    enabled = !isProcessAlive && (androidReadiness?.isBootable == true),
                                    onClick = {
                                        val paths = androidGuestManager.getPaths()
                                        workerExecutor.execute {
                                            appendLog("[ANDROID] Launching QEMU with VirtIO Block, VirtIO GPU & VirtIO Input...")
                                            vmEngine.startVirtualMachine(
                                                VmLaunchConfig(
                                                    name = "DroidForge-Android-ARM64",
                                                    osType = GuestOsType.ANDROID,
                                                    cpuCores = if (is64BitHost) 4 else 2,
                                                    ramMb = if (is64BitHost) 2048 else 768,
                                                    androidConfig = AndroidGuestLaunchConfig(
                                                        kernelPath = paths.kernelFile.absolutePath,
                                                        initrdPath = if (paths.initrdFile.exists()) paths.initrdFile.absolutePath else null,
                                                        systemDiskPath = paths.systemDiskFile.absolutePath,
                                                        systemDiskFormat = if (paths.systemDiskFile.name.endsWith(".qcow2")) "qcow2" else "raw",
                                                        vendorDiskPath = if (paths.vendorDiskFile.exists()) paths.vendorDiskFile.absolutePath else null,
                                                        vendorDiskFormat = if (paths.vendorDiskFile.name.endsWith(".qcow2")) "qcow2" else "raw",
                                                        userdataDiskPath = if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.absolutePath else null,
                                                        kernelAppend = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
                                                        enableVirtioGpu = true,
                                                        enableVirtioInput = true
                                                    )
                                                ),
                                                listener
                                            )
                                        }
                                    }
                                ) {
                                    Text("Start Android VM")
                                }
                                Button(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            vmEngine.stopVirtualMachine(listener = listener)
                                        }
                                    }
                                ) {
                                    Text("Stop VM")
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            val status = vmEngine.sendQmpCommand("query-status")
                                            val stillAlive = vmEngine.isRunning()
                                            runOnUiThread {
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
                                ) {
                                    Text("QMP Status")
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isInitializingUserdata,
                                    onClick = {
                                        isInitializingUserdata = true
                                        appendLog("[ANDROID] Formatting 8GB persistent QCOW2 userdata partition...")
                                        workerExecutor.execute {
                                            val (ok, msg) = androidGuestManager.initUserdataDisk(vmEngine, 8)
                                            val report = androidGuestManager.evaluateReadiness()
                                            runOnUiThread {
                                                isInitializingUserdata = false
                                                androidReadiness = report
                                                appendLog(if (ok) "[ANDROID] $msg" else "[ANDROID ERR] $msg", isError = !ok)
                                            }
                                        }
                                    }
                                ) {
                                    Text(if (isInitializingUserdata) "Formatting..." else "Initialize 8GB Userdata")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            val report = androidGuestManager.evaluateReadiness()
                                            runOnUiThread {
                                                androidReadiness = report
                                                appendLog("[ANDROID] Refreshed status: \${report.summary}")
                                            }
                                        }
                                    }
                                ) {
                                    Text("Refresh Status")
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "SAF Component Importers (Local Files):",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.KERNEL
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import Kernel (Image)")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.SYSTEM
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import System (system.img)")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.INITRD
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import Ramdisk")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.VENDOR
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import Vendor")
                                }
                            }
                            }
                        }

                        if (isDownloading) {
                            Spacer(modifier = Modifier.height(8.dp))
                            val p = downloadProgress
                            if (p.totalBytes > 0L && (p.phase == DownloadPhase.DOWNLOADING || p.phase == DownloadPhase.VERIFYING_SHA256)) {
                                val fraction = (p.bytesDownloaded.toFloat() / p.totalBytes.toFloat()).coerceIn(0f, 1f)
                                LinearProgressIndicator(
                                    progress = { fraction },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                val statusLine = if (p.phase == DownloadPhase.VERIFYING_SHA256) {
                                    "Verifying SHA-256: \${DiskImageManager.formatBytes(p.bytesDownloaded)} / \${DiskImageManager.formatBytes(p.totalBytes)} (\${(fraction * 100).toInt()}%)"
                                } else {
                                    val speedStr = if (p.speedBytesPerSec > 0L) "\${DiskImageManager.formatBytes(p.speedBytesPerSec)}/s" else "--"
                                    val etaStr = UbuntuDownloadManager.formatDuration(p.etaSeconds)
                                    "\${DiskImageManager.formatBytes(p.bytesDownloaded)} / \${DiskImageManager.formatBytes(p.totalBytes)} (\${(fraction * 100).toInt()}%) | $speedStr | ETA $etaStr"
                                }
                                Text(
                                    text = statusLine,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            } else {
                                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = when (p.phase) {
                                        DownloadPhase.FETCHING_METADATA -> "Fetching Canonical SHA256SUMS and file metadata..."
                                        DownloadPhase.DOWNLOADING -> "Downloading: \${DiskImageManager.formatBytes(p.bytesDownloaded)}"
                                        DownloadPhase.VERIFYING_SHA256 -> "Verifying SHA-256..."
                                        DownloadPhase.VERIFYING_QCOW2 -> "Verifying binary QCOW2 header..."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        if (isImporting) {
                            Spacer(modifier = Modifier.height(8.dp))
                            if (importTotalBytes > 0L) {
                                val fraction = (importCopiedBytes.toFloat() / importTotalBytes.toFloat()).coerceIn(0f, 1f)
                                LinearProgressIndicator(
                                    progress = { fraction },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Copying $importFileName: \${DiskImageManager.formatBytes(importCopiedBytes)} / \${DiskImageManager.formatBytes(importTotalBytes)} (\${(fraction * 100).toInt()}%)",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            } else {
                                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Copying $importFileName: \${DiskImageManager.formatBytes(importCopiedBytes)}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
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
                            ) {
                                Text("Send")
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))
                        val logsModifier = if (selectedOs == GuestOsType.UBUNTU) {
                            Modifier.weight(1f).fillMaxWidth()
                        } else {
                            Modifier.height(150.dp).fillMaxWidth()
                        }
                        LazyColumn(modifier = logsModifier) {
                            items(logs) { line ->
                                Text(
                                    text = line,
                                    fontFamily = FontFamily.Monospace,
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        importCancelled.set(true)
        // Pause download cleanly so partial file remains resumable after app close
        downloadPauseRequested.set(true)
        displayBridge.stop()
        vmEngine.stopVirtualMachine(force = true)
        workerExecutor.shutdownNow()
    }
}
`,

    [`app/src/test/java/${packagePath}/DualOsVmUnitTest.kt`]: `package ${packageName}

import ${packageName}.vm.AndroidBootStage
import ${packageName}.vm.AndroidComponentType
import ${packageName}.vm.AndroidGuestLaunchConfig
import ${packageName}.vm.AndroidGuestManager
import ${packageName}.vm.CloudInitSeedGenerator
import ${packageName}.vm.DiskImageManager
import ${packageName}.vm.GuestOsType
import ${packageName}.vm.UbuntuDownloadManager
import ${packageName}.vm.VmLaunchConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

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
    fun androidGuestConstantsAndLaunchProfileAreSeparatedFromUbuntu() {
        assertEquals("Image", AndroidComponentType.KERNEL.fileName)
        assertEquals("ramdisk.img", AndroidComponentType.INITRD.fileName)
        assertEquals("system.img", AndroidComponentType.SYSTEM.fileName)
        assertEquals("vendor.img", AndroidComponentType.VENDOR.fileName)

        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("console=ttyAMA0"))
        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("androidboot.hardware=virt"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_DRM_VIRTIO_GPU=y"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_VIRTIO_INPUT=y"))

        val ubuntuConfig = VmLaunchConfig(osType = GuestOsType.UBUNTU, diskPath = "/tmp/ubuntu.qcow2")
        val androidConfig = VmLaunchConfig(
            osType = GuestOsType.ANDROID,
            androidConfig = AndroidGuestLaunchConfig(
                kernelPath = "/tmp/Image",
                systemDiskPath = "/tmp/system.img"
            )
        )
        assertEquals(GuestOsType.UBUNTU, ubuntuConfig.osType)
        assertEquals(GuestOsType.ANDROID, androidConfig.osType)
        assertNull(ubuntuConfig.androidConfig)
        assertTrue(androidConfig.androidConfig?.enableVirtioGpu == true)
        assertTrue(androidConfig.androidConfig?.enableVirtioInput == true)
        assertTrue(AndroidBootStage.SYSTEM_READY.ordinal > AndroidBootStage.KERNEL_BOOTING.ordinal)
    }
}
`,

    [`app/src/androidTest/java/${packagePath}/QemuNativeInstrumentationTest.kt`]: `package ${packageName}

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import ${packageName}.vm.AndroidBootStage
import ${packageName}.vm.AndroidDisplayBridge
import ${packageName}.vm.AndroidGuestLaunchConfig
import ${packageName}.vm.AndroidGuestManager
import ${packageName}.vm.CloudInitSeedGenerator
import ${packageName}.vm.DiskImageManager
import ${packageName}.vm.DiskImportListener
import ${packageName}.vm.DiskStatus
import ${packageName}.vm.GuestOsType
import ${packageName}.vm.GuestVmEngine
import ${packageName}.vm.QemuBinaryStatus
import ${packageName}.vm.UbuntuDownloadManager
import ${packageName}.vm.VmEventListener
import ${packageName}.vm.VmLaunchConfig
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
        assertEquals("userdata.qcow2", paths.userdataDiskFile.name)

        // 1. Initial readiness report without files
        val initialReport = androidManager.evaluateReadiness()
        assertFalse("Guest should not be bootable when kernel/system are missing", initialReport.isBootable)
        assertFalse(initialReport.kernel.exists)
        assertFalse(initialReport.systemDisk.exists)
        assertTrue(initialReport.summary.contains("missing") || initialReport.summary.contains("not initialized"))

        // 2. Userdata disk creation & formatting via qemu-img
        val (created, msg) = androidManager.initUserdataDisk(engine, sizeGb = 1)
        assertTrue("Userdata disk creation failed: $msg", created)
        assertTrue(paths.userdataDiskFile.exists() && paths.userdataDiskFile.length() > 0L)

        val validation = DiskImageManager(context).validateQcow2File(paths.userdataDiskFile)
        assertTrue("Userdata disk must be valid QCOW2: \${validation.errorMessage}", validation.valid)

        // Repeat initUserdataDisk should detect existing valid disk
        val (reinitSuccess, reinitMsg) = androidManager.initUserdataDisk(engine, sizeGb = 1)
        assertTrue("Re-initializing valid userdata disk should succeed: $reinitMsg", reinitSuccess)
        assertTrue(reinitMsg.contains("Existing userdata QCOW2 disk is valid"))

        // 3. Verify QEMU arguments for Android Guest profile
        val fakeKernel = File(context.cacheDir, "fake-kernel-Image")
        val fakeSystem = File(context.cacheDir, "fake-system.img")
        val fakeInitrd = File(context.cacheDir, "fake-ramdisk.img")
        try {
            fakeKernel.writeText("KERNEL_HEADER")
            fakeSystem.writeText("SYSTEM_IMAGE")
            fakeInitrd.writeText("INITRD_IMAGE")

            val androidConfig = AndroidGuestLaunchConfig(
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
            assertTrue("Args must contain -kernel with fakeKernel path", args.contains("-kernel") && args.contains(fakeKernel.absolutePath))
            assertTrue("Args must contain -initrd with fakeInitrd path", args.contains("-initrd") && args.contains(fakeInitrd.absolutePath))
            assertTrue("Args must contain -append with recommended append", args.contains("-append") && args.contains(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND))
            assertTrue("Args must configure VirtIO system drive sys0", args.any { it.contains("id=sys0") } && args.any { it.contains("drive=sys0,bootindex=1") })
            assertTrue("Args must configure VirtIO userdata drive data0", args.any { it.contains("id=data0") } && args.any { it.contains("drive=data0") })
            assertTrue("Args must attach virtio-gpu-pci", args.contains("virtio-gpu-pci"))
            assertTrue("Args must attach virtio-tablet-pci", args.contains("virtio-tablet-pci"))
            assertTrue("Args must attach virtio-keyboard-pci", args.contains("virtio-keyboard-pci"))
            assertTrue("Args must specify -display none for Android", args.contains("-display") && args.contains("none"))
            assertTrue("Args must specify -vnc 127.0.0.1:1 for Android display server", args.contains("-vnc") && args.contains("127.0.0.1:1"))

            // 4. Missing kernel rejection when launching Android VM
            val badConfig = vmConfig.copy(
                androidConfig = androidConfig.copy(kernelPath = File(context.cacheDir, "nonexistent-Image").absolutePath)
            )
            val logs = mutableListOf<String>()
            val pid = engine.startVirtualMachine(badConfig, object : VmEventListener {
                override fun onOutput(line: String, isError: Boolean) {
                    logs.add(line)
                }
                override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
            })
            assertEquals("Start should fail with code -21 when kernel is missing", -21, pid)
            assertTrue("Error log must mention kernel not found", logs.any { it.contains("Android kernel (Image) not found") })
        } finally {
            fakeKernel.delete()
            fakeSystem.delete()
            fakeInitrd.delete()
            paths.userdataDiskFile.delete()
        }
    }

    @Test
    fun verifyAndroidDisplayBridgeAndBootStageDetection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        // 1. Test Boot Stage parsing transitions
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

        engine.parseLineForBootStage("init: init first stage started", listener)
        assertEquals(AndroidBootStage.INIT_SECOND_STAGE, engine.currentBootStage)

        engine.parseLineForBootStage("SurfaceFlinger is starting...", listener)
        assertEquals(AndroidBootStage.GRAPHICS_ACTIVE, engine.currentBootStage)

        engine.parseLineForBootStage("[sys.boot_completed]: [1]", listener)
        assertEquals(AndroidBootStage.SYSTEM_READY, engine.currentBootStage)

        engine.parseLineForBootStage("Kernel panic - not syncing: Fatal exception", listener)
        assertEquals(AndroidBootStage.BOOT_FAILED, engine.currentBootStage)

        // 2. Test QMP JSON payload formatting for input-send-event & query-status
        assertEquals("{\\"execute\\":\\"query-status\\"}", engine.buildQmpCommandJson("query-status"))
        assertEquals(
            "{\\"execute\\":\\"input-send-event\\",\\"arguments\\":{\\"events\\":[{\\"type\\":\\"btn\\",\\"data\\":{\\"down\\":true,\\"button\\":\\"left\\"}}]}}",
            engine.buildQmpCommandJson(
                "input-send-event",
                "{\\"events\\":[{\\"type\\":\\"btn\\",\\"data\\":{\\"down\\":true,\\"button\\":\\"left\\"}}]}"
            )
        )

        // 3. Test AndroidDisplayBridge instantiation and navigation methods
        val bridge = AndroidDisplayBridge(engine)
        assertEquals(AndroidDisplayBridge.DEFAULT_GUEST_WIDTH, bridge.guestWidth)
        assertEquals(AndroidDisplayBridge.DEFAULT_GUEST_HEIGHT, bridge.guestHeight)
        assertFalse("Bridge socket should initially be disconnected", bridge.stats.connected)

        // Navigation shortcuts should queue without crash
        bridge.pressBack()
        bridge.pressHome()
        bridge.pressMenu()
        bridge.pressPower()
        bridge.pressVolumeUp()
        bridge.pressVolumeDown()
        bridge.stop()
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

  echo "==> Checking configured QEMU 9.1.0 features ($TARGET_ABI / TCG / 9p / VirtFS / aarch64-softmmu):"
  if [[ -f config-host.h ]]; then
    grep -E "CONFIG_TCG|CONFIG_VIRTFS|CONFIG_FSDEV_9P|CONFIG_VIRTIO_9P|HOST_|CONFIG_ATOMIC64" config-host.h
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
          chmod +x "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh"
          bash "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh" "$GITHUB_WORKSPACE" arm64-v8a 2>&1 | tee "$GITHUB_WORKSPACE/qemu-build-verification-arm64.txt"

      - name: Verify compiled ARM64 QEMU binaries exist before Gradle
        shell: bash
        run: |
          set -Eeuo pipefail
          JNI_DIR="$GITHUB_WORKSPACE/app/src/main/jniLibs/arm64-v8a"
          for bin in libqemu-system-aarch64.so libqemu-img.so; do
            if [ ! -s "$JNI_DIR/$bin" ] || [ ! -x "$JNI_DIR/$bin" ]; then
              echo "ERROR: Required ARM64 JNI binary missing or not executable: $JNI_DIR/$bin" >&2
              exit 1
            fi
          done
          BIOS_FILE="$GITHUB_WORKSPACE/app/src/main/assets/qemu/edk2-aarch64-code.fd"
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
          cd "$GITHUB_WORKSPACE"
          gradle wrapper --gradle-version 8.9
          chmod +x gradlew
          ./gradlew testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest \\
            -PREQUIRE_QEMU_BINARY=ON -PTARGET_ABI=arm64-v8a 2>&1 | tee "$GITHUB_WORKSPACE/gradle-build-arm64.log"

      - name: Verify ARM64 APK exists, JNI libs present, Manifest, ELF64/AArch64 headers, and checksums
        shell: bash
        run: |
          set -Eeuo pipefail
          mkdir -p "$GITHUB_WORKSPACE/output_apks" "$GITHUB_WORKSPACE/apk-verify-arm64"
          APK_PATH="$GITHUB_WORKSPACE/app/build/outputs/apk/debug/app-debug.apk"
          TEST_APK_PATH="$GITHUB_WORKSPACE/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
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

          OUT_APK="$GITHUB_WORKSPACE/output_apks/DroidForge-Pro-arm64-v8a.apk"
          OUT_TEST_APK="$GITHUB_WORKSPACE/output_apks/DroidForge-Pro-arm64-v8a-androidTest.apk"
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
          mkdir -p "$GITHUB_WORKSPACE/diagnostics-arm64"
          for diag in \\
            "$GITHUB_WORKSPACE/qemu-build-verification-arm64.txt" \\
            "$GITHUB_WORKSPACE/gradle-build-arm64.log" \\
            "$GITHUB_WORKSPACE/apk-contents-arm64.txt" \\
            "$GITHUB_WORKSPACE/apk-manifest-arm64.txt" \\
            "$GITHUB_WORKSPACE/apk-elf-verification-arm64.txt" \\
            "$GITHUB_WORKSPACE/apk-metadata-arm64.txt" \\
            "$GITHUB_WORKSPACE/app/build/reports/lint-results-debug.txt"; do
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
          name: DroidForge-Pro-arm64-v8a
          if-no-files-found: error
          path: |
            output_apks/DroidForge-Pro-arm64-v8a.apk
            output_apks/DroidForge-Pro-arm64-v8a-androidTest.apk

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
          chmod +x "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh"
          bash "$GITHUB_WORKSPACE/scripts/build-qemu-android.sh" "$GITHUB_WORKSPACE" armeabi-v7a 2>&1 | tee "$GITHUB_WORKSPACE/qemu-build-verification-arm32.txt"

      - name: Verify compiled ARM32 QEMU binaries exist before Gradle
        shell: bash
        run: |
          set -Eeuo pipefail
          JNI_DIR="$GITHUB_WORKSPACE/app/src/main/jniLibs/armeabi-v7a"
          for bin in libqemu-system-aarch64.so libqemu-img.so; do
            if [ ! -s "$JNI_DIR/$bin" ] || [ ! -x "$JNI_DIR/$bin" ]; then
              echo "ERROR: Required ARM32 JNI binary missing or not executable: $JNI_DIR/$bin" >&2
              exit 1
            fi
          done
          BIOS_FILE="$GITHUB_WORKSPACE/app/src/main/assets/qemu/edk2-aarch64-code.fd"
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
          cd "$GITHUB_WORKSPACE"
          gradle wrapper --gradle-version 8.9
          chmod +x gradlew
          ./gradlew testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest \\
            -PREQUIRE_QEMU_BINARY=ON -PTARGET_ABI=armeabi-v7a 2>&1 | tee "$GITHUB_WORKSPACE/gradle-build-arm32.log"

      - name: Verify ARM32 APK exists, JNI libs present, Manifest, ELF32/ARM headers, /system/bin/linker, and checksums
        shell: bash
        run: |
          set -Eeuo pipefail
          mkdir -p "$GITHUB_WORKSPACE/output_apks" "$GITHUB_WORKSPACE/apk-verify-arm32"
          APK_PATH="$GITHUB_WORKSPACE/app/build/outputs/apk/debug/app-debug.apk"
          TEST_APK_PATH="$GITHUB_WORKSPACE/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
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

          OUT_APK="$GITHUB_WORKSPACE/output_apks/DroidForge-Pro-armeabi-v7a.apk"
          OUT_TEST_APK="$GITHUB_WORKSPACE/output_apks/DroidForge-Pro-armeabi-v7a-androidTest.apk"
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
          mkdir -p "$GITHUB_WORKSPACE/diagnostics-arm32"
          for diag in \\
            "$GITHUB_WORKSPACE/qemu-build-verification-arm32.txt" \\
            "$GITHUB_WORKSPACE/gradle-build-arm32.log" \\
            "$GITHUB_WORKSPACE/apk-contents-arm32.txt" \\
            "$GITHUB_WORKSPACE/apk-manifest-arm32.txt" \\
            "$GITHUB_WORKSPACE/apk-elf-verification-arm32.txt" \\
            "$GITHUB_WORKSPACE/apk-metadata-arm32.txt" \\
            "$GITHUB_WORKSPACE/app/build/reports/lint-results-debug.txt"; do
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
          name: DroidForge-Pro-armeabi-v7a
          if-no-files-found: error
          path: |
            output_apks/DroidForge-Pro-armeabi-v7a.apk
            output_apks/DroidForge-Pro-armeabi-v7a-androidTest.apk
`,

    'README.md': `# DroidForge Pro — Native QEMU 9.1 ARM64 & ARM32 Virtual Smartphone

Real Android NDK C++ JNI integration launching compiled QEMU 9.1.0 (\`libqemu-system-aarch64.so\`) from \`applicationInfo.nativeLibraryDir\`, with TCG software emulation, UART stdio pipe streaming, and QMP Unix socket control.

## Supported ABIs

- **arm64-v8a (64-bit Android)**: Compiles official QEMU 9.1.0 ELF64 AArch64 PIE binaries (\`/system/bin/linker64\`) with \`tcg,thread=multi\`, packaged into \`DroidForge-Pro-arm64-v8a.apk\`.
- **armeabi-v7a (32-bit Android 12+ userspace, e.g. Realme RMX3690)**: Independently compiles official QEMU 9.1.0 ELF32 ARM PIE binaries (\`/system/bin/linker\`) with \`tcg,thread=single\` and safe \`<= 768M\` guest RAM ceiling, packaged into \`DroidForge-Pro-armeabi-v7a.apk\`.

## Build Real APKs via GitHub Actions

1. Push this project to GitHub.
2. Open the **Actions** tab and run **Build Native QEMU 9.1 ARM64 & ARM32 Android APKs**.
3. Download **DroidForge-Pro-arm64-v8a** (\`DroidForge-Pro-arm64-v8a.apk\`) and/or **DroidForge-Pro-armeabi-v7a** (\`DroidForge-Pro-armeabi-v7a.apk\`) plus per-ABI diagnostic artifacts.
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
