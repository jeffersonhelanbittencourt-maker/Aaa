import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { INITIAL_BLOCKS } from "./src/data/initialBlocks.ts";

const OUT_DIR = path.resolve("public/audio");
fs.mkdirSync(OUT_DIR, { recursive: true });

function parseWavHeaderAndPcm(wavBuffer: Buffer) {
  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let pcmOffset = 44;
  let pcmLength = wavBuffer.length - 44;

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const id = wavBuffer.toString("ascii", offset, offset + 4);
    const size = wavBuffer.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 24 <= wavBuffer.length) {
      numChannels = wavBuffer.readUInt16LE(offset + 10);
      sampleRate = wavBuffer.readUInt32LE(offset + 12);
      bitsPerSample = wavBuffer.readUInt16LE(offset + 22);
    } else if (id === "data") {
      pcmOffset = offset + 8;
      pcmLength = Math.min(size, wavBuffer.length - pcmOffset);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  const pcm = wavBuffer.subarray(pcmOffset, pcmOffset + pcmLength);
  return { sampleRate, numChannels, bitsPerSample, pcm };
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

function buildWarmPadPcm(
  durationSec: number,
  sampleRate: number,
  kind: "opening" | "closing",
  maxAmp: number
): Buffer {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const buf = Buffer.alloc(totalSamples * 2);

  const chords =
    kind === "opening"
      ? [
          [261.63, 329.63, 392.0],
          [293.66, 349.23, 440.0],
          [261.63, 329.63, 392.0],
        ]
      : [
          [349.23, 440.0, 523.25],
          [392.0, 493.88, 587.33],
          [261.63, 329.63, 392.0],
        ];

  const chordLen = totalSamples / chords.length;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(i / chordLen));
    const localPos = (i - chordIdx * chordLen) / chordLen;
    const freqs = chords[chordIdx];

    const chordEnv = Math.sin(Math.PI * Math.min(1, Math.max(0, localPos)));
    const fadeIn = Math.min(1, t / 0.6);
    const fadeOut = Math.min(1, (durationSec - t) / (kind === "closing" ? 2.4 : 1.5));
    const env = fadeIn * fadeOut * (0.45 + 0.55 * chordEnv);

    let sample = 0;
    for (const f of freqs) {
      sample += Math.sin(2 * Math.PI * f * t);
    }
    sample = (sample / freqs.length) * maxAmp * env;
    const int16 = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    buf.writeInt16LE(int16, i * 2);
  }

  return buf;
}

function mixPcmTracks(basePcm: Buffer, overlayPcm: Buffer, offsetSamples: number): Buffer {
  const out = Buffer.from(basePcm);
  const overlayCount = Math.floor(overlayPcm.length / 2);
  const outCount = Math.floor(out.length / 2);

  for (let i = 0; i < overlayCount; i++) {
    const targetIdx = offsetSamples + i;
    if (targetIdx < 0 || targetIdx >= outCount) continue;
    const a = out.readInt16LE(targetIdx * 2);
    const b = overlayPcm.readInt16LE(i * 2);
    const mixed = Math.max(-32767, Math.min(32767, a + b));
    out.writeInt16LE(mixed, targetIdx * 2);
  }
  return out;
}

function writeWav(filePath: string, pcm: Buffer, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, 4, "ascii");
  header.write("fmt ", 12, 4, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, 4, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(filePath, Buffer.concat([header, pcm]));
}

function encodeMp3(wavPath: string, mp3Path: string) {
  execFileSync(
    "ffmpeg",
    ["-y", "-i", wavPath, "-codec:a", "libmp3lame", "-b:a", "192k", mp3Path],
    { stdio: "pipe" }
  );
}

