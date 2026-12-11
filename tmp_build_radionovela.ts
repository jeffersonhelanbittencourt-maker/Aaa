import { GoogleGenAI, Modality } from "@google/genai";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

const OUT_DIR = path.resolve("public/audio");
const CACHE_DIR = "/tmp/novela_turns_v1";
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(CACHE_DIR, { recursive: true });

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const SR = 24000;

type CastRole =
  | "LOCUTOR"
  | "NARRADOR"
  | "MATEUS"
  | "HELENA"
  | "BISPO_SERGIO"
  | "DONA_MARTA"
  | "SOFIA"
  | "IRMAO_LUCAS";

const VOICE_MAP: Record<CastRole, { voiceName: string; styleHint: string }> = {
  LOCUTOR: {
    voiceName: "Charon",
    styleHint: "Locutor clássico e sereno de rádio FM brasileira",
  },
  NARRADOR: {
    voiceName: "pt-br-assistant-11",
    styleHint: "Narrador clássico de radionovela antiga brasileira, voz grave, calma e envolvente",
  },
  MATEUS: {
    voiceName: "pt-br-csagent-6",
    styleHint: "Ator brasileiro de radionovela interpretando um pai de família trabalhador, humano e sincero",
  },
  HELENA: {
    voiceName: "pt-br-advisor-12",
    styleHint: "Atriz brasileira de radionovela com voz terna, firme e acolhedora",
  },
  BISPO_SERGIO: {
    voiceName: "pt-br-concierge-10",
    styleHint: "Senhor experiente e bondoso de voz serena e paternal",
  },
  DONA_MARTA: {
    voiceName: "pt-br-concierge-8",
    styleHint: "Senhora gentil e sábia da vizinhança, voz madura, clara e afetuosa",
  },
  SOFIA: {
    voiceName: "pt-br-podcaster-4",
    styleHint: "Jovem filha esperançosa e sensível, voz natural e expressiva",
  },
  IRMAO_LUCAS: {
    voiceName: "pt-br-advisor-10",
    styleHint: "Irmão mais velho reservado e emocionado, voz madura e natural",
  },
};

type AmbientBed =
  | "none"
  | "rain"
  | "clock"
  | "heartbeat"
  | "night_street"
  | "morning_birds"
  | "chapel_organ";

type FoleyEvent =
  | "opening_theme"
  | "closing_theme"
  | "organ_bridge"
  | "door_knock"
  | "door_open"
  | "footsteps_wood"
  | "footsteps_street"
  | "pages_turn"
  | "teacup"
  | "clock_chime"
  | "thunder_soft"
  | "heartbeat_sting";

type ScriptStep =
  | { type: "ambience"; bed: AmbientBed }
  | { type: "sfx"; sfx: FoleyEvent }
  | { type: "pause"; seconds: number }
  | { type: "line"; speaker: CastRole; text: string };

interface EpisodeSpec {
  id: string;
  episodeNumber: number;
  title: string;
  subtitle: string;
  filenameSlug: string;
  steps: ScriptStep[];
}

// =========================================================================
// PROCEDURAL VINTAGE RADIONOVELA FOLEY & AMBIENCE ENGINE (24kHz PCM)
// =========================================================================

