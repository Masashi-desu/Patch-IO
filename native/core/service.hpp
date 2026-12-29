#pragma once
#include "audio/engine.hpp"
#include "core/store.hpp"
#include <chrono>
#include <condition_variable>
#include <deque>
#include <mutex>

namespace patch {
// All non-realtime entrypoints share this exact transaction boundary.
class Service {
    using Clock = std::chrono::steady_clock;
    Store& store;
    bool live;
    std::unique_ptr<Backend> backend;
    Devices devices;
    Json document;
    std::unique_ptr<Engine> engine;
    string revision, warning, lastGroup;
    Clock::time_point lastEdit{};
    std::deque<Json> history, future;
    std::mutex control;
    std::condition_variable healthEvent;
    bool closing = false;
    std::thread watchdog;
    void watchDevices();
    Json stats();
    Json snapshot(bool includeDevices);
    Json dispatch(const Json& request);
    void commit(Json next, string action, string group);
public:
    Service(Store&, bool live, std::unique_ptr<Backend> backend = nativeBackend());
    ~Service();
    Json handle(const Json& request);
};
Json errorResponse(const string& message);
Json localCall(const Json& request);
}
