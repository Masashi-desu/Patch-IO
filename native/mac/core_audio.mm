#include "audio/backend.hpp"
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>
#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <map>
#include <unistd.h>

namespace patch {
namespace {
using Object = AudioObjectID;
constexpr Object systemObject = kAudioObjectSystemObject;
constexpr auto global = kAudioObjectPropertyScopeGlobal;
constexpr auto inputScope = kAudioObjectPropertyScopeInput;
constexpr auto outputScope = kAudioObjectPropertyScopeOutput;
void check(OSStatus code, const string& operation) {
    if (code != noErr) throw std::runtime_error(operation + " (Core Audio " + std::to_string(code) + ")");
}
template<class T>
T property(Object id, AudioObjectPropertySelector selector, T fallback = {}, AudioObjectPropertyScope scope = global) {
    AudioObjectPropertyAddress address{selector,scope,kAudioObjectPropertyElementMain};
    T value{};
    UInt32 bytes = sizeof(value);
    if (AudioObjectGetPropertyData(id,&address,0,nullptr,&bytes,&value) != noErr) return fallback;
    return value;
}
static string textProperty(Object id, AudioObjectPropertySelector selector) {
    CFStringRef value = property<CFStringRef>(id,selector);
    if (!value) return {};
    NSString* stringValue = CFBridgingRelease(value);
    const char* utf8 = stringValue.UTF8String;
    return utf8 ? utf8 : "";
}
static std::vector<Object> objects(AudioObjectPropertySelector selector) {
    AudioObjectPropertyAddress address{selector,global,kAudioObjectPropertyElementMain};
    UInt32 bytes = 0;
    if (AudioObjectGetPropertyDataSize(systemObject,&address,0,nullptr,&bytes) || !bytes) return {};
    std::vector<Object> list(bytes/sizeof(Object));
    if (AudioObjectGetPropertyData(systemObject,&address,0,nullptr,&bytes,list.data())) return {};
    list.resize(bytes/sizeof(Object));
    return list;
}
static int channels(Object id, AudioObjectPropertyScope scope) {
    AudioObjectPropertyAddress address{kAudioDevicePropertyStreamConfiguration,scope,kAudioObjectPropertyElementMain};
    UInt32 bytes = 0;
    if (AudioObjectGetPropertyDataSize(id,&address,0,nullptr,&bytes) || !bytes) return 0;
    std::vector<uint8_t> storage(bytes);
    auto* buffers = reinterpret_cast<AudioBufferList*>(storage.data());
    if (AudioObjectGetPropertyData(id,&address,0,nullptr,&bytes,buffers)) return 0;
    int count = 0;
    for (UInt32 i=0; i<buffers->mNumberBuffers; ++i) count += buffers->mBuffers[i].mNumberChannels;
    return count;
}
static bool isLoopback(Object id, const string& name) {
    const auto transport = property<UInt32>(id,kAudioDevicePropertyTransportType);
    return transport == kAudioDeviceTransportTypeVirtual || name.starts_with("BlackHole") ||
           name.starts_with("Loopback") || name == "Patch-I/O";
}
static string hardwareId(Object id) {
    auto uid = textProperty(id,kAudioDevicePropertyDeviceUID);
    if (uid.empty() || uid.starts_with("io.patch-io.tap.")) return {};
    return (isLoopback(id,textProperty(id,kAudioObjectPropertyName)) ? "virtual:" : "hw:") + uid;
}
struct ProcessGroup {
    string name;
    std::vector<Object> objects;
};
static std::map<string,ProcessGroup> processes() {
    std::map<string,ProcessGroup> result;
    for (Object id : objects(kAudioHardwarePropertyProcessObjectList)) {
        auto pid = property<pid_t>(id,kAudioProcessPropertyPID);
        if (pid <= 0 || pid == getpid()) continue;
        auto bundle = textProperty(id,kAudioProcessPropertyBundleID);
        if (bundle.empty() || bundle == "io.patch-io.desktop") continue;
        auto* app = [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
        auto& group = result["app:" + bundle];
        const char* utf8 = app.localizedName.UTF8String;
        group.name = utf8 ? utf8 : bundle;
        group.objects.push_back(id);
    }
    return result;
}

static void microphonePermission() {
    auto auth = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
    if (auth == AVAuthorizationStatusNotDetermined) {
        require([[NSBundle mainBundle] objectForInfoDictionaryKey:@"NSMicrophoneUsageDescription"] != nil,
                "初回のマイク許可は Patch-I/O.app から行ってください");
        // All device opens take place on the control queue, never on the UI thread.
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL) {
            dispatch_semaphore_signal(done);
        }];
        auto waited = dispatch_semaphore_wait(done,dispatch_time(DISPATCH_TIME_NOW,60*NSEC_PER_SEC));
        require(!waited, "マイクの許可後にもう一度開始してください");
        auth = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
    }
    require(auth == AVAuthorizationStatusAuthorized, "システム設定の「プライバシーとセキュリティ」→「マイク」で許可してください");
}

// A tap is kept private and always destroyed after its aggregate and audio unit.
class ProcessTap {
    Object tap = kAudioObjectUnknown, aggregate = kAudioObjectUnknown;
public:
    ~ProcessTap() {
        if (aggregate) AudioHardwareDestroyAggregateDevice(aggregate);
        if (tap) AudioHardwareDestroyProcessTap(tap);
    }
    Object create(const string& id, const StreamOptions& options) {
        CATapDescription* description;
        if (id == "system") {
            AudioObjectPropertyAddress address{kAudioHardwarePropertyTranslatePIDToProcessObject,global,kAudioObjectPropertyElementMain};
            pid_t pid = getpid();
            Object selfId = 0;
            UInt32 size = sizeof(selfId);
            check(AudioObjectGetPropertyData(systemObject,&address,sizeof(pid),&pid,&size,&selfId),"自アプリの除外に失敗しました");
            require(selfId != 0, "フィードバック防止のため、自アプリを除外できない状態では取り込めません");
            NSMutableArray<NSNumber*>* exclude = [NSMutableArray arrayWithObject:@(selfId)];
            // An application with its own strip must not leak into the global
            // strip, even if the application strip is muted or routed elsewhere.
            if (!options.excludedApps.empty()) {
                auto groups = processes();
                for (auto& key : options.excludedApps) {
                    require(groups.contains(key),"個別に取り込むアプリが終了しました");
                    for (auto process : groups.at(key).objects) [exclude addObject:@(process)];
                }
            }
            description = [[CATapDescription alloc] initStereoGlobalTapButExcludeProcesses:exclude];
        } else {
            auto groups = processes();
            require(groups.contains(id), "対象アプリで音声を再生してから再度開始してください");
            NSMutableArray<NSNumber*>* ids = [NSMutableArray array];
            for (auto process : groups.at(id).objects) [ids addObject:@(process)];
            description = [[CATapDescription alloc] initStereoMixdownOfProcesses:ids];
        }
#if __MAC_OS_X_VERSION_MAX_ALLOWED >= 260000
        if (@available(macOS 26.0, *)) description.processRestoreEnabled = YES;
#endif
        description.name = @"Patch-I/O Capture";
        description.privateTap = YES;
        description.muteBehavior = options.muteOriginal ? CATapMutedWhenTapped : CATapUnmuted;
        check(AudioHardwareCreateProcessTap(description,&tap),
              "システムオーディオ録音を許可して、対象アプリの再生状態を確認してください");
        NSString* uid = [@"io.patch-io.tap." stringByAppendingString:NSUUID.UUID.UUIDString];
        NSDictionary* spec = @{
            @kAudioAggregateDeviceNameKey: @"Patch-I/O Capture",
            @kAudioAggregateDeviceUIDKey: uid,
            @kAudioAggregateDeviceIsPrivateKey: @YES,
            @kAudioAggregateDeviceIsStackedKey: @NO,
            @kAudioAggregateDeviceTapAutoStartKey: @YES,
            @kAudioAggregateDeviceTapListKey: @[@{
                @kAudioSubTapUIDKey: description.UUID.UUIDString,
                @kAudioSubTapDriftCompensationKey: @YES
            }]
        };
        check(AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)spec,&aggregate),
              "アプリ音声用の非公開デバイスを作成できません");
        return aggregate;
    }
};