async function main() {
  const manifestBlocks: Record<
    string,
    {
      blockId: string;
      mp3Url: string;
      wavUrl: string;
      durationSeconds: number;
      sampleRate: number;
      peaks: number[];
      lineCount: number;
      fileSizeBytes: number;
    }
  > = {};

  const pcmByBlockId: Record<string, Buffer> = {};
  let baseSampleRate = 24000;

  for (const block of INITIAL_BLOCKS) {
    const wavPath = path.join(OUT_DIR, `${block.id}.wav`);
    const mp3Path = path.join(OUT_DIR, `${block.id}.mp3`);

    if (block.id === "bloco-abertura" && fs.existsSync(wavPath) && fs.existsSync(mp3Path)) {
      const stat = fs.statSync(wavPath);
      if (Date.now() - stat.mtimeMs < 1800000) {
        const wavBuffer = fs.readFileSync(wavPath);
        const parsed = parseWavHeaderAndPcm(wavBuffer);
        baseSampleRate = parsed.sampleRate;
        pcmByBlockId[block.id] = parsed.pcm;
        const mp3Size = fs.statSync(mp3Path).size;
        const durationSeconds = Number((parsed.pcm.length / (parsed.sampleRate * 2)).toFixed(2));
        manifestBlocks[block.id] = {
          blockId: block.id,
          mp3Url: `/audio/${block.id}.mp3`,
          wavUrl: `/audio/${block.id}.wav`,
          durationSeconds,
          sampleRate: parsed.sampleRate,
          peaks: computePeaks(parsed.pcm, 64),
          lineCount: block.lines.length,
          fileSizeBytes: mp3Size,
        };
        console.log(`Reusing fresh ${block.id}: ${durationSeconds}s, ${(mp3Size / 1024).toFixed(1)} KB MP3`);
        continue;
      }
    }

    console.log(`Generating clean TTS for ${block.id} (${block.lines.length} lines)...`);
    const res = await fetch("http://127.0.0.1:3000/api/tts/generate-block", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        blockTitle: block.title,
        lines: block.lines.map((l) => ({ speaker: l.speaker, text: l.text })),
      }),
    });

    const data = (await res.json()) as {
      audioBase64?: string;
      sampleRate?: number;
      error?: string;
    };

    if (!res.ok || !data.audioBase64) {
      throw new Error(`Failed ${block.id}: ${data.error || res.status}`);
    }

    const wavBuffer = Buffer.from(data.audioBase64, "base64");
    const parsed = parseWavHeaderAndPcm(wavBuffer);
    baseSampleRate = parsed.sampleRate;
    pcmByBlockId[block.id] = parsed.pcm;

    writeWav(wavPath, parsed.pcm, parsed.sampleRate);
    encodeMp3(wavPath, mp3Path);

    const mp3Size = fs.statSync(mp3Path).size;
    const durationSeconds = Number((parsed.pcm.length / (parsed.sampleRate * 2)).toFixed(2));

    manifestBlocks[block.id] = {
      blockId: block.id,
      mp3Url: `/audio/${block.id}.mp3`,
      wavUrl: `/audio/${block.id}.wav`,
      durationSeconds,
      sampleRate: parsed.sampleRate,
      peaks: computePeaks(parsed.pcm, 64),
      lineCount: block.lines.length,
      fileSizeBytes: mp3Size,
    };

    console.log(`  -> Done ${block.id}: ${durationSeconds}s, ${(mp3Size / 1024).toFixed(1)} KB MP3`);
    await new Promise((r) => setTimeout(r, 6000));
  }

  // Assemble Full Episode:
  // 1. Soft opening music intro (2.2s lead + soft ducked bed under Bloco 01 Abertura, fading out cleanly before Bloco 02)
  // 2. Bloco 02 (100% clean news speech)
  // 3. 0.7s pause -> Intervalo -> 0.7s pause
  // 4. Bloco 03 (100% clean news speech + despedida)
  // 5. Soft closing musical fade-out (5.2s)
  const openingLeadSamples = Math.floor(baseSampleRate * 2.2);
  const openingLeadSilence = Buffer.alloc(openingLeadSamples * 2, 0);
  const silence700ms = Buffer.alloc(Math.floor(baseSampleRate * 0.7) * 2, 0);

  const aberturaPcm = pcmByBlockId["bloco-abertura"];
  const aberturaSec = aberturaPcm.length / (baseSampleRate * 2);
  const openingSectionBase = Buffer.concat([openingLeadSilence, aberturaPcm, silence700ms]);
  const openingPad = buildWarmPadPcm(2.2 + aberturaSec + 0.4, baseSampleRate, "opening", 0.12);
  const openingMixed = mixPcmTracks(openingSectionBase, openingPad, 0);

  const closingPad = buildWarmPadPcm(5.2, baseSampleRate, "closing", 0.14);

  const fullEpisodePcm = Buffer.concat([
    openingMixed,
    pcmByBlockId["bloco-2-noticias"],
    silence700ms,
    pcmByBlockId["bloco-intervalo"],
    silence700ms,
    pcmByBlockId["bloco-3-noticias"],
    closingPad,
  ]);

  const epWavPath = path.join(OUT_DIR, "giro-sud-radio-luz-do-evangelho.wav");
  const epMp3Path = path.join(OUT_DIR, "giro-sud-radio-luz-do-evangelho.mp3");
  writeWav(epWavPath, fullEpisodePcm, baseSampleRate);
  encodeMp3(epWavPath, epMp3Path);

  const epMp3Size = fs.statSync(epMp3Path).size;
  const epDuration = Number((fullEpisodePcm.length / (baseSampleRate * 2)).toFixed(2));

  const manifest = {
    generatedAt: new Date().toISOString(),
    blocks: manifestBlocks,
    episode: {
      mp3Url: "/audio/giro-sud-radio-luz-do-evangelho.mp3",
      wavUrl: "/audio/giro-sud-radio-luz-do-evangelho.wav",
      durationSeconds: epDuration,
      sampleRate: baseSampleRate,
      peaks: computePeaks(fullEpisodePcm, 72),
      fileSizeBytes: epMp3Size,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(
    `Full episode ready: ${epDuration}s, ${(epMp3Size / 1024).toFixed(1)} KB MP3`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
