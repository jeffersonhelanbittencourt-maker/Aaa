import {
  AlertCircle,
  CheckCircle2,
  Download,
  Layers,
  Loader2,
  Music2,
  Play,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import type {
  AssemblySettings,
  GeneratedAudio,
  LibraryClipCategory,
  LibraryClipItem,
  PrebuiltManifest,
  ScriptBlock,
} from "../types/radio";
import {
  assembleEpisodeAudioBuffer,
  encodeAudioBufferToMp3,
  encodeAudioBufferToWav,
  extractWaveformPeaks,
  triggerBlobDownload,
} from "../utils/audioEngine";
import { formatDuration } from "../utils/scriptRules";
import { AudioPlayerBar } from "./AudioPlayerBar";

interface EpisodeAssemblerViewProps {
  blocks: ScriptBlock[];
  generatedMap: Record<string, GeneratedAudio>;
  prebuiltEpisode: PrebuiltManifest["episode"] | null;
  prebuiltJingle?: PrebuiltManifest["jingle"] | null;
  prebuiltPresentation?: PrebuiltManifest["presentation"] | null;
  prebuiltLibrary?: LibraryClipItem[];
  hasEditedAudio: boolean;
  settings: AssemblySettings;
  onUpdateSettings: (next: AssemblySettings) => void;
  onGenerateMissingBlocks: () => void;
  onDownloadBlockMp3: (blockId: string) => void;
  onOpenBlockEditor: (blockId: string) => void;
  onOpenVemSegueMe?: () => void;
  onOpenAiCreator?: () => void;
  isGeneratingBatch: boolean;
}

interface AssembledPreview {
  buffer: AudioBuffer;
  blobUrl: string;
  durationSeconds: number;
  peaks: number[];
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function formatTotalHoursMinutes(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${String(remMins).padStart(2, "0")}m`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function triggerDirectUrlDownload(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

const CATEGORY_LABEL: Record<LibraryClipCategory, string> = {
  vem_segue_me: "Vem, e Segue-Me",
  musica: "Programa Musical",
  convite: "Convite da Igreja",
  intervalo: "Intervalo",
  reflexao: "Reflexão do Dia",
  radionovela: "Radionovela",
};

function getCategoryAudioNote(category: LibraryClipCategory): string {
  switch (category) {
    case "reflexao":
      return "Vozes limpas sem trilha";
    case "radionovela":
      return "Radionovela com efeitos sonoros e vozes";
    case "vem_segue_me":
      return "Estudo semanal com múltiplas gerações";
    case "convite":
      return "Spot institucional de rádio";
    default:
      return "Com toque suave inicial";
  }
}

export function EpisodeAssemblerView({
  blocks,
  generatedMap,
  prebuiltEpisode,
  prebuiltJingle,
  prebuiltPresentation,
  prebuiltLibrary = [],
  hasEditedAudio,
  settings,
  onUpdateSettings,
  onGenerateMissingBlocks,
  onDownloadBlockMp3,
  onOpenBlockEditor,
  onOpenVemSegueMe,
  onOpenAiCreator,
  isGeneratingBatch,
}: EpisodeAssemblerViewProps) {
  const [isAssembling, setIsAssembling] = useState(false);
  const [isEncodingMp3, setIsEncodingMp3] = useState(false);
  const [mp3Progress, setMp3Progress] = useState(0);
  const [assembleError, setAssembleError] = useState<string | null>(null);
  const [assembled, setAssembled] = useState<AssembledPreview | null>(null);
  const [libraryFilter, setLibraryFilter] = useState<"todos" | LibraryClipCategory>("todos");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeLibraryClipId, setActiveLibraryClipId] = useState<string | null>(null);
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [autoDjIndex, setAutoDjIndex] = useState<number | null>(null);

  const vemCount = prebuiltLibrary.filter((item) => item.category === "vem_segue_me").length;
  const musicaCount = prebuiltLibrary.filter((item) => item.category === "musica").length;
  const conviteCount = prebuiltLibrary.filter((item) => item.category === "convite").length;
  const intervaloCount = prebuiltLibrary.filter((item) => item.category === "intervalo").length;
  const reflexaoCount = prebuiltLibrary.filter((item) => item.category === "reflexao").length;
  const radionovelaCount = prebuiltLibrary.filter((item) => item.category === "radionovela").length;

  const totalLibraryDuration = prebuiltLibrary.reduce(
    (sum, item) => sum + (item.durationSeconds || 0),
    0
  );

  const categoryPriority: Record<LibraryClipCategory, number> = {
    vem_segue_me: 0,
    convite: 1,
    radionovela: 2,
    musica: 3,
    reflexao: 4,
    intervalo: 5,
  };

  const orderedLibrary = [...prebuiltLibrary].sort(
    (a, b) => categoryPriority[a.category] - categoryPriority[b.category]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredLibrary = orderedLibrary.filter((item) => {
    if (libraryFilter !== "todos" && item.category !== libraryFilter) return false;
    if (!normalizedQuery) return true;
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.subtitle.toLowerCase().includes(normalizedQuery) ||
      CATEGORY_LABEL[item.category].toLowerCase().includes(normalizedQuery)
    );
  });

  const isCollapsedList =
    libraryFilter === "todos" && !normalizedQuery && !showAllTracks && filteredLibrary.length > 18;
  const visibleLibrary = isCollapsedList ? filteredLibrary.slice(0, 18) : filteredLibrary;

  const autoDjQueue = [
    ...(prebuiltJingle
      ? [
          {
            id: "auto-jingle",
            title: prebuiltJingle.title,
            subtitle: "Vinheta oficial de abertura",
            mp3Url: prebuiltJingle.mp3Url,
            wavUrl: prebuiltJingle.wavUrl,
            filename: "vinheta-radio-luz-do-evangelho.mp3",
            durationSeconds: prebuiltJingle.durationSeconds,
            peaks: prebuiltJingle.peaks,
          },
        ]
      : []),
    ...(prebuiltPresentation
      ? [
          {
            id: "auto-presentation",
            title: prebuiltPresentation.title,
            subtitle: "Boas-vindas e grade da rádio",
            mp3Url: prebuiltPresentation.mp3Url,
            wavUrl: prebuiltPresentation.wavUrl,
            filename: "boas-vindas-programacao-radio-luz-do-evangelho.mp3",
            durationSeconds: prebuiltPresentation.durationSeconds,
            peaks: prebuiltPresentation.peaks,
          },
        ]
      : []),
    ...filteredLibrary,
  ];
  const activeAutoDjItem =
    autoDjIndex !== null && autoDjQueue.length > 0
      ? autoDjQueue[autoDjIndex % autoDjQueue.length]
      : null;

  const enabledBlocks = blocks.filter((b) => b.enabled);
  const readyBlocks = enabledBlocks.filter((b) => Boolean(generatedMap[b.id]));
  const missingBlocks = enabledBlocks.filter((b) => !generatedMap[b.id]);

  const totalSpeechDuration = readyBlocks.reduce(
    (sum, b) => sum + (generatedMap[b.id]?.durationSeconds ?? 0),
    0
  );

  const canUsePrebuiltEpisode = Boolean(prebuiltEpisode) && !hasEditedAudio && !assembled;

  const handleAssemble = async (): Promise<AssembledPreview | null> => {
    setAssembleError(null);
    setIsAssembling(true);
    try {
      const buffer = await assembleEpisodeAudioBuffer(blocks, generatedMap, settings);
      const wavBlob = encodeAudioBufferToWav(buffer);
      if (assembled?.blobUrl) {
        URL.revokeObjectURL(assembled.blobUrl);
      }
      const preview: AssembledPreview = {
        buffer,
        blobUrl: URL.createObjectURL(wavBlob),
        durationSeconds: buffer.duration,
        peaks: extractWaveformPeaks(buffer, 72),
      };
      setAssembled(preview);
      return preview;
    } catch (err) {
      setAssembleError(err instanceof Error ? err.message : "Erro ao montar o episódio.");
      return null;
    } finally {
      setIsAssembling(false);
    }
  };

  const handleExportFullMp3 = async () => {
    setAssembleError(null);
    if (canUsePrebuiltEpisode && prebuiltEpisode) {
      triggerDirectUrlDownload(
        prebuiltEpisode.mp3Url,
        "giro-sud-radio-luz-do-evangelho.mp3"
      );
      return;
    }

    let target = assembled;
    if (!target) {
      target = await handleAssemble();
    }
    if (!target) return;

    setIsEncodingMp3(true);
    setMp3Progress(0);
    try {
      const mp3Blob = await encodeAudioBufferToMp3(
        target.buffer,
        settings.mp3BitrateKbps,
        (pct) => setMp3Progress(pct)
      );
      triggerBlobDownload(mp3Blob, "giro-sud-radio-luz-do-evangelho.mp3");
    } catch (err) {
      setAssembleError(
        err instanceof Error ? err.message : "Falha ao codificar o episódio em MP3."
      );
    } finally {
      setIsEncodingMp3(false);
    }
  };

  const handleExportFullWav = async () => {
    if (canUsePrebuiltEpisode && prebuiltEpisode) {
      triggerDirectUrlDownload(
        prebuiltEpisode.wavUrl,
        "giro-sud-radio-luz-do-evangelho.wav"
      );
      return;
    }

    let target = assembled;
    if (!target) {
      target = await handleAssemble();
    }
    if (!target) return;
    const wavBlob = encodeAudioBufferToWav(target.buffer);
    triggerBlobDownload(wavBlob, "giro-sud-radio-luz-do-evangelho.wav");
  };

  const activeEpisodeUrl = assembled?.blobUrl ?? prebuiltEpisode?.mp3Url ?? null;
  const activeEpisodeDuration =
    assembled?.durationSeconds ?? prebuiltEpisode?.durationSeconds ?? 0;
  const activeEpisodePeaks = assembled?.peaks ?? prebuiltEpisode?.peaks ?? [];

  return (
    <div className="space-y-6">
      {/* Studio Overview & Episode Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              MP3 Prontos e Mesa de Montagem
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Programas musicais, estudo semanal Vem, e Segue-Me, convites institucionais da
              Igreja, pausas de intervalo, reflexões e radionovela prontos em MP3 para baixar ou
              ouvir na hora.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onOpenVemSegueMe && (
              <button
                type="button"
                onClick={onOpenVemSegueMe}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                Vem, e Segue-Me da Semana
              </button>
            )}

            {onOpenAiCreator && (
              <button
                type="button"
                onClick={onOpenAiCreator}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Criar com IA
              </button>
            )}

            {missingBlocks.length > 0 && (
              <button
                type="button"
                onClick={onGenerateMissingBlocks}
                disabled={isGeneratingBatch}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {isGeneratingBatch ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Gerando blocos pendentes...
                  </>
                ) : (
                  <>Gerar {missingBlocks.length} bloco(s) pendente(s)</>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleAssemble}
              disabled={isAssembling || readyBlocks.length === 0}
              className="px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {isAssembling ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Montando...
                </>
              ) : (
                <>
                  <Layers className="w-3.5 h-3.5" />
                  Remontar com Ajustes
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportFullMp3}
              disabled={
                isAssembling ||
                isEncodingMp3 ||
                (!canUsePrebuiltEpisode && readyBlocks.length === 0)
              }
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md inline-flex items-center gap-2 whitespace-nowrap"
            >
              {isEncodingMp3 ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="font-mono tabular-nums">Exportando MP3 {mp3Progress}%</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  Baixar Episódio Completo (.MP3)
                </>
              )}
            </button>
          </div>
        </div>

        {/* Clean tabular station inventory row */}
        {prebuiltLibrary.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 text-xs">
            <div>
              <p className="text-slate-500">Acervo Total</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {prebuiltLibrary.length} MP3
              </p>
            </div>
            <div>
              <p className="text-slate-500">Duração Pronta</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {formatTotalHoursMinutes(totalLibraryDuration)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Programas</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {musicaCount}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Vem, e Segue-Me</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {vemCount}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Convites</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {conviteCount}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Pausas & Reflexões</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {intervaloCount + reflexaoCount}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Radionovela</p>
              <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {radionovelaCount} caps.
              </p>
            </div>
          </div>
        )}

        {assembleError && (
          <div className="mt-4 p-3 border border-red-200 bg-red-50 rounded-md flex items-start gap-2 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{assembleError}</span>
          </div>
        )}

        {/* Mixing controls */}
        <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-800">
              Vinheta e Encerramento Musical
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.includeOpeningBed}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, includeOpeningBed: e.target.checked })
                }
                className="rounded border-slate-300 text-slate-900"
              />
              Incluir cama suave na abertura e intervalo
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.includeClosingBed}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, includeClosingBed: e.target.checked })
                }
                className="rounded border-slate-300 text-slate-900"
              />
              Incluir encerramento musical suave (fade-out)
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                Volume máximo da música (vinhetas)
              </span>
              <span className="font-mono tabular-nums text-slate-600">
                {Math.round(settings.musicBedVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.28}
              step={0.01}
              value={settings.musicBedVolume}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  musicBedVolume: Number(e.target.value),
                })
              }
              className="w-full accent-slate-900"
            />
            <p className="text-xs text-slate-500">
              Limitado a 28% para nunca cobrir as vozes. Blocos de notícias permanecem sem trilha.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Pausa entre blocos</span>
              <span className="font-mono tabular-nums text-slate-600">
                {settings.blockPauseSeconds.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1.8}
              step={0.1}
              value={settings.blockPauseSeconds}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  blockPauseSeconds: Number(e.target.value),
                })
              }
              className="w-full accent-slate-900"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-semibold text-slate-800">Taxa MP3</span>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-md">
                {([128, 192] as const).map((kbps) => (
                  <button
                    key={kbps}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, mp3BitrateKbps: kbps })}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-sm ${
                      settings.mp3BitrateKbps === kbps
                        ? "bg-white text-slate-900 shadow-xs font-medium"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {kbps} kbps
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Standalone Radio Vinheta Player */}
      {prebuiltJingle && (
        <AudioPlayerBar
          title={`01. ${prebuiltJingle.title}`}
          subtitle={`Vinheta separada da emissora · MP3 192 kbps · ${formatFileSize(
            prebuiltJingle.fileSizeBytes
          )}`}
          blobUrl={prebuiltJingle.mp3Url}
          durationSeconds={prebuiltJingle.durationSeconds}
          peaks={prebuiltJingle.peaks}
          onDownloadMp3={() =>
            triggerDirectUrlDownload(
              prebuiltJingle.mp3Url,
              "vinheta-radio-luz-do-evangelho.mp3"
            )
          }
          onDownloadWav={() =>
            triggerDirectUrlDownload(
              prebuiltJingle.wavUrl,
              "vinheta-radio-luz-do-evangelho.wav"
            )
          }
        />
      )}

      {/* Welcome & Radio Programming Presentation Player */}
      {prebuiltPresentation && (
        <AudioPlayerBar
          title={`02. ${prebuiltPresentation.title}`}
          subtitle={`Após a vinheta · MP3 192 kbps · ${formatFileSize(
            prebuiltPresentation.fileSizeBytes
          )} · Só músicas da Igreja em vários idiomas`}
          blobUrl={prebuiltPresentation.mp3Url}
          durationSeconds={prebuiltPresentation.durationSeconds}
          peaks={prebuiltPresentation.peaks}
          onDownloadMp3={() =>
            triggerDirectUrlDownload(
              prebuiltPresentation.mp3Url,
              "boas-vindas-programacao-radio-luz-do-evangelho.mp3"
            )
          }
          onDownloadWav={() =>
            triggerDirectUrlDownload(
              prebuiltPresentation.wavUrl,
              "boas-vindas-programacao-radio-luz-do-evangelho.wav"
            )
          }
        />
      )}

      {/* Standalone 24h Radio Programming Library */}
      {prebuiltLibrary.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Biblioteca de Programação — MP3 Separados
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Vem, e Segue-Me, programas musicais, convites institucionais da Igreja, pausas de
                  intervalo, reflexões e radionovela.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {autoDjQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAutoDjIndex(autoDjIndex === null ? 0 : null)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      autoDjIndex !== null
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-900 hover:bg-slate-200"
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5" />
                    {autoDjIndex !== null ? "Fechar Rádio Contínua" : "Ouvir em Sequência"}
                  </button>
                )}

                {/* Search box */}
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar escritura, tema ou faixa..."
                    aria-label="Buscar na biblioteca de áudio"
                    className="w-full pl-8 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-slate-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {activeAutoDjItem && autoDjIndex !== null && (
              <div className="pt-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs">
                  <div className="flex items-center gap-2 text-slate-700 min-w-0">
                    <Radio className="w-3.5 h-3.5 text-slate-900 shrink-0" />
                    <span className="font-semibold text-slate-900">Programação Contínua</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      Faixa {(autoDjIndex % autoDjQueue.length) + 1}/{autoDjQueue.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setAutoDjIndex(
                          (autoDjIndex - 1 + autoDjQueue.length) % autoDjQueue.length
                        )
                      }
                      className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                    >
                      <SkipBack className="w-3 h-3" />
                      Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoDjIndex((autoDjIndex + 1) % autoDjQueue.length)}
                      className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                    >
                      Próxima
                      <SkipForward className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <AudioPlayerBar
                  title={activeAutoDjItem.title}
                  subtitle={`Sequência automática · ${activeAutoDjItem.subtitle}`}
                  blobUrl={activeAutoDjItem.mp3Url}
                  durationSeconds={activeAutoDjItem.durationSeconds}
                  peaks={activeAutoDjItem.peaks}
                  autoPlay
                  onEnded={() => setAutoDjIndex((autoDjIndex + 1) % autoDjQueue.length)}
                  onDownloadMp3={() =>
                    triggerDirectUrlDownload(activeAutoDjItem.mp3Url, activeAutoDjItem.filename)
                  }
                  onDownloadWav={() =>
                    triggerDirectUrlDownload(
                      activeAutoDjItem.wavUrl,
                      activeAutoDjItem.filename.replace(/\.mp3$/i, ".wav")
                    )
                  }
                />
              </div>
            )}

            <div className="inline-flex flex-wrap p-0.5 bg-slate-100 rounded-md gap-0.5">
              {(
                [
                  { id: "todos", label: `Todos (${prebuiltLibrary.length})` },
                  { id: "vem_segue_me", label: `Vem, e Segue-Me (${vemCount})` },
                  { id: "musica", label: `Programas (${musicaCount})` },
                  { id: "convite", label: `Convites (${conviteCount})` },
                  { id: "intervalo", label: `Intervalos (${intervaloCount})` },
                  { id: "reflexao", label: `Reflexões (${reflexaoCount})` },
                  { id: "radionovela", label: `Radionovela (${radionovelaCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setLibraryFilter(tab.id);
                    setShowAllTracks(false);
                    setAutoDjIndex(null);
                  }}
                  className={`px-2.5 py-1 text-xs rounded-sm whitespace-nowrap transition-colors ${
                    libraryFilter === tab.id
                      ? "bg-white text-slate-900 shadow-xs font-medium"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {visibleLibrary.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  Nenhuma faixa encontrada para esta busca
                </p>
                <p className="text-xs text-slate-500">
                  Tente outro termo ou limpe o filtro de categoria.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setLibraryFilter("todos");
                  }}
                  className="mt-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Mostrar todas as faixas
                </button>
              </div>
            ) : (
              visibleLibrary.map((item) => {
                const isExpanded = activeLibraryClipId === item.id;
                const wavFilename = item.filename.replace(/\.mp3$/i, ".wav");
                return (
                  <div key={item.id} className="px-5 py-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">
                            {CATEGORY_LABEL[item.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(item.durationSeconds)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatFileSize(item.fileSizeBytes)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getCategoryAudioNote(item.category)}</span>
                        </div>
                        <p className="text-sm font-medium text-slate-900 mt-0.5 truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{item.subtitle}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveLibraryClipId(isExpanded ? null : item.id)
                          }
                          className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                            isExpanded
                              ? "bg-slate-900 text-white"
                              : "text-slate-800 bg-slate-100 hover:bg-slate-200"
                          }`}
                        >
                          <Play className="w-3.5 h-3.5" />
                          {isExpanded ? "Ocultar player" : "Ouvir"}
                        </button>

                        <button
                          type="button"
                          onClick={() => triggerDirectUrlDownload(item.wavUrl, wavFilename)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          WAV
                        </button>

                        <button
                          type="button"
                          onClick={() => triggerDirectUrlDownload(item.mp3Url, item.filename)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Baixar MP3
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-1">
                        <AudioPlayerBar
                          title={item.title}
                          subtitle={`${CATEGORY_LABEL[item.category]} · MP3 192 kbps · ${formatFileSize(
                            item.fileSizeBytes
                          )}`}
                          blobUrl={item.mp3Url}
                          durationSeconds={item.durationSeconds}
                          peaks={item.peaks}
                          autoPlay
                          onDownloadMp3={() =>
                            triggerDirectUrlDownload(item.mp3Url, item.filename)
                          }
                          onDownloadWav={() =>
                            triggerDirectUrlDownload(item.wavUrl, wavFilename)
                          }
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isCollapsedList && (
              <div className="px-5 py-4 flex items-center justify-between gap-4 bg-slate-50/60">
                <span className="text-xs text-slate-600 font-mono tabular-nums">
                  Exibindo 18 de {filteredLibrary.length} faixas prontas
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllTracks(true)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                >
                  Mostrar todas as {filteredLibrary.length} faixas
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ready Full Episode Player */}
      {activeEpisodeUrl && (
        <AudioPlayerBar
          title="Episódio Completo — Rádio Luz do Evangelho · Giro SUD"
          subtitle={`MP3 192 kbps${
            prebuiltEpisode && !assembled
              ? ` · ${formatFileSize(prebuiltEpisode.fileSizeBytes)}`
              : ""
          } · Vozes limpas nas notícias`}
          blobUrl={activeEpisodeUrl}
          durationSeconds={activeEpisodeDuration}
          peaks={activeEpisodePeaks}
          onDownloadMp3={handleExportFullMp3}
          onDownloadWav={handleExportFullWav}
          isEncodingMp3={isEncodingMp3}
          mp3Progress={mp3Progress}
        />
      )}

      {/* Individual Ready MP3 Downloads & Sequence */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Blocos Individuais em MP3 e Sequência do Episódio
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {readyBlocks.length}/{enabledBlocks.length} ativos · Vozes:{" "}
            {formatDuration(totalSpeechDuration)}
          </span>
        </div>

        {settings.includeOpeningBed && (
          <div className="px-5 py-3 flex items-center justify-between text-xs bg-slate-50/70">
            <div className="flex items-center gap-2.5 text-slate-700">
              <Music2 className="w-3.5 h-3.5 text-slate-500" />
              <span className="font-medium">Cama Musical Suave de Abertura</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500">
                Volume baixo ({Math.round(settings.musicBedVolume * 100)}%) antes das falas
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-500">00:03</span>
          </div>
        )}

        {blocks.map((block) => {
          const audio = generatedMap[block.id];
          return (
            <div key={block.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => onOpenBlockEditor(block.id)}
                className="text-left min-w-0 flex-1 group"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-500">{block.code}</span>
                  <span className="text-sm font-medium text-slate-900 group-hover:underline truncate">
                    {block.title}
                  </span>
                  {!block.enabled && (
                    <span className="text-xs text-slate-400">· Opcional (fora do mix)</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {block.allowMusicBed
                    ? "Vinheta/intervalo · Áudio limpo disponível em MP3"
                    : "Noticiário · Áudio 100% limpo, sem música de fundo"}
                </p>
              </button>

              <div className="flex items-center gap-3 shrink-0">
                {audio ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">
                        {formatDuration(audio.durationSeconds)}
                        {audio.fileSizeBytes ? ` · ${formatFileSize(audio.fileSizeBytes)}` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onDownloadBlockMp3(block.id)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-900 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar MP3
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-amber-700 font-medium">
                    Aguardando geração
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {settings.includeClosingBed && (
          <div className="px-5 py-3 flex items-center justify-between text-xs bg-slate-50/70">
            <div className="flex items-center gap-2.5 text-slate-700">
              <Music2 className="w-3.5 h-3.5 text-slate-500" />
              <span className="font-medium">Encerramento Musical Suave</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500">
                Fade-out após a despedida ({Math.round(settings.musicBedVolume * 100)}%)
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-500">00:05</span>
          </div>
        )}
      </div>
    </div>
  );
}
