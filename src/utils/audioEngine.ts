import { Mp3Encoder } from "@breezystack/lamejs";
import type { AssemblySettings, GeneratedAudio, ScriptBlock } from "../types/radio";

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function createWavBlobUrl(base64: string): string {
  const bytes = base64ToUint8Array(base64);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

export async function decodeBase64WavToBuffer(
  audioCtx: BaseAudioContext,
  base64: string
): Promise<AudioBuffer> {
  const bytes = base64ToUint8Array(base64);
  const copy = bytes.slice().buffer;
  return audioCtx.decodeAudioData(copy);
}

export function extractWaveformPeaks(buffer: AudioBuffer, barCount = 64): number[] {
  const channel = buffer.getChannelData(0);
  if (channel.length === 0) {
    return Array.from({ length: barCount }, () => 0.12);
  }
  const step = Math.max(1, Math.floor(channel.length / barCount));
  const peaks: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const start = i * step;
    const end = Math.min(channel.length, start + step);
    let maxAmp = 0;
    for (let j = start; j < end; j++) {
      const amp = Math.abs(channel[j]);
      if (amp > maxAmp) {
        maxAmp = amp;
      }
    }
    peaks.push(Math.max(0.08, Math.min(1, maxAmp)));
  }

  return peaks;
}

export async function encodeAudioBufferToMp3(
  buffer: AudioBuffer,
  kbps: 128 | 192 = 192,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const sampleRate = buffer.sampleRate;
  const channelData = buffer.getChannelData(0);
  const samples = new Int16Array(channelData.length);

  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    samples[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152;
  const mp3Chunks: Uint8Array[] = [];

  for (let i = 0; i < samples.length; i += blockSize) {
    const slice = samples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
    if (onProgress && i % (blockSize * 40) === 0) {
      onProgress(Math.min(95, Math.round((i / samples.length) * 95)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  onProgress?.(100);
  const parts = mp3Chunks.map((chunk) => chunk.buffer as ArrayBuffer);
  return new Blob(parts, { type: "audio/mp3" });
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const sampleRate = buffer.sampleRate;
  const channelData = buffer.getChannelData(0);
  const dataLength = channelData.length * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

function scheduleWarmMusicBed(
  ctx: OfflineAudioContext,
  startTime: number,
  duration: number,
  kind: "opening" | "closing",
  maxGain: number
) {
  // Soft, gentle harmonic pad (never harsh, strictly capped at low volume)
  const safeGain = Math.min(0.28, Math.max(0.04, maxGain));
  const chords =
    kind === "opening"
      ? [
          [261.63, 329.63, 392.0], // C major
          [293.66, 349.23, 440.0], // Dm7 feel
          [261.63, 329.63, 392.0], // C major
        ]
      : [
          [349.23, 440.0, 523.25], // F major
          [392.0, 493.88, 587.33], // G major
          [261.63, 329.63, 392.0], // C major resolve
        ];

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, startTime);
  masterGain.gain.linearRampToValueAtTime(safeGain, startTime + 0.8);
  masterGain.gain.setValueAtTime(safeGain, startTime + Math.max(0.9, duration - 1.8));
  masterGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(950, startTime);

  masterGain.connect(filter);
  filter.connect(ctx.destination);

  const stepDuration = duration / chords.length;
  chords.forEach((chord, idx) => {
    const chordStart = startTime + idx * stepDuration;
    const chordEnd = chordStart + stepDuration + 0.35;

    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, chordStart);

      const noteGain = ctx.createGain();
      noteGain.gain.setValueAtTime(0.0001, chordStart);
      noteGain.gain.linearRampToValueAtTime(0.25, chordStart + 0.35);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, chordEnd);

      osc.connect(noteGain);
      noteGain.connect(masterGain);

      osc.start(chordStart);
      osc.stop(chordEnd + 0.05);
    });
  });
}

export async function assembleEpisodeAudioBuffer(
  blocks: ScriptBlock[],
  generatedMap: Record<string, GeneratedAudio>,
  settings: AssemblySettings
): Promise<AudioBuffer> {
  const sampleRate = 24000;
  const tempCtx = new AudioContext({ sampleRate });

  const enabledBlocks = blocks.filter((b) => b.enabled && generatedMap[b.id]);
  if (enabledBlocks.length === 0) {
    await tempCtx.close();
    throw new Error("Gere e habilite ao menos um bloco de áudio antes de montar o episódio.");
  }

  const decodedItems: Array<{ block: ScriptBlock; buffer: AudioBuffer }> = [];
  for (const block of enabledBlocks) {
    const audio = generatedMap[block.id];
    let buffer: AudioBuffer;
    if (audio.audioBase64) {
      buffer = await decodeBase64WavToBuffer(tempCtx, audio.audioBase64);
    } else if (audio.wavUrl || audio.blobUrl) {
      const res = await fetch(audio.wavUrl ?? audio.blobUrl);
      const arr = await res.arrayBuffer();
      buffer = await tempCtx.decodeAudioData(arr);
    } else {
      throw new Error(`Fonte de áudio indisponível para ${block.title}.`);
    }
    decodedItems.push({ block, buffer });
  }
  await tempCtx.close();

  const openingLeadSeconds = settings.includeOpeningBed ? 2.2 : 0;
  const closingTailSeconds = settings.includeClosingBed ? 5.2 : 0.4;

  let totalDuration = openingLeadSeconds;
  decodedItems.forEach((item, index) => {
    totalDuration += item.buffer.duration;
    if (index < decodedItems.length - 1) {
      totalDuration += settings.blockPauseSeconds;
    }
  });
  totalDuration += closingTailSeconds;

  const totalFrames = Math.ceil(totalDuration * sampleRate);
  const offlineCtx = new OfflineAudioContext(1, totalFrames, sampleRate);

  const aberturaItem = decodedItems.find((item) => item.block.category === "abertura");
  if (settings.includeOpeningBed) {
    // Low-volume warm opening bed fading out completely before news speech starts
    const introDuration = aberturaItem
      ? openingLeadSeconds + aberturaItem.buffer.duration + 0.4
      : openingLeadSeconds + 1.0;
    scheduleWarmMusicBed(offlineCtx, 0, introDuration, "opening", settings.musicBedVolume);
  }

  let cursor = openingLeadSeconds;
  for (let i = 0; i < decodedItems.length; i++) {
    const { block, buffer } = decodedItems[i];
    const src = offlineCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(offlineCtx.destination);
    src.start(cursor);

    // Optional soft bed ONLY for intervalo blocks if enabled, never on news blocks!
    if (block.allowMusicBed && block.category === "intervalo" && settings.includeOpeningBed) {
      scheduleWarmMusicBed(
        offlineCtx,
        cursor,
        buffer.duration + 0.5,
        "opening",
        settings.musicBedVolume * 0.65
      );
    }

    cursor += buffer.duration;
    if (i < decodedItems.length - 1) {
      cursor += settings.blockPauseSeconds;
    }
  }

  if (settings.includeClosingBed) {
    const closingStart = Math.max(0, cursor - 0.8);
    scheduleWarmMusicBed(
      offlineCtx,
      closingStart,
      closingTailSeconds + 0.8,
      "closing",
      settings.musicBedVolume
    );
  }

  return offlineCtx.startRendering();
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
