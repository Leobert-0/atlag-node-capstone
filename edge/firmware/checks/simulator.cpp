// Browser and workstation adapter for one isolated, synthetic deployment.
#include "../core/monitor.hpp"
using namespace atlag;

static Monitor monitor(Settings{50});
static Decision result{};

extern "C" {
__attribute__((export_name("reset"))) void reset() {
    monitor = Monitor(Settings{50});
}

__attribute__((export_name("configure"))) bool configure(double reference, double warning,
        double critical, double rise, double critical_rise, bool new_deployment) {
    if (!new_deployment) return monitor.set_thresholds(warning, critical, rise, critical_rise);
    Monitor fresh(Settings{reference});
    if (!fresh.set_thresholds(warning, critical, rise, critical_rise)) return false;
    monitor = fresh;
    return true;
}

__attribute__((export_name("sample"))) int sample(unsigned seconds, double cm, int image,
                                                 double confidence, double volts) {
    Sample input{};
    input.epoch_s = seconds;
    if (cm >= 0) input.level_cm = cm;
    input.resting_v = volts;
    input.blockage = image == 1 ? Blockage::clear : image == 2 ? Blockage::partial :
                     image == 3 ? Blockage::severe : Blockage::unavailable;
    if (image != 0) input.confidence = confidence;
    const auto decision = monitor.observe(input);
    if (!decision) return 0;
    result = *decision;
    return 1;
}

__attribute__((export_name("state"))) int state() { return static_cast<int>(result.state); }
__attribute__((export_name("alert"))) int alert() { return result.alert ? static_cast<int>(*result.alert) : -1; }
__attribute__((export_name("image"))) int image() { return static_cast<int>(result.usable_blockage); }
__attribute__((export_name("rate"))) double rate() { return result.rate_cm15.value_or(__builtin_nan("")); }
__attribute__((export_name("interval"))) unsigned interval() { return result.next_min; }
__attribute__((export_name("degraded"))) bool degraded() { return result.degraded.value_or(false); }
__attribute__((export_name("send"))) bool send() { return result.delivery == Delivery::send; }
}
