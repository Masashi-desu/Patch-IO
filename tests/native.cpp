#include "audio/engine.hpp"
#include "control/mcp.hpp"
#include "core/service.hpp"
#include <atomic>
#include <cmath>
#include <iostream>
#include <limits>
#include <thread>
using namespace patch;

namespace {
int assertions = 0;
void test(bool ok, const char* expression,int line) {
    ++assertions;
    if (!ok) throw std::runtime_error("failed at line " + std::to_string(line) + ": " + expression);
}
#define TEST(x) test(bool(x),#x,__LINE__)
bool near(float a, float b, float eps = 1e-4f) { return std::abs(a-b) < eps; }
template<typename F> void fails(F fn) {
    try { fn(); } catch (const std::exception&) {++assertions;return;}
    throw std::logic_error("accepted invalid operation");
}
Devices fixture() {
    Devices list = {
        {"hw:mic","Studio Mic","input","mic",1,true},
        {"system","System","input","system",2,false},
        {"virtual:2","BlackHole 2ch","output","virtual",2,false},
        {"virtual:2","BlackHole 2ch","input","virtual",2,false},
        {"hw:out","Speakers","output","speaker",2,true}
    };
    addInternalDevices(list);
    return list;
}
void modelTests() {
    auto state=initialState(fixture());
    validate(state);
    TEST(active(state).at("links").size()==8);
    TEST(byId(active(state)["nodes"],"monitor")["mute"]==true);
    auto rejected = [&](Json op) {
        auto copy=state;
        fails([&]{edit(copy,op);validate(copy);});
    };
    rejected({{"op","connect"},{"from","mic"},{"to","monitor"}});
    rejected({{"op","connect"},{"from","mix"},{"to","mic"}});
    rejected({{"op","connect"},{"from","mix"},{"to","mix"}});
    rejected({{"op","connect"},{"from","mic"},{"to","mix"},{"out","Z"},{"in","R"}});
    rejected({{"op","connect"},{"from","mic"},{"to","mix"},{"out","L"}});
    rejected({{"op","disconnect"},{"from","mic"},{"to","mix"},{"out","Z"},{"in","R"}});
    rejected({{"op","disconnect"},{"from","mix"},{"to","mic"}});
    rejected({{"op","disconnect"},{"from","mic"},{"to","mix"},{"out",""},{"in",""}});
    rejected({{"op","connect"},{"from","bad"},{"to","mix"}});
    rejected({{"op","node.set"},{"id","mic"},{"mute","false"}});
    rejected({{"op","node.set"},{"id","mic"},{"muteOriginal",true}});
    auto redirect=state;
    edit(redirect,{{"op","node.set"},{"id","system"},{"muteOriginal",true}});
    validate(redirect);
    TEST(!sameStreams(active(state),active(redirect)));
    rejected({{"op","node.set"},{"id","mic"},{"pan",1.01}});
    rejected({{"op","node.set"},{"id","mic"},{"pan",true}});
    rejected({{"op","node.set"},{"id","mic"},{"gainDb",false}});
    rejected({{"op","node.set"},{"id","mic"},{"gainDb",-61}});
    rejected({{"op","node.set"},{"id","mic"},{"gainDb",std::numeric_limits<double>::infinity()}});
    rejected({{"op","node.set"},{"id","mic"},{"pair",-1}});
    rejected({{"op","node.set"},{"id","mic"},{"pair",1.5}});
    rejected({{"op","node.set"},{"id","mic"},{"device","virtual:2"}});
    auto pulse=state;
    edit(pulse,{{"op","node.set"},{"id","mic"},{"device","pulse:test.monitor"}});
    edit(pulse,{{"op","node.set"},{"id","monitor"},{"device","pulse:test"}});
    fails([&]{validate(pulse);});
    edit(pulse,{{"op","node.set"},{"id","mic"},{"device","loop:pulse:test"}});
    fails([&]{validate(pulse);});
    rejected({{"op","node.set"},{"id","mic"},{"unexpected",123}});
    rejected({{"op","node.set"},{"id","mix"},{"device","hw:mic"}});
    rejected({{"op","node.add"},{"kind","input"},{"device","hw:mic"},{"id","mic2"},{"name","duplicate"}});
    rejected({{"op","patch.add"},{"id","main"},{"name","duplicate"}});
    rejected({{"op","patch.add"},{"id","../"},{"name","bad id"}});
    rejected({{"op","patch.rename"},{"name","   "}});
    rejected({{"op","skin"},{"css",string(maxSkinBytes+1,'x')}});
    rejected({{"op","unknown"}});
    rejected({{"op","skin"},{"id","mix"},{"html","<script>alert(1)</script>"}});
    rejected({{"op","skin"},{"html","<span onclick='f()'>unsafe</span>"}});
    rejected({{"op","skin"},{"id","mic"},{"html","<slot name='header'></slot>"}});
    rejected({{"op","skin"},{"css","@import 'http://example.invalid/x.css';"}});
    rejected({{"op","skin"},{"css",".panel {background: u/**/rl(abc);}"}});
    rejected({{"op","skin"},{"css",".panel {color:blue;"}});
    validateSkin({{"html","<section class='front'><slot name='header'></slot><hr/>"
        "<slot name='channels'></slot><slot name='controls'></slot></section>"},
        {"css",".front { background: linear-gradient(#fff,#eee); }"}},false);
    fails([]{ parseJson(string(50,'[')+string(50,']')); });
    fails([]{ parseJson(string(maxMessageBytes+1,'0')); });
    edit(state,{{"op","connect"},{"from","mic"},{"to","mix"}});
    TEST(active(state)["links"].size()==8);
    edit(state,{{"op","disconnect"},{"from","mic"},{"to","mix"},{"out","L"},{"in","L"}});
    TEST(active(state)["links"].size()==7);
    edit(state,{{"op","skin"},{"id","mix"},{"css",".panel{color:red}"}});
    edit(state,{{"op","patch.duplicate"},{"name","copy"},{"id","copy"}});
    edit(state,{{"op","node.remove"},{"id","mix"}});
    TEST(active(state)["links"].empty());
    edit(state,{{"op","patch.select"},{"id","main"}});
    TEST(active(state)["links"].size()==7);
    TEST(byId(active(state)["nodes"],"mix").contains("skin"));
    edit(state,{{"op","skin"},{"id","mix"}});
    TEST(!byId(active(state)["nodes"],"mix").contains("skin"));
    validate(state);
    auto minimal=initialState({});
    validate(minimal);
    TEST(active(minimal)["nodes"].size()==3);
}

void mixTests() {
    auto state=initialState(fixture());
    auto& graph=active(state);
    auto set = [&](const string& id, double gain,bool mute=false,double pan=0) {
        edit(state,{{"op","node.set"},{"id",id},{"gainDb",gain},{"pan",pan},{"mute",mute}});
    };
    set("mic",0);set("system",0);
    auto mixer=std::make_unique<Mixer>(48000);
    auto render = [&](Frame mic,Frame sys) {
        validate(state);
        mixer->update(Plan::compile(graph));
        for (int i=0;i<2;++i) {
            std::fill_n(mixer->audio[0],quantum,mic);
            std::fill_n(mixer->audio[1],quantum,sys);
            mixer->render(quantum);
        }
        return mixer->audio[3][quantum-1];
    };
    auto first=render({.25f,-.15f},{.3f,.1f});
    TEST(near(first[0],.55f) && near(first[1],-.05f));
    TEST(mixer->audio[4][20][0]==0);
    set("monitor",-6.0206,false,-1);
    set("system",0,true);
    auto mic=render({.8f,.2f},{.4f,.5f});
    TEST(near(mic[0],.8f) && near(mic[1],.2f));
    TEST(near(mixer->audio[4][55][0],.4f) && near(mixer->audio[4][55][1],0));
    // At 48 kHz a full-strength cable ramps down in 192 samples. Reverse
    // direction mid-ramp across a block boundary without a sample jump.
    auto routeBlock = [&](bool connect,Count frames) {
        edit(state,{{"op",connect ? "connect" : "disconnect"},{"from","mic"},{"to","mix"},{"out","L"},{"in","L"}});
        mixer->update(Plan::compile(graph));
        std::fill_n(mixer->audio[0],frames,Frame{.8f,.2f});
        mixer->render(frames);
    };
    routeBlock(false,96);
    TEST(near(mixer->audio[3][0][0],.8f-.8f/192));
    TEST(near(mixer->audio[3][95][0],.4f));
    routeBlock(true,96);
    TEST(near(mixer->audio[3][0][0],.4f+.8f/192));
    TEST(near(mixer->audio[3][95][0],.8f));
    routeBlock(false,quantum);
    TEST(mixer->audio[3][200][0]==0 && near(mixer->audio[3][200][1],.2f));
    routeBlock(true,quantum);
    set("mix",12);
    auto limited=render({.85f,-.85f},{});
    TEST(limited[0]==1 && limited[1]==-1);
    TEST(mixer->levels(graph)["virtual"]["clipFrames"].get<int>()>=256);
    TEST(mixer->audio[2][99][0]>1);
    set("mix",0);
    edit(state,{{"op","disconnect"},{"from","mic"},{"to","mix"}});
    edit(state,{{"op","connect"},{"from","mic"},{"to","mix"},{"out","R"},{"in","L"}});
    auto crossed=render({-.14f,.5f},{});
    TEST(near(crossed[0],.5f) && near(crossed[1],0));
    auto nan=render({0,NAN},{});
    TEST(nan[0]==0 && nan[1]==0);
    auto prev=mixer->totalFrames.load();
    mixer->render(0);
    mixer->render(quantum+1);
    TEST(prev==mixer->totalFrames.load());
    auto check=initialState({});
    mixer=std::make_unique<Mixer>(48000); // A different patch starts with new meter state.
    edit(check,{{"op","patch.select"},{"id","check"}});
    mixer->update(Plan::compile(active(check)));
    for (int i=0;i<150;++i) mixer->render(quantum);
    TEST(near(mixer->levels(active(check))["meter"]["leftDb"],-26.f,.11f));
}
void bridgeTests() {
    auto fifo=std::make_unique<ClockBridge>();
    fifo->configure(44100,48000,441,480);
    std::array<Frame,441> source{};
    std::array<Frame,480> output{};
    source.fill({.25f,-.25f});
    fifo->push(source.data(),441);
    fifo->pull(output.data(),480);
    TEST(output[0][0]==0 && output[479][1]==0);
    for (int i=0;i<2000;++i) {
        fifo->push(source.data(),441);
        fifo->pull(output.data(),480);
        TEST(near(output[0][0],.25f) && near(output[479][1],-.25f));
    }
    TEST(fifo->underruns==0 && fifo->overruns==0);
    for (int i=0;i<6;++i) fifo->pull(output.data(),480);
    TEST(fifo->underruns>0 && output[479][0]==0);
    for (int i=0;i<100;++i) fifo->push(source.data(),441);
    TEST(fifo->overruns>0);
    fifo->pull(output.data(),480);
    TEST(output.front()[0]==0 && output.back()[0]==0);
    source.fill({.15f,.35f});
    fifo->push(source.data(),441);
    fifo->push(source.data(),441);
    fifo->pull(output.data(),480);
    TEST(near(output.front()[0],.15f) && near(output.back()[1],.35f));
    fifo=std::make_unique<ClockBridge>();
    fifo->configure(48000,48000,256,256);
    source.fill({.5f,.5f});
    for (int i=0;i<16000;++i) {
        // 195 ppm faster input clock.
        fifo->push(source.data(),256+(i%20==0));
        fifo->pull(output.data(),256);
    }
    TEST(fifo->underruns==0 && fifo->overruns==0);
}

void concurrencyTest() {
    PlanMailbox box;
    std::atomic<bool> done{false};
    std::thread writer([&] {
        Plan plan;
        for (int i=1;i<=25000;++i) {
            plan.count = i;
            for (auto& r : plan.routes) r.from=i;
            box.publish(plan);
        }
        done=true;
    });
    bool valid=true;
    int last=0;
    do {
        const Plan& p = box.read();
        valid &= p.count>=last;
        last=p.count;
        for (auto& route : p.routes) valid &= route.from==last;
    } while (!done.load());
    writer.join();
    TEST(valid && box.read().count==25000);
}
struct FakeStream : Stream {
    std::atomic<int>* closed = nullptr;
    ~FakeStream() override { if (closed) ++*closed; }
    void* ctx;
    AudioCallback fn;
    bool running = false;
    void start() override {running=true;}
    void stop() noexcept override {running=false;}
};
struct FakeDriver : Backend {
    std::map<string,FakeStream*> streams;
    std::atomic<int> closed{0};
    string name() const override {return "Test";}
    Devices list() override {return fixture();}
    std::unique_ptr<Stream> open(const Device& d,const StreamOptions&,AudioCallback fn,void* ctx) override {
        auto s=std::make_unique<FakeStream>();
        s->sampleRate=48000; s->blockSize=512;
        s->ctx=ctx;s->fn=fn;
        s->closed=&closed;
        streams[d.id]=s.get();
        return s;
    }
    void pump(const string& id,Frame* data,Count count) {
        auto s=streams.at(id);
        TEST(s->running);
        s->fn(s->ctx,data,count);
    }
};
void engineTests() {
    FakeDriver driver;
    auto state=initialState(fixture());
    auto& graph=active(state);
    auto initial=graph;
    edit(state,{{"op","node.set"},{"id","monitor"},{"mute",false},{"gainDb",0}});
    TEST(sameStreams(initial,graph));
    Engine engine(driver,fixture(),graph);
    engine.start();
    std::array<Frame,512> data{},main{},monitor{};
    auto pump = [&] {
        data.fill({.5f,.25f});
        driver.pump("hw:mic",data.data(),512);
        data.fill({.1f,.3f});
        driver.pump("system",data.data(),512);
        driver.pump("virtual:2",main.data(),512);
        driver.pump("hw:out",monitor.data(),512);
    };
    for (int b=0;b<40;++b) pump();
    TEST(near(main[455][0],.2757f,.0003f));
    TEST(near(main[212][1],.20065f,.0003f));
    TEST(near(monitor[0][0],main[0][0]));
    auto stats=engine.stats(graph);
    TEST(stats["frames"]==40*512 && stats["underruns"]==0 && stats["overruns"]==0);
    edit(state,{{"op","node.set"},{"id","mix"},{"mute",true}});
    engine.update(Plan::compile(graph));
    for (int b=0;b<5;++b) pump();
    TEST(main[500][0]==0 && monitor[10][1]==0);
    TEST(engine.healthy());
    driver.streams.at("hw:mic")->failed=true;
    TEST(!engine.healthy());
    edit(state,{{"op","node.set"},{"id","mic"},{"device","missing"}});
    TEST(!sameStreams(initial,graph));
    fails([&]{Engine bad(driver,fixture(),graph);});
}
void healthTests() {
    auto path = fs::temp_directory_path()/newId();
    {
        Store store(path);
        auto backend = std::make_unique<FakeDriver>();
        auto driver = backend.get();
        Service service(store,true,std::move(backend));
        TEST(service.handle({{"op","start"}})["ok"] == true);
        driver->streams.at("hw:out")->failed.store(true);
        // No UI polls. A failed output must relinquish every capture.
        for (int i=0;i<160 && driver->closed.load()<4;++i)
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
        TEST(driver->closed.load()==4);
        auto state = service.handle({{"op","status"}})["data"];
        TEST(state["running"]==false && !state["warning"].get<string>().empty());
    }
    fs::remove_all(path);
}
}
int main() {
    try {
        modelTests();
        mixTests();
        bridgeTests();
        concurrencyTest();
        engineTests();
        healthTests();
        std::cout << assertions << " checks passed\n";
        return 0;
    } catch (const std::exception& e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
