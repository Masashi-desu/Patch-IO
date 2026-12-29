#include "control/ipc.hpp"
#include "core/service.hpp"
#include <array>
#include <atomic>
#include <chrono>
#include <cstring>
#include <thread>
#ifdef _WIN32
#include <windows.h>
#include <sddl.h>
#else
#include <poll.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <unistd.h>
#endif

namespace patch {
namespace {
using namespace std::chrono_literals;
#ifdef _WIN32
using Handle = HANDLE;
struct Connection {
    HANDLE fd = INVALID_HANDLE_VALUE;
    ~Connection() { if (fd != INVALID_HANDLE_VALUE) CloseHandle(fd); }
};
std::wstring pipeName(const fs::path& root) {
    return L"\\\\.\\pipe\\Patch-IO-" + std::to_wstring(std::hash<std::wstring>{}(root.wstring()));
}
std::wstring sid(DWORD pid) {
    Connection process{OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid)};
    require(process.fd,"接続先プロセスを確認できません");
    Connection token;
    require(OpenProcessToken(process.fd,TOKEN_QUERY,&token.fd),"接続先ユーザーを確認できません");
    DWORD size = 0;
    GetTokenInformation(token.fd,TokenUser,nullptr,0,&size);
    std::vector<BYTE> data(size);
    require(GetTokenInformation(token.fd,TokenUser,data.data(),size,&size),"ユーザー情報を取得できません");
    LPWSTR text = nullptr;
    require(ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER*>(data.data())->User.Sid,&text),"ユーザー ID を取得できません");
    std::wstring result(text);
    LocalFree(text);
    return result;
}
int receive(Handle fd,char* data,size_t length) {
    DWORD n = 0;
    return ReadFile(fd,data,DWORD(length),&n,nullptr) ? int(n) : -1;
}
int transmit(Handle fd,const char* data,size_t length) {
    DWORD n = 0;
    return WriteFile(fd,data,DWORD(length),&n,nullptr) ? int(n) : -1;
}
#else
using Handle = int;
struct Connection {
    int fd = -1;
    ~Connection() { if (fd >= 0) close(fd); }
};
sockaddr_un addressFor(const fs::path& root) {
    sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    auto file = (root / "control.sock").string();
    if (file.size() >= sizeof(addr.sun_path)) {
        auto dir = "/tmp/patch-io-" + std::to_string(geteuid());
        if (mkdir(dir.c_str(),0700)) require(errno == EEXIST, "IPC ディレクトリを作成できません");
        struct stat info{};
        require(lstat(dir.c_str(),&info) == 0 && S_ISDIR(info.st_mode) && info.st_uid == geteuid()
                && (info.st_mode&0077) == 0, "IPC ディレクトリのアクセス権が不正です");
        file = dir + "/" + std::to_string(std::hash<string>{}(file)) + ".sock";
    }
    require(file.size() < sizeof(addr.sun_path),"IPC パスが長すぎます");
    std::memcpy(addr.sun_path,file.c_str(),file.size()+1);
#ifdef __APPLE__
    addr.sun_len = sizeof(addr);
#endif
    return addr;
}
void checkPeer(Handle fd, int seconds) {
#ifdef __APPLE__
    uid_t uid;
    gid_t gid;
    require(getpeereid(fd,&uid,&gid) == 0 && uid == geteuid(),"別ユーザーからの接続です");
    int on = 1;
    setsockopt(fd,SOL_SOCKET,SO_NOSIGPIPE,&on,sizeof(on));
#else
    struct ucred cred{};
    socklen_t length = sizeof(cred);
    require(getsockopt(fd,SOL_SOCKET,SO_PEERCRED,&cred,&length) == 0 && cred.uid == geteuid(),"別ユーザーからの接続です");
#endif
    timeval timeout{seconds,0};
    setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&timeout,sizeof(timeout));
    setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&timeout,sizeof(timeout));
}
int receive(Handle fd,char* data,size_t length) {
    ssize_t n;
    do n = recv(fd,data,length,0); while (n < 0 && errno == EINTR);
    return int(n);
}
int transmit(Handle fd,const char* data,size_t length) {
    ssize_t n;
    do n = send(fd,data,length,MSG_NOSIGNAL); while (n < 0 && errno == EINTR);
    return int(n);
}
#endif

Json readMessage(Handle fd) {
    string message;
    std::array<char,8192> buffer{};
    while (message.size() <= maxMessageBytes) {
        int count = receive(fd,buffer.data(),buffer.size());
        require(count > 0, "Patch-I/O との接続が切れました");
        auto end = std::find(buffer.begin(),buffer.begin()+count,'\n');
        message.append(buffer.begin(),end);
        if (end != buffer.begin()+count) return parseJson(message);
    }
    throw std::invalid_argument("要求サイズの上限を超えました");
}
void writeMessage(Handle fd, const Json& value) {
    auto text = value.dump(-1,' ',false,Json::error_handler_t::replace);
    require(text.size() <= maxMessageBytes,"メッセージが大きすぎます");
    text += '\n';
    size_t offset = 0;
    while (offset < text.size()) {
        int n = transmit(fd,text.data()+offset, text.size()-offset);
        require(n > 0, "データを送信できません");
        offset += size_t(n);
    }
}
void answer(Handle client, Service& service) noexcept {
    try { writeMessage(client, service.handle(readMessage(client))); }
    catch (const std::exception& e) {
        try { writeMessage(client,errorResponse(e.what())); } catch (...) {}
    }
}
}

