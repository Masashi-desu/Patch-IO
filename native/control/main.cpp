#include "control/ipc.hpp"
#include "control/mcp.hpp"
#include "core/service.hpp"
#include <csignal>
#include <iostream>
#include <sstream>
#include <thread>
#ifdef _WIN32
#include <windows.h>
#endif

namespace patch {
namespace {
volatile std::sig_atomic_t interrupted = 0;
void interrupt(int) { interrupted = 1; }
void signals() {
    std::signal(SIGINT,interrupt);
    std::signal(SIGTERM,interrupt);
}
const char* usage = R"HELP(Patch-I/O 0.1.0    patch-io <command>

  status | state | devices | graph | start | stop | undo | redo
  meters [--watch]                    ライブメーターを JSON で表示
  patch list | add NAME | duplicate NAME | rename NAME | select ID | remove ID
  node add KIND ID NAME [DEVICE]       KIND は input / bus / output
  node set ID KEY VALUE [...]          gainDb, mute, pan, pair, name, device, muteOriginal
  node remove ID
  connect FROM TO [L|R L|R]           省略時はステレオで配線
  disconnect FROM TO [L|R L|R]
  skin apply TARGET [--html FILE] [--css FILE]    TARGET は @app またはノード ID
  skin preset TARGET PRESET           @app は graphite、ノードは needle
  skin get TARGET | skin clear TARGET
  apply FILE [--dry-run]              変更配列の JSON を適用。- は標準入力
  export | import FILE                 設定を標準出力に書き出し、または復元
  rpc JSON                            ローカル API を直接呼び出し
  serve                               UI を開かずに常駐。終了は Ctrl+C
  mcp                                 MCP サーバーを標準入出力で起動
)HELP";
Json call(const Json& request) {
    auto reply = localCall(request);
    if (reply.at("ok") != true) throw std::runtime_error(reply.at("error").get<string>());
    return std::move(reply.at("data"));
}
string fileArg(const string& arg, size_t limit) {
    if (arg != "-") return readText(fs::path(std::u8string(arg.begin(),arg.end())),limit);
    string data;
    char c;
    while (std::cin.get(c)) {
        require(data.size() < limit,"入力が大きすぎます");
        data += c;
    }
    return data;
}
int headless() {
    signals();
    Store store;
    require(store.waitForOwnership(),"Patch-I/O はすでに起動しています");
    Service service(store,true);
    IpcServer server(store.root(),service);
    std::cerr << "Patch-I/O ready\n";
    while (!interrupted) {
        std::this_thread::sleep_for(std::chrono::milliseconds(250));
    }
    return 0;
}
Json execute(const std::vector<string>& args) {
    const auto& name = args[0];
    auto count = args.size();
    auto check = [](bool ok) { require(ok,"引数を確認してください。patch-io help で使い方を表示します"); };
    if (name == "status" || name == "state" || name == "devices" || name == "start" || name == "stop" ||
        name == "meters" || name == "undo" || name == "redo") {
        check(count == 1);
        return call({{"op",name}});
    }
    if (name == "rpc") {
        check(count == 2);
        return call(parseJson(args[1]));
    }
    if (name == "graph" || name == "export") {
        check(count == 1);
        auto d = call({{"op","state"}});
        return name == "graph" ? active(d.at("state")) : d.at("state");
    }
    if (name == "import" || name == "apply") {
        check(count == 2 || (name == "apply" && count == 3 && args[2] == "--dry-run"));
        auto value = parseJson(fileArg(args[1],maxMessageBytes));
        if (name == "import") return call({{"op","replace"},{"state",value}});
        return call({{"op","edit"},{"changes",value},{"dryRun",count == 3}});
    }
    Json op;
    if (name == "patch") {
        check(count >= 2);
        if (args[1] == "list") {
            check(count == 2);
            auto data = call({{"op","state"}});
            Json patches = Json::array();
            for (auto& p : data["state"]["patches"])
                patches.push_back({{"id",p.at("id")},{"name",p.at("name")},{"active",data["state"]["active"] == p.at("id")}});
            return patches;
        }
        check(count == 3);
        op = {{"op","patch." + args[1]}};
        op[args[1] == "select" || args[1] == "remove" ? "id" : "name"] = args[2];
    } else if (name == "connect" || name == "disconnect") {
        check(count == 3 || count == 5);
        op = {{"op",name},{"from",args[1]},{"to",args[2]}};
        if (count == 5) { op["out"] = args[3]; op["in"] = args[4]; }
    } else if (name == "node") {
        check(count >= 3);
        if (args[1] == "add") {
            check(count == 5 || count == 6);
            op = {{"op","node.add"},{"kind",args[2]},{"id",args[3]},{"name",args[4]}};
            if (count == 6) op["device"] = args[5];
        } else if (args[1] == "set") {
            check(count >= 5 && count%2 == 1);
            op = {{"op","node.set"},{"id",args[2]}};
            for (size_t i=3; i<count; i+=2) {
                auto& key = args[i];
                check(key != "op" && key != "id");
                op[key] = key == "name" || key == "device" ? Json(args[i+1]) : parseJson(args[i+1]);
            }
        } else {
            check(count == 3 && args[1] == "remove");
            op = {{"op","node.remove"},{"id",args[2]}};
        }
    } else if (name == "skin") {
        check(count >= 3);
        bool global = args[2] == "@app";
        if (args[1] == "get") {
            check(count == 3);
            auto data = call({{"op","state"}});
            auto& state = data.at("state");
            const auto& source = global ? state : byId(active(state).at("nodes"),args[2]);
            return source.value(global ? "theme" : "skin",Json::object());
        }
        op = {{"op","skin"}};
        if (!global) op["id"] = args[2];
        if (args[1] == "preset") {
            check(count == 4);
            op.update(preset(args[3],global));
        } else if (args[1] == "apply") {
            check(count == 5 || count == 7);
            for (size_t i = 3; i<count; i+=2) {
                check(args[i] == "--html" || args[i] == "--css");
                op[args[i].substr(2)] = fileArg(args[i+1],maxSkinBytes);
            }
        } else check(args[1] == "clear" && count == 3);
    } else throw std::invalid_argument("不明なコマンドです。patch-io help を参照してください");
    auto data = call({{"op","edit"},{"changes",Json::array({op})}});
    return {{"applied",true},{"active",data["state"]["active"]},{"transport",data.at("transport")}};
}
}