class AUStream final : public Stream {
    ProcessTap tap;
    AudioUnit unit = nullptr;
    Object device = 0;
    AudioCallback callback = nullptr;
    void* context = nullptr;
    bool capture = false, running = false;
    Count width = 0, left = 0, right = 0;
    static constexpr Count maxFrames = 16384;
    std::vector<float> raw;
    std::array<Frame,maxFrames> stereo{};
    template<class T> void set(AudioUnitPropertyID prop, AudioUnitScope scope, AudioUnitElement bus, const T& value) {
        check(AudioUnitSetProperty(unit,prop,scope,bus,&value,sizeof(value)),
              "Audio Unit の設定に失敗しました " + std::to_string(prop));
    }
    static OSStatus io(void* ptr, AudioUnitRenderActionFlags* flags, const AudioTimeStamp* time,
                       UInt32, UInt32 frames, AudioBufferList* data) noexcept {
        auto& s = *static_cast<AUStream*>(ptr);
        auto bytes = frames*s.width*UInt32(sizeof(float));
        if (frames > maxFrames || (!s.capture && (!data || data->mNumberBuffers != 1 ||
            !data->mBuffers[0].mData || data->mBuffers[0].mDataByteSize < bytes))) {
            s.failed.store(true);
            return kAudioUnitErr_TooManyFramesToProcess;
        }
        if (s.capture) {
            AudioBufferList list{1,{{s.width,bytes,s.raw.data()}}};
            OSStatus status = AudioUnitRender(s.unit,flags,time,1,frames,&list);
            if (status != noErr) {
                if (status != kAudioUnitErr_CannotDoInCurrentContext) s.failed.store(true);
                return status;
            }
            auto* values = static_cast<float*>(list.mBuffers[0].mData);
            for (Count f=0; f<frames; ++f)
                s.stereo[f] = {values[f*s.width+s.left],values[f*s.width+s.right]};
            s.callback(s.context,s.stereo.data(),frames);
        } else {
            auto* values = static_cast<float*>(data->mBuffers[0].mData);
            std::fill_n(values,frames*s.width,0.f);
            s.callback(s.context,s.stereo.data(),frames);
            for (Count f=0; f<frames; ++f) {
                const auto sample = s.stereo[f];
                if (s.left == s.right) values[f*s.width+s.left] = (sample[0]+sample[1])*.5f;
                else {
                    values[f*s.width+s.left] = sample[0];
                    values[f*s.width+s.right] = sample[1];
                }
            }
        }
        return noErr;
    }
public:
    ~AUStream() override {
        stop();
        if (unit) {
            AudioUnitUninitialize(unit);
            AudioComponentInstanceDispose(unit);
        }
    }
    void prepare(const Device& info, const StreamOptions& options, AudioCallback fn, void* ctx) {
        capture = info.kind == "input";
        callback = fn;
        context = ctx;
        if (info.id == "system" || info.id.starts_with("app:")) {
            device = tap.create(info.id,options);
        } else {
            if (capture) microphonePermission();
            for (auto d : objects(kAudioHardwarePropertyDevices)) {
                if (hardwareId(d) == info.id) { device = d; break; }
            }
        }
        require(device != 0, info.name + " が見つかりません");
        AudioComponentDescription type{kAudioUnitType_Output,kAudioUnitSubType_HALOutput,kAudioUnitManufacturer_Apple,0,0};
        auto component = AudioComponentFindNext(nullptr,&type);
        require(component, "HAL Output が見つかりません");
        check(AudioComponentInstanceNew(component,&unit),"Audio Unit を開けません");
        if (capture) {
            set(kAudioOutputUnitProperty_EnableIO,kAudioUnitScope_Input,1,UInt32{1});
            set(kAudioOutputUnitProperty_EnableIO,kAudioUnitScope_Output,0,UInt32{0});
        }
        set(kAudioOutputUnitProperty_CurrentDevice,kAudioUnitScope_Global,0,device);
        const auto element = capture ? 1u : 0u;
        AudioStreamBasicDescription format{};
        UInt32 size = sizeof(format);
        check(AudioUnitGetProperty(unit,kAudioUnitProperty_StreamFormat,
              capture ? kAudioUnitScope_Input : kAudioUnitScope_Output,element,&format,&size),"音声形式を取得できません");
        sampleRate = format.mSampleRate;
        width = format.mChannelsPerFrame;
        blockSize = property<UInt32>(device,kAudioDevicePropertyBufferFrameSize,quantum);
        left = UInt32(options.pair*2);
        require(width > left && width <= 256 && blockSize <= maxFrames, "使用できないチャンネルまたはバッファサイズです");
        right = std::min(left+1,width-1);
        // Request only a client-side format conversion. Leave the hardware rate,
        // buffer size, system output and volume untouched.
        AudioStreamBasicDescription client{sampleRate,kAudioFormatLinearPCM,
            kAudioFormatFlagsNativeFloatPacked,width*4,1,width*4,width,32,0};
        set(kAudioUnitProperty_StreamFormat,capture ? kAudioUnitScope_Output : kAudioUnitScope_Input,element,client);
        if (capture) raw.resize(maxFrames*width);
        AURenderCallbackStruct handler{io,this};
        if (capture) set(kAudioOutputUnitProperty_SetInputCallback,kAudioUnitScope_Global,0,handler);
        else set(kAudioUnitProperty_SetRenderCallback,kAudioUnitScope_Input,0,handler);
        check(AudioUnitInitialize(unit),info.name + " を初期化できません");
    }
    void start() override {
        check(AudioOutputUnitStart(unit),"オーディオの開始に失敗しました。録音権限と接続を確認してください");
        running = true;
    }
    void stop() noexcept override {
        if (running) AudioOutputUnitStop(unit);
        running = false;
    }
    bool healthy() const override {
        if (failed.load() || !property<UInt32>(device,kAudioDevicePropertyDeviceIsAlive,1)) return false;
        auto rate = property<Float64>(device,kAudioDevicePropertyNominalSampleRate,0);
        return rate > 0 && std::abs(rate-sampleRate) < 1;
    }
};

