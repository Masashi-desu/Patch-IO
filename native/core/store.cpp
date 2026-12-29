#include "core/store.hpp"
#include <cstdlib>
#include <chrono>
#include <fstream>
#include <system_error>
#include <thread>
#ifdef _WIN32
#include <windows.h>
#else
#include <fcntl.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace patch {
fs::path storageRoot() {
#ifdef _WIN32
    if (auto custom = _wgetenv(L"PATCH_IO_HOME"); custom && *custom) return fs::absolute(custom);
    auto home = _wgetenv(L"LOCALAPPDATA");
    require(home,"LOCALAPPDATA が見つかりません");
    return fs::path(home) / "Patch-IO";
#else
    if (auto custom = std::getenv("PATCH_IO_HOME"); custom && *custom) return fs::absolute(custom);
    const auto* home = std::getenv("HOME");
    require(home,"HOME が見つかりません");
#ifdef __APPLE__
    return fs::path(home) / "Library/Application Support/Patch-IO";
#else
    const auto* xdg = std::getenv("XDG_CONFIG_HOME");
    return (xdg && *xdg ? fs::path(xdg) : fs::path(home) / ".config") / "Patch-IO";
#endif
#endif
}

string readText(const fs::path& path, size_t limit) {
    require(fs::is_regular_file(path) && fs::file_size(path) <= limit,"ファイルがないか、サイズ上限を超えています");
    std::ifstream in(path,std::ios::binary);
    require(bool(in),"ファイルを開けません");
    string data(limit+1,'\0');
    in.read(data.data(),std::streamsize(data.size()));
    require(!in.bad() && size_t(in.gcount()) <= limit, "ファイルを読み込めません");
    data.resize(size_t(in.gcount()));
    return data;
}

Store::Store(fs::path root) : root_(std::move(root)) {
    const bool created = fs::create_directories(root_);
#ifdef _WIN32
    (void)created;
#else
    if (created) require(chmod(root_.c_str(),0700) == 0, "設定ディレクトリを保護できません");
    struct stat info{};
    require(lstat(root_.c_str(),&info) == 0 && S_ISDIR(info.st_mode) && info.st_uid == geteuid()
            && (info.st_mode&0022) == 0, "ログインユーザー専用の設定ディレクトリを指定してください");
#endif
    tryLock();
}
bool Store::tryLock() {
    if (ownsLock()) return true;
    auto path = root_ / "session.lock";
#ifdef _WIN32
    auto handle = CreateFileW(path.c_str(),GENERIC_WRITE,0,nullptr,OPEN_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr);
    if (handle == INVALID_HANDLE_VALUE) {
        require(GetLastError() == ERROR_SHARING_VIOLATION,"設定のロックに失敗しました");
        return false;
    }
    lock_ = reinterpret_cast<intptr_t>(handle);
#else
    int fd = open(path.c_str(),O_RDWR | O_CREAT | O_CLOEXEC | O_NOFOLLOW,0600);
    require(fd >= 0,"設定ロックを開けません");
    if (flock(fd,LOCK_EX | LOCK_NB)) {
        int code = errno;
        close(fd);
        require(code == EWOULDBLOCK,"設定のロックに失敗しました");
        return false;
    }
    lock_ = fd;
#endif
    return true;
}
bool Store::waitForOwnership() {
    // A simultaneous offline status query can own the lock briefly.
    for (int attempt=0;attempt<60;++attempt) {
        if (tryLock()) return true;
        std::this_thread::sleep_for(std::chrono::milliseconds(25));
    }
    return tryLock();
}
Store::~Store() {
    if (!ownsLock()) return;
#ifdef _WIN32
    CloseHandle(reinterpret_cast<HANDLE>(lock_));
#else
    close(int(lock_));
#endif
}

std::optional<Json> Store::load() const {
    require(ownsLock(),"アプリが起動中です");
    const auto path = root_ / "patches.json";
    if (!fs::exists(path)) return std::nullopt;
    auto result = parseJson(readText(path,maxDocumentBytes));
    validate(result);
    return result;
}
void Store::save(const Json& document) const {
    require(ownsLock(),"アプリが起動中です");
    const auto path = root_ / "patches.json";
    const auto temp = root_ / ("." + newId() + ".tmp");
    auto data = document.dump();
    require(data.size() <= maxDocumentBytes,"設定が大きすぎます");
#ifdef _WIN32
    auto file = CreateFileW(temp.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr);
    require(file != INVALID_HANDLE_VALUE,"一時ファイルを作れません");
    DWORD written = 0;
    bool ok = WriteFile(file,data.data(),DWORD(data.size()),&written,nullptr) && written == data.size() && FlushFileBuffers(file);
    CloseHandle(file);
    if (!ok || !MoveFileExW(temp.c_str(),path.c_str(),MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        DeleteFileW(temp.c_str());
        throw std::runtime_error("設定の保存に失敗しました");
    }
#else
    int file = open(temp.c_str(),O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC,0600);
    require(file >= 0,"一時ファイルを作れません");
    size_t offset = 0;
    while (offset < data.size()) {
        auto n = write(file,data.data()+offset,data.size()-offset);
        if (n == -1 && errno == EINTR) continue;
        if (n <= 0) break;
        offset += size_t(n);
    }
    bool ok = offset == data.size() && fsync(file) == 0;
    if (close(file) != 0 || !ok || rename(temp.c_str(),path.c_str()) != 0) {
        unlink(temp.c_str());
        throw std::runtime_error("設定の保存に失敗しました");
    }
#endif
}
}
