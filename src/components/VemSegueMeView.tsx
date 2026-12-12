import { BookOpen, Clock, Download, Mic2, Play, Sparkles } from "lucide-react";
import { useState } from "react";
import type { LibraryClipItem } from "../types/radio";
import { formatDuration } from "../utils/scriptRules";
import { AudioPlayerBar } from "./AudioPlayerBar";

interface VemSegueMeViewProps {
  libraryItems: LibraryClipItem[];
  onOpenAiWithPrompt: (prompt: string, preset: string) => void;
}

const WEEKLY_DAY_PLAN = [
  {
    day: "Segunda-feira",
    reading: "Ageu 1:1–15",
    focus: "Aplicai o vosso coração aos vossos caminhos e coloque o Senhor em primeiro lugar.",
  },
  {
    day: "Terça-feira",
    reading: "Ageu 2:1–23",
    focus: "A promessa de paz no templo e a força espiritual para recomeçar obras difíceis.",
  },
  {
    day: "Quarta-feira",
    reading: "Zacarias 1–2",
    focus: "Voltai-vos para mim, e eu me voltarei para vós — proteção e visão missionária.",
  },
  {
    day: "Quinta-feira",
    reading: "Zacarias 3–4",
    focus: "Josué e as vestes limpas pela Expiação; não por força, mas pelo Espírito do Senhor.",
  },
  {
    day: "Sexta-feira",
    reading: "Zacarias 7–9",
    focus: "Justiça com misericórdia, cuidado mútuo e a profecia do Rei manso em Jerusalém.",
  },
  {
    day: "Sábado e Domingo",
    reading: "Zacarias 10–14",
    focus: "Santidade ao Senhor em toda a rotina diária e preparação para o Dia do Senhor.",
  },
];

const ONE_HOUR_SCHEDULE = [
  { slot: "00:00 – 04:30", type: "Abertura e Bloco 01", detail: "Vinheta do programa + Contexto histórico de Ageu 1–2 (3 gerações)" },
  { slot: "04:30 – 14:30", type: "Seleção Musical 01", detail: "3 hinos da Igreja em português e instrumental de reverência" },
  { slot: "14:30 – 15:00", type: "Convite & Intervalo", detail: "Spot institucional da Igreja + Pausa rápida de identidade" },
  { slot: "15:00 – 20:00", type: "Bloco 02 — Estudo Profundo", detail: "Zacarias 1–4: as vestes limpas de Josué e o candelabro de ouro" },
  { slot: "20:00 – 34:00", type: "Seleção Musical 02", detail: "Corais, arranjos sinfônicos e músicas em vários idiomas" },
  { slot: "34:00 – 35:00", type: "Reflexão & Pausa", detail: "Reflexão das Escrituras (Zacarias 4:6) + Intervalo para o lar" },
  { slot: "35:00 – 41:00", type: "Bloco 03 — Semana Toda", detail: "Zacarias 7–14: plano diário em família e Santidade ao Senhor" },
  { slot: "41:00 – 58:00", type: "Seleção Musical 03", detail: "Músicas contemporâneas da Igreja para jovens e famílias" },
  { slot: "58:00 – 60:00", type: "Encerramento", detail: "Testemunhos finais do painel e convite para o domingo" },
];

