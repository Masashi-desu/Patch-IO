#pragma once
#include "audio/backend.hpp"
#include <thread>

namespace patch {
class Engine {
    struct Endpoint {
        Engine* owner;
        int index;
        bool input;
        ClockBridge bridge;
        std::unique_ptr<Stream> stream;
    };
    std::vector<std::unique_ptr<Endpoint>> endpoints;
    Endpoint* master = nullptr;
    double rate = 48000;
    std::unique_ptr<Mixer> mixer;
    std::atomic<bool> closing{false};
    std::thread silentClock;
    static void callback(void*, Frame*, Count) noexcept;
    void render(Frame*, Count) noexcept;
public:
    Engine(Backend&, const Devices&, const Json& graph);
    ~Engine();
    void start();
    void update(const Plan& plan) { mixer->update(plan); }
    bool healthy() const;
    Json stats(const Json& graph) const;
};
bool sameStreams(const Json& a, const Json& b);
}
