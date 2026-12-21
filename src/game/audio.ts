// Procedural beeps. No audio files to download, and a little pitch wobble
// keeps repeated footsteps and clicks from sounding identical.

const MUTE_KEY = "streetflo-muted";

let ctx: AudioContext | null = null;
let muted = localStorage.getItem(MUTE_KEY) === "1";

function audio(): AudioContext | null {
    if (muted) return null;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!ctx) ctx = new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

function tone(freq: number, duration: number, type: OscillatorType, gain: number, slide = 0) {
    const ac = audio();
    if (!ac) return;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    const wobble = 1 + (Math.random() * 0.08 - 0.04);
    osc.type = type;
    osc.frequency.setValueAtTime(freq * wobble, ac.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, (freq + slide) * wobble), ac.currentTime + duration);
    amp.gain.setValueAtTime(gain, ac.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration);
}

export function isMuted(): boolean {
    return muted;
}

export function setMuted(next: boolean) {
    muted = next;
    localStorage.setItem(MUTE_KEY, next ? "1" : "0");
}

export function unlockAudio() {
    audio();
}

export const sfx = {
    click() { tone(520, 0.08, "square", 0.04); },
    step() { tone(180, 0.05, "triangle", 0.025); },
    pickup() { tone(660, 0.12, "square", 0.05, 220); },
    coin() { tone(880, 0.16, "square", 0.05, 240); },
    hammer() { tone(140, 0.1, "sawtooth", 0.05, -40); },
    alert() { tone(240, 0.18, "square", 0.05, -80); },
    win() {
        tone(523, 0.12, "square", 0.05);
        window.setTimeout(() => tone(659, 0.12, "square", 0.05), 120);
        window.setTimeout(() => tone(784, 0.2, "square", 0.05), 240);
    },
    lose() { tone(196, 0.35, "triangle", 0.06, -60); },
};
