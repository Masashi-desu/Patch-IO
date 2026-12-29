#include "core/service.hpp"
#include "control/ipc.hpp"
#include <algorithm>

namespace patch {
static string versionOf(const Json& state) {
    // Opaque optimistic concurrency token. Stable across offline CLI processes.
    uint64_t value = 14695981039346656037ull;
    for (unsigned char c : state.dump()) value = (value ^ c) * 1099511628211ull;
    return std::to_string(value);
}
Json errorResponse(const string& message) { return {{"ok",false},{"error",message}}; }

Service::Service(Store& store, bool live, std::unique_ptr<Backend> driver)
    : store(store), live(live), backend(std::move(driver)) {
    auto saved = store.load();
    devices = backend->list();
    document = saved ? std::move(*saved) : initialState(devices);
    validate(document);
    if (!saved && live) store.save(document);
    revision = versionOf(document);
    if (live) watchdog = std::thread([this]{ watchDevices(); });
}

Service::~Service() {
    {
        std::lock_guard guard(control);
        closing = true;
    }
    healthEvent.notify_one();
    if (watchdog.joinable()) watchdog.join();
    engine.reset();
}

// Window backgrounding may suspend JS timers. A disconnected device must
// still release its associated capture, even with no meter clients.
void Service::watchDevices() {
    std::unique_lock lock(control);
    while (!closing) {
        healthEvent.wait(lock,[this]{return closing || engine;});
        if (closing) break;
        if (healthEvent.wait_for(lock,std::chrono::seconds(1),[this]{return closing || !engine;})) continue;
        if (!engine->healthy()) {
            engine.reset();
            warning = "機器の切断または音声形式の変更を検出し、停止しました。接続を確認して再開してください";
        }
    }
}

Json Service::stats() {
    Json result = engine ? engine->stats(active(document)) : Json{{"running",false},{"levels",Json::object()}};
    result["revision"] = revision;
    result["online"] = live;
    result["warning"] = warning;
    result["backend"] = backend->name();
    return result;
}

Json Service::snapshot(bool includeDevices) {
    Json result = {{"state",document},{"transport",stats()},{"undo",!history.empty()},{"redo",!future.empty()}};
    if (includeDevices) result["devices"] = devices;
    return result;
}

void Service::commit(Json next, string action, string group) {
    validate(next);
    if (next == document) return;
    bool compatible = sameStreams(active(document),active(next));
    auto plan = Plan::compile(active(next));
    auto token = versionOf(next);
    store.save(next);
    const auto now = Clock::now();
    if (action == "undo") {
        future.push_back(std::move(document));
        history.pop_back();
    } else {
        if (action == "redo") future.pop_back();
        else future.clear();
        // One continuous gain/balance gesture should need only one Undo.
        if (group.empty() || group != lastGroup || now-lastEdit > std::chrono::seconds(2))
            history.push_back(std::move(document));
        if (history.size() > 40) history.pop_front();
    }
    lastEdit = now;
    lastGroup = group;
    if (engine) {
        if (compatible) engine->update(plan);
        else {
            engine.reset();
            warning = "パッチまたは機器構成が変わったため停止しました。確認後に開始してください";
        }
    }
    document = std::move(next);
    revision = std::move(token);
}

Json Service::dispatch(const Json& request) {
    const string op = request.at("op");
    if (op == "meters") return stats();
    if (op == "state") return snapshot(true);
    if (op == "status") {
        auto info = stats();
        info["active"] = document.at("active");
        info["name"] = active(document).at("name");
        info["nodes"] = active(document).at("nodes").size();
        info["links"] = active(document).at("links").size();
        return info;
    }
    if (op == "devices") {
        devices = backend->list();
        return devices;
    }
    if (op == "stop") {
        engine.reset();
        warning.clear();
        return stats();
    }
    if (request.contains("ifRevision"))
        require(request.at("ifRevision") == revision, "別の操作で変更されました。最新の状態を取得してください");
    if (op == "start") {
        require(live, "Patch-I/O.app または patch-io serve を先に起動してください");
        if (!engine) {
            devices = backend->list();
            auto next = std::make_unique<Engine>(*backend,devices,active(document));
            next->start();
            engine = std::move(next);
            healthEvent.notify_one();
            warning.clear();
        }
        return stats();
    }
    if (op == "edit") {
        const auto& changes = request.at("changes");
        require(changes.is_array() && !changes.empty() && changes.size() <= 256,"1〜256 件の変更を指定してください");
        Json next = document;
        for (const auto& change : changes) edit(next,change);
        validate(next);
        if (request.value("dryRun",false)) return Json{{"valid",true},{"state",next},{"revision",revision}};
        commit(std::move(next),op,request.value("group",""));
    } else if (op == "replace") commit(request.at("state"),op,"");
    else if (op == "undo" || op == "redo") {
        auto& stack = op == "undo" ? history : future;
        require(!stack.empty(),"これ以上戻せる操作はありません");
        commit(stack.back(),op,"");
    } else throw std::invalid_argument("未対応のコマンド: " + op);
    return snapshot(false);
}

Json Service::handle(const Json& request) {
    try {
        std::lock_guard guard(control);
        return {{"ok",true},{"data",dispatch(request)}};
    } catch (const std::exception& e) { return errorResponse(e.what()); }
}

Json localCall(const Json& request) {
    try {
        Store store;
        // Only retry before a request has been sent. An ambiguous response to
        // an edit must never cause a second application of that edit.
        for (int attempt=0;attempt<80;++attempt) {
            if (store.tryLock()) {
                Service offline(store,false);
                return offline.handle(request);
            }
            if (auto result = tryRequest(store.root(),request)) return std::move(*result);
            std::this_thread::sleep_for(std::chrono::milliseconds(25));
        }
        throw std::runtime_error("起動中の Patch-I/O に接続できません");
    } catch (const std::exception& e) { return errorResponse(e.what()); }
}
}
