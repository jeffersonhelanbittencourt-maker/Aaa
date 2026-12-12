import "dotenv/config";
import { GoogleGenAI, Modality, Type } from "@google/genai";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const textAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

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

export type SpeakerRole = "DAVI" | "CLARA" | "SENIOR" | "JOVEM";

export interface DialogueLineInput {
  speaker: SpeakerRole;
  text: string;
}

const VOICE_MAP: Record<SpeakerRole, string> = {
  DAVI: "Charon",
  CLARA: "Kore",
  SENIOR: "Orus",
  JOVEM: "Zephyr",
};

const STYLE_MAP: Record<SpeakerRole, string> = {
  DAVI: "Locutor de rádio FM brasileiro, voz masculina calorosa, firme e informativa, ritmo natural e próximo.",
  CLARA: "Locutora de rádio FM brasileira, voz feminina clara, acolhedora e objetiva, ritmo natural e próximo.",
  SENIOR: "Irmão mais velho e experiente falando no rádio brasileiro, voz masculina madura, serena, sábia e paternal.",
  JOVEM: "Jovem adulta brasileira participando de conversa de rádio, voz clara, esperançosa, natural e animada.",
};

function normalizeSpeaker(raw?: string): SpeakerRole {
  const upper = String(raw ?? "DAVI").toUpperCase();
  if (upper === "CLARA") return "CLARA";
  if (upper === "SENIOR" || upper === "SÊNIOR") return "SENIOR";
  if (upper === "JOVEM") return "JOVEM";
  return "DAVI";
}

function sanitizeSpokenText(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/^\s*(?:DAVI|CLARA|SENIOR|SÊNIOR|JOVEM)\s*:\s*/i, "")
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

  const threshold = 220;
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

async function synthesizeViaLiveApi(line: DialogueLineInput): Promise<ParsedWav> {
  const chunks: Buffer[] = [];
  let finished = false;
  let resolveDone!: () => void;
  let rejectDone!: (err: Error) => void;
  const donePromise = new Promise<void>((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });

  const roleDesc = STYLE_MAP[line.speaker];

  const session = await liveAi.live.connect({
    model: "gemini-4-live",
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: VOICE_MAP[line.speaker] },
        },
      },
      systemInstruction: `Você atua como ${roleDesc}. Leia em voz alta exclusivamente as palavras enviadas pelo usuário em português do Brasil, sem adicionar introduções, comentários ou nomes de locutores.`,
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
    await new Promise((r) => setTimeout(r, 340));
    session.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [{ text: line.text }],
        },
      ],
      turnComplete: true,
    });

    await Promise.race([
      donePromise,
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("Tempo esgotado na síntese de voz Live.")), 24000)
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
    const response = await withRetry(
      () =>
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
        }),
      2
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

