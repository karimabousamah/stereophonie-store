/* ADMIN V93 — Personal administrator order alert preferences */

const prefix = "st-admin-new-orders-v56";

export const ORDER_ALERT_PREFERENCES_EVENT =
  "st-admin-order-alert-preferences-change";

export type OrderAlertPreferences = {
  soundEnabled: boolean;
  volume: number;
  repeat: boolean;
  desktop: boolean;
};

export const defaultOrderAlertPreferences: OrderAlertPreferences = {
  soundEnabled: false,
  volume: 100,
  repeat: true,
  desktop: true,
};

function keys(viewerId: string) {
  return {
    sound: `${prefix}-sound-${viewerId}`,
    volume: `${prefix}-volume-${viewerId}`,
    repeat: `${prefix}-repeat-${viewerId}`,
    desktop: `${prefix}-desktop-${viewerId}`,
  };
}

export function readOrderAlertPreferences(
  viewerId: string,
): OrderAlertPreferences {
  const defaults = { ...defaultOrderAlertPreferences };

  if (typeof window === "undefined" || !viewerId) {
    return defaults;
  }

  try {
    const names = keys(viewerId);
    const storage = window.localStorage;
    const rawVolume = storage.getItem(names.volume);
    const numericVolume =
      rawVolume === null ? 100 : Number(rawVolume);

    return {
      soundEnabled: storage.getItem(names.sound) === "1",
      volume: Number.isFinite(numericVolume)
        ? Math.max(0, Math.min(100, numericVolume))
        : 100,
      repeat: storage.getItem(names.repeat) !== "0",
      desktop: storage.getItem(names.desktop) !== "0",
    };
  } catch {
    return defaults;
  }
}

export function saveOrderAlertPreferences(
  viewerId: string,
  values: OrderAlertPreferences,
) {
  if (!viewerId) {
    throw new Error("Administrator identity is unavailable.");
  }

  const names = keys(viewerId);
  const storage = window.localStorage;

  storage.setItem(names.sound, values.soundEnabled ? "1" : "0");
  storage.setItem(names.volume, String(values.volume));
  storage.setItem(names.repeat, values.repeat ? "1" : "0");
  storage.setItem(names.desktop, values.desktop ? "1" : "0");

  notifyOrderAlertPreferences(viewerId);
}

export function notifyOrderAlertPreferences(viewerId: string) {
  window.dispatchEvent(
    new CustomEvent(ORDER_ALERT_PREFERENCES_EVENT, {
      detail: viewerId,
    })
  );
}

export function matchesOrderAlertStorageKey(
  viewerId: string,
  key: string | null,
) {
  return key === null ||
    Object.values(keys(viewerId)).includes(key);
}


// One audio context per browser document.
// The real alert and Settings sound test share it.

let sharedOrderAudioContext: AudioContext | null = null;

export function getOrderAlertAudioContext(): AudioContext {
  type AudioWindow = Window & {
    webkitAudioContext?: typeof AudioContext;
  };

  const Audio =
    window.AudioContext ||
    (window as AudioWindow).webkitAudioContext;

  if (!Audio) {
    throw new Error("Audio playback is unsupported.");
  }

  if (
    !sharedOrderAudioContext ||
    sharedOrderAudioContext.state === "closed"
  ) {
    sharedOrderAudioContext = new Audio();
  }

  return sharedOrderAudioContext;
}

export function playGentleChime(
  existingContext: AudioContext | null = null,
  level = 100,
  onEnded?: () => void,
): boolean {
  const normalized = Math.max(
    0, Math.min(100, Number.isFinite(level) ? level : 100)
  );

  if (normalized === 0) return false;

  try {
    const context =
      existingContext ?? getOrderAlertAudioContext();

    // Never queue multiple sounds into a suspended context.
    if (context.state !== "running") return false;

    const start = context.currentTime + 0.025;
    const frequencies = [659.25, 880];

    for (const [index, frequency] of frequencies.entries()) {
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      const time = start + index * 0.15;

      oscillator.type = "sine";
      oscillator.frequency.value = frequency;

      volume.gain.setValueAtTime(0.0001, time);

      // Preserve the approved two-tone melody.
      // Sustain its audible portion before fading.
      const peak = 0.96 * normalized / 100;

      volume.gain.exponentialRampToValueAtTime(
        peak,
        time + 0.025
      );

      volume.gain.setValueAtTime(
        peak,
        time + 0.105
      );

      volume.gain.exponentialRampToValueAtTime(
        0.035 * normalized / 100,
        time + 0.15
      );

      volume.gain.exponentialRampToValueAtTime(
        0.0001,
        time + 0.33
      );

      oscillator.connect(volume);
      volume.connect(context.destination);

      oscillator.onended = () => {
        oscillator.disconnect();
        volume.disconnect();

        if (index === frequencies.length - 1) {
          onEnded?.();
        }
      };

      oscillator.start(time);
      oscillator.stop(time + 0.35);
    }

    return true;

  } catch (error) {
    console.warn("Order alert sound failed:", error);
    return false;
  }
}

export async function testOrderAlertSound(level: number) {
  if (!Number.isFinite(level) || level <= 0) {
    throw new Error("Increase the notification volume first.");
  }

  // Called directly from the administrator's click gesture.
  const context = getOrderAlertAudioContext();

  if (context.state !== "running") {
    const resume = context.resume();

    let timer: number | undefined;

    try {
      await Promise.race([
        resume,
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => {
            reject(new Error(
              "Audio is blocked. Check Safari audio permissions."
            ));
          }, 2500);
        }),
      ]);
    } finally {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    }
  }

  if (context.state !== "running") {
    throw new Error("The browser audio context is not running.");
  }

  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error(
        "Audio playback did not complete."
      ));
    }, 2500);

    const scheduled = playGentleChime(
      context,
      level,
      () => {
        window.clearTimeout(timeout);

        if (context.state !== "running") {
          reject(new Error("Audio playback was interrupted."));
        } else {
          resolve();
        }
      }
    );

    if (!scheduled) {
      window.clearTimeout(timeout);
      reject(new Error("Unable to start notification sound."));
    }
  });
}
