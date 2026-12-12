import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import type { DialogueLine, GeneratedAudio, ScriptBlock, SpeakerRole } from "../types/radio";
import {
  formatDuration,
  inspectBlockCompliance,
  parseBulkScript,
  sanitizeDialogueText,
} from "../utils/scriptRules";
import { AudioPlayerBar } from "./AudioPlayerBar";

interface BlockEditorViewProps {
  block: ScriptBlock;
  generatedAudio?: GeneratedAudio;
  isGenerating: boolean;
  errorMessage: string | null;
  onUpdateBlock: (updated: ScriptBlock) => void;
  onGenerateAudio: (block: ScriptBlock) => void;
  onDownloadBlockMp3: (blockId: string) => void;
  onDownloadBlockWav: (blockId: string) => void;
  isEncodingMp3: boolean;
  mp3Progress: number;
}

export function BlockEditorView({
  block,
  generatedAudio,
  isGenerating,
  errorMessage,
  onUpdateBlock,
  onGenerateAudio,
  onDownloadBlockMp3,
  onDownloadBlockWav,
  isEncodingMp3,
  mp3Progress,
}: BlockEditorViewProps) {
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkDraft, setBulkDraft] = useState("");
  const compliance = inspectBlockCompliance(block);

  const hasHygieneIssues =
    compliance.bracketCount > 0 ||
    compliance.speakerPrefixCount > 0 ||
    compliance.numericPrefixCount > 0;

  const handleToggleSpeaker = (lineId: string, speaker: SpeakerRole) => {
    onUpdateBlock({
      ...block,
      lines: block.lines.map((line) =>
        line.id === lineId ? { ...line, speaker } : line
      ),
    });
  };

  const handleTextChange = (lineId: string, text: string) => {
    onUpdateBlock({
      ...block,
      lines: block.lines.map((line) =>
        line.id === lineId ? { ...line, text } : line
      ),
    });
  };

  const handleAddLineAfter = (index: number) => {
    const prevSpeaker = block.lines[index]?.speaker ?? "DAVI";
    const nextSpeaker: SpeakerRole = prevSpeaker === "DAVI" ? "CLARA" : "DAVI";
    const newLine: DialogueLine = {
      id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      speaker: nextSpeaker,
      text: "",
    };
    const nextLines = [...block.lines];
    nextLines.splice(index + 1, 0, newLine);
    onUpdateBlock({ ...block, lines: nextLines });
  };

  const handleMoveLine = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= block.lines.length) return;
    const nextLines = [...block.lines];
    const [moved] = nextLines.splice(index, 1);
    nextLines.splice(target, 0, moved);
    onUpdateBlock({ ...block, lines: nextLines });
  };

  const handleDeleteLine = (lineId: string) => {
    if (block.lines.length <= 1) return;
    onUpdateBlock({
      ...block,
      lines: block.lines.filter((l) => l.id !== lineId),
    });
  };

  const handleCleanAllMarkings = () => {
    onUpdateBlock({
      ...block,
      lines: block.lines.map((l) => ({
        ...l,
        text: sanitizeDialogueText(l.text),
      })),
    });
  };

  const handleApplyBulk = () => {
    const parsed = parseBulkScript(bulkDraft);
    if (parsed.length > 0) {
      onUpdateBlock({ ...block, lines: parsed });
      setBulkDraft("");
      setShowBulkModal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Block header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-medium text-slate-700">{block.code}</span>
              <span aria-hidden="true">·</span>
              <span>
                {block.allowMusicBed
                  ? "Vinheta com cama musical opcional"
                  : "Noticiário com áudio 100% limpo"}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{block.lines.length} falas</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{compliance.wordCount} palavras</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                ~{formatDuration(generatedAudio?.durationSeconds ?? compliance.estimatedSeconds)}
              </span>
            </div>

            <input
              type="text"
              value={block.title}
              onChange={(e) => onUpdateBlock({ ...block, title: e.target.value })}
              aria-label="Título do bloco"
              className="text-xl font-semibold text-slate-900 tracking-tight bg-transparent border-b border-transparent hover:border-slate-200 focus:border-slate-400 focus:outline-none w-full max-w-2xl py-0.5"
            />
            <p className="text-sm text-slate-600">{block.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer px-3 py-2 border border-slate-200 rounded-md hover:bg-slate-50">
              <input
                type="checkbox"
                checked={block.enabled}
                onChange={(e) => onUpdateBlock({ ...block, enabled: e.target.checked })}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              Incluir no episódio
            </label>

            <button
              type="button"
              onClick={() => setShowBulkModal(true)}
              className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              Colar Roteiro
            </button>

            <button
              type="button"
              onClick={() => onGenerateAudio(block)}
              disabled={isGenerating}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Gerando voz...
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  {generatedAudio ? "Regerar Áudio" : "Gerar Áudio do Bloco"}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error banner */}
        {errorMessage && (
          <div className="mt-4 p-3 border border-red-200 bg-red-50 rounded-md flex items-start gap-2.5 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Rule hygiene strip */}
        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              {hasHygieneIssues ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span className="text-amber-800 font-medium">
                    Marcações detectadas (serão ignoradas na leitura)
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Texto limpo: sem marcações entre colchetes ou prefixos</span>
                </>
              )}
            </span>

            {compliance.detectedPersonMentions.length > 0 && (
              <span className="text-amber-800">
                Revisão Regra 2 (nomes no texto):{" "}
                <span className="font-medium">
                  {compliance.detectedPersonMentions.join(", ")}
                </span>
              </span>
            )}
          </div>

          {hasHygieneIssues && (
            <button
              type="button"
              onClick={handleCleanAllMarkings}
              className="text-xs font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700 whitespace-nowrap"
            >
              Limpar marcações do texto
            </button>
          )}
        </div>
      </div>

      {/* Generated Audio Player or Empty Prompt */}
      {generatedAudio ? (
        <AudioPlayerBar
          title={`${block.code} · ${block.title}`}
          subtitle="24.0 kHz · Mono · Áudio limpo (Charon & Kore)"
          blobUrl={generatedAudio.blobUrl}
          durationSeconds={generatedAudio.durationSeconds}
          peaks={generatedAudio.peaks}
          onDownloadMp3={() => onDownloadBlockMp3(block.id)}
          onDownloadWav={() => onDownloadBlockWav(block.id)}
          isEncodingMp3={isEncodingMp3}
          mp3Progress={mp3Progress}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Áudio deste bloco ainda não foi sintetizado
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Clique em Gerar Áudio do Bloco para sintetizar as vozes de DAVI (Charon) e CLARA
              (Kore) em português do Brasil sem música de fundo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onGenerateAudio(block)}
            disabled={isGenerating}
            className="px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Gerar Agora
          </button>
        </div>
      )}

      {/* Dialogue lines editor */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Falas do Bloco ({block.lines.length})
          </h2>
          <span className="text-xs text-slate-500">
            Nomes de locutores não são pronunciados na locução
          </span>
        </div>

        {block.lines.map((line, index) => (
          <div
            key={line.id}
            className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-3 hover:bg-slate-50/70 transition-colors"
          >
            <div className="flex items-center gap-2.5 sm:w-64 shrink-0 pt-1">
              <span className="text-xs font-mono tabular-nums text-slate-400 w-6">
                {String(index + 1).padStart(2, "0")}
              </span>

              <div className="inline-flex p-0.5 bg-slate-100 rounded-md">
                {(
                  [
                    { id: "DAVI", label: "DAVI", active: "text-amber-800" },
                    { id: "CLARA", label: "CLARA", active: "text-teal-800" },
                    { id: "SENIOR", label: "SÊNIOR", active: "text-indigo-800" },
                    { id: "JOVEM", label: "JOVEM", active: "text-rose-800" },
                  ] as const
                ).map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => handleToggleSpeaker(line.id, role.id)}
                    className={`px-2 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                      line.speaker === role.id
                        ? `bg-white ${role.active} shadow-xs`
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {role.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <textarea
                value={line.text}
                onChange={(e) => handleTextChange(line.id, e.target.value)}
                rows={Math.max(2, Math.ceil(line.text.length / 95))}
                placeholder="Digite apenas o texto que será lido pelo locutor..."
                className="w-full text-sm leading-relaxed text-slate-800 bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:border-slate-400 resize-y"
              />
            </div>

            <div className="flex items-center gap-1 shrink-0 pt-1">
              <button
                type="button"
                onClick={() => handleMoveLine(index, -1)}
                disabled={index === 0}
                title="Mover fala para cima"
                className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMoveLine(index, 1)}
                disabled={index === block.lines.length - 1}
                title="Mover fala para baixo"
                className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleAddLineAfter(index)}
                title="Adicionar fala abaixo"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteLine(line.id)}
                disabled={block.lines.length <= 1}
                title="Remover fala"
                className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Bulk Script Import Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full p-6 space-y-4 shadow-lg">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Colar roteiro em lote ({block.code})
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Cole as falas no formato DAVI:, CLARA:, SÊNIOR: ou JOVEM: uma por parágrafo.
                Marcações entre colchetes serão limpas automaticamente.
              </p>
            </div>

            <textarea
              value={bulkDraft}
              onChange={(e) => setBulkDraft(e.target.value)}
              rows={10}
              placeholder={"DAVI: Primeira fala...\n\nCLARA: Segunda fala...\n\nSÊNIOR: Comentário experiente...\n\nJOVEM: Aplicação prática..."}
              className="w-full text-sm text-slate-800 border border-slate-300 rounded-md p-3 focus:outline-none focus:border-slate-500"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyBulk}
                disabled={!bulkDraft.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md"
              >
                Substituir Falas do Bloco
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
