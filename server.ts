import "dotenv/config";
import { GoogleGenAI, Modality } from "@google/genai";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// speechMetadata, speechConfig, and Live API require v1beta on @google/genai >= 3.0.0.
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export type SpeakerRole = "DAVI" | "CLARA";

export interface DialogueLineInput {
  speaker: SpeakerRole;
  text: string;
}

const VOICE_MAP: Record<SpeakerRole, string> = {
  DAVI: "Charon",
  CLARA: "Kore",
};

const STYLE_MAP: Record<SpeakerRole, string> = {
  DAVI: "Locutor de rádio FM brasileiro, voz masculina calorosa, firme e informativa, ritmo natural e próximo, sem exagero teatral.",
  CLARA: "Locutora de rádio FM brasileira, voz feminina clara, acolhedora e objetiva, ritmo natural e próximo, sem exagero teatral.",
};

function sanitizeSpokenText(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/^\s*(?:DAVI|CLARA)\s*:\s*/i, "")
    .replace(/^\s*\d{1,3}\s*[.)-]\s*/, "")
    .replace(/\bSUD\b/g, "Súde")
    .replace(/\s+/g, " ")
    .trim();
}

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
}

function extractWavPcm(wavBuffer: Buffer): ParsedWav {
  if (
    wavBuffer.length < 44 ||
    wavBuffer.toString("ascii", 0, 4) !== "RIFF" ||
    wavBuffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return {
      sampleRate: 24000,
      numChannels: 1,
      bitsPerSample: 16,
      pcmData: wavBuffer,
    };
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let pcmData: Buffer | null = null;

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = Math.min(chunkStart + chunkSize, wavBuffer.length);

    if (chunkId === "fmt " && chunkEnd - chunkStart >= 16) {
      numChannels = wavBuffer.readUInt16LE(chunkStart + 2);
      sampleRate = wavBuffer.readUInt32LE(chunkStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(chunkStart + 14);
    } else if (chunkId === "data") {
      pcmData = wavBuffer.subarray(chunkStart, chunkEnd);
      break;
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData: pcmData ?? wavBuffer.subarray(44),
  };
}

function trimEdgeSilence(pcm: Buffer, sampleRate = 24000): Buffer {
  const sampleCount = Math.floor(pcm.length / 2);
  if (sampleCount === 0) return pcm;

  const threshold = 220; // ~0.7% of 16-bit full scale
  const padSamples = Math.floor(sampleRate * 0.05);

  let firstNonSilent = 0;
  while (
    firstNonSilent < sampleCount &&
    Math.abs(pcm.readInt16LE(firstNonSilent * 2)) < threshold
  ) {
    firstNonSilent++;
  }

  let lastNonSilent = sampleCount - 1;
  while (
    lastNonSilent > firstNonSilent &&
    Math.abs(pcm.readInt16LE(lastNonSilent * 2)) < threshold
  ) {
    lastNonSilent--;
  }

  const start = Math.max(0, firstNonSilent - padSamples);
  const end = Math.min(sampleCount, lastNonSilent + padSamples + 1);
  if (end <= start) return pcm;

  return pcm.subarray(start * 2, end * 2);
}

function buildCanonicalWav(
  pcmChunks: Buffer[],
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16,
  gapMs = 300
): { wavBuffer: Buffer; durationSeconds: number } {
  const bytesPerSample = (bitsPerSample / 8) * numChannels;
  const rawSilenceBytes = Math.floor((sampleRate * gapMs) / 1000) * bytesPerSample;
  const silenceBytes = rawSilenceBytes - (rawSilenceBytes % bytesPerSample);
  const silenceBuffer = Buffer.alloc(silenceBytes, 0);

  const combinedParts: Buffer[] = [];
  pcmChunks.forEach((chunk, index) => {
    combinedParts.push(chunk);
    if (index < pcmChunks.length - 1 && silenceBytes > 0) {
      combinedParts.push(silenceBuffer);
    }
  });

  const pcmTotal = Buffer.concat(combinedParts);
  const header = Buffer.alloc(44);

  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(36 + pcmTotal.length, 4);
  header.write("WAVE", 8, 4, "ascii");
  header.write("fmt ", 12, 4, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * bytesPerSample, 28);
  header.writeUInt16LE(bytesPerSample, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, 4, "ascii");
  header.writeUInt32LE(pcmTotal.length, 40);

  const wavBuffer = Buffer.concat([header, pcmTotal]);
  const durationSeconds = pcmTotal.length / (sampleRate * bytesPerSample);
  return { wavBuffer, durationSeconds };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRateLimit = msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
      const isTransient =
        isRateLimit ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT");

      if (!isTransient || attempt === maxAttempts) {
        throw error;
      }
      const waitMs = isRateLimit ? 10000 * attempt : 2000 * attempt;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

// Uses gemini-3.8-flash-tts multi-speaker without placing speaker names inside part.text
async function synthesizeMultiSpeakerChunk(lines: DialogueLineInput[]): Promise<ParsedWav> {
  const uniqueSpeakers = Array.from(new Set(lines.map((l) => l.speaker)));

  if (uniqueSpeakers.length === 2) {
    const response = await withRetry(() =>
      ttsAi.models.generateContent({
        model: "gemini-3.8-flash-tts",
        contents: [
          {
            role: "user",
            parts: lines.map((line) => ({
              text: line.text,
              speechMetadata: {
                speaker: line.speaker,
                style: STYLE_MAP[line.speaker],
              },
            })),
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: "DAVI",
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: VOICE_MAP.DAVI },
                  },
                },
                {
                  speaker: "CLARA",
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: VOICE_MAP.CLARA },
                  },
                },
              ],
            },
          },
        },
      })
    );

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("O modelo de voz não retornou áudio para o trecho enviado.");
    }
    const parsed = extractWavPcm(Buffer.from(base64Audio, "base64"));
    return {
      ...parsed,
      pcmData: trimEdgeSilence(parsed.pcmData, parsed.sampleRate),
    };
  }

  return synthesizeSingleTurn({
    speaker: uniqueSpeakers[0],
    text: lines.map((l) => l.text).join(" "),
  });
}

