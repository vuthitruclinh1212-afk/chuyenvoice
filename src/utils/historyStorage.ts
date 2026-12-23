import type {
  HistoryAudioRecord,
  HistoryRecordMeta,
  SleepExternalTrackMeta,
  SleepExternalTrackRecord,
} from "../types/studio";
import { base64ToArrayBuffer } from "./audioEngine";

const DB_NAME = "VoxStageStudioHistoryDB";
const DB_VERSION = 3;
const STORE_NAME = "audio_takes";
const SLEEP_UPLOAD_STORE = "sleep_uploads";

function openHistoryDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(SLEEP_UPLOAD_STORE)) {
        db.createObjectStore(SLEEP_UPLOAD_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function stripAudioPayload(record: HistoryAudioRecord): HistoryRecordMeta {
  const byteSize =
    typeof record.byteSize === "number" && record.byteSize > 0
      ? record.byteSize
      : record.wavBlob
      ? record.wavBlob.size
      : record.wavBase64
      ? Math.floor((record.wavBase64.length * 3) / 4)
      : 0;

  return {
    id: record.id,
    fileName: record.fileName,
    createdAt: record.createdAt,
    durationSec: record.durationSec,
    characterCount: record.characterCount,
    segmentCount: record.segmentCount,
    languages: record.languages || ["vi"],
    globalSpeed: record.globalSpeed ?? 1.0,
    globalPitch: record.globalPitch ?? 0,
    pauseBetweenMs: record.pauseBetweenMs ?? 0,
    acousticPreset: record.acousticPreset || "clean_studio",
    scriptPreview: record.scriptPreview || "",
    scriptText: record.scriptText,
    studioSettings: record.studioSettings,
    charactersSummary: record.charactersSummary || [],
    waveformPeaks: record.waveformPeaks || [],
    byteSize,
    cues: record.cues,
  };
}

/**
 * Loads ONLY lightweight metadata into React state (never holding multi-megabyte audio Blobs in RAM!).
 */
export async function loadHistoryMetadataList(): Promise<HistoryRecordMeta[]> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as HistoryAudioRecord[]) || [];
        const metas = records
          .map(stripAudioPayload)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        resolve(metas);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("IndexedDB load metadata error:", err);
    return [];
  }
}

/**
 * On-demand audio Blob fetcher for replay or export.
 * Automatically upgrades legacy Base64 records transparently!
 */
export async function loadHistoryAudioBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const rec = req.result as HistoryAudioRecord | undefined;
        if (!rec) return resolve(null);
        if (rec.wavBlob instanceof Blob) {
          return resolve(rec.wavBlob);
        }
        if (typeof rec.wavBase64 === "string" && rec.wavBase64.length > 0) {
          const buf = base64ToArrayBuffer(rec.wavBase64);
          return resolve(new Blob([buf], { type: "audio/wav" }));
        }
        resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("IndexedDB load audio blob error:", err);
    return null;
  }
}

/**
 * Persists audio take as compact binary `Blob` (~33% smaller than Base64).
 * Surfaces clear Vietnamese error if browser quota is reached (`QuotaExceededError`).
 */
export async function saveHistoryRecord(
  meta: HistoryRecordMeta,
  wavBlob: Blob
): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = await openHistoryDB();
    const record: HistoryAudioRecord = {
      ...meta,
      byteSize: wavBlob.size,
      wavBlob,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
    return { ok: true };
  } catch (err: any) {
    const name = err?.name || "";
    if (name === "QuotaExceededError" || String(err?.message || "").includes("quota")) {
      return {
        ok: false,
        error: "Bộ nhớ trình duyệt (IndexedDB) đã đầy. Hãy xóa bớt vài bản thu cũ trong mục Lịch Sử rồi lưu lại.",
      };
    }
    console.warn("IndexedDB save error:", err);
    return { ok: false, error: "Không thể lưu vào Lịch Sử trình duyệt lúc này." };
  }
}

