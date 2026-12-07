// Synthesised sound only: every noise comes from oscillators and filtered noise made
// here, so there are no audio files and nothing to load. The AudioContext is created on
// the first gesture that asks for a sound; if the browser refuses, everything stays quiet.
let context = null;
let master = null;
let noiseBuffer = null;

function ensure() {
  if (context) return true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    context = new AC();
    master = context.createGain();
    master.gain.value = 0.16;
    master.connect(context.destination);
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return true;
  } catch {
    return false;
  }
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ensure()) return;
  try {
    const t = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch { /* sound is decoration, never fatal */ }
}

function noise(dur, vol, filterFreq, slideTo) {
  if (!ensure()) return;
  try {
    const t = context.currentTime;
    const src = context.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = context.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  } catch { /* sound is decoration, never fatal */ }
}

export function createAudio() {
  return {
    /** Boot thump when the ball is struck. */
    kick() {
      tone(140, 0.12, 'sine', 0.9, 55);
      noise(0.06, 0.35, 900);
    },
    /** Short blip for a pass. */
    pass() {
      tone(620, 0.09, 'triangle', 0.4, 880);
    },
    /** A save: glove smack. */
    save() {
      noise(0.12, 0.5, 500, 200);
      tone(110, 0.1, 'sine', 0.5, 70);
    },
    /** Referee's whistle: two blasts for full time, one short for a goal. */
    whistle(long) {
      tone(2350, 0.28, 'square', 0.16);
      if (long) {
        setTimeout(() => tone(2350, 0.28, 'square', 0.16), 360);
        setTimeout(() => tone(2350, 0.5, 'square', 0.16), 760);
      }
    },
    /** The crowd erupts, then settles into a bed that fades. */
    cheer() {
      noise(1.6, 0.55, 800, 1400);
      noise(2.4, 0.3, 500, 900);
      tone(392, 0.5, 'triangle', 0.12, 523);
    },
    /** Click to kick off. */
    click() {
      tone(880, 0.06, 'triangle', 0.25);
    },
  };
}
