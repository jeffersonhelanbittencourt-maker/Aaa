import { CheckSquare, Loader2, Square, Volume2 } from "lucide-react";
import { useState } from "react";
import type { SpeakerRole } from "../types/radio";
import { createWavBlobUrl } from "../utils/audioEngine";

const FINAL_CHECKLIST = [
  {
    id: "chk-1",
    title: "Independência editorial preservada",
    detail:
      "A Rádio Luz do Evangelho é independente e não possui vínculo oficial com A Igreja de Jesus Cristo dos Santos dos Últimos Dias.",
  },
  {
    id: "chk-2",
    title: "Revisão de nomes de pessoas no roteiro",
    detail:
      "Confirme se nomes de pessoas citadas ou vocativos entre locutores devem ser removidos ou substituídos antes da gravação final.",
  },
  {
    id: "chk-3",
    title: "Distinção clara entre DAVI (Charon) e CLARA (Kore)",
    detail:
      "Voz masculina calorosa e firme alternando com voz feminina clara e acolhedora, em estilo FM natural e equilibrado.",
  },
  {
    id: "chk-4",
    title: "Áudio 100% limpo nas notícias",
    detail:
      "Sem música de fundo nem efeitos sonoros durante as matérias; música suave apenas nas vinhetas e no encerramento sem cobrir as vozes.",
  },
  {
    id: "chk-5",
    title: "Fidelidade de leitura e formato MP3",
    detail:
      "Leitura exclusiva das falas (sem nomes de locutores, números ou marcações entre colchetes) e exportação final em MP3.",
  },
];

export function GuidelinesView() {
  const [auditionLoading, setAuditionLoading] = useState<SpeakerRole | null>(null);
  const [auditionError, setAuditionError] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({
    "chk-1": true,
    "chk-3": true,
    "chk-4": true,
    "chk-5": true,
  });

  const handleAudition = async (speaker: SpeakerRole) => {
    setAuditionError(null);
    setAuditionLoading(speaker);
    try {
      const res = await fetch("/api/tts/audition-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speaker }),
      });
      const data = (await res.json()) as { audioBase64?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || "Não foi possível gerar a amostra de voz.");
      }
      const url = createWavBlobUrl(data.audioBase64);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err) {
      setAuditionError(err instanceof Error ? err.message : "Erro ao testar voz.");
    } finally {
      setAuditionLoading(null);
    }
  };

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <p className="text-xs font-mono text-slate-500">Parte 1 e Parte 7 · Alinhamento Editorial</p>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
          Rádio Luz do Evangelho — Giro SUD
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Slogan: <span className="font-medium text-slate-900">“Uma voz de esperança. Uma luz para sua jornada.”</span>
          {" · "}Idioma obrigatório: <span className="font-medium text-slate-900">Português do Brasil</span>.
        </p>
        <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-4 py-3">
          A Rádio Luz do Evangelho é uma emissora digital independente e{" "}
          <span className="font-semibold text-slate-900">NÃO possui vínculo oficial</span> com A
          Igreja de Jesus Cristo dos Santos dos Últimos Dias.
        </p>
      </div>

      {/* Fixed Voice Cast */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Elenco Fixo de Vozes (Estilo FM Natural)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Volume equilibrado, tom próximo e natural, sem exagero teatral.
            </p>
          </div>
          {auditionError && <span className="text-xs text-red-700">{auditionError}</span>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-md p-4 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-800">DAVI · Voz Masculina</p>
              <p className="text-xs text-slate-500 font-mono">Perfil Gemini TTS: Charon</p>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                Tom caloroso, firme e informativo. Conduz manchetes, anúncios e recapitulações com
                clareza.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAudition("DAVI")}
              disabled={auditionLoading !== null}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {auditionLoading === "DAVI" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              Ouvir Voz
            </button>
          </div>

          <div className="border border-slate-200 rounded-md p-4 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-teal-800">CLARA · Voz Feminina</p>
              <p className="text-xs text-slate-500 font-mono">Perfil Gemini TTS: Kore</p>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                Tom claro, acolhedor e objetivo. Apresenta contexto, orientações práticas ao ouvinte
                e encerramento cordial.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAudition("CLARA")}
              disabled={auditionLoading !== null}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {auditionLoading === "CLARA" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              Ouvir Voz
            </button>
          </div>

          <div className="border border-slate-200 rounded-md p-4 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-indigo-800">
                SÊNIOR · Irmão Veterano (Mais Velho)
              </p>
              <p className="text-xs text-slate-500 font-mono">Perfil Gemini TTS: Orus</p>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                Voz madura, serena e experienciada para comentários históricos, técnicos e
                testemunhos no programa Vem, e Segue-Me.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAudition("SENIOR")}
              disabled={auditionLoading !== null}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {auditionLoading === "SENIOR" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              Ouvir Voz
            </button>
          </div>

          <div className="border border-slate-200 rounded-md p-4 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-rose-800">
                JOVEM · Convidada Jovem Adulta
              </p>
              <p className="text-xs text-slate-500 font-mono">Perfil Gemini TTS: Zephyr</p>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                Voz jovem, espontânea e esperançosa trazendo perguntas e aplicações práticas do
                evangelho para a nova geração.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAudition("JOVEM")}
              disabled={auditionLoading !== null}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {auditionLoading === "JOVEM" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              Ouvir Voz
            </button>
          </div>
        </div>
      </div>

      {/* Part 7 Confirmation Checklist */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Confirmação Final de Produção (Parte 7)
          </h2>
        </div>

        {FINAL_CHECKLIST.map((item) => {
          const checked = Boolean(checkedIds[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => toggleCheck(item.id)}
              className="w-full text-left px-5 py-3.5 flex items-start gap-3 hover:bg-slate-50 transition-colors"
            >
              {checked ? (
                <CheckSquare className="w-4 h-4 text-slate-900 shrink-0 mt-0.5" />
              ) : (
                <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-medium text-slate-900">{item.title}</p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.detail}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