export async function renameHistoryRecord(id: string, newFileName: string): Promise<void> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as HistoryAudioRecord | undefined;
        if (existing) {
          existing.fileName = newFileName.trim() || existing.fileName;
          store.put(existing);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("IndexedDB rename error:", err);
  }
}

export async function updateHistoryScriptRecord(
  id: string,
  newScriptText: string
): Promise<{ scriptText: string; scriptPreview: string } | null> {
  const cleanPreview = newScriptText.replace(/\s+/g, " ").trim().slice(0, 140);
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      let updated = false;
      getReq.onsuccess = () => {
        const existing = getReq.result as HistoryAudioRecord | undefined;
        if (existing) {
          existing.scriptText = newScriptText;
          existing.scriptPreview = cleanPreview;
          store.put(existing);
          updated = true;
        }
      };
      tx.oncomplete = () =>
        resolve(updated ? { scriptText: newScriptText, scriptPreview: cleanPreview } : null);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("IndexedDB update script error:", err);
    return null;
  }
}

export async function updateHistoryCuesRecord(
  id: string,
  cues: HistoryRecordMeta["cues"]
): Promise<boolean> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      let updated = false;
      getReq.onsuccess = () => {
        const existing = getReq.result as HistoryAudioRecord | undefined;
        if (existing) {
          existing.cues = cues;
          store.put(existing);
          updated = true;
        }
      };
      tx.oncomplete = () => resolve(updated);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("IndexedDB update cues error:", err);
    return false;
  }
}

export async function deleteHistoryRecord(id: string): Promise<void> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("IndexedDB delete error:", err);
  }
}

export async function loadSleepUploadMetaList(): Promise<SleepExternalTrackMeta[]> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SLEEP_UPLOAD_STORE, "readonly");
      const store = tx.objectStore(SLEEP_UPLOAD_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as SleepExternalTrackRecord[]) || [];
        resolve(
          records.map((r) => ({
            id: r.id,
            fileName: r.fileName,
            durationSec: r.durationSec,
            byteSize: r.byteSize || r.audioBlob?.size || 0,
            mimeType: r.mimeType || r.audioBlob?.type || "audio/mpeg",
            createdAt: r.createdAt,
          }))
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("IndexedDB load sleep uploads error:", err);
    return [];
  }
}

export async function saveSleepUploadTrack(
  meta: SleepExternalTrackMeta,
  audioBlob: Blob
): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = await openHistoryDB();
    const record: SleepExternalTrackRecord = {
      ...meta,
      byteSize: audioBlob.size,
      audioBlob,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SLEEP_UPLOAD_STORE, "readwrite");
      const store = tx.objectStore(SLEEP_UPLOAD_STORE);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
    return { ok: true };
  } catch (err: any) {
    const name = err?.name || "";
    if (name === "QuotaExceededError" || String(err?.message || "").includes("quota")) {
      return {
        ok: false,
        error: "Bộ nhớ trình duyệt (IndexedDB) đã đầy. Hãy xóa bớt bản thu cũ hoặc file tải lên.",
      };
    }
    console.warn("IndexedDB save sleep upload error:", err);
    return { ok: false, error: "Không thể lưu file âm thanh vào hàng đợi ngủ." };
  }
}

export async function loadSleepUploadBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SLEEP_UPLOAD_STORE, "readonly");
      const store = tx.objectStore(SLEEP_UPLOAD_STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        const rec = req.result as SleepExternalTrackRecord | undefined;
        resolve(rec?.audioBlob instanceof Blob ? rec.audioBlob : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("IndexedDB load sleep upload blob error:", err);
    return null;
  }
}

export async function deleteSleepUploadTrack(id: string): Promise<void> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SLEEP_UPLOAD_STORE, "readwrite");
      const store = tx.objectStore(SLEEP_UPLOAD_STORE);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("IndexedDB delete sleep upload error:", err);
  }
}

export async function clearAllSleepUploadTracks(): Promise<void> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SLEEP_UPLOAD_STORE, "readwrite");
      const store = tx.objectStore(SLEEP_UPLOAD_STORE);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("IndexedDB clear sleep uploads error:", err);
  }
}


