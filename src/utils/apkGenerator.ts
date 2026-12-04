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
                arguments += "-DREQUIRE_QEMU_BINARY=\$requireQemuBinary"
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
    implementation(libs.androidx.ui.tooling-preview)
    implementation(libs.androidx.material3)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.core)
}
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
    message(FATAL_ERROR "Missing compiled QEMU 9.1 binaries for \${ANDROID_ABI} at \${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/\${ANDROID_ABI}/. Run scripts/build-qemu-android.sh . \${ANDROID_ABI} before building the APK.")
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

target_link_libraries(
        qemu_native_bridge
        \${log-lib}
)
`,

    'app/src/main/cpp/qemu-jni.cpp': `#include <jni.h>
#include <android/log.h>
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
            val headerLength = buf.getInt(96)
            if (headerLength < MIN_QCOW2_V3_HEADER_BYTES) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Invalid QCOW2 v3 header_length=\$headerLength"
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

            disksDir.listFiles()?.forEach { other ->
                if (other.isFile && other.absolutePath != targetFile.absolutePath) {
                    other.delete()
                }
            }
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

    fun importFromLocalFile(sourceFile: File, listener: DiskImportListener? = null): Result<DiskStatus.Ready> {
        if (!sourceFile.exists() || !sourceFile.isFile || !sourceFile.canRead()) {
            return Result.failure(IOException("Source disk file does not exist or is unreadable: \${sourceFile.absolutePath}"))
        }
        return importFromUri(Uri.fromFile(sourceFile), listener)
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

data class VmLaunchConfig(
    val name: String = "${config.name}",
    val cpuCores: Int = ${config.cpuCores},
    val ramMb: Int = ${config.ramMb},
    val diskPath: String,
    val diskFormat: String = "qcow2",
    val kernelPath: String? = null,
    val initrdPath: String? = null,
    val kernelAppend: String = "console=ttyAMA0 root=/dev/vda1 rw",
    val biosPath: String? = null,
    val enableNetworking: Boolean = ${config.enableNetworking},
    val useKvmIfAvailable: Boolean = ${config.accelerator === 'kvm'}
)

sealed class QemuBinaryStatus {
    data object Checking : QemuBinaryStatus()
    data class Ready(val path: String, val versionBanner: String) : QemuBinaryStatus()
    data class Failed(val path: String, val reason: String) : QemuBinaryStatus()
}

interface VmEventListener {
    fun onOutput(line: String, isError: Boolean)
    fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?)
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

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val monitoring = AtomicBoolean(false)
    private val diskManager = DiskImageManager(context)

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
                    "exit=\$exitCode (\${output.ifBlank { "no output" }})"
                )
            }
        } catch (t: Throwable) {
            QemuBinaryStatus.Failed(qemuBin, t.message ?: t::class.java.simpleName)
        }
    }

    fun createDiskImage(outputPath: String, sizeGb: Int): Pair<Boolean, String> {
        val qemuImg = getNativeQemuImgPath()
        if (!nativeFileExistsExecutable(qemuImg)) {
            return false to "libqemu-img.so not found or not executable at \$qemuImg"
        }
        return try {
            val pb = ProcessBuilder(qemuImg, "create", "-f", "qcow2", outputPath, "\${sizeGb}G")
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath
            val proc = pb.start()
            val out = proc.inputStream.bufferedReader().readText()
            val code = proc.waitFor()
            (code == 0) to out.ifBlank { "qemu-img exited with code \$code" }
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
            val tcgThreadMode = if (host64Bit) "multi" else "single"
            args += listOf("-accel", "tcg,thread=\$tcgThreadMode")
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
        args += listOf("-nographic")
        args += listOf("-monitor", "none")
        args += listOf("-serial", "stdio")
        args += listOf("-qmp", "unix:\${getQmpSocketPath()},server=on,wait=off")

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
            "-device", "virtio-blk-pci,drive=hd0"
        )

        if (config.enableNetworking) {
            args += listOf(
                "-netdev", "user,id=net0",
                "-device", "virtio-net-pci,netdev=net0"
            )
        }

        return args.toTypedArray()
    }

    fun startVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            listener.onOutput("ERROR: Compiled QEMU binary missing or non-executable at \$qemuBin", true)
            listener.onStateChanged(false, -1, -2)
            return -2
        }

        if (config.diskPath.isBlank()) {
            listener.onOutput("ERROR: Guest disk image not configured. Tap 'Import Ubuntu Disk' first.", true)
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
        Log.i(TAG, "Starting \$qemuBin \${args.joinToString(" ")}")
        listener.onOutput("Exec: \$qemuBin \${args.joinToString(" ")}", false)

        val pid = nativeStartQemu(
            qemuBin,
            args,
            context.cacheDir.absolutePath,
            context.filesDir.absolutePath
        )
        if (pid <= 0) {
            listener.onOutput("ERROR: nativeStartQemu failed with code \$pid", true)
            listener.onStateChanged(false, -1, pid)
            return pid
        }

        currentPid = pid
        if (nativeIsProcessAlive(pid)) {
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
            listener.onOutput("ERROR: QEMU exited immediately with code \$exitCode", true)
            listener.onStateChanged(false, -1, exitCode)
            return -1
        }
        return pid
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
                    listener.onOutput(partialBuffer.toString(), isError)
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

            try {
                while (monitoring.get()) {
                    val gotData = drainStreams(listener, stdoutPartial, stderrPartial)
                    val now = System.currentTimeMillis()
                    if (gotData) {
                        lastRxTimeMs = now
                    } else if (now - lastRxTimeMs >= PROMPT_FLUSH_IDLE_MS) {
                        if (stdoutPartial.isNotEmpty()) {
                            listener.onOutput(stdoutPartial.toString(), false)
                            stdoutPartial.setLength(0)
                        }
                        if (stderrPartial.isNotEmpty()) {
                            listener.onOutput(stderrPartial.toString(), true)
                            stderrPartial.setLength(0)
                        }
                    }

                    if (!nativeIsProcessAlive(pid)) {
                        drainStreams(listener, stdoutPartial, stderrPartial)
                        if (stdoutPartial.isNotEmpty()) {
                            listener.onOutput(stdoutPartial.toString(), false)
                            stdoutPartial.setLength(0)
                        }
                        if (stderrPartial.isNotEmpty()) {
                            listener.onOutput(stderrPartial.toString(), true)
                            stderrPartial.setLength(0)
                        }
                        val exitCode = nativeGetLastExitCode()
                        currentPid = -1
                        monitoring.set(false)
                        listener.onOutput("QEMU process pid=\$pid terminated (exit=\$exitCode)", exitCode != 0)
                        listener.onStateChanged(false, -1, exitCode)
                        break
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
        return nativeWriteStdin(if (command.endsWith("\\n")) command else "\$command\\n")
    }

    fun sendQmpCommand(executeCommand: String): String {
        if (!isRunning()) {
            return "{\\"error\\":\\"QEMU process is not running\\"}"
        }
        val sockPath = getQmpSocketPath()
        if (!File(sockPath).exists()) {
            return "{\\"error\\":\\"QMP socket not created at \$sockPath\\"}"
        }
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
                writer.write("{\\"execute\\":\\"\$executeCommand\\"}\\n")
                writer.flush()
                val response = reader.readLine() ?: ""
                "greeting=\$greeting | response=\$response"
            }
        } catch (e: Exception) {
            "{\\"error\\":\\"\${e.message}\\"}"
        }
    }

    fun stopVirtualMachine(force: Boolean = false, listener: VmEventListener? = null): Int {
        val pid = currentPid
        if (pid <= 0) return -1
        monitoring.set(false)
        val exitCode = nativeStopQemu(pid, force)
        currentPid = -1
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
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import ${packageName}.vm.DiskImageManager
import ${packageName}.vm.DiskImportListener
import ${packageName}.vm.DiskStatus
import ${packageName}.vm.GuestVmEngine
import ${packageName}.vm.QemuBinaryStatus
import ${packageName}.vm.VmEventListener
import ${packageName}.vm.VmLaunchConfig
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : ComponentActivity() {
    private lateinit var vmEngine: GuestVmEngine
    private lateinit var diskManager: DiskImageManager
    private val workerExecutor = Executors.newCachedThreadPool()
    private val importCancelled = AtomicBoolean(false)

    private fun extractAssetIfNeeded(assetPath: String, destFile: File) {
        if (destFile.exists()) return
        try {
            assets.open(assetPath).use { input ->
                destFile.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
        } catch (_: Exception) {
            // Optional asset may not be bundled in non-UEFI builds
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        vmEngine = GuestVmEngine(applicationContext)
        diskManager = DiskImageManager(applicationContext)
        extractAssetIfNeeded("qemu/edk2-aarch64-code.fd", File(filesDir, "edk2-aarch64-code.fd"))
        enableEdgeToEdge()

        setContent {
            MaterialTheme {
                var isRunning by remember { mutableStateOf(false) }
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }

                var binaryStatus by remember { mutableStateOf<QemuBinaryStatus>(QemuBinaryStatus.Checking) }
                var diskStatus by remember { mutableStateOf<DiskStatus>(diskManager.resolveActiveDisk()) }

                var isImporting by remember { mutableStateOf(false) }
                var importFileName by remember { mutableStateOf("") }
                var importCopiedBytes by remember { mutableLongStateOf(0L) }
                var importTotalBytes by remember { mutableLongStateOf(-1L) }

                val runtimeAbi = remember { vmEngine.getRuntimeAbi() }
                val is64BitHost = remember { vmEngine.isHost64Bit() }

                val kernelPath = File(filesDir, "vmlinuz-arm64").absolutePath
                val initrdPath = File(filesDir, "initrd-arm64").absolutePath
                val biosPath = File(filesDir, "edk2-aarch64-code.fd").absolutePath

                fun appendLog(line: String, isError: Boolean = false) {
                    runOnUiThread {
                        logs.add(0, if (isError) "[ERR] \$line" else line)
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
                                isRunning = running
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=\$exitCode)")
                                    if (logs.size > 300) logs.removeAt(logs.lastIndex)
                                }
                            }
                        }
                    }
                }

                LaunchedEffect(Unit) {
                    workerExecutor.execute {
                        val probed = vmEngine.probeQemuBinary()
                        val resolvedDisk = diskManager.resolveActiveDisk()
                        runOnUiThread {
                            binaryStatus = probed
                            diskStatus = resolvedDisk
                        }
                        when (probed) {
                            is QemuBinaryStatus.Ready ->
                                appendLog("[HOST] Verified QEMU execution: \${probed.versionBanner}")
                            is QemuBinaryStatus.Failed ->
                                appendLog("QEMU binary verification failed (\$runtimeAbi): \${probed.reason}", isError = true)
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
                    }
                }

                val importPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) {
                        appendLog("[DISK] File selection cancelled.")
                        return@rememberLauncherForActivityResult
                    }
                    if (isRunning || isImporting) {
                        appendLog("Cannot import disk while VM is running or another import is active.", isError = true)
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

                val binaryText = when (val b = binaryStatus) {
                    QemuBinaryStatus.Checking -> "Binary (\${vmEngine.getNativeQemuBinaryPath()}): CHECKING..."
                    is QemuBinaryStatus.Ready -> "Binary (\${vmEngine.getNativeQemuBinaryPath()}): READY (\${b.versionBanner})"
                    is QemuBinaryStatus.Failed -> "Binary (\${vmEngine.getNativeQemuBinaryPath()}): FAILED (\${b.reason})"
                }

                val diskText = if (isImporting) {
                    val pct = if (importTotalBytes > 0L) {
                        ((importCopiedBytes * 100L) / importTotalBytes).coerceIn(0L, 100L)
                    } else null
                    val pctText = if (pct != null) "\$pct%" else DiskImageManager.formatBytes(importCopiedBytes)
                    "Disk (\$importFileName): IMPORTING (\$pctText)"
                } else {
                    when (val d = diskStatus) {
                        is DiskStatus.Ready ->
                            "Disk (\${d.displayName}): READY (\${DiskImageManager.formatBytes(d.fileSizeBytes)}, QCOW2 v\${d.qcow2Version})"
                        is DiskStatus.Invalid ->
                            "Disk (\${d.displayName}): INVALID (\${d.reason})"
                        DiskStatus.Missing ->
                            "Disk (ubuntu-24.04-arm64.qcow2): MISSING"
                    }
                }

                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(
                        modifier = Modifier
                            .systemBarsPadding()
                            .padding(16.dp)
                            .fillMaxSize()
                    ) {
                        Text("DroidForge Pro — Native QEMU 9.1", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "Host ABI: \$runtimeAbi (\${if (is64BitHost) "64-bit" else "32-bit"}, ABIs=\${vmEngine.getSupportedAbisSummary()})",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = binaryText,
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = diskText,
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "Process: \${if (isRunning) "RUNNING (PID \$activePid)" else "STOPPED"}",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Spacer(modifier = Modifier.height(12.dp))

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                enabled = !isRunning && !isImporting,
                                onClick = {
                                    val resolved = diskManager.resolveActiveDisk()
                                    diskStatus = resolved
                                    when (resolved) {
                                        DiskStatus.Missing -> {
                                            appendLog(
                                                "Guest disk image not found. Tap 'Import Ubuntu Disk' to select a valid .qcow2 file.",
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
                                                vmEngine.startVirtualMachine(
                                                    VmLaunchConfig(
                                                        ramMb = if (is64BitHost) 2048 else 512,
                                                        diskPath = resolved.path,
                                                        kernelPath = if (File(kernelPath).exists()) kernelPath else null,
                                                        initrdPath = if (File(initrdPath).exists()) initrdPath else null,
                                                        biosPath = if (File(biosPath).exists()) biosPath else null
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
                                enabled = isRunning,
                                onClick = {
                                    workerExecutor.execute {
                                        vmEngine.stopVirtualMachine(listener = listener)
                                    }
                                }
                            ) {
                                Text("Stop VM")
                            }
                            OutlinedButton(
                                enabled = isRunning,
                                onClick = {
                                    workerExecutor.execute {
                                        val status = vmEngine.sendQmpCommand("query-status")
                                        val stillAlive = vmEngine.isRunning()
                                        runOnUiThread {
                                            isRunning = stillAlive
                                            if (!stillAlive) activePid = -1
                                        }
                                        appendLog("[QMP] \$status", isError = status.contains("\\"error\\""))
                                    }
                                }
                            ) {
                                Text("QMP Status")
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedButton(
                                enabled = !isRunning && !isImporting,
                                onClick = { importPickerLauncher.launch(arrayOf("*/*")) }
                            ) {
                                Text("Import Ubuntu Disk")
                            }
                            if (isImporting) {
                                TextButton(onClick = { importCancelled.set(true) }) {
                                    Text("Cancel")
                                }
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
                                    text = "Copying \$importFileName: \${DiskImageManager.formatBytes(importCopiedBytes)} / \${DiskImageManager.formatBytes(importTotalBytes)} (\${(fraction * 100).toInt()}%)",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            } else {
                                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Copying \$importFileName: \${DiskImageManager.formatBytes(importCopiedBytes)}",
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
                                enabled = isRunning && uartInput.isNotBlank(),
                                onClick = {
                                    val cmd = uartInput
                                    uartInput = ""
                                    workerExecutor.execute {
                                        val sent = vmEngine.sendSerialCommand(cmd)
                                        if (sent) {
                                            appendLog("[UART TX] \$cmd")
                                        } else {
                                            val stillAlive = vmEngine.isRunning()
                                            runOnUiThread {
                                                isRunning = stillAlive
                                                if (!stillAlive) activePid = -1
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
                        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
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
        vmEngine.stopVirtualMachine(force = true)
        workerExecutor.shutdownNow()
    }
}
`,

    [`app/src/androidTest/java/${packagePath}/QemuNativeInstrumentationTest.kt`]: `package ${packageName}

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import ${packageName}.vm.DiskImageManager
import ${packageName}.vm.DiskImportListener
import ${packageName}.vm.DiskStatus
import ${packageName}.vm.GuestVmEngine
import ${packageName}.vm.QemuBinaryStatus
import ${packageName}.vm.VmEventListener
import ${packageName}.vm.VmLaunchConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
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
        if (!dest.exists()) {
            try {
                context.assets.open("qemu/edk2-aarch64-code.fd").use { input ->
                    dest.outputStream().use { output -> input.copyTo(output) }
                }
            } catch (_: Exception) {
                return null
            }
        }
        return if (dest.exists()) dest.absolutePath else null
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
            "Expected QEMU --version execution probe to succeed, got: \$probed",
            probed is QemuBinaryStatus.Ready && probed.versionBanner.contains("9.1")
        )

        val testDisk = File(context.cacheDir, "instrumentation-test-disk.qcow2")
        if (testDisk.exists()) testDisk.delete()

        val (created, msg) = engine.createDiskImage(testDisk.absolutePath, 1)
        assertTrue("qemu-img failed to create qcow2 disk: \$msg", created)
        assertTrue("qcow2 file should exist and be non-empty", testDisk.exists() && testDisk.length() > 0)

        val validation = DiskImageManager(context).validateQcow2File(testDisk)
        assertTrue("qemu-img generated file must pass QCOW2 header validation: \${validation.errorMessage}", validation.valid)
        testDisk.delete()
    }

    @Test
    fun verifyDiskImportPersistenceAndMissingInvalidRejection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)
        val diskManager = DiskImageManager(context)
        val logs = Collections.synchronizedList(mutableListOf<String>())

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                logs.add(if (isError) "[ERR] \$line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
        }

        val missingPid = engine.startVirtualMachine(
            VmLaunchConfig(diskPath = File(context.cacheDir, "does-not-exist.qcow2").absolutePath),
            listener
        )
        assertEquals(-10, missingPid)
        assertFalse(engine.isRunning())
        assertTrue(logs.any { it.contains("Guest disk image not found") })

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

        val sourceDisk = File(context.cacheDir, "ubuntu-test-import.qcow2")
        if (sourceDisk.exists()) sourceDisk.delete()
        val (created, msg) = engine.createDiskImage(sourceDisk.absolutePath, 1)
        assertTrue("Failed to create source QCOW2 image: \$msg", created)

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

            val reopenedStatus = DiskImageManager(context).resolveActiveDisk()
            assertTrue("Expected DiskStatus.Ready after reopen, got \$reopenedStatus", reopenedStatus is DiskStatus.Ready)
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
        assertTrue("Failed to create test disk via qemu-img: \$msg", created)

        val biosPath = extractBiosIfPresent(context)
        val capturedOutput = Collections.synchronizedList(mutableListOf<String>())
        val qmpReadyLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                capturedOutput.add(if (isError) "[ERR] \$line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                if (running && pid > 0) {
                    qmpReadyLatch.countDown()
                }
            }
        }

        val args = engine.buildQemuArguments(
            VmLaunchConfig(
                cpuCores = 2,
                ramMb = 2048,
                diskPath = testDisk.absolutePath
            )
        ).toList()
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
            enableNetworking = true,
            useKvmIfAvailable = false
        )

        try {
            val pid1 = engine.startVirtualMachine(config, listener)
            assertTrue("Expected real QEMU pid > 0, got \$pid1", pid1 > 0)
            assertTrue("QEMU state latch should signal running", qmpReadyLatch.await(3, TimeUnit.SECONDS))
            assertTrue("nativeIsProcessAlive must report true for live QEMU process", engine.isRunning())

            val qmpSock = File(engine.getQmpSocketPath())
            val deadline = System.currentTimeMillis() + 5000L
            while (!qmpSock.exists() && System.currentTimeMillis() < deadline) {
                Thread.sleep(100)
            }
            assertTrue("QMP Unix socket must exist at \${qmpSock.absolutePath}", qmpSock.exists())

            val qmpStatus = engine.sendQmpCommand("query-status")
            assertTrue(
                "Expected real QMP JSON response containing return/QMP, got: \$qmpStatus",
                qmpStatus.contains("QMP") && qmpStatus.contains("\\"return\\"") && !qmpStatus.contains("\\"error\\"")
            )
            assertTrue("Captured output should contain real execution/process lines", capturedOutput.isNotEmpty())

            engine.stopVirtualMachine(force = false, listener = listener)
            assertFalse("QEMU process must no longer be alive after stop", engine.isRunning())
            assertEquals(-1, engine.currentPid)

            val pid2 = engine.restartVirtualMachine(config, listener)
            assertTrue("Expected new real QEMU pid > 0 after restart, got \$pid2", pid2 > 0)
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
        val kernelFile = File(context.filesDir, "vmlinuz-arm64")
        val initrdFile = File(context.filesDir, "initrd-arm64")

        assumeTrue(
            "Skipping full Ubuntu guest boot test: import QCOW2 disk and push vmlinuz-arm64, initrd-arm64 to filesDir first",
            diskStatus is DiskStatus.Ready && kernelFile.exists() && initrdFile.exists()
        )
        val diskPath = (diskStatus as DiskStatus.Ready).path

        val engine = GuestVmEngine(context)
        val shellPromptLatch = CountDownLatch(1)
        val unameLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                if (line.contains("login:") || line.contains("# ") || line.contains("$ ")) {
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
                    diskPath = diskPath,
                    kernelPath = kernelFile.absolutePath,
                    initrdPath = initrdFile.absolutePath,
                    biosPath = extractBiosIfPresent(context)
                ),
                listener
            )
            assertTrue("Guest boot requires pid > 0", pid > 0)
            assertTrue("Timed out waiting for UART shell/login prompt", shellPromptLatch.await(180, TimeUnit.SECONDS))
            assertTrue("Failed to send uname -m over UART stdin", engine.sendSerialCommand("uname -m"))
            assertTrue("Expected guest uname -m UART output to contain aarch64", unameLatch.await(15, TimeUnit.SECONDS))
        } finally {
            engine.stopVirtualMachine(force = true, listener = listener)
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

ROOT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="\${1:-$ROOT_DIR}"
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

mkdir -p "$BUILD_DIR" "$SYSROOT/lib/pkgconfig" "$SRC_DIR" "$CROSS_BIN" "$JNILIBS_DIR" "$ASSETS_QEMU_DIR"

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

NATIVE_FILE="$BUILD_DIR/linux-host-native.txt"
cat > "$NATIVE_FILE" <<EOF
[binaries]
c = 'gcc'
cpp = 'g++'
ar = 'ar'
strip = 'strip'
pkgconfig = 'pkg-config'
EOF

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
      curl -fSL --retry 3 -o "$archive" "$url"
    fi
    if [[ -n "$expected_sha256" ]]; then
      echo "\${expected_sha256}  $archive" | sha256sum -c -
    fi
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
  fi
}

COMMON_CFLAGS="-O2 -fPIC\${ARCH_CFLAGS:+ $ARCH_CFLAGS}"

if [[ ! -f "$SYSROOT/lib/libz.a" ]]; then
  download_and_extract "zlib" "https://github.com/madler/zlib/releases/download/v\${ZLIB_VERSION}/zlib-\${ZLIB_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/zlib"
    export CC="$TARGET_CC" AR="$NDK_AR" RANLIB="$NDK_RANLIB" CFLAGS="$COMMON_CFLAGS"
    CHOST="$AUTOTOOLS_HOST" ./configure --prefix="$SYSROOT" --static
    make -j"$JOBS" && make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libz.a" "zlib"

if [[ ! -f "$SYSROOT/lib/libffi.a" ]]; then
  download_and_extract "libffi" "https://github.com/libffi/libffi/releases/download/v\${LIBFFI_VERSION}/libffi-\${LIBFFI_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/libffi"
    sed -i 's/\`$CC[^\`]*-print-multi-os-directory\`/./g' configure
    export CC="$TARGET_CC" CXX="$TARGET_CXX" AR="$NDK_AR" RANLIB="$NDK_RANLIB" STRIP="$NDK_STRIP"
    export CFLAGS="$COMMON_CFLAGS" CXXFLAGS="$COMMON_CFLAGS"
    ./configure --host="$AUTOTOOLS_HOST" --prefix="$SYSROOT" --libdir="$SYSROOT/lib" --enable-static --disable-shared --disable-docs --with-pic
    make -j"$JOBS" && make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libffi.a" "libffi"

if [[ ! -f "$SYSROOT/lib/libpcre2-8.a" ]]; then
  download_and_extract "pcre2" "https://github.com/PCRE2Project/pcre2/releases/download/pcre2-\${PCRE2_VERSION}/pcre2-\${PCRE2_VERSION}.tar.gz"
  (
    cd "$SRC_DIR/pcre2"
    export CC="$TARGET_CC" CXX="$TARGET_CXX" AR="$NDK_AR" RANLIB="$NDK_RANLIB" STRIP="$NDK_STRIP" CFLAGS="$COMMON_CFLAGS"
    ./configure --host="$AUTOTOOLS_HOST" --prefix="$SYSROOT" --libdir="$SYSROOT/lib" --enable-static --disable-shared --enable-pcre2-8 --disable-pcre2grep-jit --with-pic
    make -j"$JOBS" && make install
  )
fi
verify_static_target_archive "$SYSROOT/lib/libpcre2-8.a" "libpcre2-8"

unset CC CXX AR RANLIB STRIP NM CFLAGS CXXFLAGS LDFLAGS PKG_CONFIG_PATH

if [[ ! -f "$SYSROOT/lib/libglib-2.0.a" ]]; then
  download_and_extract "glib" "https://download.gnome.org/sources/glib/2.80/glib-\${GLIB_VERSION}.tar.xz"
  rm -rf "$BUILD_DIR/build-glib"
  meson setup "$BUILD_DIR/build-glib" "$SRC_DIR/glib" --native-file "$NATIVE_FILE" --cross-file "$CROSS_FILE" --prefix="$SYSROOT" --libdir=lib --default-library=static -Dlibmount=disabled -Dselinux=disabled -Dtests=false -Dglib_debug=disabled -Dman-pages=disabled -Dnls=disabled
  ninja -C "$BUILD_DIR/build-glib" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-glib"
fi
verify_static_target_archive "$SYSROOT/lib/libglib-2.0.a" "glib-2.0"

if [[ ! -f "$SYSROOT/lib/libpixman-1.a" ]]; then
  download_and_extract "pixman" "https://www.cairographics.org/releases/pixman-\${PIXMAN_VERSION}.tar.gz"
  rm -rf "$BUILD_DIR/build-pixman"
  PIXMAN_EXTRA_OPTS=()
  if [[ "$TARGET_ABI" == "armeabi-v7a" ]]; then
    PIXMAN_EXTRA_OPTS+=(-Darm-simd=disabled -Dneon=disabled -Diwmmxt=disabled)
  fi
  meson setup "$BUILD_DIR/build-pixman" "$SRC_DIR/pixman" --native-file "$NATIVE_FILE" --cross-file "$CROSS_FILE" --prefix="$SYSROOT" --libdir=lib --default-library=static -Dlibpng=disabled -Dtests=disabled -Dopenmp=disabled "\${PIXMAN_EXTRA_OPTS[@]}"
  ninja -C "$BUILD_DIR/build-pixman" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-pixman"
fi
verify_static_target_archive "$SYSROOT/lib/libpixman-1.a" "pixman-1"

if [[ ! -f "$SYSROOT/lib/libslirp.a" ]]; then
  download_and_extract "libslirp" "https://gitlab.freedesktop.org/slirp/libslirp/-/archive/v\${LIBSLIRP_VERSION}/libslirp-v\${LIBSLIRP_VERSION}.tar.gz"
  rm -rf "$BUILD_DIR/build-slirp"
  meson setup "$BUILD_DIR/build-slirp" "$SRC_DIR/libslirp" --native-file "$NATIVE_FILE" --cross-file "$CROSS_FILE" --prefix="$SYSROOT" --libdir=lib --default-library=static
  ninja -C "$BUILD_DIR/build-slirp" -j"$JOBS"
  meson install -C "$BUILD_DIR/build-slirp"
fi
verify_static_target_archive "$SYSROOT/lib/libslirp.a" "slirp"

download_and_extract "qemu" "$QEMU_URL" "$QEMU_SHA256"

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
    "    uint64_t st_atime_sec;\\n    uint64_t st_atime_nsec;\\n    uint64_t st_mtime_sec;\\n    uint64_t st_mtime_nsec;\\n    uint64_t st_ctime_sec;\\n    uint64_t st_ctime_nsec;",
    "    uint64_t st_atime_sec;\\n    uint64_t v9_st_atime_nsec;\\n    uint64_t st_mtime_sec;\\n    uint64_t v9_st_mtime_nsec;\\n    uint64_t st_ctime_sec;\\n    uint64_t v9_st_ctime_nsec;",
    "v9_st_atime_nsec",
)

replace_exact(
    "fsdev/9p-iov-marshal.c",
    "                                      statp->st_blocks, statp->st_atime_sec,\\n                                      statp->st_atime_nsec,\\n                                      statp->st_mtime_sec,\\n                                      statp->st_mtime_nsec,\\n                                      statp->st_ctime_sec,\\n                                      statp->st_ctime_nsec,",
    "                                      statp->st_blocks, statp->st_atime_sec,\\n                                      statp->v9_st_atime_nsec,\\n                                      statp->st_mtime_sec,\\n                                      statp->v9_st_mtime_nsec,\\n                                      statp->st_ctime_sec,\\n                                      statp->v9_st_ctime_nsec,",
    "statp->v9_st_atime_nsec",
)

replace_exact(
    "hw/9pfs/9p.c",
    "#ifdef CONFIG_DARWIN\\n    v9lstat->st_atime_nsec = stbuf->st_atimespec.tv_nsec;\\n    v9lstat->st_mtime_nsec = stbuf->st_mtimespec.tv_nsec;\\n    v9lstat->st_ctime_nsec = stbuf->st_ctimespec.tv_nsec;\\n#else\\n    v9lstat->st_atime_nsec = stbuf->st_atim.tv_nsec;\\n    v9lstat->st_mtime_nsec = stbuf->st_mtim.tv_nsec;\\n    v9lstat->st_ctime_nsec = stbuf->st_ctim.tv_nsec;\\n#endif",
    "#ifdef CONFIG_DARWIN\\n    v9lstat->v9_st_atime_nsec = stbuf->st_atimespec.tv_nsec;\\n    v9lstat->v9_st_mtime_nsec = stbuf->st_mtimespec.tv_nsec;\\n    v9lstat->v9_st_ctime_nsec = stbuf->st_ctimespec.tv_nsec;\\n#else\\n    v9lstat->v9_st_atime_nsec = stbuf->st_atim.tv_nsec;\\n    v9lstat->v9_st_mtime_nsec = stbuf->st_mtim.tv_nsec;\\n    v9lstat->v9_st_ctime_nsec = stbuf->st_ctim.tv_nsec;\\n#endif",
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
    "#define MAX_VIRTIO_CONSOLES 1",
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
    "    FILE *vmstate_dump_file = NULL;\\n\\n    qemu_add_opts(&qemu_drive_opts);",
    "    FILE *vmstate_dump_file = NULL;\\n\\n    android_disable_tags();\\n\\n    qemu_add_opts(&qemu_drive_opts);",
    "android_disable_tags();",
)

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
    --cc="$TARGET_CC" --cxx="$TARGET_CXX" --host-cc=gcc \\
    --prefix="$SYSROOT/qemu-out" \\
    --target-list=aarch64-softmmu \\
    --with-coroutine=sigaltstack \\
    --enable-tcg --enable-tools --enable-slirp --enable-fdt=internal \\
    --disable-kvm --disable-sdl --disable-gtk --disable-dbus-display --disable-curses --disable-brlapi --disable-guest-agent --disable-vhost-user --disable-docs --disable-werror \\
    --extra-cflags="$QEMU_EXTRA_CFLAGS" \\
    --extra-ldflags="$QEMU_EXTRA_LDFLAGS"

  if [[ -f config-host.h ]]; then
    grep -E "CONFIG_TCG|CONFIG_VIRTFS|CONFIG_FSDEV_9P|CONFIG_VIRTIO_9P|HOST_|CONFIG_ATOMIC64" config-host.h
  fi
  if [[ -f aarch64-softmmu-config-target.h ]]; then
    grep -E "TARGET_AARCH64|CONFIG_TCG" aarch64-softmmu-config-target.h
  fi

  ninja -j"$JOBS" qemu-system-aarch64 qemu-img
)

cp "$QEMU_BUILD/qemu-system-aarch64" "$JNILIBS_DIR/libqemu-system-aarch64.so"
cp "$QEMU_BUILD/qemu-img" "$JNILIBS_DIR/libqemu-img.so"
"$NDK_STRIP" "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"
chmod 0755 "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"

if [[ -f "$SRC_DIR/qemu/pc-bios/edk2-aarch64-code.fd.bz2" ]]; then
  bzip2 -dc "$SRC_DIR/qemu/pc-bios/edk2-aarch64-code.fd.bz2" > "$ASSETS_QEMU_DIR/edk2-aarch64-code.fd"
fi

for out_bin in "$JNILIBS_DIR/libqemu-system-aarch64.so" "$JNILIBS_DIR/libqemu-img.so"; do
  test -x "$out_bin"
  file "$out_bin"
  "$NDK_READELF" -h "$out_bin" | grep -q "$ELF_CLASS_EXPECTED"
  "$NDK_READELF" -h "$out_bin" | grep -q "$ELF_MACHINE_EXPECTED"
  "$NDK_READELF" -h "$out_bin" | grep -q "DYN"
  local_interp="$("$NDK_READELF" -l "$out_bin" | grep "Requesting program interpreter")"
  echo "$local_interp" | grep -qE ": \${ANDROID_LINKER_EXPECTED}\\]"
  NEEDED_DEPS="$("$NDK_READELF" -d "$out_bin" | grep "NEEDED")"
  echo "$NEEDED_DEPS"
  echo "$NEEDED_DEPS" | grep -q "libc\\.so"
  if echo "$NEEDED_DEPS" | grep -qE "libc\\.so\\.6|libpthread\\.so\\.0|libglib-2\\.0|libpixman"; then
    echo "ERROR: Non-Android host shared library dependency detected in $out_bin!" >&2
    exit 1
  fi
  sha256sum "$out_bin"
done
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

      - name: Cross-compile official QEMU 9.1.0 for Android arm64-v8a
        shell: bash
        run: |
          set -Eeuo pipefail
          chmod +x scripts/build-qemu-android.sh
          bash scripts/build-qemu-android.sh . arm64-v8a 2>&1 | tee qemu-build-verification-arm64.txt

      - name: Verify compiled ARM64 QEMU binaries exist before Gradle
        shell: bash
        run: |
          set -Eeuo pipefail
          for bin in libqemu-system-aarch64.so libqemu-img.so; do
            test -f "app/src/main/jniLibs/arm64-v8a/$bin"
            test -x "app/src/main/jniLibs/arm64-v8a/$bin"
          done
          test -f "app/src/main/assets/qemu/edk2-aarch64-code.fd"

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4

      - name: Build ARM64 Android APK & Instrumentation Test APK
        shell: bash
        run: |
          set -Eeuo pipefail
          gradle wrapper --gradle-version 8.9
          chmod +x gradlew
          ./gradlew assembleDebug assembleDebugAndroidTest -PREQUIRE_QEMU_BINARY=ON -PTARGET_ABI=arm64-v8a 2>&1 | tee gradle-build-arm64.log

      - name: Verify ARM64 APK contents, Manifest, ELF64/AArch64 headers, linker64, and checksums
        shell: bash
        run: |
          set -Eeuo pipefail
          mkdir -p output_apks apk-verify-arm64
          APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
          TEST_APK_PATH="app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
          test -f "$APK_PATH"
          test -f "$TEST_APK_PATH"
          unzip -l "$APK_PATH" | tee apk-contents-arm64.txt
          grep -q "lib/arm64-v8a/libqemu-system-aarch64.so" apk-contents-arm64.txt
          grep -q "lib/arm64-v8a/libqemu_native_bridge.so" apk-contents-arm64.txt
          grep -q "lib/arm64-v8a/libqemu-img.so" apk-contents-arm64.txt
          grep -q "lib/arm64-v8a/libc++_shared.so" apk-contents-arm64.txt
          grep -q "assets/qemu/edk2-aarch64-code.fd" apk-contents-arm64.txt
          if grep -q "lib/armeabi-v7a/" apk-contents-arm64.txt; then
            echo "ERROR: ARM64 APK unexpectedly contains armeabi-v7a libraries!" >&2
            exit 1
          fi
          unzip -oq "$APK_PATH" "lib/arm64-v8a/*.so" -d apk-verify-arm64
          READELF="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
          for so in apk-verify-arm64/lib/arm64-v8a/*.so; do
            file "$so"
            "$READELF" -h "$so" | grep -q "ELF64"
            "$READELF" -h "$so" | grep -q "AArch64"
            "$READELF" -h "$so" | grep -q "DYN"
            "$READELF" -d "$so" | grep "NEEDED"
            sha256sum "$so"
          done | tee apk-elf-verification-arm64.txt
          for exec_so in apk-verify-arm64/lib/arm64-v8a/libqemu-system-aarch64.so apk-verify-arm64/lib/arm64-v8a/libqemu-img.so; do
            "$READELF" -l "$exec_so" | grep "Requesting program interpreter" | grep -qE ": /system/bin/linker64\\]"
          done | tee -a apk-elf-verification-arm64.txt
          cp "$APK_PATH" output_apks/DroidForge-Pro-arm64-v8a.apk
          cp "$TEST_APK_PATH" output_apks/DroidForge-Pro-arm64-v8a-androidTest.apk
          sha256sum output_apks/DroidForge-Pro-arm64-v8a.apk output_apks/DroidForge-Pro-arm64-v8a-androidTest.apk | tee apk-metadata-arm64.txt

      - name: Upload ARM64 Diagnostic Logs
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: diagnostics-arm64-v8a
          if-no-files-found: warn
          path: |
            qemu-build-verification-arm64.txt
            gradle-build-arm64.log
            apk-contents-arm64.txt
            apk-elf-verification-arm64.txt
            apk-metadata-arm64.txt
            .qemu-build-arm64/build-glib/meson-logs/meson-log.txt
            .qemu-build-arm64/build-qemu/config.log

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

      - name: Cross-compile official QEMU 9.1.0 for Android armeabi-v7a
        shell: bash
        run: |
          set -Eeuo pipefail
          chmod +x scripts/build-qemu-android.sh
          bash scripts/build-qemu-android.sh . armeabi-v7a 2>&1 | tee qemu-build-verification-arm32.txt

      - name: Verify compiled ARM32 QEMU binaries exist before Gradle
        shell: bash
        run: |
          set -Eeuo pipefail
          for bin in libqemu-system-aarch64.so libqemu-img.so; do
            test -f "app/src/main/jniLibs/armeabi-v7a/$bin"
            test -x "app/src/main/jniLibs/armeabi-v7a/$bin"
          done
          test -f "app/src/main/assets/qemu/edk2-aarch64-code.fd"

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4

      - name: Build ARM32 Android APK & Instrumentation Test APK
        shell: bash
        run: |
          set -Eeuo pipefail
          gradle wrapper --gradle-version 8.9
          chmod +x gradlew
          ./gradlew assembleDebug assembleDebugAndroidTest -PREQUIRE_QEMU_BINARY=ON -PTARGET_ABI=armeabi-v7a 2>&1 | tee gradle-build-arm32.log

      - name: Verify ARM32 APK contents, Manifest, ELF32/ARM headers, /system/bin/linker, and checksums
        shell: bash
        run: |
          set -Eeuo pipefail
          mkdir -p output_apks apk-verify-arm32
          APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
          TEST_APK_PATH="app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
          test -f "$APK_PATH"
          test -f "$TEST_APK_PATH"
          unzip -l "$APK_PATH" | tee apk-contents-arm32.txt
          grep -q "lib/armeabi-v7a/libqemu-system-aarch64.so" apk-contents-arm32.txt
          grep -q "lib/armeabi-v7a/libqemu_native_bridge.so" apk-contents-arm32.txt
          grep -q "lib/armeabi-v7a/libqemu-img.so" apk-contents-arm32.txt
          grep -q "lib/armeabi-v7a/libc++_shared.so" apk-contents-arm32.txt
          grep -q "assets/qemu/edk2-aarch64-code.fd" apk-contents-arm32.txt
          if grep -q "lib/arm64-v8a/" apk-contents-arm32.txt; then
            echo "ERROR: ARM32 APK unexpectedly contains arm64-v8a libraries!" >&2
            exit 1
          fi
          unzip -oq "$APK_PATH" "lib/armeabi-v7a/*.so" -d apk-verify-arm32
          READELF="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
          for so in apk-verify-arm32/lib/armeabi-v7a/*.so; do
            file "$so"
            "$READELF" -h "$so" | grep -q "ELF32"
            "$READELF" -h "$so" | grep -q "ARM"
            "$READELF" -h "$so" | grep -q "DYN"
            "$READELF" -d "$so" | grep "NEEDED"
            sha256sum "$so"
          done | tee apk-elf-verification-arm32.txt
          for exec_so in apk-verify-arm32/lib/armeabi-v7a/libqemu-system-aarch64.so apk-verify-arm32/lib/armeabi-v7a/libqemu-img.so; do
            "$READELF" -l "$exec_so" | grep "Requesting program interpreter" | grep -qE ": /system/bin/linker\\]"
          done | tee -a apk-elf-verification-arm32.txt
          cp "$APK_PATH" output_apks/DroidForge-Pro-armeabi-v7a.apk
          cp "$TEST_APK_PATH" output_apks/DroidForge-Pro-armeabi-v7a-androidTest.apk
          sha256sum output_apks/DroidForge-Pro-armeabi-v7a.apk output_apks/DroidForge-Pro-armeabi-v7a-androidTest.apk | tee apk-metadata-arm32.txt

      - name: Upload ARM32 Diagnostic Logs
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: diagnostics-armeabi-v7a
          if-no-files-found: warn
          path: |
            qemu-build-verification-arm32.txt
            gradle-build-arm32.log
            apk-contents-arm32.txt
            apk-elf-verification-arm32.txt
            apk-metadata-arm32.txt
            .qemu-build-armeabi-v7a/build-glib/meson-logs/meson-log.txt
            .qemu-build-armeabi-v7a/build-qemu/config.log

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
