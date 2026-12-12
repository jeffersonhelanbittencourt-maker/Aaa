import { CheckCircle2, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { AiStudioCreatorView } from "./components/AiStudioCreatorView";
import { AudioGuideView } from "./components/AudioGuideView";
import { BlockEditorView } from "./components/BlockEditorView";
import { EpisodeAssemblerView } from "./components/EpisodeAssemblerView";
import { GuidelinesView } from "./components/GuidelinesView";
import { VemSegueMeView } from "./components/VemSegueMeView";
import { INITIAL_BLOCKS } from "./data/initialBlocks";
import type {
  AiGeneratedSegment,
  AssemblySettings,
  GeneratedAudio,
  LibraryClipItem,
  PrebuiltManifest,
  ScriptBlock,
} from "./types/radio";
import {
  base64ToUint8Array,
  createWavBlobUrl,
  decodeBase64WavToBuffer,
  encodeAudioBufferToMp3,
  extractWaveformPeaks,
  triggerBlobDownload,
} from "./utils/audioEngine";
import { formatDuration, inspectBlockCompliance } from "./utils/scriptRules";

type StudioTab = "montagem" | "vem" | "ia" | "roteiro" | "guia";

const STORAGE_BLOCKS_KEY = "radio-luz-blocks-v3";
const STORAGE_SETTINGS_KEY = "radio-luz-settings-v1";

const DEFAULT_SETTINGS: AssemblySettings = {
  includeOpeningBed: true,
  includeClosingBed: true,
  musicBedVolume: 0.14,
  blockPauseSeconds: 0.7,
  mp3BitrateKbps: 192,
};

function loadSavedBlocks(): ScriptBlock[] {
  try {
    const raw = localStorage.getItem(STORAGE_BLOCKS_KEY);
    if (!raw) return INITIAL_BLOCKS;
    const parsed = JSON.parse(raw) as ScriptBlock[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_BLOCKS;
  } catch {
    return INITIAL_BLOCKS;
  }
}

function loadSavedSettings(): AssemblySettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AssemblySettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function triggerDirectUrlDownload(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>("montagem");
  const [blocks, setBlocks] = useState<ScriptBlock[]>(loadSavedBlocks);
  const [selectedBlockId, setSelectedBlockId] = useState<string>("bloco-2-noticias");
  const [settings, setSettings] = useState<AssemblySettings>(loadSavedSettings);

  const [aiDraftPrompt, setAiDraftPrompt] = useState("");
  const [aiDraftPreset, setAiDraftPreset] = useState("");

  const [generatedMap, setGeneratedMap] = useState<Record<string, GeneratedAudio>>({});
  const [prebuiltEpisode, setPrebuiltEpisode] = useState<PrebuiltManifest["episode"] | null>(null);
  const [prebuiltJingle, setPrebuiltJingle] = useState<PrebuiltManifest["jingle"] | null>(null);
  const [prebuiltPresentation, setPrebuiltPresentation] = useState<
    PrebuiltManifest["presentation"] | null
  >(null);
  const [prebuiltLibrary, setPrebuiltLibrary] = useState<LibraryClipItem[]>([]);
  const [hasEditedAudio, setHasEditedAudio] = useState(false);

  const [generatingBlockId, setGeneratingBlockId] = useState<string | null>(null);
  const [isGeneratingBatch, setIsGeneratingBatch] = useState(false);
  const [blockErrors, setBlockErrors] = useState<Record<string, string>>({});

  const [encodingBlockId, setEncodingBlockId] = useState<string | null>(null);
  const [mp3Progress, setMp3Progress] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/audio/manifest.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((manifest: PrebuiltManifest | null) => {
        if (!active || !manifest) return;
        const hydrated: Record<string, GeneratedAudio> = {};
        for (const [id, entry] of Object.entries(manifest.blocks)) {
          hydrated[id] = {
            blockId: id,
            mp3Url: entry.mp3Url,
            wavUrl: entry.wavUrl,
            blobUrl: entry.mp3Url,
            durationSeconds: entry.durationSeconds,
            sampleRate: entry.sampleRate,
            peaks: entry.peaks,
            generatedAt: manifest.generatedAt,
            lineCount: entry.lineCount,
            fileSizeBytes: entry.fileSizeBytes,
          };
        }
        setGeneratedMap((prev) => ({ ...hydrated, ...prev }));
        setPrebuiltEpisode(manifest.episode);
        setPrebuiltJingle(manifest.jingle ?? null);
        setPrebuiltPresentation(manifest.presentation ?? null);
        setPrebuiltLibrary(Array.isArray(manifest.library) ? manifest.library : []);
      })
      .catch(() => {
        // Optional static manifest; live TTS synthesis remains available
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BLOCKS_KEY, JSON.stringify(blocks));
    } catch {
      // Ignore quota issues cleanly
    }
  }, [blocks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota issues cleanly
    }
  }, [settings]);

  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? blocks[0];

  const handleUpdateBlock = (updated: ScriptBlock) => {
    setBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    setHasEditedAudio(true);
  };

  const handleUpdateSettings = (next: AssemblySettings) => {
    setSettings(next);
    setHasEditedAudio(true);
  };

  const handleGenerateBlock = async (block: ScriptBlock): Promise<boolean> => {
    setGeneratingBlockId(block.id);
    setBlockErrors((prev) => {
      const next = { ...prev };
      delete next[block.id];
      return next;
    });

    try {
      const response = await fetch("/api/tts/generate-block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockTitle: block.title,
          lines: block.lines.map((l) => ({ speaker: l.speaker, text: l.text })),
        }),
      });

      const data = (await response.json()) as {
        audioBase64?: string;
        durationSeconds?: number;
        sampleRate?: number;
        error?: string;
      };

      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || "Falha ao sintetizar o áudio do bloco.");
      }

      const audioCtx = new AudioContext({ sampleRate: data.sampleRate ?? 24000 });
      const buffer = await decodeBase64WavToBuffer(audioCtx, data.audioBase64);
      const peaks = extractWaveformPeaks(buffer, 64);
      const realDuration = buffer.duration;
      await audioCtx.close();

      const blobUrl = createWavBlobUrl(data.audioBase64);
      setHasEditedAudio(true);

      setGeneratedMap((prev) => {
        const previous = prev[block.id];
        if (previous?.blobUrl && previous.blobUrl.startsWith("blob:")) {
          URL.revokeObjectURL(previous.blobUrl);
        }
        return {
          ...prev,
          [block.id]: {
            blockId: block.id,
            audioBase64: data.audioBase64!,
            blobUrl,
            durationSeconds: realDuration,
            sampleRate: data.sampleRate ?? 24000,
            peaks,
            generatedAt: new Date().toLocaleTimeString("pt-BR"),
            lineCount: block.lines.length,
          },
        };
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao gerar o áudio.";
      setBlockErrors((prev) => ({ ...prev, [block.id]: msg }));
      return false;
    } finally {
      setGeneratingBlockId(null);
    }
  };

  const handleGenerateAllEnabled = async () => {
    if (isGeneratingBatch || generatingBlockId) return;
    setIsGeneratingBatch(true);
    try {
      const targets = blocks.filter((b) => b.enabled);
      for (const block of targets) {
        if (!generatedMap[block.id]) {
          setSelectedBlockId(block.id);
          const ok = await handleGenerateBlock(block);
          if (!ok) break;
        }
      }
    } finally {
      setIsGeneratingBatch(false);
    }
  };

  const handleDownloadBlockWav = (blockId: string) => {
    const audio = generatedMap[blockId];
    const block = blocks.find((b) => b.id === blockId);
    if (!audio || !block) return;
    const slug = block.id.replace(/[^a-z0-9-]/gi, "-");

    if (audio.wavUrl && !audio.audioBase64) {
      triggerDirectUrlDownload(audio.wavUrl, `${slug}.wav`);
      return;
    }
    if (!audio.audioBase64) return;
    const bytes = base64ToUint8Array(audio.audioBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "audio/wav" });
    triggerBlobDownload(blob, `${slug}.wav`);
  };

  const handleDownloadBlockMp3 = async (blockId: string) => {
    const audio = generatedMap[blockId];
    const block = blocks.find((b) => b.id === blockId);
    if (!audio || !block) return;
    const slug = block.id.replace(/[^a-z0-9-]/gi, "-");

    if (audio.mp3Url && !audio.audioBase64) {
      triggerDirectUrlDownload(audio.mp3Url, `${slug}.mp3`);
      return;
    }
    if (!audio.audioBase64) return;

    setEncodingBlockId(blockId);
    setMp3Progress(0);
    try {
      const ctx = new AudioContext({ sampleRate: audio.sampleRate });
      const buffer = await decodeBase64WavToBuffer(ctx, audio.audioBase64);
      await ctx.close();

      const mp3Blob = await encodeAudioBufferToMp3(
        buffer,
        settings.mp3BitrateKbps,
        (pct) => setMp3Progress(pct)
      );
      triggerBlobDownload(mp3Blob, `${slug}.mp3`);
    } finally {
      setEncodingBlockId(null);
    }
  };

  const handleAddCustomBlock = () => {
    const nextIndex = blocks.length + 1;
    const newId = `bloco-extra-${Date.now()}`;
    const newBlock: ScriptBlock = {
      id: newId,
      code: `Bloco ${String(nextIndex).padStart(2, "0")}`,
      title: "Bloco Extra da Programação",
      subtitle: "Quadro inédito em áudio limpo com múltiplas vozes",
      category: "extra",
      enabled: true,
      allowMusicBed: false,
      lines: [
        {
          id: `ex-${Date.now()}-1`,
          speaker: "DAVI",
          text: "Escreva aqui a primeira fala do bloco extra.",
        },
        {
          id: `ex-${Date.now()}-2`,
          speaker: "CLARA",
          text: "Escreva aqui a continuação com tom claro e acolhedor.",
        },
      ],
    };
    setBlocks((prev) => [...prev, newBlock]);
    setSelectedBlockId(newId);
    setHasEditedAudio(true);
    setActiveTab("roteiro");
  };

  const handleAddAiSegmentToBlocks = (segment: AiGeneratedSegment) => {
    const nextIndex = blocks.length + 1;
    const newId = `bloco-extra-${Date.now()}`;
    const newBlock: ScriptBlock = {
      id: newId,
      code: `IA ${String(nextIndex).padStart(2, "0")}`,
      title: segment.title,
      subtitle: segment.subtitle,
      category: "extra",
      enabled: true,
      allowMusicBed: segment.allowMusicBed,
      lines: segment.lines,
    };
    setBlocks((prev) => [...prev, newBlock]);
    setSelectedBlockId(newId);
    setHasEditedAudio(true);
    setActiveTab("roteiro");
  };

  const handleDeleteCustomBlock = (id: string) => {
    if (blocks.length <= 1) return;
    setBlocks((prev) => {
      const filtered = prev.filter((b) => b.id !== id);
      if (selectedBlockId === id && filtered[0]) {
        setSelectedBlockId(filtered[0].id);
      }
      return filtered;
    });
    setHasEditedAudio(true);
  };

  const handleResetToOriginal = () => {
    setBlocks(INITIAL_BLOCKS);
    setSettings(DEFAULT_SETTINGS);
    setSelectedBlockId("bloco-2-noticias");
    setHasEditedAudio(false);
  };

  const enabledCount = blocks.filter((b) => b.enabled).length;
  const readyCount = blocks.filter((b) => b.enabled && Boolean(generatedMap[b.id])).length;

  const handlePrimaryHeaderAction = () => {
    if (prebuiltEpisode && !hasEditedAudio) {
      triggerDirectUrlDownload(
        prebuiltEpisode.mp3Url,
        "giro-sud-radio-luz-do-evangelho.mp3"
      );
      return;
    }
    if (readyCount < enabledCount) {
      void handleGenerateAllEnabled();
    } else {
      setActiveTab("montagem");
    }
  };

  const navItems: ReadonlyArray<{ id: StudioTab; label: string }> = [
    { id: "montagem", label: "MP3 Prontos" },
    { id: "vem", label: "Vem, e Segue-Me" },
    { id: "ia", label: "Criador IA" },
    { id: "roteiro", label: "Roteiro" },
    { id: "guia", label: "Guia e Regras" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 md:sticky md:top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("montagem");
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Rádio Luz do Evangelho
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? "text-slate-900 border-slate-900 font-semibold"
                      : "border-transparent hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrimaryHeaderAction}
              disabled={isGeneratingBatch || generatingBlockId !== null}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {isGeneratingBatch ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="font-mono tabular-nums">
                    Gerando {readyCount}/{enabledCount}
                  </span>
                </>
              ) : prebuiltEpisode && !hasEditedAudio ? (
                <span>Baixar Episódio MP3</span>
              ) : (
                <span>Gerar Episódio</span>
              )}
            </button>
          </div>
        </div>

        {/* Mobile secondary nav */}
        <div className="md:hidden border-t border-slate-200 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 ${
                activeTab === item.id ? "text-slate-900 font-semibold" : "text-slate-500"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-8 flex flex-col lg:flex-row gap-8 items-start">
        {/* Sidebar: Block Queue & 4-Voice Cast Summary */}
        <aside className="w-full lg:w-72 shrink-0 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900">
                Blocos do Giro SUD
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {readyCount}/{enabledCount} prontos
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {blocks.map((block) => {
                const isSelected =
                  activeTab === "roteiro" && selectedBlock?.id === block.id;
                const audio = generatedMap[block.id];
                const isBusy = generatingBlockId === block.id;
                const compliance = inspectBlockCompliance(block);
                const isCustom = block.category === "extra";

                return (
                  <div
                    key={block.id}
                    className={`px-4 py-3 transition-colors ${
                      isSelected ? "bg-slate-100/90" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBlockId(block.id);
                          setActiveTab("roteiro");
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 text-xs text-slate-500">
                          <span className="font-mono font-medium text-slate-700">
                            {block.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(
                              audio?.durationSeconds ?? compliance.estimatedSeconds
                            )}
                          </span>
                          {!block.enabled && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-400">Oculto</span>
                            </>
                          )}
                        </div>
                        <p
                          className={`text-sm mt-0.5 truncate ${
                            isSelected
                              ? "font-semibold text-slate-900"
                              : "font-medium text-slate-800"
                          }`}
                        >
                          {block.title}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0 pt-0.5">
                        {isBusy && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-700" />
                        )}
                        {!isBusy && audio && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomBlock(block.id)}
                            title="Excluir bloco extra"
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleAddCustomBlock}
                className="flex-1 py-1.5 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Bloco
              </button>
              <button
                type="button"
                onClick={handleResetToOriginal}
                title="Restaurar blocos originais enviados"
                className="py-1.5 px-2.5 text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar
              </button>
            </div>
          </div>

          {/* Cast & Broadcast Summary */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
            <p className="font-semibold text-slate-900">Elenco e Padrão de Áudio</p>
            <div className="space-y-2 text-slate-600">
              <div className="flex items-center justify-between">
                <span className="font-medium text-amber-800">DAVI</span>
                <span className="font-mono text-slate-500">Charon · Masculina</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-teal-800">CLARA</span>
                <span className="font-mono text-slate-500">Kore · Feminina</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-indigo-800">SÊNIOR</span>
                <span className="font-mono text-slate-500">Orus · Veterano</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-rose-800">JOVEM</span>
                <span className="font-mono text-slate-500">Zephyr · Jovem</span>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span>Idioma</span>
                <span className="font-medium text-slate-800">Português (BR)</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Exportação</span>
                <span className="font-medium text-slate-800">MP3 192 kbps</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <section className="flex-1 min-w-0 w-full">
          {activeTab === "roteiro" && selectedBlock && (
            <BlockEditorView
              block={selectedBlock}
              generatedAudio={generatedMap[selectedBlock.id]}
              isGenerating={generatingBlockId === selectedBlock.id}
              errorMessage={blockErrors[selectedBlock.id] ?? null}
              onUpdateBlock={handleUpdateBlock}
              onGenerateAudio={handleGenerateBlock}
              onDownloadBlockMp3={handleDownloadBlockMp3}
              onDownloadBlockWav={handleDownloadBlockWav}
              isEncodingMp3={encodingBlockId === selectedBlock.id}
              mp3Progress={mp3Progress}
            />
          )}

          {activeTab === "montagem" && (
            <EpisodeAssemblerView
              blocks={blocks}
              generatedMap={generatedMap}
              prebuiltEpisode={prebuiltEpisode}
              prebuiltJingle={prebuiltJingle}
              prebuiltPresentation={prebuiltPresentation}
              prebuiltLibrary={prebuiltLibrary}
              hasEditedAudio={hasEditedAudio}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onGenerateMissingBlocks={handleGenerateAllEnabled}
              onDownloadBlockMp3={handleDownloadBlockMp3}
              onOpenBlockEditor={(id) => {
                setSelectedBlockId(id);
                setActiveTab("roteiro");
              }}
              onOpenVemSegueMe={() => setActiveTab("vem")}
              onOpenAiCreator={() => setActiveTab("ia")}
              isGeneratingBatch={isGeneratingBatch}
            />
          )}

          {activeTab === "vem" && (
            <VemSegueMeView
              libraryItems={prebuiltLibrary}
              onOpenAiWithPrompt={(prompt, preset) => {
                setAiDraftPrompt(prompt);
                setAiDraftPreset(preset);
                setActiveTab("ia");
              }}
            />
          )}

          {activeTab === "ia" && (
            <AiStudioCreatorView
              initialPrompt={aiDraftPrompt}
              initialPreset={aiDraftPreset}
              onAddSegmentToBlocks={handleAddAiSegmentToBlocks}
            />
          )}

          {activeTab === "guia" && (
            <div className="space-y-8">
              <GuidelinesView />
              <AudioGuideView />
            </div>
          )}
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            Rádio Luz do Evangelho · Uma voz de esperança. Uma luz para sua jornada.
          </span>
          <span>
            Emissora independente sem vínculo oficial com A Igreja de Jesus Cristo dos Santos dos
            Últimos Dias.
          </span>
        </div>
      </footer>
    </div>
  );
}
