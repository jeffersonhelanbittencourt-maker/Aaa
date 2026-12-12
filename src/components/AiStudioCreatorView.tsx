import {
  ArrowRight,
  Download,
  Loader2,
  Plus,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { AiGeneratedSegment, ScriptBlock, SpeakerRole } from "../types/radio";
import {
  base64ToUint8Array,
  createWavBlobUrl,
  decodeBase64WavToBuffer,
  encodeAudioBufferToMp3,
  extractWaveformPeaks,
  triggerBlobDownload,
} from "../utils/audioEngine";
import { SPEAKER_META } from "../utils/scriptRules";
import { AudioPlayerBar } from "./AudioPlayerBar";

interface AiStudioCreatorViewProps {
  initialPrompt?: string;
  initialPreset?: string;
  onAddSegmentToBlocks: (segment: AiGeneratedSegment) => void;
}

const QUICK_PROMPTS = [
  {
    preset: "Vem, e Segue-Me (3 gerações)",
    label: "Vem, e Segue-Me da semana",
    prompt:
      "Crie um bloco aprofundado do programa Vem, e Segue-Me desta semana (7 a 13 de dezembro de 2026: Ageu 1–2 e Zacarias 1–4; 7–14 — 'Santidade ao Senhor'), com abertura, contexto histórico de 520 a.C., explicação técnica para o estudo diário e conversa entre os apresentadores, um irmão mais velho experiente e uma jovem convidada.",
  },
  {
    preset: "Vem, e Segue-Me Próxima Semana",
    label: "Vem, e Segue-Me (Malaquias)",
    prompt:
      "Prepare o programa Vem, e Segue-Me da próxima semana (14 a 20 de dezembro de 2026: Malaquias 1–4 — 'Voltarei para vós'), explicando o fogo do refinador, dízimos e ofertas e a missão de Elias com um irmão mais velho, uma jovem e os apresentadores.",
  },
  {
    preset: "Convite Institucional (Estilo Propaganda)",
    label: "Convite estilo propaganda",
    prompt:
      "Crie um spot de rádio estilo propaganda acolhedora convidando todos os ouvintes a visitarem uma reunião dominical da Igreja perto de casa, conhecerem mais sobre o Evangelho restaurado de Jesus Cristo e sentirem paz em família.",
  },
  {
    preset: "Reflexão das Escrituras",
    label: "Reflexão das escrituras",
    prompt:
      "Crie uma reflexão inspiradora para começar o dia baseada em Zacarias 4:6 e Alma 37:6, mostrando como pequenas ações de fé constroem milagres no lar.",
  },
  {
    preset: "Intervalo Multi-Assuntos",
    label: "Intervalo com vários assuntos",
    prompt:
      "Crie um intervalo animado de rádio com vários assuntos leves e aleatórios: dica de organização para ouvir a rádio no trânsito, curiosidade sobre músicas da Igreja em vários idiomas, convite de oração e retorno à programação musical.",
  },
];

export function AiStudioCreatorView({
  initialPrompt = "",
  initialPreset = "",
  onAddSegmentToBlocks,
}: AiStudioCreatorViewProps) {
  const [prompt, setPrompt] = useState(
    initialPrompt || QUICK_PROMPTS[0].prompt
  );
  const [preset, setPreset] = useState(initialPreset || QUICK_PROMPTS[0].preset);
  const [includeMultiGen, setIncludeMultiGen] = useState(true);

  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<AiGeneratedSegment | null>(null);

  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioData, setAudioData] = useState<{
    audioBase64: string;
    blobUrl: string;
    durationSeconds: number;
    sampleRate: number;
    peaks: number[];
  } | null>(null);
  const [isEncodingMp3, setIsEncodingMp3] = useState(false);
  const [mp3Progress, setMp3Progress] = useState(0);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      setPreset(initialPreset);
    }
  }, [initialPrompt, initialPreset]);

  const handleGenerateScript = async () => {
    if (!prompt.trim() || isGeneratingScript) return;
    setIsGeneratingScript(true);
    setScriptError(null);
    setAudioError(null);
    try {
      const res = await fetch("/api/ai/create-radio-segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, preset, includeMultiGen }),
      });
      const data = (await res.json()) as AiGeneratedSegment & { error?: string };
      if (!res.ok || !Array.isArray(data.lines)) {
        throw new Error(data.error || "Não foi possível gerar o roteiro com a IA.");
      }
      setGenerated(data);
      if (audioData?.blobUrl) {
        URL.revokeObjectURL(audioData.blobUrl);
      }
      setAudioData(null);
    } catch (err) {
      setScriptError(err instanceof Error ? err.message : "Erro ao falar com a IA.");
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const handleGenerateAudio = async () => {
    if (!generated || isGeneratingAudio) return;
    setIsGeneratingAudio(true);
    setAudioError(null);
    try {
      const res = await fetch("/api/tts/generate-block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: generated.lines.map((l) => ({ speaker: l.speaker, text: l.text })),
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        sampleRate?: number;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || "Falha ao sintetizar as vozes deste roteiro.");
      }
      const ctx = new AudioContext({ sampleRate: data.sampleRate ?? 24000 });
      const buffer = await decodeBase64WavToBuffer(ctx, data.audioBase64);
      const peaks = extractWaveformPeaks(buffer, 64);
      const durationSeconds = buffer.duration;
      await ctx.close();

      if (audioData?.blobUrl) {
        URL.revokeObjectURL(audioData.blobUrl);
      }
      setAudioData({
        audioBase64: data.audioBase64,
        blobUrl: createWavBlobUrl(data.audioBase64),
        durationSeconds,
        sampleRate: data.sampleRate ?? 24000,
        peaks,
      });
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : "Erro ao sintetizar o áudio.");
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const handleDownloadMp3 = async () => {
    if (!audioData || !generated) return;
    setIsEncodingMp3(true);
    setMp3Progress(0);
    try {
      const ctx = new AudioContext({ sampleRate: audioData.sampleRate });
      const buffer = await decodeBase64WavToBuffer(ctx, audioData.audioBase64);
      await ctx.close();
      const blob = await encodeAudioBufferToMp3(buffer, 192, (pct) => setMp3Progress(pct));
      const slug = generated.title
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      triggerBlobDownload(blob, `${slug || "programa-ia"}.mp3`);
    } finally {
      setIsEncodingMp3(false);
    }
  };

  const handleDownloadWav = () => {
    if (!audioData || !generated) return;
    const bytes = base64ToUint8Array(audioData.audioBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "audio/wav" });
    const slug = generated.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    triggerBlobDownload(blob, `${slug || "programa-ia"}.wav`);
  };

  const handleSpeakerChange = (lineId: string, speaker: SpeakerRole) => {
    if (!generated) return;
    setGenerated({
      ...generated,
      lines: generated.lines.map((l) => (l.id === lineId ? { ...l, speaker } : l)),
    });
  };

  const handleLineTextChange = (lineId: string, text: string) => {
    if (!generated) return;
    setGenerated({
      ...generated,
      lines: generated.lines.map((l) => (l.id === lineId ? { ...l, text } : l)),
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Criador IA da Rádio — Roteiros, Vem e Segue-Me e Convites
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Converse com a inteligência artificial do estúdio para inventar novos programas com até
            4 vozes (incluindo irmão mais velho e convidada jovem), roteiros do Vem, e Segue-Me,
            reflexões das escrituras, intervalos ou convites estilo propaganda — e transforme em MP3
            na hora.
          </p>
        </div>

        {/* Quick presets */}
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => {
                setPrompt(q.prompt);
                setPreset(q.preset);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                preset === q.preset
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-800" htmlFor="ai-radio-prompt">
            O que você quer que a IA crie para a sua rádio?
          </label>
          <textarea
            id="ai-radio-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            placeholder="Ex.: Crie um programa de 3 vozes falando sobre o Vem, e Segue-Me desta semana..."
            className="w-full text-sm text-slate-800 bg-white border border-slate-300 rounded-md p-3 focus:outline-none focus:border-slate-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMultiGen}
                onChange={(e) => setIncludeMultiGen(e.target.checked)}
                className="rounded border-slate-300 text-slate-900"
              />
              Incluir vozes de múltiplas gerações (Irmão Sênior + Jovem Convidada além dos locutores)
            </label>

            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={isGeneratingScript || !prompt.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md inline-flex items-center gap-2 whitespace-nowrap"
            >
              {isGeneratingScript ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Criando roteiro com IA...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Gerar Roteiro com IA
                </>
              )}
            </button>
          </div>
        </div>

        {scriptError && (
          <div className="p-3 border border-red-200 bg-red-50 rounded-md text-xs text-red-800">
            {scriptError}
          </div>
        )}
      </div>

      {generated && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <p className="text-xs font-mono text-slate-500">
                  {generated.category} · {generated.lines.length} falas geradas
                </p>
                <h2 className="text-lg font-semibold text-slate-900">{generated.title}</h2>
                <p className="text-sm text-slate-600">{generated.subtitle}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onAddSegmentToBlocks(generated)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Salvar no Roteiro
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleGenerateAudio}
                  disabled={isGeneratingAudio}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md inline-flex items-center gap-2 whitespace-nowrap"
                >
                  {isGeneratingAudio ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sintetizando vozes...
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      Gerar Áudio MP3 Agora
                    </>
                  )}
                </button>
              </div>
            </div>

            {(generated.technicalNotes || generated.scheduleTip) && (
              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {generated.technicalNotes && (
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1">
                    <p className="font-semibold text-slate-900">Explicação Técnica e Editorial</p>
                    <p className="text-slate-600 leading-relaxed">{generated.technicalNotes}</p>
                  </div>
                )}
                {generated.scheduleTip && (
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1">
                    <p className="font-semibold text-slate-900">Sugestão na Grade da Rádio</p>
                    <p className="text-slate-600 leading-relaxed">{generated.scheduleTip}</p>
                  </div>
                )}
              </div>
            )}

            {audioError && (
              <div className="p-3 border border-red-200 bg-red-50 rounded-md text-xs text-red-800">
                {audioError}
              </div>
            )}
          </div>

          {audioData && (
            <AudioPlayerBar
              title={generated.title}
              subtitle="Gerado no Estúdio IA · 24.0 kHz · Pronto para MP3"
              blobUrl={audioData.blobUrl}
              durationSeconds={audioData.durationSeconds}
              peaks={audioData.peaks}
              onDownloadMp3={handleDownloadMp3}
              onDownloadWav={handleDownloadWav}
              isEncodingMp3={isEncodingMp3}
              mp3Progress={mp3Progress}
              autoPlay
            />
          )}

          {/* Editable Lines */}
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Falas Criadas pela IA (Edição Livre)
              </h3>
              <span className="text-xs text-slate-500">
                Escolha entre DAVI, CLARA, SÊNIOR (Orus) e JOVEM (Zephyr)
              </span>
            </div>

            {generated.lines.map((line, index) => (
              <div
                key={line.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-3"
              >
                <div className="flex items-center gap-2 shrink-0 pt-1">
                  <span className="text-xs font-mono tabular-nums text-slate-400 w-5">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="inline-flex p-0.5 bg-slate-100 rounded-md">
                    {(["DAVI", "CLARA", "SENIOR", "JOVEM"] as const).map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => handleSpeakerChange(line.id, role)}
                        className={`px-2 py-1 text-xs font-medium rounded-sm whitespace-nowrap ${
                          line.speaker === role
                            ? `bg-white shadow-xs ${SPEAKER_META[role].toneClass}`
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {SPEAKER_META[role].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  value={line.text}
                  onChange={(e) => handleLineTextChange(line.id, e.target.value)}
                  rows={Math.max(2, Math.ceil(line.text.length / 95))}
                  className="flex-1 text-sm leading-relaxed text-slate-800 bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:border-slate-400"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