function makeNoiseGenerator(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function synthFoley(sfx: FoleyEvent): Float32Array {
  const rand = makeNoiseGenerator(sfx.length * 7919);

  if (sfx === "door_knock") {
    const dur = 1.75;
    const out = new Float32Array(Math.floor(dur * SR));
    const knocks = [0.18, 0.46, 0.75, 1.04];
    for (const kt of knocks) {
      const start = Math.floor(kt * SR);
      const len = Math.floor(0.24 * SR);
      for (let i = 0; i < len && start + i < out.length; i++) {
        const t = i / SR;
        const thud =
          Math.sin(2 * Math.PI * 125 * t * Math.exp(-t * 8)) * Math.exp(-t * 28) * 0.52 +
          Math.sin(2 * Math.PI * 245 * t) * Math.exp(-t * 42) * 0.32 +
          rand() * Math.exp(-t * 65) * 0.28;
        out[start + i] += thud;
      }
    }
    return out;
  }

  if (sfx === "door_open") {
    const dur = 2.1;
    const out = new Float32Array(Math.floor(dur * SR));
    // Latch click at 0.12s
    for (let i = 0; i < Math.floor(0.07 * SR); i++) {
      const idx = Math.floor(0.12 * SR) + i;
      const t = i / SR;
      out[idx] += (Math.sin(2 * Math.PI * 950 * t) + rand() * 0.5) * Math.exp(-t * 75) * 0.38;
    }
    // Gentle wooden creak from 0.35s to 1.45s
    for (let i = 0; i < Math.floor(1.1 * SR); i++) {
      const idx = Math.floor(0.35 * SR) + i;
      const t = i / SR;
      const env = Math.sin((Math.PI * t) / 1.1);
      const freq = 270 + 65 * Math.sin(t * 9) + 40 * t;
      const creak =
        (Math.sin(2 * Math.PI * freq * t) * 0.6 +
          Math.sin(2 * Math.PI * freq * 2.02 * t) * 0.3) *
        (0.5 + 0.5 * Math.sin(2 * Math.PI * 24 * t));
      out[idx] += creak * env * 0.085;
    }
    return out;
  }

  if (sfx === "footsteps_wood" || sfx === "footsteps_street") {
    const isStreet = sfx === "footsteps_street";
    const dur = 3.2;
    const out = new Float32Array(Math.floor(dur * SR));
    const steps = [0.15, 0.64, 1.12, 1.61, 2.09, 2.58];
    let lp = 0;
    steps.forEach((st, idx) => {
      const start = Math.floor(st * SR);
      const amp = 0.42 + 0.08 * Math.sin(idx * 1.1);
      const len = Math.floor(0.22 * SR);
      for (let i = 0; i < len && start + i < out.length; i++) {
        const t = i / SR;
        const heel = Math.sin(2 * Math.PI * (isStreet ? 95 : 112) * t) * Math.exp(-t * 36);
        const toeOffset = Math.max(0, t - 0.045);
        const toe =
          t > 0.045
            ? Math.sin(2 * Math.PI * (isStreet ? 140 : 175) * toeOffset) *
              Math.exp(-toeOffset * 48) *
              0.65
            : 0;
        const rawN = rand();
        lp = lp * 0.72 + rawN * 0.28;
        const grit = (isStreet ? rawN * 0.45 : lp * 0.22) * Math.exp(-t * 32);
        out[start + i] += (heel * 0.55 + toe * 0.35 + grit) * amp;
      }
    });
    return out;
  }

  if (sfx === "pages_turn") {
    const dur = 1.25;
    const out = new Float32Array(Math.floor(dur * SR));
    let hpPrev = 0;
    let xPrev = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const env =
        Math.exp(-Math.pow((t - 0.35) / 0.14, 2)) * 0.65 +
        Math.exp(-Math.pow((t - 0.72) / 0.16, 2)) * 0.8;
      const n = rand();
      const hp = 0.85 * (hpPrev + n - xPrev);
      hpPrev = hp;
      xPrev = n;
      out[i] = hp * env * 0.13;
    }
    return out;
  }

  if (sfx === "teacup") {
    const dur = 1.05;
    const out = new Float32Array(Math.floor(dur * SR));
    const start = Math.floor(0.25 * SR);
    for (let i = 0; i < Math.floor(0.45 * SR); i++) {
      const t = i / SR;
      const clink =
        Math.sin(2 * Math.PI * 2650 * t) * 0.14 +
        Math.sin(2 * Math.PI * 4120 * t) * 0.09 +
        Math.sin(2 * Math.PI * 1420 * t) * 0.07;
      out[start + i] = clink * Math.exp(-t * 22);
    }
    return out;
  }

  if (sfx === "clock_chime") {
    const dur = 2.6;
    const out = new Float32Array(Math.floor(dur * SR));
    const strikes = [0.15, 0.95];
    const freqs = [587.33, 440];
    strikes.forEach((st, idx) => {
      const start = Math.floor(st * SR);
      for (let i = 0; i < out.length - start; i++) {
        const t = i / SR;
        const env = Math.min(1, t / 0.015) * Math.exp(-t * 2.1);
        const f = freqs[idx];
        out[start + i] +=
          (Math.sin(2 * Math.PI * f * t) * 0.16 +
            Math.sin(2 * Math.PI * f * 2.0 * t) * 0.05) *
          env;
      }
    });
    return out;
  }

  if (sfx === "thunder_soft") {
    const dur = 3.0;
    const out = new Float32Array(Math.floor(dur * SR));
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.35) * Math.exp(-Math.max(0, t - 0.35) * 1.15);
      const n = rand();
      lp1 = lp1 * 0.965 + n * 0.035;
      lp2 = lp2 * 0.965 + lp1 * 0.035;
      out[i] = lp2 * env * 1.35;
    }
    return out;
  }

  if (sfx === "heartbeat_sting") {
    const dur = 2.2;
    const out = new Float32Array(Math.floor(dur * SR));
    const beats = [0.2, 0.44, 1.15, 1.39];
    beats.forEach((bt, idx) => {
      const start = Math.floor(bt * SR);
      const f = idx % 2 === 0 ? 58 : 48;
      const amp = idx % 2 === 0 ? 0.34 : 0.24;
      for (let i = 0; i < Math.floor(0.28 * SR) && start + i < out.length; i++) {
        const t = i / SR;
        out[start + i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 16) * amp;
      }
    });
    return out;
  }

  if (sfx === "organ_bridge") {
    const dur = 5.0;
    const out = new Float32Array(Math.floor(dur * SR));
    // Warm vintage radio organ chord progression: Am7 -> Fmaj7 -> G6 -> C
    const chords = [
      { start: 0.0, dur: 1.6, freqs: [220, 261.63, 329.63, 392.0] },
      { start: 1.5, dur: 1.7, freqs: [174.61, 261.63, 329.63, 440.0] },
      { start: 3.1, dur: 1.9, freqs: [196.0, 246.94, 293.66, 392.0] },
    ];
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      let s = 0;
      for (const ch of chords) {
        if (t >= ch.start && t < ch.start + ch.dur) {
          const lt = t - ch.start;
          const env = Math.min(1, lt / 0.25) * Math.min(1, (ch.dur - lt) / 0.4);
          for (const f of ch.freqs) {
            s += (Math.sin(2 * Math.PI * f * t) * 0.7 + Math.sin(2 * Math.PI * f * 2 * t) * 0.2) * env;
          }
        }
      }
      const overallFade = Math.min(1, t / 0.2) * Math.min(1, (dur - t) / 0.8);
      out[i] = s * 0.042 * overallFade;
    }
    return out;
  }

  if (sfx === "opening_theme" || sfx === "closing_theme") {
    const dur = sfx === "opening_theme" ? 8.5 : 7.5;
    const out = new Float32Array(Math.floor(dur * SR));
    const notes = [261.63, 329.63, 392.0, 493.88, 523.25, 440.0, 392.0, 329.63];
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      let pad =
        Math.sin(2 * Math.PI * 130.81 * t) * 0.45 +
        Math.sin(2 * Math.PI * 196.0 * t) * 0.35 +
        Math.sin(2 * Math.PI * 261.63 * t) * 0.35 +
        Math.sin(2 * Math.PI * 329.63 * t) * 0.3;
      let harp = 0;
      notes.forEach((f, idx) => {
        const nt = 0.35 + idx * 0.65;
        if (t >= nt) {
          const dt = t - nt;
          harp +=
            (Math.sin(2 * Math.PI * f * dt) * 0.7 + Math.sin(2 * Math.PI * f * 2 * dt) * 0.2) *
            Math.min(1, dt / 0.02) *
            Math.exp(-dt * 2.4);
        }
      });
      const env = Math.min(1, t / 0.6) * Math.min(1, (dur - t) / 1.4);
      out[i] = (pad * 0.065 + harp * 0.055) * env;
    }
    return out;
  }

  return new Float32Array(Math.floor(0.5 * SR));
}