function triggerDirectUrlDownload(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function VemSegueMeView({ libraryItems, onOpenAiWithPrompt }: VemSegueMeViewProps) {
  const vemItems = libraryItems.filter((item) => item.category === "vem_segue_me");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeItem =
    vemItems.find((item) => item.id === selectedId) ?? vemItems[vemItems.length - 1] ?? null;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">
                Semana de 7 a 13 de dezembro de 2026
              </span>
              <span aria-hidden="true">·</span>
              <span>Velho Testamento · Ageu 1–2; Zacarias 1–4; 7–14</span>
              <span aria-hidden="true">·</span>
              <span>Painel com 4 vozes (incluindo Sênior e Jovem)</span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Programa Especial: Estudo Vem, e Segue-Me — “Santidade ao Senhor”
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Edição completa da semana com abertura própria, explicações históricas e técnicas do
              retorno da Babilônia (520 a.C.), simbolismo das visões de Zacarias e roteiro de estudo
              de segunda a domingo para transmitir em bloco fechado ou na grade de 1 hora da rádio.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenAiWithPrompt(
                "Crie o programa especial do Vem, e Segue-Me para a próxima semana (14 a 20 de dezembro de 2026 — Malaquias 1 a 4: 'Voltarei para vós'), com abertura própria, explicações históricas e técnicas, plano da semana inteira e mesa-redonda com o apresentador, a apresentadora, o irmão mais velho e a convidada jovem.",
                "Vem, e Segue-Me (3 gerações)"
              )
            }
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Gerar Próxima Semana (Malaquias) com IA
          </button>
        </div>

        <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-slate-500">Vozes na Mesa</p>
            <p className="font-medium text-slate-900 mt-0.5">4 gerações (FM + Sênior + Jovem)</p>
          </div>
          <div>
            <p className="text-slate-500">Escrituras da Semana</p>
            <p className="font-medium text-slate-900 mt-0.5">Ageu 1–2 · Zacarias 1–4; 7–14</p>
          </div>
          <div>
            <p className="text-slate-500">Formato na Grade</p>
            <p className="font-medium text-slate-900 mt-0.5 font-mono tabular-nums">
              Grade de 60:00 (falas + hinos)
            </p>
          </div>
          <div>
            <p className="text-slate-500">Faixas MP3 Prontas</p>
            <p className="font-medium text-slate-900 mt-0.5 font-mono tabular-nums">
              {vemItems.length} arquivos separados
            </p>
          </div>
        </div>
      </div>

      {activeItem && (
        <AudioPlayerBar
          title={activeItem.title}
          subtitle={`Vem, e Segue-Me · MP3 192 kbps · ${activeItem.subtitle}`}
          blobUrl={activeItem.mp3Url}
          durationSeconds={activeItem.durationSeconds}
          peaks={activeItem.peaks}
          onDownloadMp3={() => triggerDirectUrlDownload(activeItem.mp3Url, activeItem.filename)}
          onDownloadWav={() =>
            triggerDirectUrlDownload(
              activeItem.wavUrl,
              activeItem.filename.replace(/\.mp3$/i, ".wav")
            )
          }
        />
      )}

      {/* Pre-generated Vem e Segue-Me Audio Files */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Mic2 className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Áudios do Programa Vem, e Segue-Me (Semana Atual)
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {vemItems.length} faixas MP3
          </span>
        </div>

        {vemItems.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            As faixas do especial Vem, e Segue-Me desta semana estão sendo finalizadas.
          </div>
        ) : (
          vemItems.map((item) => {
            const isSelected = activeItem?.id === item.id;
            return (
              <div
                key={item.id}
                className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 ${
                  isSelected ? "bg-slate-50" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums font-medium text-slate-700">
                      {formatDuration(item.durationSeconds)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>MP3 192 kbps</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-0.5 truncate">{item.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.subtitle}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap ${
                      isSelected
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-800 hover:bg-slate-200"
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isSelected ? "No Player" : "Ouvir"}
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
            );
          })
        )}
      </div>

      {/* Daily Study Guide + 1-Hour Broadcast Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="px-5 py-3.5 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Roteiro da Semana Toda (7 a 13 de Dezembro)
            </h2>
          </div>
          {WEEKLY_DAY_PLAN.map((entry) => (
            <div key={entry.day} className="px-5 py-3 space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">{entry.day}</span>
                <span className="font-mono text-slate-500">{entry.reading}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{entry.focus}</p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="px-5 py-3.5 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Escaleta de 1 Hora no Ar (Blocos + Músicas da Igreja)
            </h2>
          </div>
          {ONE_HOUR_SCHEDULE.map((row) => (
            <div key={row.slot} className="px-5 py-2.5 flex items-start gap-3 text-xs">
              <span className="font-mono tabular-nums font-medium text-slate-700 w-24 shrink-0 pt-0.5">
                {row.slot}
              </span>
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{row.type}</p>
                <p className="text-slate-500">{row.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
