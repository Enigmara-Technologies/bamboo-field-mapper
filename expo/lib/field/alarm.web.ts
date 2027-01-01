export type AlertsState = "granted" | "ask" | "denied" | "missing";

// The browser has no notification sound of its own here: play short tones instead.
function tones(frequencies: number[]) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    frequencies.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = f;
      gain.gain.value = 0.2;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.3);
      osc.stop(ctx.currentTime + i * 0.3 + 0.22);
    });
    setTimeout(() => void ctx.close(), frequencies.length * 300 + 300);
  } catch {
    // No sound: the question on screen is still shown.
  }
}

export const ADMIN_CHANNEL = "admin-activity";
export function prepareAlerts() {}
export async function alertsState(): Promise<AlertsState> {
  return "missing";
}
export async function askAlerts(): Promise<boolean> {
  return false;
}
export function ring(_title: string, _body: string) {
  tones([880, 1175, 880, 1175]);
}
export function chime(_title: string, _body: string) {
  tones([784, 1047]);
}
