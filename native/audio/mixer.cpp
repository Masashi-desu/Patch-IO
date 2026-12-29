#include "audio/mixer.hpp"
#include <algorithm>
#include <cmath>
#include <numbers>
#include <unordered_map>

namespace patch {
Plan Plan::compile(const Json& graph) {
    Plan p;
    std::unordered_map<string,int> indices;
    for (const auto& n : graph.at("nodes")) {
        require(p.count < maxNodes, "ノードが多すぎます");
        auto& strip = p.strips[p.count];
        indices.emplace(n.at("id").get<string>(), p.count++);
        strip.stage = n.at("kind") == "bus" ? Stage::bus :
                      n.at("kind") == "input" ? Stage::input : Stage::output;
        strip.tone = n.at("device") == "tone";
        const float gain = n.at("mute").get<bool>() ? 0.f : std::pow(10.f, n.at("gainDb").get<float>() / 20);
        const float pan = n.at("pan");
        strip.volume = {gain * (1 - std::max(0.f,pan)), gain * (1 + std::min(0.f,pan))};
    }
    for (const auto& l : graph.at("links")) {
        require(p.connections < maxLinks, "ケーブルが多すぎます");
        p.routes[p.connections++] = {indices.at(l.at("from")),indices.at(l.at("to")),
                                     l.at("out") == "R",l.at("in") == "R"};
    }
    return p;
}
void PlanMailbox::publish(const Plan& value) noexcept {
    storage[writer] = value;
    writer = pending.exchange(writer | dirty, std::memory_order_acq_rel) & ~dirty;
}
const Plan& PlanMailbox::read() noexcept {
    if (pending.load(std::memory_order_acquire) & dirty)
        reader = pending.exchange(reader,std::memory_order_acq_rel) & ~dirty;
    return storage[reader];
}

void Mixer::process(int i, const Plan::Strip& strip, Count frames, float decay) noexcept {
    auto& meter = meters[i];
    auto& level = volume[i];
    Frame peak{};
    uint64_t clipped = 0;
    const float ramp = std::min(1.f, float(frames / (sampleRate * .004)));
    const Frame step{(strip.volume[0]-level[0])*ramp/frames, (strip.volume[1]-level[1])*ramp/frames};
    for (Count f = 0; f < frames; ++f) {
        bool over = false;
        for (int c = 0; c < 2; ++c) {
            level[c] += step[c];
            float s = audio[i][f][c] * level[c];
            if (!std::isfinite(s)) s = 0;
            peak[c] = std::max(peak[c],std::abs(s));
            over |= std::abs(s) > 1;
            audio[i][f][c] = strip.stage == Stage::output ? std::clamp(s,-1.f,1.f) : s;
        }
        clipped += over;
    }
    for (int c = 0; c < 2; ++c) {
        if (ramp >= 1.f || std::abs(level[c]-strip.volume[c]) < 1e-6f) level[c] = strip.volume[c];
        auto& value = meter.peak[c];
        value.store(std::max(peak[c], value.load(std::memory_order_relaxed)*decay), std::memory_order_relaxed);
    }
    if (clipped) meter.clips.fetch_add(clipped, std::memory_order_relaxed);
}

void Mixer::route(const Plan& plan,Stage stage,Count frames) noexcept {
    const float step = float(1 / (.004 * sampleRate));
    for (int i=0; i<audibleCount;) {
        auto r = audible[i];
        if (plan.strips[r.to].stage != stage) {++i;continue;}
        auto& cable = cables[r.from][r.to][r.out][r.in];
        auto src = audio[r.from], dst = audio[r.to];
        float value = cable.volume;
        Count f = 0;
        if (cable.connected) {
            for (;f<frames && value<1.f;++f) {
                value = std::min(1.f,value+step);
                dst[f][r.in] += src[f][r.out]*value;
            }
            for (;f<frames;++f) dst[f][r.in] += src[f][r.out];
        } else {
            for (;f<frames && value>0.f;++f) {
                value = std::max(0.f,value-step);
                dst[f][r.in] += src[f][r.out]*value;
            }
        }
        cable.volume = value;
        cable.connected = false;
        if (value == 0.f) audible[i] = audible[--audibleCount];
        else ++i;
    }
}

void Mixer::render(Count frames) noexcept {
    if (!frames || frames > quantum) return;
    const Plan& p = plans.read();
    const float decay = float(std::exp(-4.0 * frames / sampleRate));
    const double advance = 440.0 / sampleRate;
    double endPhase = phase;
    for (int i = 0; i < p.count; ++i) {
        const auto& strip = p.strips[i];
        if (strip.stage != Stage::input) {
            std::fill_n(audio[i],frames,Frame{});
            continue;
        }
        if (strip.tone) {
            endPhase = phase;
            for (Count f = 0; f < frames; ++f) {
                float s = float(.1 * std::sin(endPhase * 2.0 * std::numbers::pi));
                audio[i][f] = {s,s};
                endPhase += advance;
                if (endPhase >= 1.0) endPhase -= 1.0;
            }
        }
        process(i,strip,frames,decay);
    }
    phase = endPhase;
    for (int i = 0; i < p.connections; ++i) {
        auto r = p.routes[i];
        auto& cable = cables[r.from][r.to][r.out][r.in];
        if (cable.volume == 0.f && !cable.connected) audible[audibleCount++] = r;
        cable.connected = true;
    }
    for (auto stage : {Stage::bus, Stage::output}) {
        route(p,stage,frames);
        for (int i = 0; i < p.count; ++i)
            if (p.strips[i].stage == stage) process(i,p.strips[i],frames,decay);
    }
    totalFrames.fetch_add(frames, std::memory_order_relaxed);
}
Json Mixer::levels(const Json& graph) const {
    Json result = Json::object();
    size_t i = 0;
    for (const auto& n : graph.at("nodes")) {
        const auto& m = meters.at(i++);
        auto db = [](float value) { return std::round(200 * std::log10(std::max(value,1.e-6f))) / 10.0; };
        result[n.at("id").get<string>()] = {{"leftDb",db(m.peak[0].load())},
            {"rightDb",db(m.peak[1].load())}, {"clipFrames",m.clips.load()}};
    }
    return result;
}

void ClockBridge::configure(double writerRate, double readerRate, Count writerBlock, Count readerBlock) {
    ratio = writerRate / readerRate;
    taps = std::min(512u,64u*Count(std::ceil(ratio)));
    const double cutoff = ratio > 1 ? .954 / ratio : .98;
    const double pi = std::numbers::pi;
    filter.resize((phases+1)*taps);
    for (Count p=0; p<=phases; ++p) {
        auto* row = filter.data() + p*taps;
        double sum = 0;
        for (Count k=0; k<taps; ++k) {
            const double t = k - (taps/2.0 - 1) - double(p)/phases;
            const double a = 2*pi*t/taps;
            const double window = .42 + .5*std::cos(a) + .08*std::cos(2*a);
            const double sinc = t == 0 ? cutoff : std::sin(pi*t*cutoff)/(pi*t);
            sum += row[k] = float(window*sinc);
        }
        for (Count k=0; k<taps; ++k) row[k] = float(row[k]/sum);
    }
    const double readerSpan = readerBlock * ratio;
    const double buffer = std::max(std::max(double(writerBlock),readerSpan)*1.6,readerSpan+taps+2);
    target = std::clamp(Count(std::ceil(buffer)),256u,capacity/2);
}
void ClockBridge::push(const Frame* src, Count frames) noexcept {
    Count w = head.load(std::memory_order_relaxed);
    Count room = capacity - (w - tail.load(std::memory_order_acquire));
    Count size = std::min(room,frames);
    for (Count i=0; i<size; ++i) data[(w+i) & mask] = src[i];
    head.store(w+size, std::memory_order_release);
    if (room < frames) overruns.fetch_add(1,std::memory_order_release);
}
void ClockBridge::pull(Frame* dst, Count frames) noexcept {
    Count r = tail.load(std::memory_order_relaxed);
    const auto drops = overruns.load(std::memory_order_acquire);
    const Count w = head.load(std::memory_order_acquire);
    if (drops != seenOverruns) {
        // The newest input was lost. Never replay a stale FIFO after the
        // consuming endpoint stalled or the computer resumed from sleep.
        seenOverruns = drops;
        tail.store(w,std::memory_order_release);
        primed = false;
        fraction = correction = 0;
        std::fill_n(dst,frames,Frame{});
        return;
    }
    Count available = w - r;
    if (!primed && available < target) {
        std::fill_n(dst,frames,Frame{});
        return;
    }
    primed = true;
    const double error = (double(available)-target)/target;
    // Reject callback scheduling jitter; follow only persistent device clock drift.
    correction += (std::clamp(error*.001, -.002, .002)-correction)*.005;
    const double step = ratio*(1.0+correction);
    Count used = 0;
    for (Count f=0; f<frames; ++f) {
        if (used+taps > available || used+Count(fraction+step) > available) {
            std::fill_n(dst+f,frames-f,Frame{});
            primed = false;
            fraction = 0;
            underruns.fetch_add(1,std::memory_order_relaxed);
            break;
        }
        const double phase = fraction*phases;
        const auto* row = filter.data() + Count(phase)*taps;
        const float alpha = float(phase-Count(phase));
        float l=0, right=0;
        for (Count k=0; k<taps; ++k) {
            const float coefficient = row[k] + alpha*(row[k+taps]-row[k]);
            const Frame& sample = data[(r+used+k)&mask];
            l += coefficient * sample[0];
            right += coefficient * sample[1];
        }
        dst[f] = {l,right};
        fraction += step;
        used += Count(fraction);
        fraction -= Count(fraction);
    }
    tail.store(r+used,std::memory_order_release);
}
}
