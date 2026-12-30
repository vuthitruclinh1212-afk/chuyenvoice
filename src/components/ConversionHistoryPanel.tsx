import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Search,
  History,
  Loader2,
  Repeat,
  Plus,
  ChevronUp,
  ChevronDown,
  Volume2,
  Upload,
  Moon,
  X,
  SkipBack,
  SkipForward,
  Sparkles,
  Bookmark,
  Check,
  Pencil,
  Trash2,
  ListMusic,
} from "lucide-react";
import {
  ExportQualityKey,
  HistoryRecordMeta,
  LANGUAGE_META,
  LanguageCode,
  SleepExternalTrackMeta,
} from "../types/studio";
import {
  convertWavBufferToExportAsync,
  formatTimecode,
  triggerBlobDownload,
} from "../utils/audioEngine";
import {
  clearAllSleepUploadTracks,
  deleteSleepUploadTrack,
  loadHistoryAudioBlob,
  loadSleepUploadBlob,
  loadSleepUploadMetaList,
  saveSleepUploadTrack,
} from "../utils/historyStorage";
import { generateSrtContent } from "../utils/subtitleExporter";
import { SIREN_ASSETS } from "../assets/sirenAssets";
import { GoldDossierCorners } from "./SirenChrome";
import { ArchiveScrollCard } from "./ArchiveScrollCard";
import { MoonPhaseSleepDial } from "./MoonPhaseSleepDial";
import { SlumberSleepOverlay } from "./SlumberSleepOverlay";

const SLEEP_QUEUE_STORAGE_KEY = "voxstage_sleep_queue_ids_v1";
const SLEEP_REPEATS_STORAGE_KEY = "voxstage_sleep_queue_repeats_v1";
const SLEEP_PAUSE_SEC_STORAGE_KEY = "voxstage_sleep_pause_sec_v1";
const FAVORITE_IDS_STORAGE_KEY = "voxstage_favorite_history_ids_v1";
const SLEEP_SAVED_PLAYLISTS_STORAGE_KEY = "voxstage_sleep_saved_playlists_v1";
const SLEEP_ACTIVE_PLAYLIST_STORAGE_KEY = "voxstage_sleep_active_playlist_id_v1";
const MAX_SAVED_PLAYLISTS = 5;

type ArchiveCategoryFilter = "all" | "calm" | "stories" | "favorites";
type TrackRepeatSetting = 1 | 2 | 3 | "inf";

interface SavedSleepPlaylist {
  id: string;
  name: string;
  queueIds: string[];
  queueRepeats: Record<string, TrackRepeatSetting>;
  pauseBetweenTracksSec: number;
  queueLoop: boolean;
  sleepMinutesPreset: number;
  gentleFadeEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

const CALM_PRESET_IDS = new Set([
  "asmr_whisper",
  "midnight_radio",
  "underwater_dream",
  "warm_broadcast",
  "abyss_cave",
]);

const STORY_PRESET_IDS = new Set([
  "story_hall",
  "documentary_cinema",
  "cathedral_echo",
  "stage_auditorium",
]);

function readAudioFileDurationSec(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (dur: number) => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = "";
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = url;
  });
}

const MAX_EDITABLE_RECENT_SCRIPTS = 10;

export function getEditableScriptFromHistory(record: HistoryRecordMeta): string {
  if (typeof record.scriptText === "string" && record.scriptText.trim().length > 0) {
    return record.scriptText;
  }
  if (record.cues && record.cues.length > 0) {
    const lines: string[] = [];
    for (const cue of record.cues) {
      const clean = cue.text.replace(/^\[Luyện nói\]\s*/i, "").trim();
      if (!clean) continue;
      if (cue.isTitle) {
        lines.push(`[Tựa đề] ${clean}`);
      } else if (cue.characterKey === "narrator") {
        lines.push(clean);
      } else {
        lines.push(`${cue.speakerName}: ${clean}`);
      }
      if (cue.postSilenceSec && cue.postSilenceSec > 0) {
        lines.push(`[Nghỉ ${cue.postSilenceSec}s]`);
      }
    }
    if (lines.length > 0) {
      return lines.join("\n");
    }
  }
  return record.scriptPreview || "";
}

interface ConversionHistoryPanelProps {
  records: HistoryRecordMeta[];
  onRename: (id: string, newName: string) => void;
  onUpdateScript: (id: string, newScriptText: string) => Promise<void> | void;
  onLoadScriptToEditor: (record: HistoryRecordMeta, scriptOverride?: string) => void;
  onDelete: (id: string) => void;
}

/**
 * Mirror-water luminous wave flanking the bottom docked sleep player orb.
 */
