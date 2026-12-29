#pragma once
#include "core/model.hpp"
#include <array>
#include <atomic>
#include <cstdint>

namespace patch {
using Count = uint32_t;
constexpr Count quantum = 256;
struct Frame {
    float v[2];
    float& operator[](size_t i) noexcept { return v[i]; }
    float operator[](size_t i) const noexcept { return v[i]; }
};
static_assert(sizeof(Frame) == 2*sizeof(float));
static_assert(std::atomic<float>::is_always_lock_free && std::atomic<Count>::is_always_lock_free &&
              std::atomic<uint64_t>::is_always_lock_free);

enum class Stage { input, bus, output };
struct Plan {
    struct Strip { Stage stage; Frame volume; bool tone; };
    struct Route { int from, to, out, in; };
    int count = 0, connections = 0;
    std::array<Strip,maxNodes> strips{};
    std::array<Route,maxLinks> routes{};
    static Plan compile(const Json& graph);
};

// Single writer and single reader. A slot belongs to either the writer, the reader,
// or the mailbox. The dirty bit and index move together in a single atomic exchange.
class PlanMailbox {
    std::array<Plan,3> storage{};
    static constexpr Count dirty = 4;
    std::atomic<Count> pending{1};
    Count writer = 2, reader = 0;
public:
    void publish(const Plan& value) noexcept;
    const Plan& read() noexcept;
};

class Mixer {
    PlanMailbox plans;
    double sampleRate;
    double phase = 0;
    Frame volume[maxNodes]{};
    // Stable endpoint indices for the lifetime of a Mixer let fading connections
    // outlive their plan. Only adjacent stages can connect, at most
    // 4 * buses * (nodes - buses) distinct channel routes.
    struct Cable { float volume = 0; bool connected = false; };
    Cable cables[maxNodes][maxNodes][2][2]{};
    Plan::Route audible[maxNodes*maxNodes]{};
    int audibleCount = 0;
    void route(const Plan& plan,Stage stage,Count frames) noexcept;
    struct Meter {
        std::atomic<float> peak[2]{};
        std::atomic<uint64_t> clips{0};
    };
    std::array<Meter,maxNodes> meters;
    void process(int index, const Plan::Strip& strip, Count frames, float decay) noexcept;
public:
    Frame audio[maxNodes][quantum]{};
    std::atomic<uint64_t> totalFrames{0};
    explicit Mixer(double rate) : sampleRate(rate) {}
    void update(const Plan& value) noexcept { plans.publish(value); }
    // Caller fills every non-tone input before each render. 0 < frames <= quantum.
    void render(Count frames) noexcept;
    Json levels(const Json& graph) const;
};

// One producer and one consumer per hardware clock boundary. Fractional sampling
// keeps the queue near its target without periodically dropping whole buffers.
class ClockBridge {
    static constexpr Count capacity = 32768, mask = capacity - 1;
    std::array<Frame,capacity> data{};
    alignas(64) std::atomic<Count> head{0};
    alignas(64) std::atomic<Count> tail{0};
    double ratio = 1.0, fraction = 0.0, correction = 0;
    // Polyphase coefficients are computed on the control thread. The callback
    // interpolates adjacent rows, using the FIFO itself as the FIR history.
    static constexpr Count phases = 256;
    Count taps = 0;
    std::vector<float> filter;
    Count target = 512;
    bool primed = false;
    uint64_t seenOverruns = 0;
public:
    std::atomic<uint64_t> underruns{0}, overruns{0};
    void configure(double writerRate, double readerRate, Count writerBlock, Count readerBlock);
    void push(const Frame* src, Count frames) noexcept;
    void pull(Frame* dst, Count frames) noexcept;
};
}