function addAmbienceSegment(
  mix: Float32Array,
  startSample: number,
  endSample: number,
  bed: AmbientBed,
  speechMask: Uint8Array
) {
  if (bed === "none" || endSample <= startSample) return;
  const rand = makeNoiseGenerator(startSample + bed.length * 97);
  let lp = 0;
  let lp2 = 0;

  for (let i = startSample; i < endSample && i < mix.length; i++) {
    const t = i / SR;
    const localT = (i - startSample) / SR;
    const totalSeg = (endSample - startSample) / SR;
    const segFade =
      Math.min(1, localT / 0.65) * Math.min(1, Math.max(0, (totalSeg - localT) / 0.65));
    const duck = speechMask[i] ? 0.44 : 1.0;

    let sample = 0;
    if (bed === "rain") {
      const n = rand();
      lp = lp * 0.84 + n * 0.16;
      const drop = Math.abs(n) > 0.994 ? rand() * 0.08 : 0;
      sample = (lp * 0.095 + drop) * 0.85;
    } else if (bed === "clock") {
      const beatPos = t % 1.0;
      const isTick = Math.floor(t) % 2 === 0;
      if (beatPos < 0.035) {
        const freq = isTick ? 1320 : 1040;
        sample =
          (Math.sin(2 * Math.PI * freq * beatPos) * 0.45 + rand() * 0.35) *
          Math.exp(-beatPos * 95) *
          0.11;
      }
    } else if (bed === "heartbeat") {
      const cycle = t % 0.92;
      if (cycle < 0.18) {
        sample = Math.sin(2 * Math.PI * 56 * cycle) * Math.exp(-cycle * 19) * 0.14;
      } else if (cycle > 0.24 && cycle < 0.42) {
        const dt = cycle - 0.24;
        sample = Math.sin(2 * Math.PI * 48 * dt) * Math.exp(-dt * 21) * 0.1;
      }
    } else if (bed === "night_street") {
      const n = rand();
      lp = lp * 0.94 + n * 0.06;
      const cricketGate = (t % 2.4) < 0.45 ? 0.5 + 0.5 * Math.sin(2 * Math.PI * 18 * t) : 0;
      const cricket = Math.sin(2 * Math.PI * 4100 * t) * cricketGate * 0.008;
      sample = lp * 0.055 + cricket;
    } else if (bed === "morning_birds") {
      const n = rand();
      lp = lp * 0.95 + n * 0.05;
      const slot = t % 3.4;
      let chirp = 0;
      if (slot > 0.4 && slot < 0.65) {
        const dt = slot - 0.4;
        const f = 2250 + 600 * Math.sin(dt * 32);
        chirp = Math.sin(2 * Math.PI * f * dt) * Math.sin((Math.PI * dt) / 0.25) * 0.018;
      } else if (slot > 1.8 && slot < 2.02) {
        const dt = slot - 1.8;
        const f = 2700 - 450 * dt;
        chirp = Math.sin(2 * Math.PI * f * dt) * Math.sin((Math.PI * dt) / 0.22) * 0.015;
      }
      sample = lp * 0.04 + chirp;
    } else if (bed === "chapel_organ") {
      const pad =
        Math.sin(2 * Math.PI * 174.61 * t) * 0.35 +
        Math.sin(2 * Math.PI * 220.0 * t) * 0.3 +
        Math.sin(2 * Math.PI * 261.63 * t) * 0.28 +
        Math.sin(2 * Math.PI * 349.23 * t) * 0.18;
      lp2 = lp2 * 0.9 + pad * 0.1;
      sample = lp2 * 0.042;
    }

    mix[i] += sample * segFade * duck;
  }
}

// =========================================================================
// SPEECH SYNTHESIS WITH CACHE & TRANSCRIPTION VERIFICATION
// =========================================================================

function trimEdgeSilence(pcm: Buffer): Buffer {
  const sampleCount = Math.floor(pcm.length / 2);
  if (sampleCount === 0) return pcm;
  const threshold = 180;
  const padSamples = Math.floor(SR * 0.07);
  let first = 0;
  while (first < sampleCount && Math.abs(pcm.readInt16LE(first * 2)) < threshold) first++;
  let last = sampleCount - 1;
  while (last > first && Math.abs(pcm.readInt16LE(last * 2)) < threshold) last--;
  const start = Math.max(0, first - padSamples);
  const end = Math.min(sampleCount, last + padSamples + 1);
  return end > start ? pcm.subarray(start * 2, end * 2) : pcm;
}

function writeWav(filePath: string, pcm: Buffer) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, 4, "ascii");
  header.write("fmt ", 12, 4, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, 4, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(filePath, Buffer.concat([header, pcm]));
}

function computePeaks(pcm: Buffer, barCount: number): number[] {
  const sampleCount = Math.floor(pcm.length / 2);
  if (sampleCount === 0) return Array.from({ length: barCount }, () => 0.12);
  const step = Math.max(1, Math.floor(sampleCount / barCount));
  const peaks: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const start = i * step;
    const end = Math.min(sampleCount, start + step);
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      const s = Math.abs(pcm.readInt16LE(j * 2)) / 32768;
      if (s > maxVal) maxVal = s;
    }
    peaks.push(Number(Math.max(0.08, Math.min(1, maxVal)).toFixed(3)));
  }
  return peaks;
}

