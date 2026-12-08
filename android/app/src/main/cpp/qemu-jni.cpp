#include <jni.h>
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeFileExistsExecutable(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeStartQemu(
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
        dprintf(STDERR_FILENO, "execve(%s) failed: errno=%d (%s)\n", exePath.c_str(), err, strerror(err));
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeIsProcessAlive(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeGetLastExitCode(
        JNIEnv* /* env */,
        jobject /* this */) {
    std::lock_guard<std::mutex> lock(g_proc_mutex);
    return static_cast<jint>(g_last_exit_code);
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeReadOutput(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeWriteStdin(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeStopQemu(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeAttachSurface(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeDetachSurface(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeSetSurfaceGeometry(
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
Java_com_droidforge_virtualphone_vm_GuestVmEngine_nativeRenderRgbaFrame(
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