async function synthesizeViaLiveApi(line: DialogueLineInput): Promise<ParsedWav> {
  const chunks: Buffer[] = [];
  let finished = false;
  let resolveDone!: () => void;
  let rejectDone!: (err: Error) => void;
  const donePromise = new Promise<void>((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });

  const roleDesc =
    line.speaker === "DAVI"
      ? "um locutor de rádio FM brasileiro, voz masculina calorosa, firme e natural"
      : "uma locutora de rádio FM brasileira, voz feminina clara, acolhedora e natural";

  const session = await liveAi.live.connect({
    model: "gemini-4-live",
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: VOICE_MAP[line.speaker] },
        },
      },
      systemInstruction: `Você é ${roleDesc}. Leia exatamente, palavra por palavra, apenas o texto solicitado em português do Brasil, sem adicionar introduções, comentários ou nomes de locutores.`,
    },
    callbacks: {
      onmessage: (msg) => {
        const sc = msg.serverContent;
        for (const part of sc?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            chunks.push(Buffer.from(part.inlineData.data, "base64"));
          }
        }
        if (sc?.turnComplete && !finished) {
          finished = true;
          resolveDone();
        }
      },
      onerror: (e) => {
        if (!finished) {
          finished = true;
          rejectDone(new Error(String(e)));
        }
      },
      onclose: () => {
        if (!finished) {
          finished = true;
          resolveDone();
        }
      },
    },
  });

  try {
    session.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [{ text: `Leia exatamente este texto: ${line.text}` }],
        },
      ],
      turnComplete: true,
    });

    await Promise.race([
      donePromise,
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("Tempo esgotado na síntese de voz Live.")), 20000)
      ),
    ]);
  } finally {
    session.close();
  }

  const pcm = Buffer.concat(chunks);
  if (pcm.length === 0) {
    throw new Error("A API Live não retornou áudio para a fala selecionada.");
  }
  return {
    sampleRate: 24000,
    numChannels: 1,
    bitsPerSample: 16,
    pcmData: trimEdgeSilence(pcm, 24000),
  };
}