async function synthesizeChunk(lines: DialogueLineInput[]): Promise<ParsedWav[]> {
  const uniqueSpeakers = Array.from(new Set(lines.map((l) => l.speaker)));

  // Fast dual-speaker path strictly when only DAVI & CLARA appear
  if (
    uniqueSpeakers.length === 2 &&
    uniqueSpeakers.includes("DAVI") &&
    uniqueSpeakers.includes("CLARA")
  ) {
    try {
      const response = await withRetry(
        () =>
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
          }),
        2
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const parsed = extractWavPcm(Buffer.from(base64Audio, "base64"));
        return [
          {
            ...parsed,
            pcmData: trimEdgeSilence(parsed.pcmData, parsed.sampleRate),
          },
        ];
      }
    } catch {
      // Fall through cleanly to single-turn per-voice synthesis with Live API fallback
    }
  }

  const results: ParsedWav[] = [];
  for (const line of lines) {
    results.push(await synthesizeSingleTurn(line));
  }
  return results;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  console.error("[API Error]", raw);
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
      message: `Limite de requisições da API atingido no momento. Tente novamente em alguns segundos.`,
    };
  }
  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      message: "Modelo não encontrado. Verifique a configuração do servidor.",
    };
  }
  return {
    status: 500,
    message: raw || "Erro inesperado no processamento do estúdio.",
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

  app.post("/api/ai/create-radio-segment", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Variável GEMINI_API_KEY não configurada no servidor.",
      });
      return;
    }

    try {
      const prompt = String(req.body?.prompt ?? "").trim();
      const preset = String(req.body?.preset ?? "").trim();
      const includeMultiGen = Boolean(req.body?.includeMultiGen ?? true);

      if (!prompt) {
        res.status(400).json({ error: "Descreva o programa, reflexão ou convite que deseja criar." });
        return;
      }

      const todayStr = new Date().toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });

      const systemInstruction = `Você é o diretor artístico e roteirista da emissora digital independente "Rádio Luz do Evangelho" (Slogan: "Uma voz de esperança. Uma luz para sua jornada.").
Data de hoje: ${todayStr}.

Contexto do currículo "Vem, e Segue-Me" (Velho Testamento 2026) de dezembro de 2026:
- Semana de 7 a 13 de dezembro de 2026: Ageu 1–2; Zacarias 1–4; 7–14 ("Santidade ao Senhor"). Temas: colocar o Senhor em primeiro lugar, reconstrução do templo, vestes limpas de Josué pela Expiação de Cristo, "Não por força nem por violência, mas pelo meu Espírito" (Zacarias 4:6), profecia messiânica de Zacarias 9:9 e "Santidade ao Senhor" (Zacarias 14:20).
- Próxima semana (14 a 20 de dezembro de 2026): Malaquias 1–4 ("Voltarei para vós"). Temas: fogo do refinador, dízimos e ofertas ("provai-me nisto"), Elias e os corações dos pais aos filhos.
- Semana de Natal (21 a 27 de dezembro de 2026): Especial de Natal — O Nascimento e Missão Redentora de Jesus Cristo.

Regras obrigatórias do estúdio:
1. Idioma: 100% Português do Brasil natural, caloroso e claro para rádio FM.
2. Emissora independente: deixe claro quando aplicável que a Rádio Luz do Evangelho não possui vínculo oficial com A Igreja de Jesus Cristo dos Santos dos Últimos Dias.
3. PROIBIDO colocar nomes de locutores ("Davi:", "Clara:", "[pausa]", "música:") dentro do texto das falas ("text"). Cada item em "lines" deve ter apenas as palavras exatas que serão faladas em voz alta. Nunca coloque "Davi" ou "Clara" como vocativo se dirigindo um ao outro.
4. Vozes disponíveis em "speaker":
   - "DAVI": Apresentador principal (voz masculina calorosa e firme)
   - "CLARA": Apresentadora principal (voz feminina clara e acolhedora)
   - "SENIOR": Irmão veterano / pessoa mais velha, sábia, serena e experiente
   - "JOVEM": Jovem convidada entusiasmada, prática e sincera
${includeMultiGen ? 'Use pelo menos 3 vozes distintas (incluindo "SENIOR" e/ou "JOVEM" junto com "DAVI" e "CLARA") sempre que o pedido for um programa de estudo, mesa-redonda, Vem e Segue-Me ou bate-papo.' : ""}
5. Categorias válidas em "category": "vem_segue_me" | "musica" | "convite" | "intervalo" | "reflexao" | "radionovela".
6. Se o usuário pedir "propaganda" ou "convite da igreja", crie no estilo elegante de spot institucional de rádio convidando pessoas para visitar uma reunião dominical, conhecer o Evangelho, estudar o Livro de Mórmon, falar com missionários ou descobrir a história da família — com acolhimento e zero comércio.
7. Em "technicalNotes", inclua explicações técnicas, contexto histórico das escrituras ou dicas práticas de locução e produção. Em "scheduleTip", explique como encaixar na grade (ex.: sequência com hinos e intervalos para compor um bloco de 30 a 60 minutos).
8. Gere entre 6 e 16 falas ricas e bem ritmadas (ou 3 a 5 falas se for um intervalo curto).`;

      const response = await textAi.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: preset ? `[Tipo sugerido: ${preset}]\nPedido do radialista: ${prompt}` : prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: [
                  "vem_segue_me",
                  "musica",
                  "convite",
                  "intervalo",
                  "reflexao",
                  "radionovela",
                ],
              },
              allowMusicBed: { type: Type.BOOLEAN },
              technicalNotes: { type: Type.STRING },
              scheduleTip: { type: Type.STRING },
              lines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    speaker: {
                      type: Type.STRING,
                      enum: ["DAVI", "CLARA", "SENIOR", "JOVEM"],
                    },
                    text: { type: Type.STRING },
                  },
                  required: ["speaker", "text"],
                },
              },
            },
            required: [
              "title",
              "subtitle",
              "category",
              "allowMusicBed",
              "technicalNotes",
              "scheduleTip",
              "lines",
            ],
          },
        },
      });

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
        title?: string;
        subtitle?: string;
        category?: string;
        allowMusicBed?: boolean;
        technicalNotes?: string;
        scheduleTip?: string;
        lines?: Array<{ speaker?: string; text?: string }>;
      };

      const cleanLines = (parsed.lines ?? [])
        .map((item, idx) => ({
          id: `ai-${Date.now()}-${idx}`,
          speaker: normalizeSpeaker(item.speaker),
          text: sanitizeSpokenText(String(item.text ?? "")).replace(/\bSúde\b/g, "SUD"),
        }))
        .filter((item) => item.text.length > 0);

      if (cleanLines.length === 0) {
        throw new Error("A IA não retornou falas válidas para este roteiro.");
      }

      res.json({
        title: parsed.title || "Programa Especial Criado por IA",
        subtitle: parsed.subtitle || "Roteiro inédito para a Rádio Luz do Evangelho",
        category: parsed.category || "musica",
        allowMusicBed: Boolean(parsed.allowMusicBed),
        technicalNotes: parsed.technicalNotes || "",
        scheduleTip: parsed.scheduleTip || "",
        lines: cleanLines,
      });
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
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
          speaker: normalizeSpeaker(item.speaker),
          text: sanitizeSpokenText(String(item.text ?? "")),
        }))
        .filter((item) => item.text.length > 0);

      if (cleanedLines.length === 0) {
        res.status(400).json({ error: "Todas as falas estão vazias após a limpeza de marcações." });
        return;
      }

      const CHUNK_SIZE = 4;
      const chunks: DialogueLineInput[][] = [];
      for (let i = 0; i < cleanedLines.length; i += CHUNK_SIZE) {
        chunks.push(cleanedLines.slice(i, i + CHUNK_SIZE));
      }

      const parsedTurns: ParsedWav[] = [];
      for (let i = 0; i < chunks.length; i++) {
        const chunkResults = await synthesizeChunk(chunks[i]);
        parsedTurns.push(...chunkResults);
        if (i < chunks.length - 1) {
          await new Promise((r) => setTimeout(r, 700));
        }
      }

      const base = parsedTurns[0];
      const { wavBuffer, durationSeconds } = buildCanonicalWav(
        parsedTurns.map((c) => c.pcmData),
        base.sampleRate,
        base.numChannels,
        base.bitsPerSample,
        280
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
      const speaker = normalizeSpeaker(req.body?.speaker);
      const samples: Record<SpeakerRole, string> = {
        DAVI: "Você está na Rádio Luz do Evangelho. Uma voz de esperança, uma luz para sua jornada.",
        CLARA: "Aqui é o Giro Súde, na Rádio Luz do Evangelho, trazendo informações com clareza e acolhimento.",
        SENIOR: "Ao longo dos anos aprendemos que aplicar o coração às escrituras traz firmeza e paz para toda a família.",
        JOVEM: "É incrível ver como os ensinamentos antigos dos profetas fazem todo sentido nos desafios da nossa semana hoje!",
      };

      const parsed = await synthesizeSingleTurn({ speaker, text: samples[speaker] });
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
