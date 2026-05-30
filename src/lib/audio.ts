/**
 * Premium UI Sound System — 2026 Edition
 * Minimal, soft, organic, and ultra-high-end spatialized.
 * Fully offline, lightweight, and engineered with automatic audio environment activation.
 */

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let compressor: DynamicsCompressorNode | null = null;

/**
 * Robustly retrieves or instantiates the AudioContext.
 * Automatically handles browser prefixes and ensures any suspended state is addressed.
 */
function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  
  // Attempt to resume if suspended (iOS/Safari requirement)
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch((err) => {
      console.warn("Could not resume AudioContext:", err);
    });
  }
  return audioCtx;
}

/**
 * Single, unified audio destination pipeline: masterGain -> compressor -> destination
 * Provides dynamic squeeze for a polished, finished acoustic response.
 */
function getAudioEngine(): { ctx: AudioContext; masterGain: GainNode } | null {
  const ctx = getAudioContext();
  if (!ctx) return null;

  try {
    if (!masterGain || !compressor) {
      masterGain = ctx.createGain();
      // Set initial master gain
      masterGain.gain.setValueAtTime(0.9, ctx.currentTime);

      // Light dynamics compressor for a premium, unified finish
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-24, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(2.5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.12, ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
    }
    return { ctx, masterGain };
  } catch (e) {
    console.warn("Failed to initialize audio chain:", e);
    return null;
  }
}

// Global user-gesture interaction triggers to proactively warm and unlock the Context
if (typeof window !== "undefined") {
  const unlockAudioContext = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().then(() => {
        console.log("🔊 EduGrade AudioContext successfully warm-started via user interaction.");
        
        // Populate master gain and compressor immediately
        getAudioEngine();

        // Remove event listeners once fully running
        window.removeEventListener("click", unlockAudioContext);
        window.removeEventListener("mousedown", unlockAudioContext);
        window.removeEventListener("keydown", unlockAudioContext);
        window.removeEventListener("touchstart", unlockAudioContext);
      }).catch((err) => {
        console.warn("Failed warming audio engine:", err);
      });
    }
  };

  window.addEventListener("click", unlockAudioContext);
  window.addEventListener("mousedown", unlockAudioContext);
  window.addEventListener("keydown", unlockAudioContext);
  window.addEventListener("touchstart", unlockAudioContext);
}