async function synthesizeSingleTurn(line: DialogueLineInput): Promise<ParsedWav> {
  try {
    const response = await withRetry(() =>
      ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: line.text,
                speechMetadata: {
                  style: STYLE_MAP[line.speaker],
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: VOICE_MAP[line.speaker] },
            },
          },
        },
      })
    );

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("O modelo de voz não retornou áudio para a fala selecionada.");
    }

    const parsed = extractWavPcm(Buffer.from(base64Audio, "base64"));
    return {
      ...parsed,
      pcmData: trimEdgeSilence(parsed.pcmData, parsed.sampleRate),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
      return synthesizeViaLiveApi(line);
    }
    throw err;
  }
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  console.error("[TTS Error]", raw);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        "Chave da API Gemini inválida ou sem permissão. Verifique a chave configurada em Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: `Limite de requisições da API atingido no momento. (${raw.slice(0, 220)})`,
    };
  }
  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      message: "Modelo de síntese de voz não encontrado. Verifique a configuração do servidor.",
    };
  }
  return {
    status: 500,
    message: raw || "Erro inesperado ao gerar o áudio deste bloco.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/tts/generate-block", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error:
          "Variável GEMINI_API_KEY não configurada no servidor. Configure a chave em Settings > Secrets.",
      });
      return;
    }

    try {
      const body = req.body as {
        lines?: Array<{ speaker?: string; text?: string }>;
      };

      if (!Array.isArray(body.lines) || body.lines.length === 0) {
        res.status(400).json({ error: "Envie ao menos uma fala válida para gerar o áudio." });
        return;
      }

      const cleanedLines: DialogueLineInput[] = body.lines
        .map((item) => ({
          speaker: (item.speaker === "CLARA" ? "CLARA" : "DAVI") as SpeakerRole,
          text: sanitizeSpokenText(String(item.text ?? "")),
        }))
        .filter((item) => item.text.length > 0);

      if (cleanedLines.length === 0) {
        res.status(400).json({ error: "Todas as falas estão vazias após a limpeza de marcações." });
        return;
      }

      // Chunk into groups of 5 dialogue turns using multiSpeakerVoiceConfig without speaker-name prefixes in text
      const CHUNK_SIZE = 5;
      const chunks: DialogueLineInput[][] = [];
      for (let i = 0; i < cleanedLines.length; i += CHUNK_SIZE) {
        chunks.push(cleanedLines.slice(i, i + CHUNK_SIZE));
      }

      const parsedTurns: ParsedWav[] = [];
      for (let i = 0; i < chunks.length; i++) {
        const result = await synthesizeMultiSpeakerChunk(chunks[i]);
        parsedTurns.push(result);
        if (i < chunks.length - 1) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      const base = parsedTurns[0];
      const { wavBuffer, durationSeconds } = buildCanonicalWav(
        parsedTurns.map((c) => c.pcmData),
        base.sampleRate,
        base.numChannels,
        base.bitsPerSample,
        300
      );

      res.json({
        audioBase64: wavBuffer.toString("base64"),
        mimeType: "audio/wav",
        durationSeconds,
        sampleRate: base.sampleRate,
        chunkCount: parsedTurns.length,
      });
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/tts/audition-voice", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Variável GEMINI_API_KEY não configurada no servidor.",
      });
      return;
    }

    try {
      const speaker: SpeakerRole = req.body?.speaker === "CLARA" ? "CLARA" : "DAVI";
      const sampleText =
        speaker === "DAVI"
          ? "Você está na Rádio Luz do Evangelho. Uma voz de esperança, uma luz para sua jornada."
          : "Aqui é o Giro Súde, na Rádio Luz do Evangelho, trazendo informações com clareza e acolhimento.";

      const parsed = await synthesizeSingleTurn({ speaker, text: sampleText });
      const { wavBuffer, durationSeconds } = buildCanonicalWav(
        [parsed.pcmData],
        parsed.sampleRate,
        parsed.numChannels,
        parsed.bitsPerSample,
        0
      );

      res.json({
        audioBase64: wavBuffer.toString("base64"),
        mimeType: "audio/wav",
        durationSeconds,
        sampleRate: parsed.sampleRate,
      });
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Rádio Luz do Evangelho studio listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