struct IpcServer::Impl {
    std::atomic<bool> stop{false};
    Connection listener;
    std::thread thread;
#ifdef _WIN32
    std::atomic<DWORD> workerId{0};
#else
    sockaddr_un address{};
#endif
    Impl(const fs::path& root, Service& service) {
#ifdef _WIN32
        auto sddl = L"D:P(A;;GA;;;" + sid(GetCurrentProcessId()) + L")";
        PSECURITY_DESCRIPTOR descriptor = nullptr;
        require(ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(),SDDL_REVISION_1,&descriptor,nullptr),
                "名前付きパイプのアクセス権を設定できません");
        SECURITY_ATTRIBUTES access{sizeof(SECURITY_ATTRIBUTES),descriptor,FALSE};
        listener.fd = CreateNamedPipeW(pipeName(root).c_str(),PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
            1,65536,65536,5000,&access);
        LocalFree(descriptor);
        require(listener.fd != INVALID_HANDLE_VALUE,"名前付きパイプを開けません");
#else
        address = addressFor(root);
        listener.fd = socket(AF_UNIX,SOCK_STREAM,0);
        require(listener.fd >= 0,"ソケットを開けません");
        struct stat info{};
        if (lstat(address.sun_path,&info) == 0) {
            require(S_ISSOCK(info.st_mode) && info.st_uid == geteuid(),"IPC パスに別のファイルがあります");
            unlink(address.sun_path);
        }
        require(bind(listener.fd,reinterpret_cast<sockaddr*>(&address),sizeof(address)) == 0 &&
                chmod(address.sun_path,0600) == 0 && listen(listener.fd,16) == 0, "ローカル IPC を開始できません");
#endif
        thread = std::thread([this,&service] {
#ifdef _WIN32
            workerId.store(GetCurrentThreadId());
#endif
            while (!stop.load()) {
#ifdef _WIN32
                if (ConnectNamedPipe(listener.fd,nullptr) || GetLastError() == ERROR_PIPE_CONNECTED) {
                    if (!stop.load()) answer(listener.fd,service);
                    if (!stop.load()) FlushFileBuffers(listener.fd);
                }
                DisconnectNamedPipe(listener.fd);
#else
                pollfd pfd{listener.fd,POLLIN,0};
                if (poll(&pfd,1,200) <= 0) continue;
                Connection client{accept(listener.fd,nullptr,nullptr)};
                if (client.fd < 0) continue;
                try { checkPeer(client.fd,3); answer(client.fd,service); } catch (...) {}
#endif
            }
        });
    }
    ~Impl() {
        stop.store(true);
#ifdef _WIN32
        // A MinGW native_handle can be a pthread_t rather than a Win32 HANDLE.
        if (auto id = workerId.load()) {
            if (auto worker = OpenThread(THREAD_TERMINATE | SYNCHRONIZE,FALSE,id)) {
                while (WaitForSingleObject(worker,10) == WAIT_TIMEOUT) CancelSynchronousIo(worker);
                CloseHandle(worker);
            }
        }
#else
        shutdown(listener.fd,SHUT_RDWR);
#endif
        thread.join();
#ifndef _WIN32
        unlink(address.sun_path);
#endif
    }
};
IpcServer::IpcServer(const fs::path& root, Service& service)
    : impl(std::make_unique<Impl>(root,service)) {}
IpcServer::~IpcServer() = default;

std::optional<Json> tryRequest(const fs::path& root,const Json& request) {
#ifdef _WIN32
    auto name = pipeName(root);
    Connection connection;
    connection.fd = CreateFileW(name.c_str(),GENERIC_READ|GENERIC_WRITE,0,nullptr,OPEN_EXISTING,
                                    SECURITY_SQOS_PRESENT|SECURITY_IDENTIFICATION,nullptr);
    if (connection.fd == INVALID_HANDLE_VALUE) return {};
    ULONG pid;
    require(GetNamedPipeServerProcessId(connection.fd,&pid) && sid(pid) == sid(GetCurrentProcessId()),
            "接続先ユーザーを確認できません");
#else
    auto addr = addressFor(root);
    Connection connection;
    connection.fd = socket(AF_UNIX,SOCK_STREAM,0);
    require(connection.fd >= 0,"ソケットを開けません");
    if (connect(connection.fd,reinterpret_cast<sockaddr*>(&addr),sizeof(addr)) != 0) return {};
    checkPeer(connection.fd,70);
#endif
    writeMessage(connection.fd,request);
    return readMessage(connection.fd);
}
}
