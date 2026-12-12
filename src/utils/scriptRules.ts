import type { DialogueLine, ScriptBlock, SpeakerRole } from "../types/radio";

export interface BlockComplianceReport {
  bracketCount: number;
  speakerPrefixCount: number;
  numericPrefixCount: number;
  detectedPersonMentions: string[];
  wordCount: number;
  estimatedSeconds: number;
}

export const SPEAKER_META: Record<
  SpeakerRole,
  { shortLabel: string; roleTitle: string; voiceId: string; toneClass: string }
> = {
  DAVI: {
    shortLabel: "DAVI",
    roleTitle: "Apresentador",
    voiceId: "Charon · Masculina",
    toneClass: "text-amber-800",
  },
  CLARA: {
    shortLabel: "CLARA",
    roleTitle: "Apresentadora",
    voiceId: "Kore · Feminina",
    toneClass: "text-teal-800",
  },
  SENIOR: {
    shortLabel: "SÊNIOR",
    roleTitle: "Irmão Veterano",
    voiceId: "Orus · Madura",
    toneClass: "text-indigo-800",
  },
  JOVEM: {
    shortLabel: "JOVEM",
    roleTitle: "Jovem Convidada",
    voiceId: "Zephyr · Jovem",
    toneClass: "text-rose-800",
  },
};

const KNOWN_PERSON_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Ronald Rasband", regex: /\bRonald\s+Rasband\b/gi },
  { label: "Ulisses Soares", regex: /\bUlisses\s+Soares\b/gi },
  { label: "Élder Soares", regex: /\bélder\s+Soares\b/gi },
  { label: "Papa Leão Quatorze", regex: /\bpapa\s+Leão\s+Quatorze\b/gi },
  { label: "Clara (vocativo)", regex: /\bClara\b/g },
  { label: "Davi (vocativo)", regex: /\bDavi\b/g },
];

export function sanitizeDialogueText(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/^\s*(?:DAVI|CLARA|SENIOR|SÊNIOR|JOVEM)\s*:\s*/i, "")
    .replace(/^\s*\d{1,3}\s*[.)-]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inspectBlockCompliance(block: ScriptBlock): BlockComplianceReport {
  let bracketCount = 0;
  let speakerPrefixCount = 0;
  let numericPrefixCount = 0;
  let wordCount = 0;
  const mentionsSet = new Set<string>();

  for (const line of block.lines) {
    const brackets = line.text.match(/\[[^\]]*\]/g);
    if (brackets) {
      bracketCount += brackets.length;
    }
    if (/^\s*(?:DAVI|CLARA|SENIOR|SÊNIOR|JOVEM)\s*:/i.test(line.text)) {
      speakerPrefixCount += 1;
    }
    if (/^\s*\d{1,3}\s*[.)-]\s*/.test(line.text)) {
      numericPrefixCount += 1;
    }

    for (const pattern of KNOWN_PERSON_PATTERNS) {
      if (pattern.regex.test(line.text)) {
        mentionsSet.add(pattern.label);
      }
      pattern.regex.lastIndex = 0;
    }

    const cleanWords = sanitizeDialogueText(line.text)
      .split(/\s+/)
      .filter(Boolean);
    wordCount += cleanWords.length;
  }

  // Average natural Brazilian Portuguese FM narration: ~140 words per minute
  const estimatedSeconds = Math.max(
    block.lines.length > 0 ? 3 : 0,
    Math.round((wordCount / 140) * 60 + Math.max(0, block.lines.length - 1) * 0.35)
  );

  return {
    bracketCount,
    speakerPrefixCount,
    numericPrefixCount,
    detectedPersonMentions: Array.from(mentionsSet),
    wordCount,
    estimatedSeconds,
  };
}

export function parseBulkScript(rawText: string): DialogueLine[] {
  const paragraphs = rawText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const result: DialogueLine[] = [];
  let lastSpeaker: SpeakerRole = "DAVI";

  for (let i = 0; i < paragraphs.length; i++) {
    const line = paragraphs[i];
    const match = line.match(/^(DAVI|CLARA|SENIOR|SÊNIOR|JOVEM)\s*:\s*(.+)$/i);
    if (match) {
      const rawRole = match[1].toUpperCase();
      const speaker: SpeakerRole =
        rawRole === "SÊNIOR" || rawRole === "SENIOR"
          ? "SENIOR"
          : rawRole === "JOVEM"
            ? "JOVEM"
            : rawRole === "CLARA"
              ? "CLARA"
              : "DAVI";
      lastSpeaker = speaker;
      const text = sanitizeDialogueText(match[2]);
      if (text) {
        result.push({
          id: `line-${Date.now()}-${i}`,
          speaker,
          text,
        });
      }
    } else {
      const text = sanitizeDialogueText(line);
      if (text) {
        result.push({
          id: `line-${Date.now()}-${i}`,
          speaker: lastSpeaker,
          text,
        });
      }
    }
  }

  return result;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "00:00";
  }
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
