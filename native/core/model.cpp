#include "core/model.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <random>
#include <set>
#include <unordered_map>

namespace patch {
void require(bool ok, const string& message) {
    if (!ok) throw std::invalid_argument(message);
}

Json parseJson(const string& data) {
    require(data.size() <= maxMessageBytes, "データが大きすぎます");
    return Json::parse(data, [](int depth, Json::parse_event_t, Json&) {
        require(depth < 48, "JSON の階層が深すぎます");
        return true;
    });
}

string newId() {
    static thread_local std::mt19937_64 generator{std::random_device{}()};
    return "p-" + std::to_string(generator());
}

void to_json(Json& json, const Device& device) {
    json = {{"id", device.id}, {"name", device.name}, {"kind", device.kind},
            {"role", device.role}, {"channels", device.channels}, {"default", device.isDefault}};
}

const Device* findDevice(const Devices& devices, const string& kind, const string& id) {
    for (const auto& d : devices) if (d.id == id && d.kind == kind) return &d;
    return nullptr;
}

template<class List>
static auto& item(List& list, const string& id) {
    for (auto& entry : list) if (entry.at("id") == id) return entry;
    throw std::invalid_argument("指定された ID が見つかりません: " + id);
}
Json& byId(Json& list, const string& id) { return item(list, id); }
Json& active(Json& state) { return item(state.at("patches"), state.at("active")); }
const Json& active(const Json& state) { return item(state.at("patches"), state.at("active")); }

static Json node(const string& id, const string& kind, const string& name,
                 const string& device = "", double gain = 0, bool mute = false) {
    return {{"id",id}, {"kind",kind}, {"name",name}, {"device",device},
            {"gainDb",gain}, {"mute",mute}, {"pan",0}, {"pair",0}};
}
static Json emptyPatch(const string& id, const string& name) {
    return {{"id",id}, {"name",name}, {"nodes",Json::array()}, {"links",Json::array()}};
}
static void wire(Json& graph, const string& from, const string& to, bool connect,
                 const string& output = "", const string& input = "") {
    require(output.empty() == input.empty(), "out と in は両方指定してください");
    require(output.empty() || ((output == "L" || output == "R") && (input == "L" || input == "R")),
            "チャンネルは L または R です");
    for (auto ch : {"L", "R"}) {
        Json link = {{"from",from}, {"to",to}, {"out",output.empty() ? ch : output},
                     {"in",input.empty() ? ch : input}};
        auto& links = graph.at("links");
        auto it = std::find(links.begin(), links.end(), link);
        if (connect && it == links.end()) links.push_back(link);
        if (!connect && it != links.end()) links.erase(it);
        if (!output.empty()) break;
    }
}

Json initialState(const Devices& devices) {
    // Bind actual UIDs once. Never silently follow an OS default that changes mid-session.
    const Device *mic = nullptr, *speaker = nullptr, *loop = nullptr;
    for (const auto& d : devices) {
        if (d.kind == "input" && d.role == "mic" && (!mic || d.isDefault)) mic = &d;
        if (d.kind == "output" && d.role == "virtual" &&
            (d.name == "BlackHole 2ch" || d.name == "Patch-I/O")) loop = &d;
        if (d.kind == "output" && (d.role == "speaker" || d.role == "headphones")
            && (!speaker || d.isDefault)) speaker = &d;
    }
    const auto* system = findDevice(devices, "input", "system");
    Json main = emptyPatch("main", "メインミックス");
    Json voice = emptyPatch("voice", "ボイスチャット");
    Json test = emptyPatch("check", "サウンドチェック");
    for (auto* p : {&main, &voice, &test}) {
        auto& nodes = (*p)["nodes"];
        if (p != &test && mic) {
            nodes.push_back(node("mic", "input", mic->name, mic->id, -6));
            wire(*p, "mic", "mix", true);
        }
        if (p == &main && system) {
            nodes.push_back(node("system", "input", system->name, "system", -12));
            wire(*p, "system", "mix", true);
        }
        if (nodes.empty() || (p == &main && !system)) {
            nodes.push_back(node("tone", "input", "テスト音", "tone", -6, !nodes.empty()));
            wire(*p, "tone", "mix", true);
        }
        nodes.push_back(node("mix", "bus", p == &voice ? "Voice" : "Main Mix"));
        if (p != &test && loop && (mic || (p == &main && system))) {
            nodes.push_back(node("virtual", "output", loop->name, loop->id));
            wire(*p, "mix", "virtual", true);
        } else {
            nodes.push_back(node("meter", "output", "レベルチェック", "meter"));
            wire(*p, "mix", "meter", true);
        }
        if (p == &main && speaker) {
            nodes.push_back(node("monitor", "output", speaker->name, speaker->id, -18, true));
            wire(*p, "mix", "monitor", true);
        }
    }
    return {{"version",1}, {"active","main"}, {"patches",Json::array({main,voice,test})}};
}

static void fields(const Json& object, std::initializer_list<string> allowed) {
    require(object.is_object(), "オブジェクトが必要です");
    for (auto& [key, value] : object.items())
        require(std::find(allowed.begin(),allowed.end(),key) != allowed.end(), "未対応の項目: " + key);
}
static void validId(const string& id) {
    require(!id.empty() && id.size() <= 64 &&
            id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") == string::npos,
            "ID は英数字、-、_ で 1〜64 文字にしてください");
}
static void validName(const string& name) {
    require(name.size() <= 200 && name.find_first_not_of(" \t\r\n") != string::npos &&
            std::none_of(name.begin(), name.end(), [](unsigned char c){ return c < 32; }),
            "名前が空か長すぎるか、制御文字を含んでいます");
}
static void validGraph(const Json& graph) {
    fields(graph, {"id","name","nodes","links"});
    validName(graph.at("name"));
    const auto& nodes = graph.at("nodes");
    const auto& links = graph.at("links");
    require(nodes.is_array() && nodes.size() <= maxNodes, "ノードは最大 36 個です");
    require(links.is_array() && links.size() <= maxLinks, "ケーブルは最大 256 本です");
    std::unordered_map<string,string> kinds;
    std::set<std::tuple<string,string,int>> endpoints;
    std::set<string> inputDevices, outputDevices;
    for (const auto& n : nodes) {
        fields(n, {"id","name","kind","device","gainDb","pan","mute","muteOriginal","pair","skin"});
        const string id = n.at("id"), kind = n.at("kind"), device = n.at("device");
        validId(id);
        validName(n.at("name"));
        require(kinds.emplace(id,kind).second, "ノード ID が重複しています");
        require(kind == "input" || kind == "bus" || kind == "output", "不明なノード種別です");
        require(n.at("mute").is_boolean(), "mute は true または false です");
        if (n.contains("muteOriginal")) {
            require(n.at("muteOriginal").is_boolean(),"muteOriginal は true または false です");
            require(n.at("muteOriginal") == false || (kind == "input" && (device=="system" || device.starts_with("app:"))),
                    "元の再生音を止められるのは Mac のシステム・アプリ入力のみです");
        }
        for (const auto key : {"gainDb","pan"}) {
            require(n.at(key).is_number(),"ゲインとパンには数値を指定してください");
            auto v = n.at(key).get<double>();
            bool gain = string(key) == "gainDb";
            require(std::isfinite(v) && v >= (gain ? -60.0 : -1.0) && v <= (gain ? 12.0 : 1.0),
                    gain ? "ゲインは -60〜+12 dB です" : "パンは -1〜1 です");
        }
        require(n.at("pair").is_number_integer() && n.at("pair") >= 0 && n.at("pair") < 32,
                "チャンネルペアは 0〜31 です");
        const int pair = n.at("pair");
        if (kind == "bus") {
            require(device.empty() && pair == 0, "バスにデバイスは設定できません");
        } else {
            require(!device.empty() && device.size() <= 1024 && device.find('\0') == string::npos,
                    "有効なデバイス ID が必要です");
            require(device != (kind == "input" ? "meter" : "tone"), "入出力の種類が違います");
            bool capture = device=="system" || device.starts_with("app:") || device.starts_with("loop:");
            require(!capture || kind=="input","再生音の取り込みは入力にのみ指定できます");
            if (capture || device=="tone" || device=="meter")
                require(pair==0,"このデバイスはステレオ 1 ペアのみです");
            if (device != "meter" && device != "tone") {
                require(endpoints.emplace(kind, device, pair).second, "同じデバイスの同一ペアは使用中です");
                (kind == "input" ? inputDevices : outputDevices).insert(device);
            }
        }
        if (n.contains("skin")) validateSkin(n.at("skin"),false);
    }
    // Virtual loopback hardware must not feed its own mix back into this graph.
    for (const auto& device : inputDevices) {
        if (device.starts_with("loop:"))
            require(!outputDevices.contains(device.substr(5)), "ループバック元への出力はできません");
        if ((device.starts_with("pulse:") || device.starts_with("virtual:pulse:")) && device.ends_with(".monitor")) {
            auto sink = device.substr(0,device.size()-8);
            if (sink.starts_with("virtual:")) sink.erase(0,8);
            require(!outputDevices.contains(sink) && !outputDevices.contains("virtual:" + sink),
                    "モニター元への出力はできません");
        }
        if (device.starts_with("virtual:"))
            require(!outputDevices.contains(device), "同じ仮想デバイスを入出力に指定できません");
    }
    std::set<std::array<string,4>> seen;
    for (const auto& l : links) {
        fields(l, {"from","to","out","in"});
        const string from = l.at("from"), to = l.at("to"), out = l.at("out"), in = l.at("in");
        require(kinds.contains(from) && kinds.contains(to), "接続先が見つかりません");
        require((kinds.at(from) == "input" && kinds.at(to) == "bus") ||
                (kinds.at(from) == "bus" && kinds.at(to) == "output"),
                "入力 → バス → 出力の順で接続してください");
        require((out == "L" || out == "R") && (in == "L" || in == "R"), "チャンネルは L または R です");
        require(seen.insert({from,to,out,in}).second, "同一ケーブルが重複しています");
    }
}

void validate(const Json& state) {
    fields(state, {"version","active","patches","theme"});
    require(state.at("version") == 1, "未対応の設定ファイルです");
    const auto& patches = state.at("patches");
    require(patches.is_array() && !patches.empty() && patches.size() <= maxPatches, "パッチは 1〜32 個です");
    std::set<string> ids;
    for (const auto& graph : patches) {
        const string id = graph.at("id");
        validId(id);
        require(ids.insert(id).second, "パッチ ID が重複しています");
        validGraph(graph);
    }
    active(state);
    if (state.contains("theme")) validateSkin(state.at("theme"),true);
    require(state.dump().size() <= maxDocumentBytes, "設定全体の上限は 1 MiB です");
}

void edit(Json& state, const Json& op) {
    const string action = op.at("op");
    auto& graph = active(state);
    auto& nodes = graph.at("nodes");
    auto& patches = state.at("patches");
    if (action == "connect" || action == "disconnect") {
        fields(op, {"op","from","to","out","in"});
        auto from = op.at("from").get<string>(), to = op.at("to").get<string>();
        auto& source = byId(nodes,from);
        auto& target = byId(nodes,to);
        require((source.at("kind") == "input" && target.at("kind") == "bus") ||
                (source.at("kind") == "bus" && target.at("kind") == "output"),
                "入力 → バス → 出力の順で接続してください");
        require(op.contains("out") == op.contains("in") && (!op.contains("out") ||
                (op.at("out") != "" && op.at("in") != "")), "out と in は両方指定してください");
        wire(graph,from,to,action == "connect",op.value("out",""),op.value("in",""));
    } else if (action == "node.add" || action == "node.set") {
        const bool add = action == "node.add";
        if (add) fields(op, {"op","id","kind","name","device","gainDb","pan","mute","muteOriginal","pair"});
        else fields(op, {"op","id","name","device","gainDb","pan","mute","muteOriginal","pair"});
        if (add) nodes.push_back(node(op.value("id",newId()), op.at("kind"), op.at("name")));
        Json& n = add ? nodes.back() : byId(nodes,op.at("id"));
        for (auto key : {"name","device","gainDb","pan","mute","muteOriginal","pair"})
            if (op.contains(key)) n[key] = op.at(key);
    } else if (action == "node.remove") {
        fields(op, {"op","id"});
        const string id = op.at("id");
        byId(nodes,id);
        auto& links = graph.at("links");
        links.erase(std::remove_if(links.begin(),links.end(),[&](const Json& l) {
            return l.at("from") == id || l.at("to") == id;
        }),links.end());
        nodes.erase(std::remove_if(nodes.begin(),nodes.end(),[&](const Json& n){return n.at("id") == id;}),nodes.end());
    } else if (action == "skin") {
        fields(op, {"op","id","html","css"});
        const string id = op.value("id","");
        require(!op.contains("id") || !id.empty(),"id はノード ID を指定するか省略してください");
        auto& target = id.empty() ? state : byId(nodes,id);
        string key = id.empty() ? "theme" : "skin";
        auto html = op.value("html",""), css = op.value("css","");
        if (html.empty() && css.empty()) target.erase(key);
        else target[key] = {{"html",html},{"css",css}};
    } else if (action == "patch.add" || action == "patch.duplicate") {
        fields(op, {"op","id","name"});
        const string id = op.value("id",newId());
        auto next = action == "patch.add" ? emptyPatch(id,op.at("name")) : graph;
        next["name"] = op.at("name");
        next["id"] = id;
        patches.push_back(std::move(next));
        state["active"] = id;
    } else if (action == "patch.select") {
        fields(op, {"op","id"});
        byId(patches,op.at("id"));
        state["active"] = op.at("id");
    } else if (action == "patch.rename") {
        fields(op, {"op","name"});
        graph["name"] = op.at("name");
    } else if (action == "patch.remove") {
        fields(op, {"op","id"});
        const string id = op.at("id");
        require(patches.size() > 1, "最後のパッチは削除できません");
        byId(patches,id);
        patches.erase(std::remove_if(patches.begin(),patches.end(),[&](const Json& p){return p.at("id") == id;}),patches.end());
        if (state.at("active") == id) state["active"] = patches.front().at("id");
    } else throw std::invalid_argument("未対応の操作: " + action);
}
}