function normalizeWords(str: string): string[] {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function isTranscriptFaithful(expected: string, actual: string): boolean {
  const exp = normalizeWords(expected.replace(/\bSUD\b/g, "Sude"));
  const act = normalizeWords(actual);
  if (act.length < Math.max(1, Math.floor(exp.length * 0.7))) return false;
  if (act.length > Math.ceil(exp.length * 1.4) + 1) return false;
  const firstTwo = exp.slice(0, 2);
  const actStart = act.slice(0, 4).join(" ");
  if (!actStart.includes(firstTwo[0])) return false;
  if (firstTwo[1] && !actStart.includes(firstTwo[1])) return false;
  const lastWord = exp[exp.length - 1];
  const actEnd = act.slice(-4).join(" ");
  if (lastWord && !actEnd.includes(lastWord)) return false;
  return true;
}

const FEMALE_ROLES = new Set<CastRole>(["HELENA", "DONA_MARTA", "SOFIA"]);

async function speakOnce(
  role: CastRole,
  text: string,
  overrideVoice?: string
): Promise<{ pcm: Buffer; transcript: string }> {
  const voiceInfo = VOICE_MAP[role];
  const voiceName = overrideVoice ?? voiceInfo.voiceName;
  const spokenText = text.replace(/\bSUD\b/g, "Súde");
  const chunks: Buffer[] = [];
  let transcript = "";
  let done = false;
  let resolveDone!: () => void;
  let rejectDone!: (e: Error) => void;
  const p = new Promise<void>((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });

  const session = await liveAi.live.connect({
    model: "gemini-4-live",
    config: {
      responseModalities: [Modality.AUDIO],
      outputAudioTranscription: {},
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
      systemInstruction:
        "Leia em voz alta, em português do Brasil natural de radionovela clássica, exclusivamente as palavras entre aspas fornecidas pelo usuário, do início ao fim, sem falar mais nada antes ou depois.",
    },
    callbacks: {
      onmessage: (msg) => {
        const sc = msg.serverContent;
        if (sc?.outputTranscription?.text) transcript += sc.outputTranscription.text;
        for (const part of sc?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) chunks.push(Buffer.from(part.inlineData.data, "base64"));
        }
        if (sc?.turnComplete && !done) {
          done = true;
          resolveDone();
        }
      },
      onerror: (e) => {
        if (!done) {
          done = true;
          rejectDone(new Error(String(e)));
        }
      },
      onclose: () => {
        if (!done) {
          done = true;
          resolveDone();
        }
      },
    },
  });

  try {
    await new Promise((r) => setTimeout(r, 380));
    session.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [
            {
              text: `Leia em voz alta exatamente todas as palavras entre aspas, começando pela primeira palavra: "${spokenText}"`,
            },
          ],
        },
      ],
      turnComplete: true,
    });
    await Promise.race([
      p,
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 25000)),
    ]);
  } finally {
    session.close();
  }

  return {
    pcm: trimEdgeSilence(Buffer.concat(chunks)),
    transcript: transcript.trim(),
  };
}

async function speakReliableSentence(
  cacheKey: string,
  label: string,
  role: CastRole,
  text: string
): Promise<Buffer> {
  const sentCache = path.join(CACHE_DIR, `${cacheKey}.wav`);
  if (fs.existsSync(sentCache)) {
    return fs.readFileSync(sentCache).subarray(44);
  }

  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const fallbackVoice =
        attempt >= 5 ? (FEMALE_ROLES.has(role) ? "Kore" : "Charon") : undefined;
      const res = await speakOnce(role, text, fallbackVoice);
      const ok =
        res.pcm.length > 14000 &&
        (isTranscriptFaithful(text, res.transcript) ||
          (attempt >= 7 &&
            normalizeWords(res.transcript).length >=
              Math.max(2, Math.floor(normalizeWords(text).length * 0.65))));
      if (ok) {
        writeWav(sentCache, res.pcm);
        return res.pcm;
      }
      console.warn(`  [${label}] (${role}) retry ${attempt}: "${res.transcript}"`);
    } catch (e) {
      console.warn(`  [${label}] (${role}) err ${attempt}:`, e);
    }
    await new Promise((r) => setTimeout(r, Math.min(3500, 650 * attempt)));
  }
  throw new Error(`Failed synthesis for ${label}`);
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const current = idx++;
      results[current] = await tasks[current]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, () => worker()));
  return results;
}

// =========================================================================
// RADIONOVELA "A LUZ NA RUA DAS ACÁCIAS" — 5 EPISÓDIOS COMPLETOS E SEPARADOS
// =========================================================================

