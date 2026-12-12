import { Download, Loader2, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "../utils/scriptRules";

interface AudioPlayerBarProps {
  title: string;
  subtitle?: string;
  blobUrl: string;
  durationSeconds: number;
  peaks: number[];
  onDownloadMp3: () => void;
  onDownloadWav: () => void;
  isEncodingMp3?: boolean;
  mp3Progress?: number;
  autoPlay?: boolean;
  onEnded?: () => void;
}

export function AudioPlayerBar({
  title,
  subtitle,
  blobUrl,
  durationSeconds,
  peaks,
  onDownloadMp3,
  onDownloadWav,
  isEncodingMp3 = false,
  mp3Progress = 0,
  autoPlay = false,
  onEnded,
}: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalTime, setTotalTime] = useState(durationSeconds);
  const [playbackRate, setPlaybackRate] = useState<0.95 | 1 | 1.05>(1);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setTotalTime(durationSeconds);
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
      el.playbackRate = playbackRate;
      if (autoPlay) {
        el.play()
          .then(() => setIsPlaying(true))
          .catch(() => {
            // Browser autoplay restriction fallback
          });
      }
    }
  }, [blobUrl, durationSeconds, autoPlay]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.playbackRate = playbackRate;
      await el.play();
      setIsPlaying(true);
    }
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    if (!el || totalTime <= 0) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    el.currentTime = clamped * totalTime;
    setCurrentTime(el.currentTime);
  };

  const cycleRate = () => {
    const next: 0.95 | 1 | 1.05 =
      playbackRate === 1 ? 1.05 : playbackRate === 1.05 ? 0.95 : 1;
    setPlaybackRate(next);
  };

  const progressRatio = totalTime > 0 ? Math.min(1, currentTime / totalTime) : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <audio
        ref={audioRef}
        src={blobUrl}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setTotalTime(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          onEnded?.();
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pausar reprodução" : "Reproduzir áudio"}
            className="h-10 w-10 shrink-0 rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{title}</p>
            <p className="text-xs text-slate-500 truncate">
              {subtitle ? `${subtitle} · ` : ""}
              <span className="font-mono tabular-nums">
                {formatDuration(currentTime)} / {formatDuration(totalTime)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={cycleRate}
            title="Alterar velocidade de escuta"
            className="px-2.5 py-1.5 text-xs font-mono tabular-nums font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {playbackRate.toFixed(2).replace(".00", ".0")}x
          </button>

          <button
            type="button"
            onClick={onDownloadWav}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            WAV
          </button>

          <button
            type="button"
            onClick={onDownloadMp3}
            disabled={isEncodingMp3}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isEncodingMp3 ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="font-mono tabular-nums">MP3 {mp3Progress}%</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Baixar MP3
              </>
            )}
          </button>
        </div>
      </div>

      {/* Interactive waveform scrub bar */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Linha do tempo do áudio"
        aria-valuemin={0}
        aria-valuemax={Math.round(totalTime)}
        aria-valuenow={Math.round(currentTime)}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = (e.clientX - rect.left) / rect.width;
          handleSeek(ratio);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") handleSeek(progressRatio + 0.05);
          if (e.key === "ArrowLeft") handleSeek(progressRatio - 0.05);
        }}
        className="mt-4 h-12 flex items-center gap-1 cursor-pointer select-none px-1 focus-visible:outline-2 focus-visible:outline-slate-900 rounded"
      >
        {peaks.map((peak, idx) => {
          const barRatio = (idx + 0.5) / peaks.length;
          const isPlayed = barRatio <= progressRatio;
          const heightPct = Math.max(14, Math.round(peak * 100));
          return (
            <div
              key={idx}
              style={{ height: `${heightPct}%` }}
              className={`flex-1 rounded-xs transition-colors ${
                isPlayed ? "bg-slate-900" : "bg-slate-200 hover:bg-slate-300"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
