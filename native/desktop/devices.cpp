#include "audio/backend.hpp"
#include "miniaudio_config.h"
#include <algorithm>
#include <cstring>
#include <map>

namespace patch {
namespace {
void check(ma_result result, const string& name) {
    if (result != MA_SUCCESS) throw std::runtime_error(name + ": " + ma_result_description(result));
}
class NativeStream final : public Stream {
    ma_device device{};
    bool ready = false, capture;
    AudioCallback callback;
    void* context;
    std::array<Frame,1024> block{};
    static void io(ma_device* d, void* output, const void* input, ma_uint32 frames) {
        auto& port = *static_cast<NativeStream*>(d->pUserData);
        for (Count offset=0; offset<frames; offset+=Count(port.block.size())) {
            auto size = std::min<Count>(frames-offset,Count(port.block.size()));
            if (port.capture) {
                if (input) std::memcpy(port.block.data(),static_cast<const float*>(input)+2*offset,size*sizeof(Frame));
                else std::fill_n(port.block.data(),size,Frame{});
            }
            port.callback(port.context,port.block.data(),size);
            if (!port.capture && output) std::memcpy(static_cast<float*>(output)+2*offset,port.block.data(),size*sizeof(Frame));
        }
    }
    static void notify(const ma_device_notification* notice) {
        if (notice->type == ma_device_notification_type_stopped || notice->type == ma_device_notification_type_rerouted)
            static_cast<NativeStream*>(notice->pDevice->pUserData)->failed.store(true);
    }
public:
    NativeStream(ma_context* engine, const Device& d, const ma_device_id& id, AudioCallback fn, void* ctx)
        : capture(d.kind == "input"),callback(fn),context(ctx) {
        // PulseAudio monitor sources are regular capture endpoints. Only WASAPI
        // requires explicit loopback mode for an output device.
        auto type = d.id.starts_with("loop:") ? ma_device_type_loopback : capture ? ma_device_type_capture : ma_device_type_playback;
        auto config = ma_device_config_init(type);
        config.sampleRate = 48000;
        config.periodSizeInFrames = quantum;
#if defined(__linux__)
        // PulseAudio negotiates tlength from one requested period, including
        // process scheduling and sound-server latency.
        if (engine->backend == ma_backend_pulseaudio) config.periodSizeInFrames = 2*quantum;
#endif
        config.capture.pDeviceID = capture ? &id : nullptr;
        config.playback.pDeviceID = capture ? nullptr : &id;
        config.playback.channels = config.capture.channels = 2;
        config.playback.format = config.capture.format = ma_format_f32;
        config.pUserData = this;
        config.dataCallback = io;
        config.notificationCallback = notify;
        check(ma_device_init(engine,&config,&device),d.name);
        ready = true;
        sampleRate = device.sampleRate;
        blockSize = config.periodSizeInFrames;
        const Count period = capture ? device.capture.internalPeriodSizeInFrames : device.playback.internalPeriodSizeInFrames;
        // The native server can group two quanta even when it reports a
        // smaller hardware period (e.g. 192 frames on a PulseAudio sink).
        burstSize = std::max(blockSize*2,period);
    }
    void start() override { check(ma_device_start(&device),"オーディオを開始できません"); }
    void stop() noexcept override { if (ready && ma_device_is_started(&device)) ma_device_stop(&device); }
    ~NativeStream() override { if (ready) ma_device_uninit(&device); }
};

class NativeBackend final : public Backend {
    ma_context engine{};
    bool ready = false;
    std::map<std::pair<string,string>,ma_device_id> ids;
    string uid(const ma_device_id& id) const {
        // Platform identifiers survive enumeration reordering and a change of default device.
#ifdef _WIN32
        static constexpr char hex[] = "0123456789abcdef";
        string value = "wasapi:";
        for (unsigned short ch : id.wasapi) {
            if (!ch) break;
            for (int i=12; i>=0; i-=4) value += hex[(ch >> i)&15];
        }
        return value;
#elif defined(__APPLE__)
        return string("core:") + id.coreaudio;
#else
        if (engine.backend == ma_backend_pulseaudio) return string("pulse:") + id.pulse;
        return string("alsa:") + id.alsa;
#endif
    }
public:
    NativeBackend() {
#ifdef _WIN32
        ma_backend backends[]{ma_backend_wasapi};
#elif defined(__APPLE__)
        ma_backend backends[]{ma_backend_coreaudio};
#else
        ma_backend backends[]{ma_backend_pulseaudio,ma_backend_alsa};
#endif
        ready = ma_context_init(backends,ma_uint32(std::size(backends)),nullptr,&engine) == MA_SUCCESS;
    }
    ~NativeBackend() override { if (ready) ma_context_uninit(&engine); }
    string name() const override { return ready ? ma_get_backend_name(engine.backend) : "Offline"; }
    Devices list() override {
        Devices result;
        ids.clear();
        ma_device_info *outputs = nullptr,*inputs = nullptr;
        ma_uint32 outCount = 0,inCount = 0;
        if (ready && ma_context_get_devices(&engine,&outputs,&outCount,&inputs,&inCount) == MA_SUCCESS) {
            auto add = [&](const ma_device_info& info,bool input) {
                string name = info.name;
                bool loop = name.find("BlackHole") != string::npos || name.find("Virtual Cable") != string::npos;
                string id = (loop ? "virtual:" : "") + uid(info.id);
                string kind = input ? "input" : "output";
                bool monitor = input && (id.starts_with("pulse:") || id.starts_with("virtual:pulse:")) && id.ends_with(".monitor");
                result.push_back({id,name,kind,monitor ? "system" : loop ? "virtual" : input ? "mic" : "speaker",2,bool(info.isDefault)});
                ids[{kind,id}] = info.id;
#ifdef _WIN32
                if (!input) {
                    result.push_back({"loop:" + id,name + " (Loopback)","input","system"});
                    ids[{"input","loop:" + id}] = info.id;
                }
#endif
            };
            for (ma_uint32 i=0;i<inCount;++i) add(inputs[i],true);
            for (ma_uint32 i=0;i<outCount;++i) add(outputs[i],false);
        }
        addInternalDevices(result);
        return result;
    }
    std::unique_ptr<Stream> open(const Device& info,const StreamOptions& options,AudioCallback fn,void* context) override {
        require(options.pair == 0,"このバックエンドはステレオのみ対応します");
        return std::make_unique<NativeStream>(&engine,info,ids.at({info.kind,info.id}),fn,context);
    }
};
}
std::unique_ptr<Backend> nativeBackend() { return std::make_unique<NativeBackend>(); }
}