const EPISODES: EpisodeSpec[] = [
  {
    id: "radionovela-ep-01",
    episodeNumber: 1,
    title: "Radionovela · Ep. 1: As Batidas na Noite Chuvosa",
    subtitle: "Com chuva, relógio tic-tac, batidas na porta e passos na madeira · História inédita",
    filenameSlug: "radionovela-01-as-batidas-na-noite-chuvosa",
    steps: [
      { type: "sfx", sfx: "opening_theme" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "A Rádio Luz do Evangelho apresenta: A Luz na Rua das Acácias. Uma radionovela sobre fé, reconciliação e esperança nos lares. Capítulo um: As Batidas na Noite Chuvosa.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      { type: "ambience", bed: "rain" },
      { type: "sfx", sfx: "thunder_soft" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Sexta-feira à noite, no fim de novembro. A chuva caía mansa e insistente sobre os telhados da Rua das Acácias. Na sala simples da casa número quarenta e dois, apenas um abajur iluminava a mesa onde se acumulavam contas vencidas.",
      },
      { type: "ambience", bed: "clock" },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Mateus caminhava de um lado para o outro sobre o assoalho de madeira, ainda com a camisa da marcenaria marcada de poeira. Na cozinha ao lado, Helena preparava um chá quente em silêncio.",
      },
      { type: "sfx", sfx: "teacup" },
      {
        type: "line",
        speaker: "HELENA",
        text: "Senta um pouco, Mateus. Você passou o dia inteiro tentando consertar aquela máquina na oficina e nem jantou direito. Tome este chá enquanto ainda está quente.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Eu não consigo parar quieto, Helena. Olha essa pilha de papéis em cima da mesa. O aluguel da marcenaria vence segunda-feira, e dois clientes adiaram o pagamento para o mês que vem.",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Eu sei que o peso está grande nos seus ombros. Mas você não está carregando essa casa sozinho. Nós sempre demos um jeito juntos, com trabalho e com fé.",
      },
      { type: "ambience", bed: "heartbeat" },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Fé? Faz quase oito meses que eu não piso numa reunião de domingo, Helena. Toda vez que me ajoelho à noite, parece que minhas palavras batem no teto e voltam vazias.",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Talvez o silêncio não seja abandono, meu bem. Às vezes a gente fica tão barulhento por dentro, cheio de medo e orgulho, que não percebe as respostas pequenas que Deus coloca no caminho.",
      },
      {
        type: "line",
        speaker: "SOFIA",
        text: "Pai, mãe? O vento está balançando o portão lá fora. Vocês acham que a chuva vai derrubar alguma árvore na rua?",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Não, filha, é só vento de fim de tarde. Vai buscar um casaco e fica aqui na sala com a gente.",
      },
      { type: "ambience", bed: "rain" },
      { type: "pause", seconds: 0.9 },
      { type: "sfx", sfx: "door_knock" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "De repente, três batidas firmes na porta da frente interromperam o som da chuva. Mateus e Helena trocaram um olhar surpreso.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Quem pode estar na rua a essa hora e debaixo dessa chuva? Deve ter acontecido alguma coisa na vizinhança.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "sfx", sfx: "door_open" },
      {
        type: "line",
        speaker: "DONA_MARTA",
        text: "Boa noite, Mateus! Desculpe aparecer assim de surpresa com esse guarda-chuva pingando no seu tapete. Helena querida, posso entrar um minutinho?",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Dona Marta! Claro que pode, entre depressa! Sofia, pega uma toalha seca para a Dona Marta enxugar as mãos.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Dona Marta, vizinha antiga e amiga da família na ala do bairro, segurava uma travessa coberta com um pano bordado. Mesmo com os cabelos molhados da chuva, seu sorriso trazia uma calma imediata à sala.",
      },
      {
        type: "line",
        speaker: "DONA_MARTA",
        text: "Eu assei duas fornadas de bolo de fubá hoje à tarde e lembrei logo de vocês. Mas, sendo bem sincera, também vim pedir um favor urgente para o Mateus.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Um favor meu, Dona Marta? Olha, se for trabalho pesado, hoje eu quase não tenho forças nem para segurar o martelo.",
      },
      {
        type: "line",
        speaker: "DONA_MARTA",
        text: "O telhado da varanda do jovem casal da esquina cedeu com a ventania, Mateus. A chuva está entrando bem perto do berço do bebê. O bispo Sérgio está tentando conter a água com lona, mas precisa das mãos de um bom carpinteiro.",
      },
      { type: "ambience", bed: "heartbeat" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Mateus olhou para as contas espalhadas sobre a mesa, depois para a janela molhada pela chuva, e finalmente para o olhar firme de Helena.",
      },
      {
        type: "line",
        speaker: "SOFIA",
        text: "Pai, o bebê da vizinha é pequenininho. Eu posso segurar a lanterna para o senhor se precisar.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Você fica aqui no quentinho com a sua mãe, Sofia. Dona Marta, espera só eu pegar minha capa de chuva e a caixa de ferramentas no corredor.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "sfx", sfx: "door_open" },
      { type: "ambience", bed: "rain" },
      { type: "sfx", sfx: "footsteps_street" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Minutos depois, Mateus caminhava pela calçada encharcada ao lado de Dona Marta, carregando sua velha caixa de ferramentas. Ele ainda não sabia, mas aquela saída na noite chuvosa seria o começo de uma resposta que ele esperava havia meses.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "Você ouviu o capítulo um da radionovela A Luz na Rua das Acácias, uma produção especial da Rádio Luz do Evangelho. Não perca o próximo episódio!",
      },
      { type: "sfx", sfx: "closing_theme" },
    ],
  },

  {
    id: "radionovela-ep-02",
    episodeNumber: 2,
    title: "Radionovela · Ep. 2: Passos na Capela Silenciosa",
    subtitle: "Com passos na madeira, som de órgão distante, folhas de escritura e chá na sala · Episódio 2",
    filenameSlug: "radionovela-02-passos-na-capela-silenciosa",
    steps: [
      { type: "sfx", sfx: "opening_theme" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "A Rádio Luz do Evangelho apresenta: A Luz na Rua das Acácias. Capítulo dois: Passos na Capela Silenciosa.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      { type: "ambience", bed: "morning_birds" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "A manhã de sábado amanheceu limpa depois da tempestade. O sol iluminava as folhas úmidas das árvores enquanto Mateus descia a rua carregando duas tábuas que sobraram do conserto de emergência da noite anterior.",
      },
      { type: "sfx", sfx: "footsteps_street" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "O bispo Sérgio havia pedido que ele devolvesse a escada emprestada no depósito lateral da pequena capela do bairro. Ao empurrar a porta lateral, Mateus parou por um instante.",
      },
      { type: "sfx", sfx: "door_open" },
      { type: "ambience", bed: "chapel_organ" },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Seus passos ecoaram devagar pelo corredor de madeira. Lá dentro, o salão estava silencioso, e apenas uma melodia suave tocada bem baixinho no órgão preenchia o ambiente.",
      },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "Mateus! Reconheci o som dos seus passos antes mesmo de olhar para trás. Obrigado por ontem à noite; sem a sua ajuda, a chuva teria estragado o quarto inteiro daquela família.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Bom dia, bispo. Eu só fiz o que qualquer vizinho faria. Deixei a escada guardada ali no depósito e já estou saindo para não atrapalhar seu momento de estudo.",
      },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "Não atrapalha em nada, meu amigo. Faz tempo que não conversamos sem pressa. Sente-se aqui no banco comigo por cinco minutos, tem água fresca e uns biscoitos na sala ao lado.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "sfx", sfx: "teacup" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Mateus hesitou, mas acabou acompanhando o bispo até uma pequena mesa próxima à janela. Aos poucos, diante da serenidade daquele homem de cabelos brancos, a defesa em sua voz foi cedendo.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Para falar a verdade, eu fiquei com vergonha de entrar aqui hoje, Sérgio. Todo mundo aqui sabe que eu parei de vir, que me fechei na minha oficina e deixei a amargura tomar conta.",
      },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "Esta casa não é um tribunal para quem nunca erra, Mateus. É um abrigo para quem está cansado. Posso perguntar o que tem tirado o seu sono nestes últimos meses?",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "É o medo de falhar com a Helena e com a Sofia. O trabalho diminuiu, as dívidas apertaram, e eu sinto que Deus me deixou resolver tudo sozinho.",
      },
      { type: "sfx", sfx: "pages_turn" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "O bispo abriu devagar as páginas de suas escrituras gastas pelo uso e apontou um versículo sublinhado a lápis.",
      },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "Ontem à noite, enquanto você pregava as telhas debaixo da chuva, aquela mãe chorava agradecendo a Deus por uma oração respondida. Você foi a resposta da oração dela, Mateus.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Eu nunca tinha pensado desse jeito. Fui lá achando que não tinha nada para oferecer a ninguém.",
      },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "E quanto às contas da marcenaria: um irmão aqui do bairro precisa reformar as estantes da biblioteca da escola onde trabalha na segunda-feira. Se você quiser o serviço, posso passar o telefone dele agora mesmo.",
      },
      { type: "ambience", bed: "heartbeat" },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Sério mesmo? Um trabalho grande assim logo na segunda-feira? Sérgio... eu não sei nem como agradecer.",
      },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "Agradeça cuidando da sua paz. E quando sentir vontade de voltar no domingo com a Helena e a Sofia, seu lugar no banco continua esperando por você.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "sfx", sfx: "door_open" },
      { type: "ambience", bed: "morning_birds" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Ao sair da capela sob o sol da manhã, Mateus respirou fundo. O peso no peito parecia menor, mas ele ainda não fazia ideia de que, naquela mesma tarde, uma surpresa antiga o aguardava dentro da oficina.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "Você acompanhou o capítulo dois de A Luz na Rua das Acácias, na Rádio Luz do Evangelho. Continue conosco no próximo episódio!",
      },
      { type: "sfx", sfx: "closing_theme" },
    ],
  },

  {
    id: "radionovela-ep-03",
    episodeNumber: 3,
    title: "Radionovela · Ep. 3: A Carta Esquecida na Gaveta",
    subtitle: "Com páginas virando, tic-tac noturno e emoção em família · Episódio 3",
    filenameSlug: "radionovela-03-a-carta-esquecida-na-gaveta",
    steps: [
      { type: "sfx", sfx: "opening_theme" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "A Rádio Luz do Evangelho apresenta: A Luz na Rua das Acácias. Capítulo três: A Carta Esquecida na Gaveta.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      { type: "ambience", bed: "clock" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Na terça-feira à noite, o relógio da sala marcava nove horas. O novo serviço de marcenaria já garantia o fôlego das contas daquele mês, mas algo deixava Mateus inquieto desde o fim da tarde.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Ele colocou sobre a mesa da sala um pequeno livro de capa azul escura desgastada e um envelope amarelado que encontrara preso atrás da gaveta de uma cômoda antiga levada para restauração.",
      },
      { type: "sfx", sfx: "pages_turn" },
      {
        type: "line",
        speaker: "HELENA",
        text: "O que é esse livro, Mateus? É um exemplar antigo do Livro de Mórmon! Onde você encontrou isso?",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Estava preso no fundo falso de uma gaveta velha que eu estava lixando hoje. Quando puxei a madeira, caiu o livro e essa carta escrita à mão.",
      },
      {
        type: "line",
        speaker: "SOFIA",
        text: "De quem é a carta, pai? Dá para devolver para o dono da cômoda?",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "A dona da loja de antiguidades disse que o móvel veio de uma casa fechada há décadas. Olha o que está escrito na primeira linha: Meu filho, perdoe o meu silêncio de tantos anos.",
      },
      { type: "ambience", bed: "heartbeat" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "A voz de Mateus falhou na última palavra. Helena aproximou a cadeira devagar, reconhecendo imediatamente a ferida que aquelas palavras tinham tocado.",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Você pensou no Lucas, não pensou? Já faz sete anos desde aquela discussão por causa da herança da oficina do seu pai.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Sete anos sem sequer desejar um feliz aniversário, Helena. Eu sempre disse para mim mesmo que ele era o teimoso, que ele devia me procurar primeiro.",
      },
      {
        type: "line",
        speaker: "SOFIA",
        text: "Eu quase nem lembro da voz do tio Lucas, pai. Às vezes o senhor olha para a foto dele na caixa de lembranças e guarda depressa antes que a gente veja.",
      },
      { type: "sfx", sfx: "pages_turn" },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Olha a página marcada aqui dentro deste livro, Helena. Alguém sublinhou o capítulo sessenta e quatro de Doutrina e Convênios: De vós se exige que perdoeis a todos os homens.",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Não foi por acaso que essa gaveta abriu justamente agora, Mateus. Você pediu paz ao Pai Celestial, e talvez a paz esteja esperando do outro lado da cidade, na porta da casa do seu irmão.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "E se ele fechar a porta na minha cara? E se ele ainda estiver com raiva de tudo o que eu disse naquele dia?",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "Então você terá feito a sua parte diante de Deus e diante do seu próprio coração. Amanhã eu fecho a loja de costura mais cedo e vou até onde você quiser.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Obrigado por nunca desistir de mim, Helena. Amanhã depois do almoço eu vou pegar o ônibus até o bairro das Palmeiras e bater na porta dele.",
      },
      { type: "sfx", sfx: "clock_chime" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "O velho relógio da sala soou duas badaladas suaves, como se selasse aquela decisão. Pela primeira vez em muito tempo, Mateus ajoelhou-se com a família antes de dormir, pedindo coragem para o encontro do dia seguinte.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "Termina aqui o capítulo três de A Luz na Rua das Acácias, na Rádio Luz do Evangelho. Acompanhe o reencontro no próximo episódio!",
      },
      { type: "sfx", sfx: "closing_theme" },
    ],
  },

  {
    id: "radionovela-ep-04",
    episodeNumber: 4,
    title: "Radionovela · Ep. 4: A Tempestade e o Reencontro",
    subtitle: "Com passos na calçada, batidas cardíacas, porta abrindo e reconciliação · Episódio 4",
    filenameSlug: "radionovela-04-a-tempestade-e-o-reencontro",
    steps: [
      { type: "sfx", sfx: "opening_theme" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "A Rádio Luz do Evangelho apresenta: A Luz na Rua das Acácias. Capítulo quatro: A Tempestade e o Reencontro.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      { type: "ambience", bed: "night_street" },
      { type: "sfx", sfx: "footsteps_street" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Fim de tarde de quinta-feira. O vento fresco balançava os postes da rua tranquila onde Lucas morava. Mateus caminhava devagar pela calçada, ensaiando mentalmente cada palavra enquanto se aproximava do portão verde.",
      },
      { type: "ambience", bed: "heartbeat" },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Calma, Mateus... respira fundo. Sete anos não se apagam em dois segundos, mas hoje precisa ser o primeiro dia da paz.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "pause", seconds: 0.6 },
      { type: "sfx", sfx: "door_knock" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Ele subiu os três degraus da varanda e bateu devagar na porta de madeira. Por alguns instantes, ouviu-se apenas o som de passos lá dentro se aproximando.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "sfx", sfx: "door_open" },
      {
        type: "line",
        speaker: "IRMAO_LUCAS",
        text: "Mateus? Meu Deus... eu pensei que estivesse vendo errado pela janela. O que você está fazendo aqui depois de tanto tempo?",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Boa tarde, Lucas. Eu não vim discutir nada do passado nem cobrar nenhuma dívida. Só queria saber se você tem cinco minutos para me ouvir.",
      },
      {
        type: "line",
        speaker: "IRMAO_LUCAS",
        text: "Entra, o vento está frio aqui fora. Pode se sentar aí na sala. A casa está simples, mas o café acabou de sair.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "sfx", sfx: "teacup" },
      { type: "ambience", bed: "clock" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Os dois irmãos sentaram-se frente a frente. O silêncio inicial pesava tanto quanto os anos de distância, mas Mateus segurou a xícara com firmeza e falou com o coração aberto.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Eu errei com você, Lucas. Naquele dia, deixei a raiva falar mais alto que o nosso sangue e mais alto que tudo o que o nosso pai ensinou. Quero pedir o seu perdão de verdade.",
      },
      {
        type: "line",
        speaker: "IRMAO_LUCAS",
        text: "Eu também falei coisas duras que me arrependi mil vezes, Mateus. Passei anos passando em frente à sua rua de carro só para ver se a luz da sua oficina estava acesa, sem coragem de parar.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "A Sofia já está quase moça e pergunta sempre por você. A Helena nunca deixou de incluir o seu nome nas nossas orações em casa.",
      },
      {
        type: "line",
        speaker: "IRMAO_LUCAS",
        text: "Eu achei que você nunca mais quisesse olhar na minha cara, irmão. Que alívio ouvir sua voz de novo. Vem cá, me dá um abraço.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      { type: "pause", seconds: 1.0 },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Naquele abraço apertado, sete anos de orgulho se desfizeram em lágrimas silenciosas. Mais tarde, já na calçada de volta para casa, o coração de Mateus batia leve como não acontecia há muito tempo.",
      },
      { type: "ambience", bed: "night_street" },
      { type: "sfx", sfx: "footsteps_street" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Antes de se despedir, Lucas fez uma pergunta simples que encheu o irmão de esperança: se haveria lugar para mais um no banco da família no domingo seguinte.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "Você ouviu o capítulo quatro de A Luz na Rua das Acácias, na Rádio Luz do Evangelho. Não perca o grande desfecho no capítulo cinco!",
      },
      { type: "sfx", sfx: "closing_theme" },
    ],
  },

  {
    id: "radionovela-ep-05",
    episodeNumber: 5,
    title: "Radionovela · Ep. 5: Domingo de Luz e Novo Começo",
    subtitle: "Com manhã de pássaros, passos na capela, órgão e desfecho emocionante · Episódio final",
    filenameSlug: "radionovela-05-domingo-de-luz-e-novo-comeco",
    steps: [
      { type: "sfx", sfx: "opening_theme" },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "A Rádio Luz do Evangelho apresenta o capítulo final de A Luz na Rua das Acácias. Capítulo cinco: Domingo de Luz e Novo Começo.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      { type: "ambience", bed: "morning_birds" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Domingo de manhã. A luz dourada do sol atravessava a cortina da sala na Rua das Acácias. Os passarinhos cantavam no quintal enquanto Helena terminava de arrumar as escrituras na bolsa e Sofia ajeitava o laço do vestido.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "SOFIA",
        text: "Pai, o senhor está muito elegante com esse terno! Fazia tanto tempo que não saíamos nós três juntos assim bem cedinho no domingo.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Estou me sentindo com o coração renovado, filha. Parece até que a casa inteira está respirando melhor hoje.",
      },
      { type: "sfx", sfx: "door_knock" },
      {
        type: "line",
        speaker: "HELENA",
        text: "Deve ser a Dona Marta passando para nos acompanhar até a esquina! Mateus, abre lá para ela.",
      },
      { type: "sfx", sfx: "door_open" },
      {
        type: "line",
        speaker: "DONA_MARTA",
        text: "Bom dia, família abençoada! Quando eu disse semana passada que aquela chuva ainda ia trazer flores para a nossa rua, eu sabia do que estava falando!",
      },
      { type: "sfx", sfx: "footsteps_street" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Os quatro seguiram juntos pela calçada sombreada pelas acácias floridas até o portão da capela. Lá dentro, os passos suaves no corredor anunciavam o início da reunião sacramental.",
      },
      { type: "ambience", bed: "chapel_organ" },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "BISPO_SERGIO",
        text: "Que alegria ver vocês aqui hoje, Mateus, Helena e Sofia. E olha só quem acabou de estacionar ali na frente e está entrando pelo corredor.",
      },
      { type: "sfx", sfx: "footsteps_wood" },
      {
        type: "line",
        speaker: "IRMAO_LUCAS",
        text: "Bom dia, família! Desculpem se cheguei em cima da hora, mas eu prometi que viria sentar do lado de vocês hoje.",
      },
      {
        type: "line",
        speaker: "SOFIA",
        text: "Tio Lucas! Que bom que o senhor veio! Vem sentar bem aqui entre mim e o meu pai.",
      },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Enquanto o órgão entoava as primeiras notas do hino de abertura, Mateus fechou os olhos por um instante. A tempestade financeira ainda exigiria trabalho duro, mas a tempestade dentro da alma havia passado.",
      },
      {
        type: "line",
        speaker: "MATEUS",
        text: "Agora eu entendo, Helena. Deus não responde apenas tirando a pedra do caminho. Muitas vezes ele envia um amigo na chuva, uma carta esquecida e a coragem de pedir perdão.",
      },
      {
        type: "line",
        speaker: "HELENA",
        text: "E a luz sempre volta para o lar quando abrimos a porta para servir e amar.",
      },
      { type: "sfx", sfx: "organ_bridge" },
      {
        type: "line",
        speaker: "NARRADOR",
        text: "Naquela manhã de domingo, na Rua das Acácias, uma família voltou a caminhar unida na fé, lembrando a todos nós que nunca é tarde para recomeçar com esperança.",
      },
      {
        type: "line",
        speaker: "LOCUTOR",
        text: "Você acompanhou o capítulo final da radionovela A Luz na Rua das Acácias, uma criação original da Rádio Luz do Evangelho. Uma voz de esperança, uma luz para sua jornada. Continuamos com a nossa programação musical!",
      },
      { type: "sfx", sfx: "closing_theme" },
    ],
  },
];

