#pragma once
#include "audio/mixer.hpp"
#include <memory>

namespace patch {
using AudioCallback = void(*)(void*,Frame*,Count) noexcept;
struct Stream {
    double sampleRate = 0;
    Count blockSize = quantum;
    // The OS can deliver multiple fixed callbacks at once. Use its burst size
    // for the clock bridge, while reporting the actual mixer callback size.
    Count burstSize = 0;
    Count clockSpan() const noexcept { return burstSize > blockSize ? burstSize : blockSize; }
    std::atomic<bool> failed{false};
    virtual ~Stream() = default;
    virtual void start() = 0;
    virtual void stop() noexcept = 0;
    virtual bool healthy() const { return !failed.load(); }
};
struct StreamOptions {
    int pair = 0;
    bool muteOriginal = false;
    std::vector<string> excludedApps;
};
struct Backend {
    virtual ~Backend() = default;
    virtual string name() const = 0;
    virtual Devices list() = 0;
    virtual std::unique_ptr<Stream> open(const Device&, const StreamOptions&, AudioCallback, void*) = 0;
};
std::unique_ptr<Backend> nativeBackend();
inline void addInternalDevices(Devices& list) {
    list.push_back({"tone", "テスト音 • 440 Hz", "input", "tone"});
    list.push_back({"meter","レベルチェック","output","meter"});
}
}