int run(const std::vector<string>& args) {
    try {
        if (args.empty() || args[0] == "help" || args[0] == "--help") {
            std::cout << usage;
            return 0;
        }
        if (args[0] == "serve") return headless();
        if (args[0] == "mcp") return serveMcp();
        if (args.size() == 2 && args[0] == "meters" && args[1] == "--watch") {
            signals();
            while (!interrupted) {
                std::cout << call({{"op","meters"}}).dump() << std::endl;
                std::this_thread::sleep_for(std::chrono::milliseconds(100));
            }
            return 0;
        }
        // Keep a near-limit document round-trippable after shell redirection.
        std::cout << execute(args).dump(args[0]=="export" ? -1 : 2) << std::endl;
        return 0;
    } catch (const std::exception& e) {
        std::cerr << errorResponse(e.what()).dump(-1,' ',false,Json::error_handler_t::replace) << std::endl;
        return 1;
    }
}
}
#ifdef _WIN32
int wmain(int argc, wchar_t* argv[]) {
    SetConsoleOutputCP(CP_UTF8);
    std::vector<std::string> args;
    for (int i=1; i<argc; ++i) {
        auto utf8 = std::filesystem::path(argv[i]).u8string();
        args.emplace_back(reinterpret_cast<const char*>(utf8.data()),utf8.size());
    }
    return patch::run(args);
}
#else
int main(int argc, char* argv[]) {
    return patch::run({argv+1,argv+argc});
}
#endif
