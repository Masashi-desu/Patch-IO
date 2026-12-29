#include "audio/engine.hpp"
#include <algorithm>
#include <chrono>

namespace patch {
bool sameStreams(const Json& a, const Json& b) {
    auto& nodes = a.at("nodes");
    auto& next = b.at("nodes");
    if (a.at("id") != b.at("id") || nodes.size() != next.size()) return false;
    for (size_t i=0; i<nodes.size(); ++i) {
        if (nodes[i].value("muteOriginal",false) != next[i].value("muteOriginal",false)) return false;
        for (const auto key : {"id","kind","device","pair"})
            if (nodes[i].at(key) != next[i].at(key)) return false;
    }
    return true;
}

Engine::Engine(Backend& backend, const Devices& devices, const Json& graph) {
    const auto& nodes = graph.at("nodes");
    bool hasInput = false, hasOutput = false;
    std::vector<string> separateApps;
    // Resolve all UIDs before asking for capture access or opening any stream.
    for (const auto& n : nodes) {
        if (n.at("kind") == "bus") continue;
        const auto* device = findDevice(devices,n.at("kind"),n.at("device"));
        const string label = n.at("name");
        require(device != nullptr, label + " が見つかりません。機器を再選択してください");
        require(n.at("pair").get<int>() * 2 < device->channels, label + " にそのチャンネルはありません");
        if (device->role == "app") separateApps.push_back(device->id);
        hasInput |= device->kind == "input";
        hasOutput |= device->kind == "output";
    }
    require(hasInput && hasOutput,"入力と出力を 1 つずつ追加してください");
    for (size_t i=0; i<nodes.size(); ++i) {
        const auto& n = nodes.at(i);
        if (n.at("kind") == "bus" || n.at("device") == "tone" || n.at("device") == "meter") continue;
        auto port = std::make_unique<Endpoint>();
        port->owner = this;
        port->index = int(i);
        port->input = n.at("kind") == "input";
        auto& device = *findDevice(devices,n.at("kind"),n.at("device"));
        StreamOptions options;
        options.pair = n.at("pair");
        options.muteOriginal = n.value("muteOriginal",false);
        if (device.id == "system") options.excludedApps = separateApps;
        port->stream = backend.open(device,options,callback,port.get());
        require(port->stream->sampleRate >= 8000 && port->stream->sampleRate <= 384000, "未対応のサンプルレートです");
        // The first real output drives render. A meter-only patch needs no sound card.
        if (!port->input && !master) {
            master = port.get();
            rate = port->stream->sampleRate;
        }
        endpoints.push_back(std::move(port));
    }
    for (auto& port : endpoints) {
        auto& stream = *port->stream;
        auto block = master ? master->stream->clockSpan() : quantum;
        if (port->input) port->bridge.configure(stream.sampleRate,rate,stream.clockSpan(),block);
        else if (port.get() != master) port->bridge.configure(rate,stream.sampleRate,block,stream.clockSpan());
    }
    mixer = std::make_unique<Mixer>(rate);
    update(Plan::compile(graph));
}

void Engine::start() {
    for (auto& ep : endpoints) if (ep.get() != master) ep->stream->start();
    if (master) {
        master->stream->start();
    } else {
        silentClock = std::thread([this] {
            using namespace std::chrono;
            auto next = steady_clock::now();
            while (!closing.load(std::memory_order_acquire)) {
                render(nullptr,quantum);
                next += nanoseconds(1000000000LL * quantum / 48000);
                if (next < steady_clock::now() - milliseconds(25)) next = steady_clock::now();
                std::this_thread::sleep_until(next);
            }
        });
    }
}

Engine::~Engine() {
    closing.store(true,std::memory_order_release);
    if (master) master->stream->stop();
    if (silentClock.joinable()) silentClock.join();
    for (auto& ep : endpoints) if (ep.get() != master) ep->stream->stop();
    // Dispose IO units while all endpoint pointers and the mixer are still valid.
    for (auto& ep : endpoints) ep->stream.reset();
}

void Engine::callback(void* ctx, Frame* buffer, Count frames) noexcept {
    auto& port = *static_cast<Endpoint*>(ctx);
    auto& engine = *port.owner;
    if (engine.closing.load(std::memory_order_acquire)) {
        if (!port.input) std::fill_n(buffer,frames,Frame{});
    } else if (port.input) port.bridge.push(buffer,frames);
    else if (&port == engine.master) engine.render(buffer,frames);
    else port.bridge.pull(buffer,frames);
}

void Engine::render(Frame* output, Count frames) noexcept {
    for (Count start=0; start<frames; start+=quantum) {
        const Count size = std::min(quantum,frames-start);
        for (auto& ep : endpoints)
            if (ep->input) ep->bridge.pull(mixer->audio[ep->index], size);
        mixer->render(size);
        for (auto& ep : endpoints) {
            if (ep->input) continue;
            auto* audio = mixer->audio[ep->index];
            if (ep.get() == master) std::copy_n(audio,size,output+start);
            else ep->bridge.push(audio,size);
        }
    }
}

bool Engine::healthy() const {
    return std::all_of(endpoints.begin(),endpoints.end(),[](const auto& ep){ return ep->stream->healthy(); });
}
Json Engine::stats(const Json& graph) const {
    uint64_t under = 0, over = 0;
    for (const auto& ep : endpoints) {
        under += ep->bridge.underruns.load();
        over += ep->bridge.overruns.load();
    }
    return {{"running",true},{"sampleRate",rate},{"frames",mixer->totalFrames.load()},
            {"blockSize",master ? master->stream->blockSize : quantum},
            {"underruns",under},{"overruns",over},{"levels",mixer->levels(graph)}};
}
}