const MirrorPlayerWave: React.FC<{ isPlaying: boolean }> = ({ isPlaying }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const render = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const wTarget = Math.round(rect.width * dpr);
      const hTarget = Math.round(rect.height * dpr);
      if (canvas.width !== wTarget || canvas.height !== hTarget) {
        canvas.width = wTarget;
        canvas.height = hTarget;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const midY = h * 0.5;
      ctx.clearRect(0, 0, w, h);

      const shift = isPlaying && !prefersReducedMotion ? now * 0.0022 : 0.6;

      const drawRibbon = (freq: number, offset: number, cEdge: string, cMid: string) => {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.18, cEdge);
        grad.addColorStop(0.5, cMid);
        grad.addColorStop(0.82, cEdge);
        grad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.save();
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.shadowBlur = isPlaying ? 10 : 5;
        ctx.shadowColor = cMid;
        ctx.beginPath();
        for (let i = 0; i <= 140; i++) {
          const t = i / 140;
          const x = t * w;
          const env = Math.pow(Math.sin(Math.PI * t), 0.9);
          const amp = (isPlaying ? 14 : 9) * env;
          const y = midY + Math.sin(t * Math.PI * freq + shift + offset) * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawRibbon(7.2, 0.0, "rgba(230,211,167,0.55)", "rgba(250,240,215,0.92)");
      drawRibbon(5.4, 2.2, "rgba(103,232,249,0.55)", "rgba(103,232,249,0.88)");
      ctx.restore();

      if (isPlaying && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render(performance.now());
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return <canvas ref={canvasRef} className="w-full h-11 block pointer-events-none select-none" />;
};

export const ConversionHistoryPanel: React.FC<ConversionHistoryPanelProps> = ({
  records,
  onRename,
  onUpdateScript,
  onLoadScriptToEditor,
  onDelete,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<ArchiveCategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [langFilter, setLangFilter] = useState<LanguageCode | "all">("all");
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITE_IDS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });

  // Preview audio player (from clicking Play on an Archive Scroll)
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [previewCurrentSec, setPreviewCurrentSec] = useState<number>(0);
  const [previewDurationSec, setPreviewDurationSec] = useState<number>(0);
  const [loadingPlayId, setLoadingPlayId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [rowQualityMap, setRowQualityMap] = useState<Record<string, ExportQualityKey>>({});
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  // --- Slumber Tide Queue & Moon-Phase Sleep Dial State ---
  const [queueIds, setQueueIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SLEEP_QUEUE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });

  const [queueRepeats, setQueueRepeats] = useState<Record<string, TrackRepeatSetting>>(() => {
    try {
      const raw = localStorage.getItem(SLEEP_REPEATS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });

  const [pauseBetweenTracksSec, setPauseBetweenTracksSec] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(SLEEP_PAUSE_SEC_STORAGE_KEY);
      const num = raw ? Number(raw) : 5;
      return Number.isFinite(num) && num >= 0 ? num : 5;
    } catch {
      return 5;
    }
  });

  const [externalSleepTracks, setExternalSleepTracks] = useState<SleepExternalTrackMeta[]>([]);
  const [externalTracksLoaded, setExternalTracksLoaded] = useState<boolean>(false);
  const [isDraggingSleepFiles, setIsDraggingSleepFiles] = useState<boolean>(false);
  const [isUploadingSleepFiles, setIsUploadingSleepFiles] = useState<boolean>(false);
  const [sleepUploadNotice, setSleepUploadNotice] = useState<string | null>(null);

  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [queueIsPlaying, setQueueIsPlaying] = useState<boolean>(false);
  const [queueLoading, setQueueLoading] = useState<boolean>(false);
  const [queueLoop, setQueueLoop] = useState<boolean>(true);
  const [queueCurrentSec, setQueueCurrentSec] = useState<number>(0);
  const [queueDurationSec, setQueueDurationSec] = useState<number>(0);
  const [pauseCountdownSec, setPauseCountdownSec] = useState<number>(0);

  // Dial armed preset (45 min default matching mockup, ticks down actively when playing)
  const [sleepMinutesPreset, setSleepMinutesPreset] = useState<number>(45);
  const [customSleepMinutes, setCustomSleepMinutes] = useState<string>("45");
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(45 * 60);
  const [gentleFadeEnabled, setGentleFadeEnabled] = useState<boolean>(true);
  const [fadeOutWindowSec, setFadeOutWindowSec] = useState<number>(30);
  const [masterVolume, setMasterVolume] = useState<number>(0.85);
  const [currentFadeGain, setCurrentFadeGain] = useState<number>(1);
  const [isSleepOverlayOpen, setIsSleepOverlayOpen] = useState<boolean>(false);

  // Saved Sleep Playlists (up to 5 persistent slots)
  const [savedPlaylists, setSavedPlaylists] = useState<SavedSleepPlaylist[]>(() => {
    try {
      const raw = localStorage.getItem(SLEEP_SAVED_PLAYLISTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item): item is SavedSleepPlaylist =>
            Boolean(
              item &&
                typeof item === "object" &&
                typeof item.id === "string" &&
                typeof item.name === "string" &&
                Array.isArray(item.queueIds)
            )
        )
        .slice(0, MAX_SAVED_PLAYLISTS);
    } catch {
      return [];
    }
  });
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SLEEP_ACTIVE_PLAYLIST_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });
  const [isNamingPlaylist, setIsNamingPlaylist] = useState<boolean>(false);
  const [draftPlaylistName, setDraftPlaylistName] = useState<string>("");
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renamePlaylistDraft, setRenamePlaylistDraft] = useState<string>("");
  const [playlistNotice, setPlaylistNotice] = useState<string | null>(null);

  const currentRepeatDoneRef = useRef<number>(0);
  const pauseTimerRef = useRef<number | null>(null);
  const queueAudioRef = useRef<HTMLAudioElement | null>(null);
  const queueBlobUrlRef = useRef<string | null>(null);
  const sleepUploadInputRef = useRef<HTMLInputElement | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const webAudioGainRef = useRef<GainNode | null>(null);
  const webAudioSourceAttachedRef = useRef<boolean>(false);

  const clearPauseBetweenTimer = () => {
    if (pauseTimerRef.current !== null) {
      window.clearInterval(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    setPauseCountdownSec(0);
  };

  const revokeActiveAudio = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = "";
      audioElRef.current = null;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setPreviewCurrentSec(0);
    setPreviewDurationSec(0);
  };

  const ensureQueueGainGraph = () => {
    const audioEl = queueAudioRef.current;
    if (!audioEl) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!webAudioCtxRef.current && AudioCtx) {
        webAudioCtxRef.current = new AudioCtx();
      }
      const ctx = webAudioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (!webAudioSourceAttachedRef.current) {
        const source = ctx.createMediaElementSource(audioEl);
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(masterVolume * currentFadeGain, ctx.currentTime);
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        webAudioGainRef.current = gainNode;
        webAudioSourceAttachedRef.current = true;
      }
    } catch {
      // Fallback cleanly to element.volume
    }
  };

  const applyQueueGainImmediate = (fadeVal: number, volVal = masterVolume) => {
    const clampedFade = Math.max(0, Math.min(1, fadeVal));
    const clampedVol = Math.max(0, Math.min(1, volVal));
    setCurrentFadeGain(clampedFade);
    const combined = clampedFade * clampedVol;
    if (webAudioGainRef.current && webAudioCtxRef.current) {
      try {
        webAudioGainRef.current.gain.setTargetAtTime(
          combined,
          webAudioCtxRef.current.currentTime,
          0.08
        );
      } catch {
        // ignore
      }
    }
    if (queueAudioRef.current) {
      queueAudioRef.current.volume = combined;
    }
    if (audioElRef.current) {
      audioElRef.current.volume = clampedVol;
    }
  };

  const stopQueueAudio = () => {
    clearPauseBetweenTimer();
    if (queueAudioRef.current) {
      queueAudioRef.current.pause();
    }
    setQueueIsPlaying(false);
    applyQueueGainImmediate(1);
  };

  useEffect(() => {
    return () => {
      clearPauseBetweenTimer();
      revokeActiveAudio();
      if (queueBlobUrlRef.current) {
        URL.revokeObjectURL(queueBlobUrlRef.current);
      }
      if (webAudioCtxRef.current) {
        webAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadSleepUploadMetaList().then((list) => {
      if (cancelled) return;
      setExternalSleepTracks(list);
      setExternalTracksLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITE_IDS_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {
      // ignore
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      localStorage.setItem(SLEEP_QUEUE_STORAGE_KEY, JSON.stringify(queueIds));
    } catch {
      // ignore
    }
  }, [queueIds]);

  useEffect(() => {
    try {
      localStorage.setItem(SLEEP_REPEATS_STORAGE_KEY, JSON.stringify(queueRepeats));
    } catch {
      // ignore
    }
  }, [queueRepeats]);

  useEffect(() => {
    try {
      localStorage.setItem(SLEEP_PAUSE_SEC_STORAGE_KEY, String(pauseBetweenTracksSec));
    } catch {
      // ignore
    }
  }, [pauseBetweenTracksSec]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SLEEP_SAVED_PLAYLISTS_STORAGE_KEY,
        JSON.stringify(savedPlaylists.slice(0, MAX_SAVED_PLAYLISTS))
      );
    } catch {
      // ignore
    }
  }, [savedPlaylists]);

  useEffect(() => {
    try {
      if (activePlaylistId) {
        localStorage.setItem(SLEEP_ACTIVE_PLAYLIST_STORAGE_KEY, activePlaylistId);
      } else {
        localStorage.removeItem(SLEEP_ACTIVE_PLAYLIST_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [activePlaylistId]);

  useEffect(() => {
    if (activePlaylistId && !savedPlaylists.some((p) => p.id === activePlaylistId)) {
      setActivePlaylistId(null);
    }
  }, [savedPlaylists, activePlaylistId]);

  useEffect(() => {
    applyQueueGainImmediate(currentFadeGain, masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    if (!externalTracksLoaded) return;
    const existing = new Set([
      ...records.map((r) => r.id),
      ...externalSleepTracks.map((t) => t.id),
    ]);
    setQueueIds((prev) => {
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [records, externalSleepTracks, externalTracksLoaded]);

  const recentEditableIds = useMemo(() => {
    const sortedRecent = [...records]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, MAX_EDITABLE_RECENT_SCRIPTS);
    return new Set(sortedRecent.map((r) => r.id));
  }, [records]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (categoryFilter === "favorites" && !favoriteSet.has(rec.id)) return false;
      if (categoryFilter === "calm" && !CALM_PRESET_IDS.has(rec.acousticPreset)) return false;
      if (
        categoryFilter === "stories" &&
        !STORY_PRESET_IDS.has(rec.acousticPreset) &&
        rec.segmentCount < 3
      ) {
        return false;
      }
      if (langFilter !== "all" && !rec.languages.includes(langFilter)) return false;
      if (!q) return true;
      return (
        rec.fileName.toLowerCase().includes(q) ||
        rec.scriptPreview.toLowerCase().includes(q) ||
        (rec.scriptText && rec.scriptText.toLowerCase().includes(q)) ||
        rec.charactersSummary.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [records, categoryFilter, favoriteSet, searchQuery, langFilter]);

  const handleTogglePlay = async (record: HistoryRecordMeta) => {
    if (playingId === record.id) {
      revokeActiveAudio();
      setPlayingId(null);
      return;
    }

    revokeActiveAudio();
    setPlayingId(null);
    setLoadingPlayId(record.id);

    try {
      const blob = await loadHistoryAudioBlob(record.id);
      if (!blob) {
        setLoadingPlayId(null);
        return;
      }
      stopQueueAudio();
      const url = URL.createObjectURL(blob);
      activeUrlRef.current = url;
      const audio = new Audio(url);
      audio.volume = masterVolume;
      audioElRef.current = audio;
      setPreviewDurationSec(record.durationSec || 0);
      audio.ontimeupdate = () => {
        setPreviewCurrentSec(audio.currentTime || 0);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setPreviewDurationSec(audio.duration);
        }
      };
      audio.onended = () => {
        setPlayingId(null);
        revokeActiveAudio();
      };
      audio.onerror = () => {
        setPlayingId(null);
        revokeActiveAudio();
      };
      await audio.play();
      setPlayingId(record.id);
    } catch (err) {
      console.warn("History playback error:", err);
      revokeActiveAudio();
    } finally {
      setLoadingPlayId(null);
    }
  };

  const queuedTracks = useMemo(() => {
    const recMap = new Map(records.map((r) => [r.id, r]));
    const extMap = new Map(externalSleepTracks.map((t) => [t.id, t]));
    const list: {
      id: string;
      fileName: string;
      durationSec: number;
      sourceType: "history" | "uploaded";
      byteSize?: number;
      repeatSetting: TrackRepeatSetting;
    }[] = [];
    for (const id of queueIds) {
      const repeatSetting = queueRepeats[id] ?? 1;
      const rec = recMap.get(id);
      if (rec) {
        list.push({
          id: rec.id,
          fileName: rec.fileName,
          durationSec: rec.durationSec,
          sourceType: "history",
          byteSize: rec.byteSize,
          repeatSetting,
        });
        continue;
      }
      const ext = extMap.get(id);
      if (ext) {
        list.push({
          id: ext.id,
          fileName: ext.fileName,
          durationSec: ext.durationSec,
          sourceType: "uploaded",
          byteSize: ext.byteSize,
          repeatSetting,
        });
      }
    }
    return list;
  }, [records, externalSleepTracks, queueIds, queueRepeats]);

  const activeQueueTrack = queuedTracks[queueIndex] || null;
  const activePreviewRecord = useMemo(
    () => (playingId ? records.find((r) => r.id === playingId) || null : null),
    [playingId, records]
  );

  const handleAddExternalSleepFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setSleepUploadNotice(null);
    setIsUploadingSleepFiles(true);

    const addedMetas: SleepExternalTrackMeta[] = [];
    const errors: string[] = [];

    try {
      for (const file of files) {
        const isAudio =
          file.type.startsWith("audio/") ||
          /\.(mp3|wav|m4a|ogg|aac|flac|webm|opus)$/i.test(file.name);
        if (!isAudio) {
          errors.push(`"${file.name}" không phải file âm thanh hợp lệ.`);
          continue;
        }
        const durationSec = await readAudioFileDurationSec(file);
        const id = `sleep_ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const meta: SleepExternalTrackMeta = {
          id,
          fileName: file.name,
          durationSec,
          byteSize: file.size,
          mimeType: file.type || "audio/mpeg",
          createdAt: new Date().toISOString(),
        };
        const res = await saveSleepUploadTrack(meta, file);
        if (res.ok) {
          addedMetas.push(meta);
        } else if (res.error) {
          errors.push(res.error);
          break;
        }
      }

      if (addedMetas.length > 0) {
        setExternalSleepTracks((prev) => [...prev, ...addedMetas]);
        setQueueIds((prev) => [...prev, ...addedMetas.map((m) => m.id)]);
      }

      if (errors.length > 0) {
        setSleepUploadNotice(errors[0]);
      } else if (addedMetas.length > 0) {
        setSleepUploadNotice(
          `Đã xâu ${addedMetas.length} file âm thanh ngoài vào chuỗi ngọc.`
        );
      }
    } finally {
      setIsUploadingSleepFiles(false);
    }
  };

  const playQueueAtIndex = async (idx: number, resetRepeatCounter = true) => {
    clearPauseBetweenTimer();
    if (queuedTracks.length === 0) return;
    const bounded = Math.max(0, Math.min(queuedTracks.length - 1, idx));
    const track = queuedTracks[bounded];
    if (!track) return;

    if (resetRepeatCounter) {
      currentRepeatDoneRef.current = 0;
    }

    revokeActiveAudio();
    setPlayingId(null);
    setQueueIndex(bounded);
    setQueueLoading(true);
    setQueueDurationSec(track.durationSec || 0);
    setQueueCurrentSec(0);
    try {
      const blob =
        track.sourceType === "uploaded"
          ? await loadSleepUploadBlob(track.id)
          : await loadHistoryAudioBlob(track.id);
      if (!blob || !queueAudioRef.current) return;
      if (queueBlobUrlRef.current) {
        URL.revokeObjectURL(queueBlobUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      queueBlobUrlRef.current = url;
      ensureQueueGainGraph();
      const audioEl = queueAudioRef.current;
      audioEl.src = url;
      audioEl.currentTime = 0;
      applyQueueGainImmediate(currentFadeGain, masterVolume);
      await audioEl.play();
      setQueueIsPlaying(true);
    } catch (err) {
      console.warn("Queue play error:", err);
      setQueueIsPlaying(false);
    } finally {
      setQueueLoading(false);
    }
  };

  const toggleQueuePlayPause = async () => {
    if (queuedTracks.length === 0) return;
    if (pauseCountdownSec > 0) {
      clearPauseBetweenTimer();
      return;
    }
    const el = queueAudioRef.current;
    if (!el) return;
    if (queueIsPlaying) {
      el.pause();
      setQueueIsPlaying(false);
      return;
    }
    if (el.src && el.paused && el.currentTime > 0) {
      ensureQueueGainGraph();
      await el.play().catch(() => {});
      setQueueIsPlaying(true);
      return;
    }
    await playQueueAtIndex(queueIndex < queuedTracks.length ? queueIndex : 0);
  };

  const scheduleNextWithPause = (nextIdx: number) => {
    clearPauseBetweenTimer();
    if (pauseBetweenTracksSec <= 0) {
      void playQueueAtIndex(nextIdx, true);
      return;
    }
    setQueueIsPlaying(false);
    setPauseCountdownSec(pauseBetweenTracksSec);
    let left = pauseBetweenTracksSec;
    pauseTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearPauseBetweenTimer();
        void playQueueAtIndex(nextIdx, true);
      } else {
        setPauseCountdownSec(left);
      }
    }, 1000);
  };

  const handleQueueEnded = () => {
    if (queuedTracks.length === 0) {
      setQueueIsPlaying(false);
      return;
    }
    const currentTrack = queuedTracks[queueIndex];
    if (currentTrack) {
      if (currentTrack.repeatSetting === "inf") {
        void playQueueAtIndex(queueIndex, false);
        return;
      }
      const nextCount = currentRepeatDoneRef.current + 1;
      if (nextCount < currentTrack.repeatSetting) {
        currentRepeatDoneRef.current = nextCount;
        void playQueueAtIndex(queueIndex, false);
        return;
      }
    }

    if (queueIndex + 1 < queuedTracks.length) {
      scheduleNextWithPause(queueIndex + 1);
    } else if (queueLoop) {
      scheduleNextWithPause(0);
    } else {
      currentRepeatDoneRef.current = 0;
      setQueueIsPlaying(false);
    }
  };

  const toggleRecordInQueue = (recordId: string) => {
    setQueueIds((prev) =>
      prev.includes(recordId) ? prev.filter((id) => id !== recordId) : [...prev, recordId]
    );
  };

  const addAllFilteredToQueue = () => {
    const ids = filteredRecords.map((r) => r.id);
    if (ids.length === 0) return;
    setQueueIds((prev) => {
      const merged = [...prev];
      for (const id of ids) {
        if (!merged.includes(id)) merged.push(id);
      }
      return merged;
    });
  };

  const cycleTrackRepeat = (trackId: string) => {
    const order: TrackRepeatSetting[] = [1, 2, 3, "inf"];
    setQueueRepeats((prev) => {
      const cur = prev[trackId] ?? 1;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      return { ...prev, [trackId]: next };
    });
  };

  const moveQueueItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= queueIds.length) return;
    setQueueIds((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
    if (queueIndex === idx) setQueueIndex(target);
    else if (queueIndex === target) setQueueIndex(idx);
  };

  const existingTrackIdSet = useMemo(
    () => new Set([...records.map((r) => r.id), ...externalSleepTracks.map((t) => t.id)]),
    [records, externalSleepTracks]
  );

  const isTrackReferencedBySavedPlaylist = (
    trackId: string,
    playlists: SavedSleepPlaylist[] = savedPlaylists
  ) => playlists.some((pl) => pl.queueIds.includes(trackId));

  const buildSnapshotRepeats = (ids: string[]) => {
    const snap: Record<string, TrackRepeatSetting> = {};
    for (const id of ids) {
      if (queueRepeats[id] && queueRepeats[id] !== 1) {
        snap[id] = queueRepeats[id];
      }
    }
    return snap;
  };

  const activeSavedPlaylist = useMemo(
    () => savedPlaylists.find((p) => p.id === activePlaylistId) || null,
    [savedPlaylists, activePlaylistId]
  );

  const isActivePlaylistModified = useMemo(() => {
    if (!activeSavedPlaylist) return false;
    if (activeSavedPlaylist.queueIds.length !== queueIds.length) return true;
    for (let i = 0; i < queueIds.length; i++) {
      if (activeSavedPlaylist.queueIds[i] !== queueIds[i]) return true;
      const curRep = queueRepeats[queueIds[i]] ?? 1;
      const savedRep = activeSavedPlaylist.queueRepeats[queueIds[i]] ?? 1;
      if (curRep !== savedRep) return true;
    }
    return (
      activeSavedPlaylist.pauseBetweenTracksSec !== pauseBetweenTracksSec ||
      activeSavedPlaylist.queueLoop !== queueLoop ||
      activeSavedPlaylist.sleepMinutesPreset !== sleepMinutesPreset ||
      activeSavedPlaylist.gentleFadeEnabled !== gentleFadeEnabled
    );
  }, [
    activeSavedPlaylist,
    queueIds,
    queueRepeats,
    pauseBetweenTracksSec,
    queueLoop,
    sleepMinutesPreset,
    gentleFadeEnabled,
  ]);

  const handleOpenSaveNewPlaylist = () => {
    if (queuedTracks.length === 0) {
      setPlaylistNotice("Chuỗi ngọc đang trống — hãy chọn ít nhất 1 bản thu trước khi lưu.");
      return;
    }
    if (savedPlaylists.length >= MAX_SAVED_PLAYLISTS) {
      setPlaylistNotice("Đã lưu tối đa 5 danh sách phát. Hãy cập nhật hoặc xóa bớt 1 danh sách cũ.");
      return;
    }
    setPlaylistNotice(null);
    const defaultName = `Danh sách ngủ ${savedPlaylists.length + 1}`;
    setDraftPlaylistName(defaultName);
    setIsNamingPlaylist(true);
  };

  const handleConfirmSaveNewPlaylist = () => {
    if (queuedTracks.length === 0 || savedPlaylists.length >= MAX_SAVED_PLAYLISTS) return;
    const cleanName =
      draftPlaylistName.trim() || `Danh sách ngủ ${savedPlaylists.length + 1}`;
    const now = new Date().toISOString();
    const newPlaylist: SavedSleepPlaylist = {
      id: `sleep_pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      queueIds: [...queueIds],
      queueRepeats: buildSnapshotRepeats(queueIds),
      pauseBetweenTracksSec,
      queueLoop,
      sleepMinutesPreset,
      gentleFadeEnabled,
      createdAt: now,
      updatedAt: now,
    };
    setSavedPlaylists((prev) => [...prev, newPlaylist].slice(0, MAX_SAVED_PLAYLISTS));
    setActivePlaylistId(newPlaylist.id);
    setIsNamingPlaylist(false);
    setDraftPlaylistName("");
    setPlaylistNotice(`Đã lưu "${cleanName}" (${newPlaylist.queueIds.length} bản thu).`);
  };

  const handleUpdateActivePlaylist = () => {
    if (!activeSavedPlaylist || queuedTracks.length === 0) return;
    const now = new Date().toISOString();
    setSavedPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === activeSavedPlaylist.id
          ? {
              ...pl,
              queueIds: [...queueIds],
              queueRepeats: buildSnapshotRepeats(queueIds),
              pauseBetweenTracksSec,
              queueLoop,
              sleepMinutesPreset,
              gentleFadeEnabled,
              updatedAt: now,
            }
          : pl
      )
    );
    setPlaylistNotice(`Đã cập nhật "${activeSavedPlaylist.name}".`);
  };

  const handleLoadSavedPlaylist = async (
    playlist: SavedSleepPlaylist,
    autoPlay = false
  ) => {
    const validIds = playlist.queueIds.filter((id) => existingTrackIdSet.has(id));
    stopQueueAudio();
    currentRepeatDoneRef.current = 0;
    setQueueIndex(0);
    setQueueCurrentSec(0);
    setQueueDurationSec(0);
    setQueueIds(validIds);
    setQueueRepeats((prev) => {
      const next = { ...prev };
      for (const id of validIds) {
        if (playlist.queueRepeats[id]) {
          next[id] = playlist.queueRepeats[id];
        } else {
          delete next[id];
        }
      }
      return next;
    });
    setPauseBetweenTracksSec(playlist.pauseBetweenTracksSec ?? 5);
    setQueueLoop(Boolean(playlist.queueLoop));
    setGentleFadeEnabled(playlist.gentleFadeEnabled ?? true);
    if (playlist.sleepMinutesPreset > 0) {
      setSleepMinutesPreset(playlist.sleepMinutesPreset);
      setSleepRemainingSec(Math.round(playlist.sleepMinutesPreset * 60));
    } else {
      setSleepMinutesPreset(0);
      setSleepRemainingSec(0);
    }
    setActivePlaylistId(playlist.id);

    if (validIds.length === 0) {
      setPlaylistNotice(`"${playlist.name}" không còn bản thu khả dụng trong thư viện.`);
      return;
    }

    if (validIds.length < playlist.queueIds.length) {
      setPlaylistNotice(
        `Đã nạp "${playlist.name}" (${validIds.length}/${playlist.queueIds.length} bản thu còn tồn tại).`
      );
    } else {
      setPlaylistNotice(null);
    }

    if (autoPlay) {
      // Load first track cleanly after state commits
      const firstId = validIds[0];
      const rec = records.find((r) => r.id === firstId);
      const ext = externalSleepTracks.find((t) => t.id === firstId);
      const firstDuration = rec?.durationSec ?? ext?.durationSec ?? 0;
      const sourceType = ext ? "uploaded" : "history";
      revokeActiveAudio();
      setPlayingId(null);
      setQueueLoading(true);
      setQueueDurationSec(firstDuration);
      try {
        const blob =
          sourceType === "uploaded"
            ? await loadSleepUploadBlob(firstId)
            : await loadHistoryAudioBlob(firstId);
        if (blob && queueAudioRef.current) {
          if (queueBlobUrlRef.current) {
            URL.revokeObjectURL(queueBlobUrlRef.current);
          }
          const url = URL.createObjectURL(blob);
          queueBlobUrlRef.current = url;
          ensureQueueGainGraph();
          const audioEl = queueAudioRef.current;
          audioEl.src = url;
          audioEl.currentTime = 0;
          applyQueueGainImmediate(1, masterVolume);
          await audioEl.play();
          setQueueIsPlaying(true);
        }
      } catch (err) {
        console.warn("Saved playlist play error:", err);
      } finally {
        setQueueLoading(false);
      }
    }
  };

  const handleCommitRenamePlaylist = (playlistId: string) => {
    const clean = renamePlaylistDraft.trim();
    if (clean) {
      const now = new Date().toISOString();
      setSavedPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, name: clean, updatedAt: now } : pl
        )
      );
    }
    setRenamingPlaylistId(null);
    setRenamePlaylistDraft("");
  };

  const handleDeleteSavedPlaylist = (playlistId: string) => {
    const target = savedPlaylists.find((p) => p.id === playlistId);
    const remaining = savedPlaylists.filter((p) => p.id !== playlistId);
    setSavedPlaylists(remaining);
    if (activePlaylistId === playlistId) {
      setActivePlaylistId(null);
    }
    if (target) {
      // Clean up external audio uploads that are no longer in active queue or any remaining playlist
      const activeSet = new Set(queueIds);
      const orphanExtIds = externalSleepTracks
        .filter(
          (t) =>
            target.queueIds.includes(t.id) &&
            !activeSet.has(t.id) &&
            !remaining.some((pl) => pl.queueIds.includes(t.id))
        )
        .map((t) => t.id);
      if (orphanExtIds.length > 0) {
        const orphanSet = new Set(orphanExtIds);
        setExternalSleepTracks((prev) => prev.filter((t) => !orphanSet.has(t.id)));
        for (const oid of orphanExtIds) {
          void deleteSleepUploadTrack(oid);
        }
      }
    }
    setPlaylistNotice(null);
  };

  const activateSleepTimer = (minutes: number) => {
    if (minutes <= 0) {
      setSleepMinutesPreset(0);
      setSleepRemainingSec(0);
      applyQueueGainImmediate(1);
      return;
    }
    setSleepMinutesPreset(minutes);
    setSleepRemainingSec(Math.round(minutes * 60));
    applyQueueGainImmediate(1);
  };

  // Sleep timer ticks down smoothly while sleep audio or sleep overlay is active
  useEffect(() => {
    const isSleepActive = queueIsPlaying || pauseCountdownSec > 0 || isSleepOverlayOpen;
    if (sleepMinutesPreset <= 0 || sleepRemainingSec <= 0 || !isSleepActive) return;

    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        const next = Math.max(0, prev - 1);
        const effFade = gentleFadeEnabled
          ? Math.max(5, Math.min(fadeOutWindowSec, sleepMinutesPreset * 60))
          : 0;
        if (next <= 0) {
          clearPauseBetweenTimer();
          if (queueAudioRef.current) {
            queueAudioRef.current.pause();
          }
          setQueueIsPlaying(false);
          setSleepMinutesPreset(0);
          window.setTimeout(() => applyQueueGainImmediate(1), 250);
          return 0;
        }
        if (effFade > 0 && next <= effFade) {
          applyQueueGainImmediate(next / effFade);
        } else {
          applyQueueGainImmediate(1);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    sleepMinutesPreset,
    fadeOutWindowSec,
    gentleFadeEnabled,
    queueIsPlaying,
    pauseCountdownSec,
    isSleepOverlayOpen,
    sleepRemainingSec > 0,
  ]);

  const handleDownload = async (record: HistoryRecordMeta) => {
    const quality: ExportQualityKey = rowQualityMap[record.id] || "mp3_320";
    setExportingId(record.id);
    setFallbackNotice(null);

    try {
      const wavBlob = await loadHistoryAudioBlob(record.id);
      if (!wavBlob) return;

      if (quality === "wav_lossless") {
        triggerBlobDownload(wavBlob, record.fileName, "wav");
        return;
      }

      const wavBuffer = await wavBlob.arrayBuffer();
      const kbps = quality === "mp3_192" ? 192 : 320;
      const result = await convertWavBufferToExportAsync(wavBuffer, "mp3", kbps);
      triggerBlobDownload(result.blob, record.fileName, result.actualFormat);
      if (result.didFallback) {
        setFallbackNotice(
          "Trình duyệt gặp lỗi bộ mã hóa MP3 nên đã tự động xuất đúng định dạng WAV nguyên bản (.wav)."
        );
      }
    } finally {
      setExportingId(null);
    }
  };

  const handleDownloadSrt = (record: HistoryRecordMeta) => {
    if (!record.cues || record.cues.length === 0) return;
    const baseEnd = record.cues[record.cues.length - 1]?.endSec || record.durationSec;
    const srt = generateSrtContent(record.cues, baseEnd, record.durationSec, true);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, record.fileName, "srt");
  };

  const handleToggleFavorite = (recordId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(recordId) ? prev.filter((id) => id !== recordId) : [...prev, recordId]
    );
  };

  const handleEnterSleepMode = () => {
    setIsSleepOverlayOpen(true);
    if (queuedTracks.length > 0 && !queueIsPlaying && pauseCountdownSec === 0) {
      void toggleQueuePlayPause();
    }
  };

  // Unified Bottom Mirror-Water Player State (Preview OR Queue)
  const isShowingPreviewInBar = Boolean(activePreviewRecord);
  const barIsPlaying = isShowingPreviewInBar ? Boolean(playingId) : queueIsPlaying;
  const barTitle = isShowingPreviewInBar
    ? activePreviewRecord!.fileName
    : activeQueueTrack?.fileName || (queuedTracks[0]?.fileName ?? "Chọn hoặc thêm bản thu vào Hàng đợi ngủ");
  const barCurrentSec = isShowingPreviewInBar ? previewCurrentSec : queueCurrentSec;
  const barDurationSec = isShowingPreviewInBar ? previewDurationSec : queueDurationSec;
  const barProgressPct =
    barDurationSec > 0 ? Math.min(100, Math.max(0, (barCurrentSec / barDurationSec) * 100)) : 0;

  const handleSeekBar = (pct: number) => {
    const ratio = Math.max(0, Math.min(1, pct));
    if (isShowingPreviewInBar && audioElRef.current && previewDurationSec > 0) {
      audioElRef.current.currentTime = ratio * previewDurationSec;
      setPreviewCurrentSec(audioElRef.current.currentTime);
    } else if (queueAudioRef.current && queueDurationSec > 0) {
      queueAudioRef.current.currentTime = ratio * queueDurationSec;
      setQueueCurrentSec(queueAudioRef.current.currentTime);
    }
  };

  const handleBarTogglePlay = () => {
    if (isShowingPreviewInBar && activePreviewRecord) {
      void handleTogglePlay(activePreviewRecord);
      return;
    }
    void toggleQueuePlayPause();
  };

  const pauseOptions = [0, 3, 5, 10];
  const cyclePauseBetween = () => {
    const idx = pauseOptions.indexOf(pauseBetweenTracksSec);
    setPauseBetweenTracksSec(pauseOptions[(idx + 1) % pauseOptions.length]);
  };

  const currentTrackRepeatLabel = activeQueueTrack
    ? activeQueueTrack.repeatSetting === "inf"
      ? "Lặp vô hạn ∞"
      : activeQueueTrack.repeatSetting > 1
      ? `Lặp ${currentRepeatDoneRef.current + 1}/${activeQueueTrack.repeatSetting}`
      : ""
    : "";

  return (
    <div className="relative space-y-6 pb-8">
      {/* Persistent hidden audio element wired to Web Audio GainNode for progressive Sleep Fade-Out */}
      <audio
        ref={queueAudioRef}
        onEnded={handleQueueEnded}
        onTimeUpdate={() => {
          const el = queueAudioRef.current;
          if (!el) return;
          setQueueCurrentSec(el.currentTime || 0);
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setQueueDurationSec(el.duration);
          }
        }}
        onPause={() => setQueueIsPlaying(false)}
        onPlay={() => setQueueIsPlaying(true)}
        className="hidden"
      />

      <input
        ref={sleepUploadInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm,.opus"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleAddExternalSleepFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />

      {/* TOP FILTER CAPSULE WITH GOLD FILIGREE WINGS & STUDIO UTILITIES */}
      <div className="flex flex-col lg:flex-row items-center justify-between gap-3">
        <div className="hidden lg:block w-48" />

        {/* Centered Frosted-Crystal Segmented Filter Capsule */}
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="hidden xl:block w-16 h-[1px] bg-gradient-to-r from-transparent via-[#e6cf9b]/60 to-[#e6cf9b]/85"
          />
          <div
            className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-xl border border-[#c7f2ff]/40"
            style={{
              background:
                "linear-gradient(110deg, rgba(46,110,144,0.28) 0%, rgba(18,58,84,0.34) 100%)",
              boxShadow:
                "0 10px 30px rgba(2,12,24,0.45), inset 0 1px 0 rgba(235,250,255,0.55)",
            }}
          >
            {(
              [
                { id: "all", label: "All Recordings" },
                { id: "calm", label: "Calm & ASMR" },
                { id: "stories", label: "Stories" },
                { id: "favorites", label: "Favorites" },
              ] as const
            ).map((tab) => {
              const active = categoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-xs font-medium tracking-wide whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? "bg-gradient-to-r from-[#fff1ca]/22 via-[#4ca8d2]/32 to-[#195377]/65 text-[#fff6de] border border-[#f5dfa8]/75 shadow-[0_0_16px_rgba(245,223,168,0.28),inset_0_1px_1px_rgba(255,255,255,0.45)]"
                      : "text-[#d4eef9] hover:text-white border border-transparent hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <span
            aria-hidden="true"
            className="hidden xl:block w-16 h-[1px] bg-gradient-to-l from-transparent via-[#e6cf9b]/60 to-[#e6cf9b]/85"
          />
        </div>

        {/* Right Compact Crystal Search + Language + Audio Upload */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#bfe3f2] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm bản thu..."
              className="pl-8 pr-3 py-1.5 rounded-full bg-[#0b2f48]/45 backdrop-blur-md border border-[#bae6fd]/35 text-xs text-white placeholder:text-[#9ec7dc] focus:outline-none focus:border-[#f5dfa8]/75 w-40 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
            />
          </div>

          <div className="inline-flex rounded-full bg-[#0b2f48]/45 backdrop-blur-md border border-[#bae6fd]/30 p-0.5">
            {(["all", "vi", "en", "zh"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLangFilter(code)}
                className={`px-2 py-1 rounded-full text-[10.5px] font-mono font-semibold cursor-pointer whitespace-nowrap ${
                  langFilter === code
                    ? "bg-white/20 text-[#fff6de]"
                    : "text-[#bfe3f2] hover:text-white"
                }`}
              >
                {code === "all" ? "ALL" : LANGUAGE_META[code].codeLabel}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isUploadingSleepFiles}
            onClick={() => sleepUploadInputRef.current?.click()}
            title="Nạp file âm thanh từ máy (.MP3, .WAV, .M4A...) vào Chuỗi Ngọc Ngủ"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0f3d5d]/55 hover:bg-[#17527a]/75 backdrop-blur-md border border-[#a5f3fc]/45 text-xs font-medium text-[#e6f9ff] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
          >
            {isUploadingSleepFiles ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#67e8f9]" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-[#67e8f9]" />
            )}
            Nạp audio
          </button>

          {filteredRecords.length > 0 && (
            <button
              type="button"
              onClick={addAllFilteredToQueue}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0f3d5d]/55 hover:bg-[#17527a]/75 backdrop-blur-md border border-[#e6cf9b]/45 text-xs font-medium text-[#fff4d6] whitespace-nowrap shrink-0 cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
            >
              <Plus className="w-3.5 h-3.5 text-[#f5dfa8]" />
              Xếp tất cả
            </button>
          )}
        </div>
      </div>

      {fallbackNotice && (
        <div className="rounded-xl bg-amber-950/70 border border-amber-400/45 px-4 py-2 text-xs text-amber-100 flex items-center justify-between gap-2">
          <span>{fallbackNotice}</span>
          <button type="button" onClick={() => setFallbackNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MAIN ARCHIVE & SLUMBER TIDE SPLIT STAGE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
        {/* LEFT (~66%): THE PEARL ARCHIVE (Staggered Crystal Scrolls) */}
        <section className="xl:col-span-8 space-y-5">
          {/* Ornate Heading with Baroque Gold Swirl Flourish */}
          <div className="space-y-1 pl-1">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="font-display text-2xl sm:text-[31px] font-semibold tracking-[0.06em] text-[#f8f0dc] drop-shadow-[0_2px_12px_rgba(4,20,34,0.85)] uppercase">
                THE PEARL ARCHIVE
              </h2>
              <svg
                aria-hidden="true"
                className="w-28 h-6 text-[#ebd49c]/90 drop-shadow-[0_0_8px_rgba(235,212,156,0.4)]"
                viewBox="0 0 120 24"
                fill="none"
              >
                <path
                  d="M2 12H52C62 12 68 3 77 3C83 3 86 8 81 12C77 15 72 11 76 8M84 12H114"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
                <circle cx="116" cy="12" r="1.7" fill="#fff7e2" />
              </svg>
              <span className="font-mono text-xs text-[#bfe4f6]/85 tabular-nums">
                ({filteredRecords.length} cuộn)
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-[#d4edf9]/85 drop-shadow-[0_1px_4px_rgba(2,12,24,0.8)]">
              Luminous voice memories harvested from the abyssal tides
            </p>
          </div>

          {filteredRecords.length === 0 ? (
            <div
              className="rounded-2xl py-16 px-6 text-center space-y-3 relative overflow-hidden backdrop-blur-xl border border-[#c7f2ff]/40"
              style={{
                background:
                  "linear-gradient(135deg, rgba(48,112,146,0.22) 0%, rgba(16,52,78,0.34) 100%)",
                boxShadow:
                  "0 18px 46px rgba(2,12,24,0.52), inset 0 1.5px 0 rgba(235,250,255,0.65)",
              }}
            >
              <GoldDossierCorners />
              <History className="w-10 h-10 text-[#a5f3fc]/70 mx-auto" />
              <p className="font-display text-2xl text-[#fff6e0]">
                {records.length === 0
                  ? "Thư Viện Cuộn Hải Đồ Đang Trống"
                  : "Không tìm thấy cuộn bản thu phù hợp"}
              </p>
              <p className="text-xs text-[#cfe9f6] max-w-md mx-auto leading-relaxed">
                Sau khi tạo giọng nói ở tab <strong className="text-[#f5dfa8]">Kịch Bản</strong>, hãy bấm nút{" "}
                <strong className="text-[#67e8f9]">Lưu</strong> ở thanh phát phía dưới để lưu bản thu vào Kho Ngọc Trai.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-7 gap-y-7 items-start pl-2">
              {filteredRecords.map((record, idx) => {
                const isPlaying = playingId === record.id;
                const progressRatio =
                  isPlaying && previewDurationSec > 0
                    ? Math.min(1, previewCurrentSec / previewDurationSec)
                    : 0;
                return (
                  <ArchiveScrollCard
                    key={record.id}
                    record={record}
                    staggerOffset={idx % 2 === 1}
                    isPlaying={isPlaying}
                    isLoadingPlay={loadingPlayId === record.id}
                    isExporting={exportingId === record.id}
                    isQueued={queueIds.includes(record.id)}
                    isFavorite={favoriteSet.has(record.id)}
                    canEditScript={recentEditableIds.has(record.id)}
                    quality={rowQualityMap[record.id] || "mp3_320"}
                    playProgressRatio={progressRatio}
                    onChangeQuality={(q) =>
                      setRowQualityMap((prev) => ({ ...prev, [record.id]: q }))
                    }
                    onTogglePlay={() => void handleTogglePlay(record)}
                    onDownload={() => void handleDownload(record)}
                    onDownloadSrt={() => handleDownloadSrt(record)}
                    onToggleQueue={() => toggleRecordInQueue(record.id)}
                    onToggleFavorite={() => handleToggleFavorite(record.id)}
                    onRename={(newName) => onRename(record.id, newName)}
                    onUpdateScript={(txt) => onUpdateScript(record.id, txt)}
                    onLoadScriptToEditor={(txt) => onLoadScriptToEditor(record, txt)}
                    onDelete={() => {
                      if (playingId === record.id) {
                        revokeActiveAudio();
                        setPlayingId(null);
                      }
                      onDelete(record.id);
                    }}
                    initialScriptText={getEditableScriptFromHistory(record)}
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT (~34%): CRYSTAL SLUMBER TIDE QUEUE & MOON-PHASE SLEEP DIAL */}
        <aside
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingSleepFiles(true);
          }}
          onDragLeave={() => setIsDraggingSleepFiles(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingSleepFiles(false);
            if (e.dataTransfer.files?.length) {
              void handleAddExternalSleepFiles(e.dataTransfer.files);
            }
          }}
          className={`xl:col-span-4 relative rounded-2xl p-5 sm:p-6 flex flex-col items-center overflow-hidden backdrop-blur-xl border transition-all ${
            isDraggingSleepFiles
              ? "ring-2 ring-[#67e8f9]/80 border-[#a5f3fc]"
              : "border-[#ebd49c]/55"
          }`}
          style={{
            background:
              "linear-gradient(168deg, rgba(32,88,122,0.34) 0%, rgba(14,48,74,0.44) 52%, rgba(8,28,46,0.58) 100%)",
            boxShadow:
              "0 24px 64px rgba(2,10,20,0.62), 0 0 36px rgba(103,232,249,0.14), inset 0 1.5px 0 rgba(255,246,220,0.55), inset 0 -1.5px 0 rgba(165,243,252,0.38)",
          }}
        >
          {/* Subtle Crystal Caustic Refraction Layer */}
          <img
            src={SIREN_ASSETS.crystalGlassCausticSheen}
            alt=""
            referrerPolicy="no-referrer"
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-[0.09]"
            style={{ mixBlendMode: "screen" }}
          />
          {/* Inner Delicate Gold Frame Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 rounded-xl border border-[#e6cf9b]/25 z-0"
          />
          <GoldDossierCorners />

          {/* Ornate Header with Gold Wings */}
          <div className="relative z-10 text-center space-y-1 pb-2 w-full">
            <div className="flex items-center justify-center gap-2.5">
              <span className="h-[1px] w-7 bg-gradient-to-r from-transparent to-[#ebd49c]/75" />
              <h3 className="font-display text-lg sm:text-[21px] font-semibold tracking-[0.08em] text-[#fff6df] uppercase drop-shadow-[0_1px_8px_rgba(0,0,0,0.65)]">
                SLUMBER TIDE QUEUE
              </h3>
              <span className="h-[1px] w-7 bg-gradient-to-l from-transparent to-[#ebd49c]/75" />
            </div>
            <p className="text-[11px] text-[#cceaf8]/85">
              Connected dream loops along the silver thread
            </p>
          </div>

          {/* Interactive Moon-Phase Sleep Dial */}
          <div className="relative z-10 py-1 w-full flex justify-center">
            <MoonPhaseSleepDial
              sleepMinutesPreset={sleepMinutesPreset}
              sleepRemainingSec={sleepRemainingSec}
              fadeOutWindowSec={fadeOutWindowSec}
              gentleFadeEnabled={gentleFadeEnabled}
              queueLoop={queueLoop}
              customMinutes={customSleepMinutes}
              onSelectMinutes={activateSleepTimer}
              onChangeCustomMinutes={setCustomSleepMinutes}
              onToggleGentleFade={() => setGentleFadeEnabled((v) => !v)}
              onChangeFadeWindowSec={setFadeOutWindowSec}
              onToggleQueueLoop={() => setQueueLoop((v) => !v)}
            />
          </div>

          {sleepUploadNotice && (
            <div className="relative z-10 w-full mt-2 rounded-xl bg-[#0b314b]/80 border border-[#a5f3fc]/45 px-3 py-1.5 text-[11px] text-[#e0f9ff] flex items-center justify-between gap-2">
              <span className="truncate">{sleepUploadNotice}</span>
              <button
                type="button"
                onClick={() => setSleepUploadNotice(null)}
                className="text-[#bfe3f2] hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* SAVED SLEEP PLAYLISTS (Up to 5 Instant-Recall Playlists Without Deleting or Rebuilding) */}
          <div className="relative z-10 w-full mt-3 pt-3 border-t border-[#bae6fd]/20 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#e6cf9b] whitespace-nowrap">
                <ListMusic className="w-3.5 h-3.5 text-[#f5dfa8] shrink-0" />
                <span>Danh sách đã lưu</span>
                <span className="font-mono text-[10.5px] text-[#bfe3f2]/85 tabular-nums">
                  ({savedPlaylists.length}/{MAX_SAVED_PLAYLISTS})
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeSavedPlaylist && isActivePlaylistModified && queuedTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUpdateActivePlaylist}
                    title={`Cập nhật danh sách "${activeSavedPlaylist.name}"`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#fff1ca]/18 hover:bg-[#fff1ca]/28 border border-[#f5dfa8]/65 text-[10.5px] font-medium text-[#fff6dc] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    Cập nhật
                  </button>
                )}

                {queuedTracks.length > 0 &&
                  (savedPlaylists.length < MAX_SAVED_PLAYLISTS ? (
                    <button
                      type="button"
                      onClick={handleOpenSaveNewPlaylist}
                      title="Lưu chuỗi ngọc hiện tại thành 1 danh sách phát (tối đa 5)"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0f3d5d]/65 hover:bg-[#17527a]/80 border border-[#a5f3fc]/45 text-[10.5px] font-medium text-[#e6f9ff] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Bookmark className="w-3 h-3 text-[#67e8f9]" />
                      Lưu danh sách
                    </button>
                  ) : (
                    <span
                      title="Đã đạt tối đa 5 danh sách phát đã lưu"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-[10.5px] font-mono text-[#bfe3f2]/70 whitespace-nowrap shrink-0 tabular-nums"
                    >
                      Tối đa 5/5
                    </span>
                  ))}
              </div>
            </div>

            {playlistNotice && (
              <div className="rounded-lg bg-[#0b314b]/75 border border-[#f5dfa8]/40 px-2.5 py-1 text-[10.5px] text-[#fff6dc] flex items-center justify-between gap-2">
                <span className="truncate">{playlistNotice}</span>
                <button
                  type="button"
                  onClick={() => setPlaylistNotice(null)}
                  className="text-[#e6cf9b] hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {isNamingPlaylist && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={40}
                  value={draftPlaylistName}
                  onChange={(e) => setDraftPlaylistName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleConfirmSaveNewPlaylist();
                    if (e.key === "Escape") setIsNamingPlaylist(false);
                  }}
                  placeholder="Tên danh sách ngủ..."
                  autoFocus
                  className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#051a2b]/90 border border-[#a5f3fc]/55 text-xs text-white placeholder:text-[#8bbad0] focus:outline-none focus:border-[#f5dfa8]/80"
                />
                <button
                  type="button"
                  onClick={handleConfirmSaveNewPlaylist}
                  className="px-2.5 py-1 rounded-lg bg-[#f5dfa8]/25 hover:bg-[#f5dfa8]/35 border border-[#f5dfa8]/70 text-[11px] font-semibold text-[#fff6dc] cursor-pointer whitespace-nowrap shrink-0"
                >
                  Lưu
                </button>
                <button
                  type="button"
                  onClick={() => setIsNamingPlaylist(false)}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/15 text-[#bfe3f2] cursor-pointer shrink-0"
                  title="Hủy"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {savedPlaylists.length === 0 ? (
              !isNamingPlaylist && (
                <p className="text-[11px] text-[#bfe3f2]/75 leading-relaxed">
                  Chưa có danh sách lưu. Sắp xếp chuỗi ngọc bên dưới rồi bấm{" "}
                  <span className="text-[#e6f9ff] font-medium">Lưu danh sách</span> để xem &amp; nghe lại nhanh (tối đa 5).
                </p>
              )
            ) : (
              <div className="space-y-1 max-h-[168px] overflow-y-auto pr-0.5">
                {savedPlaylists.map((pl) => {
                  const isActive = activePlaylistId === pl.id;
                  const isRenaming = renamingPlaylistId === pl.id;
                  const availableCount = pl.queueIds.filter((id) =>
                    existingTrackIdSet.has(id)
                  ).length;

                  return (
                    <div
                      key={pl.id}
                      className={`group/pl flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all ${
                        isActive
                          ? "border-[#f5dfa8]/75 bg-[#fff1ca]/12 text-[#fff8e4]"
                          : "border-[#bae6fd]/22 bg-white/[0.04] hover:border-[#bae6fd]/45 text-[#d9effa]"
                      }`}
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1 flex-1 min-w-0">
                          <input
                            type="text"
                            maxLength={40}
                            value={renamePlaylistDraft}
                            onChange={(e) => setRenamePlaylistDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleCommitRenamePlaylist(pl.id);
                              if (e.key === "Escape") setRenamingPlaylistId(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-2 py-0.5 rounded bg-[#051a2b]/95 border border-[#a5f3fc]/55 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleCommitRenamePlaylist(pl.id)}
                            className="p-1 text-emerald-300 hover:text-emerald-200 cursor-pointer shrink-0"
                            title="Lưu tên"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingPlaylistId(null)}
                            className="p-1 text-[#bfe3f2] hover:text-white cursor-pointer shrink-0"
                            title="Hủy"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleLoadSavedPlaylist(pl, false)}
                            title={`Mở danh sách "${pl.name}" vào chuỗi ngọc`}
                            className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                          >
                            <span className="text-xs font-medium truncate">{pl.name}</span>
                            <span className="font-mono text-[10px] text-[#bfe3f2]/80 tabular-nums whitespace-nowrap shrink-0">
                              · {availableCount} bài
                            </span>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleLoadSavedPlaylist(pl, true)}
                              title={`Phát ngay "${pl.name}"`}
                              className="p-1 rounded-full text-[#a5f3fc] hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingPlaylistId(pl.id);
                                setRenamePlaylistDraft(pl.name);
                              }}
                              title="Đổi tên danh sách"
                              className="p-1 rounded-full text-[#bfe3f2]/70 hover:text-[#fff6dc] opacity-65 group-hover/pl:opacity-100 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedPlaylist(pl.id)}
                              title="Xóa danh sách đã lưu"
                              className="p-1 rounded-full text-[#bfe3f2]/70 hover:text-rose-300 opacity-65 group-hover/pl:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Continuous Silver Moonlight Thread & Pearl Bead Tracklist */}
          <div className="relative z-10 w-full mt-3 pt-1">
            {queuedTracks.length > 0 && (
              <svg
                aria-hidden="true"
                viewBox="0 0 44 360"
                preserveAspectRatio="none"
                className="pointer-events-none absolute left-1 -top-6 bottom-[-16px] w-11 h-[calc(100%+40px)] z-0"
              >
                <defs>
                  <linearGradient id="silverThreadCrystal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fff7e2" stopOpacity="0.95" />
                    <stop offset="50%" stopColor="#cffafe" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#ebd49c" stopOpacity="0.85" />
                  </linearGradient>
                </defs>
                {/* Emerges gracefully from the crescent dial horn down through each pearl orb to bottom button */}
                <path
                  d="M 38 0 C 12 18, 22 44, 22 76 C 22 135, 22 215, 22 288 C 22 325, 28 345, 42 358"
                  fill="none"
                  stroke="url(#silverThreadCrystal)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            )}

            {queuedTracks.length === 0 ? (
              <div className="rounded-xl bg-[#0b2f48]/45 backdrop-blur-md border border-dashed border-[#bae6fd]/40 p-4 text-center space-y-2.5">
                <p className="text-xs text-[#d4edf9]">
                  Bấm <span className="text-[#fff6dc] font-semibold">☾ Sleep Queue</span> ở cuộn bản thu bên trái, hoặc thả file MP3/WAV vào đây.
                </p>
                <button
                  type="button"
                  disabled={isUploadingSleepFiles}
                  onClick={() => sleepUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-[#a5f3fc]/50 text-xs font-medium text-white cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Chọn file âm thanh
                </button>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                {queuedTracks.map((track, idx) => {
                  const isCurrent = idx === queueIndex;
                  const repeatLabel =
                    track.repeatSetting === "inf" ? "∞" : `×${track.repeatSetting}`;
                  const indexStr = String(idx + 1).padStart(2, "0");

                  return (
                    <React.Fragment key={track.id}>
                      <div className="relative z-10 flex items-center group">
                        {/* Luminous 3D Pearl Sphere Sitting Directly on the Silver Thread */}
                        <button
                          type="button"
                          onClick={() => void playQueueAtIndex(idx)}
                          title={`Phát ${track.fileName}`}
                          className={`relative z-20 w-11 h-11 rounded-full shrink-0 overflow-hidden transition-transform cursor-pointer ${
                            isCurrent
                              ? "scale-105 ring-2 ring-[#fff6de] shadow-[0_0_24px_rgba(186,246,255,0.8)]"
                              : "hover:scale-105 ring-1 ring-white/40 shadow-[0_0_16px_rgba(224,247,255,0.45)]"
                          }`}
                        >
                          <img
                            src={SIREN_ASSETS.slumberPearlBead}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover scale-125"
                          />
                        </button>

                        {/* Frosted Crystal Track Pill Overlapping Behind Pearl Edge */}
                        <div
                          className={`flex-1 min-w-0 -ml-4 pl-6 pr-3 py-2 rounded-xl border backdrop-blur-md flex items-center justify-between gap-2 transition-all ${
                            isCurrent
                              ? "border-[#f5dfa8]/75 text-[#fff8e4]"
                              : "border-[#bae6fd]/35 hover:border-[#f5dfa8]/55 text-[#eef9ff]"
                          }`}
                          style={{
                            background: isCurrent
                              ? "linear-gradient(110deg, rgba(64,132,168,0.42) 0%, rgba(22,68,98,0.52) 100%)"
                              : "linear-gradient(110deg, rgba(38,98,132,0.34) 0%, rgba(16,52,78,0.44) 100%)",
                            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.28)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => void playQueueAtIndex(idx)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="text-xs font-medium truncate">
                              <span className="font-mono text-[#cffafe] mr-1">{indexStr} ·</span>
                              {track.fileName}
                            </div>
                            <div className="flex items-center gap-2 text-[10.5px] text-[#bfe3f2]/85 font-mono tabular-nums mt-0.5">
                              <span>
                                {track.durationSec > 0 ? formatTimecode(track.durationSec) : "--:--"}
                              </span>
                              {track.sourceType === "uploaded" && (
                                <span className="text-[#a5f3fc]">· File ngoài</span>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {/* Oval Crystal Repeat Selector (×1 / ×2 / ×3 / ∞) */}
                            <button
                              type="button"
                              onClick={() => cycleTrackRepeat(track.id)}
                              title="Đổi số lần lặp cho bài này (×1, ×2, ×3, ∞)"
                              className={`px-2.5 py-0.5 rounded-full border font-mono text-[11px] font-semibold tabular-nums transition-all cursor-pointer ${
                                track.repeatSetting !== 1
                                  ? "bg-[#fff1ca]/22 border-[#f5dfa8]/75 text-[#fff6de] shadow-[0_0_10px_rgba(245,223,168,0.3)]"
                                  : "bg-white/10 border-[#bae6fd]/35 text-[#dff4ff] hover:border-[#f5dfa8]/60"
                              }`}
                            >
                              {repeatLabel}
                            </button>

                            <div className="flex items-center opacity-50 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveQueueItem(idx, -1)}
                                className="p-0.5 text-[#bfe3f2] hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Đưa lên"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === queuedTracks.length - 1}
                                onClick={() => moveQueueItem(idx, 1)}
                                className="p-0.5 text-[#bfe3f2] hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Đưa xuống"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isCurrent && queueIsPlaying) stopQueueAudio();
                                  setQueueIds((prev) => prev.filter((id) => id !== track.id));
                                  if (
                                    track.sourceType === "uploaded" &&
                                    !isTrackReferencedBySavedPlaylist(track.id)
                                  ) {
                                    setExternalSleepTracks((prev) =>
                                      prev.filter((t) => t.id !== track.id)
                                    );
                                    void deleteSleepUploadTrack(track.id);
                                  }
                                }}
                                className="p-0.5 text-[#bfe3f2] hover:text-rose-300 cursor-pointer"
                                title="Gỡ khỏi chuỗi ngọc"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Inter-Track Silent Pause Divider */}
                      {idx < queuedTracks.length - 1 && (
                        <div className="relative z-10 pl-14 py-0.5 flex items-center justify-center gap-2">
                          <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#bae6fd]/35 to-transparent" />
                          <button
                            type="button"
                            onClick={cyclePauseBetween}
                            title="Bấm để đổi khoảng lặng giữa các bài (0s, 3s, 5s, 10s)"
                            className="font-mono text-[10px] text-[#cceaf8]/90 hover:text-[#fff6dc] whitespace-nowrap cursor-pointer tabular-nums"
                          >
                            ~ {pauseBetweenTracksSec}s Pause Between ~
                          </button>
                          <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#bae6fd]/35 to-transparent" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            {/* Quick Queue Toolbar */}
            {queuedTracks.length > 0 && (
              <div className="mt-3 flex items-center justify-between gap-2 text-[11px] pl-2">
                <button
                  type="button"
                  onClick={() => sleepUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[#a5f3fc] hover:text-white cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Thêm audio ngoài
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopQueueAudio();
                    setQueueIds([]);
                    setActivePlaylistId(null);
                    const protectedExtIds = new Set(
                      savedPlaylists.flatMap((pl) => pl.queueIds)
                    );
                    const deletableExt = externalSleepTracks.filter(
                      (t) => !protectedExtIds.has(t.id)
                    );
                    if (protectedExtIds.size === 0) {
                      setExternalSleepTracks([]);
                      void clearAllSleepUploadTracks();
                    } else if (deletableExt.length > 0) {
                      const delSet = new Set(deletableExt.map((t) => t.id));
                      setExternalSleepTracks((prev) =>
                        prev.filter((t) => !delSet.has(t.id))
                      );
                      for (const t of deletableExt) {
                        void deleteSleepUploadTrack(t.id);
                      }
                    }
                    setQueueIndex(0);
                  }}
                  className="text-rose-200/85 hover:text-rose-100 cursor-pointer"
                >
                  Xóa chuỗi ({queuedTracks.length})
                </button>
              </div>
            )}
          </div>

          {/* Crescent Moon & Stars Crest + ENTER SLEEP MODE Champagne-Crystal Pill */}
          <div className="relative z-10 w-full mt-5 pt-2 flex flex-col items-center">
            <div className="flex items-center gap-1 text-[#fff7e2] -mb-3 z-20 drop-shadow-[0_0_14px_rgba(255,247,226,0.8)]">
              <Moon className="w-6 h-6 fill-[#fff7e2] text-[#fff7e2]" />
              <Sparkles className="w-3.5 h-3.5 text-[#fff7e2]" />
            </div>
            <div className="w-full flex items-center gap-2">
              <span className="hidden sm:block h-[1px] w-6 bg-gradient-to-r from-transparent to-[#ebd49c]" />
              <button
                type="button"
                onClick={handleEnterSleepMode}
                className="flex-1 py-3 px-6 rounded-full font-display text-sm sm:text-[15px] font-bold tracking-[0.14em] uppercase text-[#112434] border border-[#fff7e0] shadow-[0_0_32px_rgba(235,212,156,0.52),inset_0_2px_4px_rgba(255,255,255,0.95)] hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
                style={{
                  background:
                    "linear-gradient(135deg, #fff6df 0%, #ecd69f 48%, #d6b674 100%)",
                }}
              >
                ENTER SLEEP MODE
              </button>
              <span className="hidden sm:block h-[1px] w-6 bg-gradient-to-l from-transparent to-[#ebd49c]" />
            </div>
          </div>
        </aside>
      </div>

      {/* BOTTOM MIRROR-WATERLINE CRYSTAL SLEEP PLAYER RIBBON */}
      <div className="relative pt-4">
        <div className="relative max-w-3xl mx-auto">
          {/* Wide Bioluminescent Gold-Aqua Sine Ribbon Cresting Along Waterline */}
          <div className="relative z-0 -mb-6 px-1">
            <MirrorPlayerWave isPlaying={barIsPlaying} />
          </div>

          <div
            className="relative z-10 rounded-2xl backdrop-blur-xl border border-[#c7f2ff]/42 px-4 sm:px-7 pt-6 pb-3.5"
            style={{
              background:
                "linear-gradient(180deg, rgba(28,82,114,0.34) 0%, rgba(12,42,66,0.48) 100%)",
              boxShadow:
                "0 20px 54px rgba(1,10,20,0.68), 0 0 28px rgba(103,232,249,0.16), inset 0 1.5px 0 rgba(235,250,255,0.62)",
            }}
          >
            {/* Raised Centered Crystal Play/Pause Orb */}
            <div className="absolute left-1/2 -top-7 -translate-x-1/2">
              <button
                type="button"
                disabled={!isShowingPreviewInBar && queuedTracks.length === 0 && !queueLoading}
                onClick={handleBarTogglePlay}
                title={barIsPlaying ? "Tạm dừng" : "Phát"}
                className="w-14 h-14 rounded-full border-2 border-[#fff4d4]/90 backdrop-blur-xl flex items-center justify-center text-[#fff8e6] shadow-[0_0_32px_rgba(165,243,252,0.58),inset_0_2px_6px_rgba(255,255,255,0.7)] hover:scale-105 transition-transform cursor-pointer disabled:opacity-45"
                style={{
                  background:
                    "radial-gradient(circle at 35% 30%, rgba(255,248,224,0.42) 0%, rgba(56,142,180,0.46) 45%, rgba(10,38,60,0.88) 100%)",
                }}
              >
                {queueLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : barIsPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
            </div>

            <div className="flex flex-col md:flex-row items-center gap-3 md:gap-4 pt-1">
              {/* Left: Volume Slider + Skip & Loop */}
              <div className="flex items-center gap-2.5 shrink-0">
                <Volume2 className="w-4 h-4 text-[#f5dfa8]" />
                <input
                  type="range"
                  aria-label="Âm lượng tổng"
                  min={0}
                  max={1}
                  step={0.02}
                  value={masterVolume}
                  onChange={(e) => setMasterVolume(Number(e.target.value))}
                  className="siren-slider w-20 sm:w-24"
                />
                <button
                  type="button"
                  disabled={queuedTracks.length === 0}
                  onClick={() => void playQueueAtIndex(Math.max(0, queueIndex - 1))}
                  className="p-1 text-[#bfe3f2] hover:text-white disabled:opacity-35 cursor-pointer"
                  title="Bài trước"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={queuedTracks.length === 0}
                  onClick={() =>
                    void playQueueAtIndex((queueIndex + 1) % Math.max(1, queuedTracks.length))
                  }
                  className="p-1 text-[#bfe3f2] hover:text-white disabled:opacity-35 cursor-pointer"
                  title="Bài tiếp"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setQueueLoop((v) => !v)}
                  title="Lặp toàn bộ hàng đợi"
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    queueLoop ? "text-[#fff4d6]" : "text-[#8bbad0]/60 hover:text-white"
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Center: Interactive Progress Bar & Readout */}
              <div className="flex-1 w-full min-w-0 space-y-1">
                <div
                  role="slider"
                  aria-label="Thanh tiến độ phát"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(barProgressPct)}
                  tabIndex={0}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = (e.clientX - rect.left) / rect.width;
                    handleSeekBar(pct);
                  }}
                  className="relative h-1.5 rounded-full bg-white/15 cursor-pointer overflow-visible"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#ebd49c] via-[#fff6dc] to-[#67e8f9]"
                    style={{ width: `${barProgressPct}%` }}
                  />
                  <span
                    style={{ left: `${barProgressPct}%` }}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-[#fff6dc] shadow-[0_0_10px_#fff6dc]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#e2f5ff] tabular-nums">
                  <span className="truncate">
                    {pauseCountdownSec > 0
                      ? `Nghỉ chuyển bài (${pauseCountdownSec}s)...`
                      : `${formatTimecode(barCurrentSec)} / ${
                          barDurationSec > 0 ? formatTimecode(barDurationSec) : "--:--"
                        } · ${barTitle}`}
                  </span>
                  {currentTrackRepeatLabel && (
                    <span className="text-[#f5dfa8] shrink-0">{currentTrackRepeatLabel}</span>
                  )}
                </div>
              </div>

              {/* Right: Slumber Mode Status Pill */}
              <button
                type="button"
                onClick={handleEnterSleepMode}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-[#f5dfa8]/45 text-[11px] font-medium text-[#fff6dc] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Moon className="w-3 h-3 fill-[#f5dfa8] text-[#f5dfa8]" />
                <span>
                  {sleepMinutesPreset > 0
                    ? `Slumber · ${Math.ceil(sleepRemainingSec / 60)}m`
                    : "Slumber Mode Ready"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* FULL-SCREEN ULTRA-LOW-GLARE SLEEP OVERLAY */}
      <SlumberSleepOverlay
        open={isSleepOverlayOpen}
        trackTitle={activeQueueTrack?.fileName || barTitle}
        isPlaying={queueIsPlaying}
        pauseCountdownSec={pauseCountdownSec}
        currentTimeSec={queueCurrentSec}
        durationSec={queueDurationSec}
        sleepRemainingSec={sleepRemainingSec}
        currentRepeatProgress={currentTrackRepeatLabel}
        fadeGainPct={Math.round(currentFadeGain * 100)}
        onTogglePlay={() => void toggleQueuePlayPause()}
        onPrev={() => void playQueueAtIndex(Math.max(0, queueIndex - 1))}
        onNext={() => void playQueueAtIndex((queueIndex + 1) % Math.max(1, queuedTracks.length))}
        onClose={() => setIsSleepOverlayOpen(false)}
      />
    </div>
  );
};
