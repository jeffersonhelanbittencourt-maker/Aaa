export type SpeakerRole = "DAVI" | "CLARA" | "SENIOR" | "JOVEM";

export type BlockCategory =
  | "abertura"
  | "noticias"
  | "intervalo"
  | "encerramento"
  | "extra";

export interface DialogueLine {
  id: string;
  speaker: SpeakerRole;
  text: string;
}

export interface ScriptBlock {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  category: BlockCategory;
  enabled: boolean;
  allowMusicBed: boolean;
  lines: DialogueLine[];
}

export interface GeneratedAudio {
  blockId: string;
  audioBase64?: string;
  mp3Url?: string;
  wavUrl?: string;
  blobUrl: string;
  durationSeconds: number;
  sampleRate: number;
  peaks: number[];
  generatedAt: string;
  lineCount: number;
  fileSizeBytes?: number;
}

export type LibraryClipCategory =
  | "vem_segue_me"
  | "musica"
  | "convite"
  | "intervalo"
  | "reflexao"
  | "radionovela";

export interface LibraryClipItem {
  id: string;
  category: LibraryClipCategory;
  title: string;
  subtitle: string;
  filename: string;
  mp3Url: string;
  wavUrl: string;
  durationSeconds: number;
  sampleRate: number;
  peaks: number[];
  fileSizeBytes: number;
}

export interface PrebuiltManifest {
  generatedAt: string;
  blocks: Record<
    string,
    {
      blockId: string;
      mp3Url: string;
      wavUrl: string;
      durationSeconds: number;
      sampleRate: number;
      peaks: number[];
      lineCount: number;
      fileSizeBytes: number;
    }
  >;
  episode: {
    mp3Url: string;
    wavUrl: string;
    durationSeconds: number;
    sampleRate: number;
    peaks: number[];
    fileSizeBytes: number;
  };
  jingle?: {
    id: string;
    title: string;
    subtitle: string;
    mp3Url: string;
    wavUrl: string;
    durationSeconds: number;
    sampleRate: number;
    peaks: number[];
    fileSizeBytes: number;
  };
  presentation?: {
    id: string;
    title: string;
    subtitle: string;
    mp3Url: string;
    wavUrl: string;
    durationSeconds: number;
    sampleRate: number;
    peaks: number[];
    fileSizeBytes: number;
  };
  library?: LibraryClipItem[];
}

export interface AiGeneratedSegment {
  title: string;
  subtitle: string;
  category: LibraryClipCategory;
  allowMusicBed: boolean;
  technicalNotes: string;
  scheduleTip: string;
  lines: DialogueLine[];
}

export interface AssemblySettings {
  includeOpeningBed: boolean;
  includeClosingBed: boolean;
  musicBedVolume: number; // 0.05 to 0.28 (kept low so voices are never covered)
  blockPauseSeconds: number;
  mp3BitrateKbps: 128 | 192;
}