export const playSound = {
  /**
   * Played when an analysis or grading process starts.
   * Sound design: Scan Trigger — Haptic cristallin.
   * Impulsion 1 kHz (35ms) + tic cristallin 4 kHz (15ms).
   */
  start: () => {
    try {
      const engine = getAudioEngine();
      if (!engine) return;

      const { ctx, masterGain: bus } = engine;
      const now = ctx.currentTime;

      // 1. Primary Impulse (sine 1000 Hz, 35ms)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(1000, now);
      
      osc1.connect(gain1);
      gain1.connect(bus);

      gain1.gain.setValueAtTime(0.0001, now);
      gain1.gain.exponentialRampToValueAtTime(0.14, now + 0.003);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      
      osc1.start(now);
      osc1.stop(now + 0.035);

      // 2. Crystalline haptic click (sine 4 kHz, 15ms)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(4000, now);

      osc2.connect(gain2);
      gain2.connect(bus);

      gain2.gain.setValueAtTime(0.0001, now);
      gain2.gain.exponentialRampToValueAtTime(0.03, now + 0.001);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.015);

      osc2.start(now);
      osc2.stop(now + 0.015);
    } catch (e) {
      console.warn("Audio start exception ignored:", e);
    }
  },

  /**
   * Played when a single paper is corrected successfully.
   * Sound design: Analysis Success — Triade arpégée cristalline.
   * La5 (880Hz) → Mi6 (1318.5Hz) → La6 (1760Hz) + harmoniques triangle + delay-réverb.
   */
  successSingle: () => {
    try {
      const engine = getAudioEngine();
      if (!engine) return;

      const { ctx, masterGain: bus } = engine;
      const now = ctx.currentTime;

      // Local dry/wet mix bus + reverb feedback delay line
      const mixBus = ctx.createGain();
      mixBus.gain.setValueAtTime(1, now);

      const dry = ctx.createGain();
      dry.gain.setValueAtTime(0.95, now);

      const wet = ctx.createGain();
      wet.gain.setValueAtTime(0.35, now);

      const d1 = ctx.createDelay();
      d1.delayTime.setValueAtTime(0.045, now);

      const d2 = ctx.createDelay();
      d2.delayTime.setValueAtTime(0.095, now);

      const fb = ctx.createGain();
      fb.gain.setValueAtTime(0.35, now);

      // Link mix buses to master audio gain
      mixBus.connect(dry);
      dry.connect(bus);

      mixBus.connect(wet);
      wet.connect(d1);
      d1.connect(d2);
      d2.connect(fb);
      fb.connect(d1); // delay feedback loop
      d2.connect(bus);

      const playNote = (freq: number, start: number, dur: number, vol: number) => {
        // Main sine oscillator
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(freq, now + start);
        
        o.connect(g);
        g.connect(mixBus);

        g.gain.setValueAtTime(0.0001, now + start);
        g.gain.exponentialRampToValueAtTime(vol, now + start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        
        o.start(now + start);
        o.stop(now + start + dur);

        // Soft harmonic (octave, triangle)
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o2.type = "triangle";
        o2.frequency.setValueAtTime(freq * 2, now + start);
        
        o2.connect(g2);
        g2.connect(mixBus);

        g2.gain.setValueAtTime(0.0001, now + start);
        g2.gain.exponentialRampToValueAtTime(vol * 0.15, now + start + 0.02);
        g2.gain.exponentialRampToValueAtTime(0.001, now + start + dur * 0.8);
        
        o2.start(now + start);
        o2.stop(now + start + dur);
      };

      // Triade La5 → Mi6 → La6
      playNote(880, 0, 0.7, 0.07);
      playNote(1318.5, 0.08, 0.75, 0.07);
      playNote(1760, 0.16, 0.9, 0.055);
    } catch (e) {
      console.warn("Audio successSingle exception ignored:", e);
    }
  },

  /* --- SYNTHÈSE COMPLÉTÉE DE successBatch --- */
  successBatch: (params: {
    baseFreq?: number;
    spacing?: number;
    noteDur?: number;
    harmonic?: number;
    dry?: number;
    wet?: number;
    shimmerVol?: number;
  } = {}) => {
    try {
      const engine = getAudioEngine();
      if (!engine) return;
      const { ctx, masterGain: bus } = engine;
      const now = ctx.currentTime;

      // --- VOS RÉGLAGES EXACTS (CAPTURED) ---
      const defaultParams = {
        baseFreq: 522,       // Fréquence de Base
        spacing: 0.090,      // Espacement de l'Arpège (90ms)
        noteDur: 0.550,      // Durée des Notes (550ms)
        harmonic: 0.46,      // Volume Harmonique
        wet: 0.20,           // Mix Réverbération/Effet (20%)
        dry: 0.90,           // Équilibre automatique (1.0 - wet * 0.5)
        shimmerVol: 0.00     // Intensité Shimmer (0%)
      };

      const base = params.baseFreq !== undefined ? params.baseFreq : defaultParams.baseFreq;
      const spacing = params.spacing !== undefined ? params.spacing : defaultParams.spacing;
      const duration = params.noteDur !== undefined ? params.noteDur : defaultParams.noteDur;
      const harmonic = params.harmonic !== undefined ? params.harmonic : defaultParams.harmonic;
      const wetVal = params.wet !== undefined ? params.wet : defaultParams.wet;
      const dryVal = params.dry !== undefined ? params.dry : defaultParams.dry;
      const shimmerVolVal = params.shimmerVol !== undefined ? params.shimmerVol : defaultParams.shimmerVol;

      // Routing & Mixage (Sound Forge Architecture)
      const mixBus = ctx.createGain(); 
      mixBus.gain.setValueAtTime(1, now);
      
      const dry = ctx.createGain(); 
      dry.gain.setValueAtTime(dryVal, now);
      
      const wet = ctx.createGain(); 
      wet.gain.setValueAtTime(wetVal, now);
      
      const d1 = ctx.createDelay(); 
      d1.delayTime.setValueAtTime(0.045, now);
      
      const d2 = ctx.createDelay(); 
      d2.delayTime.setValueAtTime(0.095, now);
      
      const fb = ctx.createGain(); 
      fb.gain.setValueAtTime(0.35, now);
      
      const air = ctx.createBiquadFilter();
      air.type = "highshelf"; 
      air.frequency.setValueAtTime(6000, now); 
      air.gain.setValueAtTime(4, now);

      mixBus.connect(dry); 
      dry.connect(bus);
      
      mixBus.connect(wet); 
      wet.connect(d1); 
      d1.connect(d2);
      
      d2.connect(fb); 
      fb.connect(d1); 
      d2.connect(air); 
      air.connect(bus);

      // 1. Swell d'attaque (80ms)
      const swell = ctx.createOscillator();
      const swellFilter = ctx.createBiquadFilter();
      const swellGain = ctx.createGain();
      
      swell.type = "triangle";
      swell.frequency.setValueAtTime(330, now);
      swell.frequency.exponentialRampToValueAtTime(660, now + 0.080);
      
      swellFilter.type = "lowpass"; 
      swellFilter.frequency.setValueAtTime(3000, now);
      
      swellGain.gain.setValueAtTime(0, now);
      swellGain.gain.linearRampToValueAtTime(0.4, now + 0.020);
      swellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.080);
      
      swell.connect(swellFilter); 
      swellFilter.connect(swellGain); 
      swellGain.connect(mixBus);
      
      swell.start(now); 
      swell.stop(now + 0.080);

      // 2. Arpège dynamique
      const ratios = [1.0, 1.25, 1.5, 2.0];
      ratios.forEach((ratio, i) => {
        const noteTime = now + (i * spacing);
        const freq = base * ratio;

        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, noteTime);

        const harmOsc = ctx.createOscillator();
        const harmGain = ctx.createGain();
        harmOsc.type = "triangle";
        harmOsc.frequency.setValueAtTime(freq * 2, noteTime);
        harmGain.gain.setValueAtTime(harmonic, noteTime);

        const noteGain = ctx.createGain();
        noteGain.gain.setValueAtTime(0, noteTime);
        noteGain.gain.linearRampToValueAtTime(0.25, noteTime + 0.010);
        noteGain.gain.exponentialRampToValueAtTime(0.001, noteTime + duration);

        osc.connect(noteGain); 
        harmOsc.connect(harmGain); 
        harmGain.connect(noteGain);
        noteGain.connect(mixBus);
        
        osc.start(noteTime); 
        harmOsc.start(noteTime);
        osc.stop(noteTime + duration); 
        harmOsc.stop(noteTime + duration);
      });

      // 3. Accord plaqué (Warm Chord)
      const chordTime = now + 0.280;
      const chordDur = 1.200;
      const chordRatios = [1.0, 1.25, 1.5, 1.875];
      chordRatios.forEach((ratio) => {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(base * 0.5 * ratio, chordTime);
        
        const warmFilter = ctx.createBiquadFilter();
        warmFilter.type = "lowpass"; 
        warmFilter.frequency.setValueAtTime(1000, chordTime);
        warmFilter.frequency.exponentialRampToValueAtTime(250, chordTime + chordDur);
        
        const oscGain = ctx.createGain();
        oscGain.gain.setValueAtTime(0, chordTime);
        oscGain.gain.linearRampToValueAtTime(0.12, chordTime + 0.150);
        oscGain.gain.exponentialRampToValueAtTime(0.001, chordTime + chordDur);
        
        osc.connect(warmFilter); 
        warmFilter.connect(oscGain); 
        oscGain.connect(mixBus);
        
        osc.start(chordTime); 
        osc.stop(chordTime + chordDur);
      });

      // 4. Scintillement Shimmer
      if (shimmerVolVal > 0) {
        const shimTime = now + 0.150;
        const shimDur = 1.5;
        
        const shimOsc = ctx.createOscillator();
        const shimFilter = ctx.createBiquadFilter();
        const shimGain = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();

        shimOsc.type = "sine";
        shimOsc.frequency.setValueAtTime(3520, shimTime);

        lfo.frequency.setValueAtTime(8, shimTime);
        lfoGain.gain.setValueAtTime(15, shimTime);
        
        shimFilter.type = "lowpass";
        shimFilter.frequency.setValueAtTime(5000, shimTime);

        shimGain.gain.setValueAtTime(0, shimTime);
        shimGain.gain.linearRampToValueAtTime(shimmerVolVal, shimTime + 0.1);
        shimGain.gain.exponentialRampToValueAtTime(0.001, shimTime + shimDur);

        lfo.connect(lfoGain);
        lfoGain.connect(shimOsc.frequency);
        shimOsc.connect(shimFilter);
        shimFilter.connect(shimGain);
        shimGain.connect(mixBus);

        lfo.start(shimTime);
        shimOsc.start(shimTime);
        lfo.stop(shimTime + shimDur);
        shimOsc.stop(shimTime + shimDur);
      }

    } catch (e) {
      console.warn("Audio successBatch exception ignored:", e);
    }
  },

  /**
   * Played when an error or alert occurs.
   * Sound design: Analysis Error — Double toc haptique.
   * Sub 145→87 Hz + click tactile 2.2 kHz, filtré passe-bas.
   */
  error: () => {
    try {
      const engine = getAudioEngine();
      if (!engine) return;

      const { ctx, masterGain: bus } = engine;
      const now = ctx.currentTime;

      // Local bus + lowpass filter to soften transitions
      const errorBus = ctx.createGain();
      errorBus.gain.setValueAtTime(1, now);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(400, now);
      lp.Q.setValueAtTime(0.7, now);

      errorBus.connect(lp);
      lp.connect(bus);

      const tap = (freq: number, start: number, vol: number) => {
        // Sub low-frequency body (sine 145 -> 87 Hz)
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(freq, now + start);
        o.frequency.exponentialRampToValueAtTime(freq * 0.6, now + start + 0.08);
        
        o.connect(g);
        g.connect(errorBus);

        g.gain.setValueAtTime(0.0001, now + start);
        g.gain.exponentialRampToValueAtTime(vol, now + start + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, now + start + 0.1);
        
        o.start(now + start);
        o.stop(now + start + 0.12);

        // Tactile ultra-brief high click (triangle 2.2 kHz)
        const c = ctx.createOscillator();
        const cg = ctx.createGain();
        c.type = "triangle";
        c.frequency.setValueAtTime(2200, now + start);
        
        c.connect(cg);
        cg.connect(bus); // direct to bypass the low-pass filter

        cg.gain.setValueAtTime(0.0001, now + start);
        cg.gain.exponentialRampToValueAtTime(0.018, now + start + 0.002);
        cg.gain.exponentialRampToValueAtTime(0.001, now + start + 0.025);
        
        c.start(now + start);
        c.stop(now + start + 0.03);
      };

      // Asymmetric double tap spacing for an organic haptic pattern
      tap(145, 0, 0.16);
      tap(118, 0.085, 0.14);
    } catch (e) {
      console.warn("Audio error exception ignored:", e);
    }
  },
};
