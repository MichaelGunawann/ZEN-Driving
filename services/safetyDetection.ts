export const SAFETY_LIMITS = {
  overspeedLimitKmh: 100,
  overspeedDurationMs: 2000,
  aggressiveDeltaKmh: 20,
  aggressiveWindowMs: 2000,
  aggressiveCountLimit: 2,
  aggressivePeriodMs: 90 * 1000,
  aggressiveRetriggerMs: 5 * 60 * 1000,
} as const;

export type SafetyDetectionEvent = 'overspeeding' | 'aggressive';

export type SafetyDetectionResult = {
  events: SafetyDetectionEvent[];
  overspeedingActive: boolean;
};

type SpeedSample = {
  speed: number;
  ts: number;
};

export function createSafetyDetector() {
  let overspeedStart: number | null = null;
  let overspeedFired = false;
  let speedHistory: SpeedSample[] = [];
  let rapidChangeTimes: number[] = [];
  let aggressiveLastFiredAt = 0;

  const reset = () => {
    overspeedStart = null;
    overspeedFired = false;
    speedHistory = [];
    rapidChangeTimes = [];
    aggressiveLastFiredAt = 0;
  };

  const update = (speedKmh: number, timestamp = Date.now()): SafetyDetectionResult => {
    const events: SafetyDetectionEvent[] = [];
    const speed = Math.max(0, Number.isFinite(speedKmh) ? speedKmh : 0);

    if (speed > SAFETY_LIMITS.overspeedLimitKmh) {
      if (overspeedStart === null) {
        overspeedStart = timestamp;
        overspeedFired = false;
      } else if (
        !overspeedFired &&
        timestamp - overspeedStart >= SAFETY_LIMITS.overspeedDurationMs
      ) {
        events.push('overspeeding');
        overspeedFired = true;
      }
    } else {
      overspeedStart = null;
      overspeedFired = false;
    }

    speedHistory.push({ speed, ts: timestamp });
    speedHistory = speedHistory.filter((item) =>
      timestamp - item.ts <= SAFETY_LIMITS.aggressiveWindowMs);

    if (speedHistory.length >= 2) {
      const speeds = speedHistory.map((item) => item.speed);
      const speedDelta = Math.max(...speeds) - Math.min(...speeds);
      if (speedDelta >= SAFETY_LIMITS.aggressiveDeltaKmh) {
        const lastRapidChange = rapidChangeTimes[rapidChangeTimes.length - 1] ?? 0;
        if (timestamp - lastRapidChange > SAFETY_LIMITS.aggressiveWindowMs) {
          rapidChangeTimes.push(timestamp);
        }

        rapidChangeTimes = rapidChangeTimes.filter((item) =>
          timestamp - item <= SAFETY_LIMITS.aggressivePeriodMs);

        const firstTriggerReady =
          aggressiveLastFiredAt === 0 &&
          rapidChangeTimes.length >= SAFETY_LIMITS.aggressiveCountLimit;
        const retriggerReady =
          aggressiveLastFiredAt > 0 &&
          timestamp - aggressiveLastFiredAt >= SAFETY_LIMITS.aggressiveRetriggerMs;

        if (firstTriggerReady || retriggerReady) {
          events.push('aggressive');
          aggressiveLastFiredAt = timestamp;
          rapidChangeTimes = [];
        }
      }
    }

    return {
      events,
      overspeedingActive: speed > SAFETY_LIMITS.overspeedLimitKmh,
    };
  };

  return { reset, update };
}