class CoreAudioBackend final : public Backend {
public:
    string name() const override { return "Core Audio"; }
    Devices list() override {
        @autoreleasepool {
            Devices list;
            Object mic = property<Object>(systemObject,kAudioHardwarePropertyDefaultInputDevice);
            Object spk = property<Object>(systemObject,kAudioHardwarePropertyDefaultOutputDevice);
            for (auto id : objects(kAudioHardwarePropertyDevices)) {
                auto uid = hardwareId(id);
                if (uid.empty() || !property<UInt32>(id,kAudioDevicePropertyDeviceIsAlive,1)) continue;
                auto name = textProperty(id,kAudioObjectPropertyName);
                if (name.empty()) name = uid;
                auto virt = uid.starts_with("virtual:");
                if (int count = channels(id,inputScope))
                    list.push_back({uid,name,"input",virt ? "virtual" : "mic",count,id == mic});
                if (int count = channels(id,outputScope)) {
                    bool headset = name.find("AirPods") != string::npos || name.find("Headphone") != string::npos ||
                                   name.find("ヘッド") != string::npos;
                    list.push_back({uid,name,"output",virt ? "virtual" : headset ? "headphones" : "speaker",count,id == spk});
                }
            }
            list.push_back({"system","システムオーディオ","input","system"});
            for (const auto& [uid,group] : processes()) list.push_back({uid,group.name,"input","app"});
            addInternalDevices(list);
            return list;
        }
    }
    std::unique_ptr<Stream> open(const Device& d, const StreamOptions& options, AudioCallback fn, void* context) override {
        @autoreleasepool {
            auto stream = std::make_unique<AUStream>();
            stream->prepare(d,options,fn,context);
            return stream;
        }
    }
};
}
std::unique_ptr<Backend> nativeBackend() { return std::make_unique<CoreAudioBackend>(); }
}
