"use client";

const SOUND_MUTED_STORAGE_KEY = "trustfix_notification_sound_muted";

let sharedAudioContext: AudioContext | null = null;
let lastPlayedAt = 0;
const muteListeners = new Set<() => void>();

export function subscribeNotificationSoundMuted(listener: () => void): () => void {
  muteListeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      muteListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOUND_MUTED_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    muteListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function getNotificationSoundMutedServerSnapshot(): boolean {
  return false;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;

  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

/**
 * Kiểm tra người dùng có đang tắt âm thông báo hay không.
 */
export function isNotificationSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_MUTED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Lưu tùy chọn bật/tắt âm thông báo vào localStorage.
 */
export function setNotificationSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_MUTED_STORAGE_KEY, String(muted));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
  for (const listener of muteListeners) {
    listener();
  }
}

/**
 * Mở khóa AudioContext sau tương tác đầu tiên của người dùng để sự kiện Socket nền phát được âm thanh.
 */
export function unlockNotificationAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Bỏ qua khi trình duyệt chưa cho phép khởi tạo AudioContext
  }
}

function scheduleTone(
  ctx: AudioContext,
  frequencyHz: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
): void {
  const startAt = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(frequencyHz, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.02);
}

/**
 * Phát âm thanh chuông nhẹ hai nốt (A5 -> E6) khi có thông báo mới.
 */
export function playNotificationSound(force = false): void {
  if (typeof window === "undefined") return;
  if (!force && isNotificationSoundMuted()) return;

  const now = Date.now();
  if (!force && now - lastPlayedAt < 350) return;
  lastPlayedAt = now;

  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    const triggerNotes = () => {
      scheduleTone(ctx, 880, 0, 0.16, 0.07);
      scheduleTone(ctx, 1318.51, 0.09, 0.24, 0.08);
    };

    if (ctx.state === "suspended") {
      void ctx
        .resume()
        .then(triggerNotes)
        .catch(() => {});
      return;
    }

    triggerNotes();
  } catch {
    // Trình duyệt có thể chặn autoplay âm thanh trước khi người dùng tương tác
  }
}