// =========================================================================
// EPISODE ASSEMBLY (TIMELINE MIXING + AUTO-DUCKING + MP3 192KBPS)
// =========================================================================

async function buildEpisode(spec: EpisodeSpec) {
  console.log(`\n=== Building ${spec.title} ===`);
  const lineTasks: Array<{
    stepIndex: number;
    sIdx: number;
    role: CastRole;
    text: string;
  }> = [];

  for (let i = 0; i < spec.steps.length; i++) {
    const step = spec.steps[i];
    if (step.type !== "line") continue;
    const rawParts =
      step.text.length > 115
        ? step.text
            .split(/(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [step.text];
    const sentences: string[] = [];
    for (const part of rawParts) {
      const last = sentences[sentences.length - 1];
      if (last && (last.length < 32 || last.length + 1 + part.length <= 115)) {
        sentences[sentences.length - 1] = `${last} ${part}`;
      } else {
        sentences.push(part);
      }
    }
    for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
      lineTasks.push({ stepIndex: i, sIdx, role: step.speaker, text: sentences[sIdx] });
    }
  }

  const synthesized = await runWithConcurrency(
    lineTasks.map(
      (t) => () =>
        speakReliableSentence(
          `${spec.id}_st${t.stepIndex}_s${t.sIdx}`,
          `${spec.id}:${t.stepIndex}.${t.sIdx}`,
          t.role,
          t.text
        )
    ),
    3
  );

  const lineAudioMap = new Map<number, Float32Array>();
  let cursor = 0;
  for (let i = 0; i < spec.steps.length; i++) {
    const step = spec.steps[i];
    if (step.type !== "line") continue;
    const chunks: Buffer[] = [];
    while (cursor < lineTasks.length && lineTasks[cursor].stepIndex === i) {
      chunks.push(synthesized[cursor]);
      chunks.push(Buffer.alloc(Math.floor(SR * 0.16) * 2, 0));
      cursor++;
    }
    const merged = Buffer.concat(chunks);
    const f32 = new Float32Array(Math.floor(merged.length / 2));
    for (let k = 0; k < f32.length; k++) {
      f32[k] = merged.readInt16LE(k * 2) / 32768;
    }
    lineAudioMap.set(i, f32);
  }

  // Timeline placement
  type PlacedSpeech = { start: number; data: Float32Array };
  type PlacedSfx = { start: number; data: Float32Array };
  type AmbienceSpan = { start: number; end: number; bed: AmbientBed };

  const speeches: PlacedSpeech[] = [];
  const sfxList: PlacedSfx[] = [];
  const ambSpans: AmbienceSpan[] = [];

  let pos = 0;
  let currentBed: AmbientBed = "none";
  let bedStart = 0;

  for (let i = 0; i < spec.steps.length; i++) {
    const step = spec.steps[i];
    if (step.type === "ambience") {
      if (currentBed !== "none" && pos > bedStart) {
        ambSpans.push({ start: bedStart, end: pos, bed: currentBed });
      }
      currentBed = step.bed;
      bedStart = pos;
    } else if (step.type === "pause") {
      pos += Math.floor(step.seconds * SR);
    } else if (step.type === "sfx") {
      const foley = synthFoley(step.sfx);
      sfxList.push({ start: pos, data: foley });
      pos += foley.length + Math.floor(0.22 * SR);
    } else if (step.type === "line") {
      const speech = lineAudioMap.get(i)!;
      speeches.push({ start: pos, data: speech });
      pos += speech.length + Math.floor(0.32 * SR);
    }
  }

  if (currentBed !== "none" && pos > bedStart) {
    ambSpans.push({ start: bedStart, end: pos, bed: currentBed });
  }

  const totalSamples = pos + Math.floor(0.4 * SR);
  const mix = new Float32Array(totalSamples);
  const speechMask = new Uint8Array(totalSamples);

  for (const sp of speeches) {
    const end = Math.min(totalSamples, sp.start + sp.data.length);
    for (let k = sp.start; k < end; k++) {
      speechMask[k] = 1;
      mix[k] += sp.data[k - sp.start];
    }
  }

  for (const span of ambSpans) {
    addAmbienceSegment(mix, span.start, span.end, span.bed, speechMask);
  }

  for (const fx of sfxList) {
    const end = Math.min(totalSamples, fx.start + fx.data.length);
    for (let k = fx.start; k < end; k++) {
      mix[k] += fx.data[k - fx.start];
    }
  }

  // Soft limiter & convert to 16-bit PCM
  const pcmOut = Buffer.alloc(totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    const clipped = Math.tanh(mix[i] * 0.96);
    pcmOut.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(clipped * 32767))), i * 2);
  }

  const wavPath = path.join(OUT_DIR, `${spec.filenameSlug}.wav`);
  const mp3Path = path.join(OUT_DIR, `${spec.filenameSlug}.mp3`);
  writeWav(wavPath, pcmOut);
  execFileSync(
    "ffmpeg",
    ["-y", "-i", wavPath, "-codec:a", "libmp3lame", "-b:a", "192k", mp3Path],
    { stdio: "pipe" }
  );

  const mp3Size = fs.statSync(mp3Path).size;
  const durationSeconds = Number((totalSamples / SR).toFixed(2));
  const item = {
    id: spec.id,
    category: "radionovela",
    title: spec.title,
    subtitle: spec.subtitle,
    filename: `${spec.filenameSlug}.mp3`,
    mp3Url: `/audio/${spec.filenameSlug}.mp3`,
    wavUrl: `/audio/${spec.filenameSlug}.wav`,
    durationSeconds,
    sampleRate: SR,
    peaks: computePeaks(pcmOut, 64),
    fileSizeBytes: mp3Size,
  };

  // Incrementally update manifest.json after each episode
  const manifestPath = path.join(OUT_DIR, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const existing = Array.isArray(manifest.library) ? manifest.library : [];
  const byId = new Map<string, any>(existing.map((it: any) => [it.id, it]));
  byId.set(item.id, item);
  manifest.library = Array.from(byId.values());
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(`-> Saved ${item.filename}: ${item.durationSeconds}s, ${(mp3Size / 1024).toFixed(1)} KB`);
}

async function main() {
  for (const ep of EPISODES) {
    await buildEpisode(ep);
  }
  console.log("All 5 Radionovela episodes complete!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
