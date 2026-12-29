#include "audio/mixer.hpp"
#include <cmath>
#include <iostream>
#include <memory>
#include <numbers>
using namespace patch;

// Feed only memory buffers. Never send the high-frequency test signal to a device.
static double relativeDb(int srcRate,int dstRate,double frequency) {
    auto fifo=std::make_unique<ClockBridge>();
    const int inputSize=srcRate/100, outputSize=dstRate/100;
    fifo->configure(srcRate,dstRate,inputSize,outputSize);
    std::vector<Frame> input(inputSize),output(outputSize);
    double energy=0;
    int count=0;
    for (int b=0;b<110;b++) {
        for (int i=0;i<inputSize;++i) {
            float s=float(std::sin(2*std::numbers::pi*frequency*(b*inputSize+i)/srcRate));
            input[i]={s,-s};
        }
        fifo->push(input.data(),inputSize);
        fifo->pull(output.data(),outputSize);
        if (b>=10) {
            for(auto frame:output) energy += double(frame[0])*frame[0];
            count+=outputSize;
        }
    }
    require(fifo->underruns.load()==0 && fifo->overruns.load()==0,"xrun");
    return 10*std::log10(energy/count*2);
}
int main() {
    for (int rate : {44100,48000,96000}) {
        for (int frequency : {1000,16000,20000,25000,30000,36000}) {
            if (frequency>=rate/2) continue;
            auto db = relativeDb(rate,48000,frequency);
            std::cout<<rate<<" -> 48000 @ "<<frequency<<" Hz: "<<db<<" dB\n";
            if (frequency<=20000 && !(std::abs(db)<.1)) return 1;
            if (frequency>=25000 && !(db<-65)) return 1;
        }
    }
}
