// Map the firmware adapter's enums to the existing wire vocabulary.
const conditions = ["UNDETERMINED", "NORMAL", "MAINTENANCE_ALERT", "WARNING", "CRITICAL"];
const images = [null, "CLEAR", "PARTIAL", "SEVERE"];

export function sample(core, previous, input, elapsed) {
  const minute = previous ? previous.minute + elapsed : 0;
  const { level_cm, blockage, conf, batt_v, connected } = input;
  if (!core.sample(minute * 60, level_cm ?? -1, images.indexOf(blockage), conf, batt_v))
    throw new Error("Sample rejected by firmware");
  const rate = core.rate();
  const queued = previous?.queued ?? 0;
  const sent = connected && core.send() ? queued + 1 : 0;
  return {
    ...input, minute, state: conditions[core.state()], alert: conditions[core.alert()] ?? null,
    usable: images[core.image()], rate_cm15: Number.isNaN(rate) ? null : rate,
    next_min: core.interval(), degraded: Boolean(core.degraded()), queued: queued + 1 - sent, sent,
  };
}
