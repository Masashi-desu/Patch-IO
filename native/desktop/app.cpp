#include "control/ipc.hpp"
#include "core/service.hpp"
#include "interface.hpp"
#include <webview/webview.h>
#include <iostream>
#include <random>

namespace {
std::string cliPath() {
    using namespace patch;
#ifdef _WIN32
    std::wstring full(32768,L'\0');
    auto length = GetModuleFileNameW(nullptr,full.data(),DWORD(full.size()));
    if (!length || length >= full.size()) return "patch-io";
    full.resize(length);
    auto dir = fs::path(full).parent_path();
    const auto name = "patch-io.exe";
#else
    std::error_code ec;
    auto dir = fs::read_symlink("/proc/self/exe",ec).parent_path();
    if (ec) return "patch-io";
    const auto name = "patch-io";
#endif
    for (const auto& base : {dir,dir/"bin",dir.parent_path(),dir.parent_path().parent_path()/dir.filename()}) {
        auto file = base/name;
        // Windows executable names are case-insensitive. The GUI lives in its
        // own directory so the CLI can never resolve back to the app.
#ifdef _WIN32
        if (base == dir) continue;
#endif
        if (fs::is_regular_file(file)) {
            auto bytes = file.u8string();
            return {reinterpret_cast<const char*>(bytes.data()),bytes.size()};
        }
    }
    return "patch-io";
}
int run() {
    using namespace patch;
    try {
        Store store;
        require(store.waitForOwnership(),"Patch-I/O または patch-io serve がすでに起動中です");
        Service service(store,true);
        IpcServer server(store.root(),service);
        webview::webview window(false,nullptr);
        window.set_title("Patch-I/O");
        window.set_size(840,535,WEBVIEW_HINT_MIN);
        window.set_size(1340,810,WEBVIEW_HINT_NONE);
        // The portable webview re-injects bindings on navigation. Only the
        // embedded document receives this per-launch capability.
        std::random_device random;
        string capability;
        for (int i=0;i<5;++i) capability += std::to_string(random()) + "-";
        string page = document();
        string marker = "window.patchRequest(command)";
        page.replace(page.find(marker),marker.size(),"window.patchRequest('" + capability + "',command)");
        window.bind("patchRequest",[&](string payload) -> string {
            try {
                auto args = parseJson(payload);
                require(args.is_array() && args.size() == 2 && args.at(0) == capability,
                        "Invalid client");
                auto& request = args.at(1);
                if (request.at("op") == "integration")
                    return Json{{"ok",true},{"data",{{"cli",cliPath()}}}}.dump();
                return service.handle(request).dump(-1,' ',false,Json::error_handler_t::replace);
            } catch (const std::exception& e) { return errorResponse(e.what()).dump(); }
        });
        window.set_html(page);
        window.run();
        return 0;
    } catch (const std::exception& e) {
#ifdef _WIN32
        MessageBoxA(nullptr,e.what(),"Patch-I/O",MB_OK|MB_ICONERROR);
#else
        std::cerr << e.what() << std::endl;
#endif
        return 1;
    }
}
}
#ifdef _WIN32
int WINAPI WinMain(HINSTANCE,HINSTANCE,LPSTR,int) { return run(); }
#else
int main() { return run(); }
#endif
