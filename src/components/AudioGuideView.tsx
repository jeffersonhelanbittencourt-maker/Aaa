export function AudioGuideView() {
  const steps = [
    {
      num: "01",
      title: "Exporte as falas limpas (ou o episódio pronto)",
      description:
        "Na aba Roteiro, gere cada bloco e baixe em MP3 ou WAV. Todas as notícias saem totalmente limpas, sem música de fundo nem efeitos sonoros. Se quiser o episódio já unido com cama musical suave nas vinhetas e encerramento, use a aba Montagem MP3.",
    },
    {
      num: "02",
      title: "Organize as faixas em um editor de áudio (Audacity, Reaper ou CapCut)",
      description:
        "Crie duas faixas separadas: Faixa 1 para as vozes (Abertura, Bloco 2, Intervalo Opcional e Bloco 3 em sequência com pausas de 0,5s a 1,0s) e Faixa 2 apenas para a vinheta musical inicial e o encerramento musical suave.",
    },
    {
      num: "03",
      title: "Aplique redução de volume (ducking) para proteger as vozes",
      description:
        "Mantenha a música das vinhetas entre -18 dB e -24 dB abaixo do nível das vozes e aplique fade-out antes do início das notícias. Nunca deixe trilha sonora ativa durante a leitura das matérias.",
    },
    {
      num: "04",
      title: "Finalize e exporte o episódio completo em MP3",
      description:
        "Após a última frase da despedida, mantenha o encerramento musical suave por 4 a 6 segundos com fade-out gradual. Exporte o arquivo final em formato MP3 (192 kbps ou 128 kbps, 44.1 kHz ou 24 kHz).",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <p className="text-xs font-mono text-slate-500">Diretriz 6 · Exportação e Pós-Produção</p>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight mt-1">
          Guia de Montagem e Exportação em MP3
        </h1>
        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
          Este estúdio já exporta diretamente em <span className="font-medium text-slate-900">MP3</span>{" "}
          tanto os blocos individuais quanto o episódio completo montado. Caso prefira usar suas
          próprias vinhetas gravadas em um editor externo, siga o roteiro técnico abaixo.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {steps.map((step) => (
          <div key={step.num} className="p-6 flex items-start gap-4">
            <span className="text-sm font-mono tabular-nums font-semibold text-slate-400 shrink-0 pt-0.5">
              {step.num}.
            </span>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">{step.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{step.description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
