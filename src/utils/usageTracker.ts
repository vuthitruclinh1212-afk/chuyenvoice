export interface UsageDayBucket {
  dateKey: string; // YYYY-MM-DD
  charsConverted: number;
  audioDurationSec: number;
  apiCalls: number;
  cacheHits: number;
}

export interface UsageBudgetSettings {
  usdPerMillionChars: number;
  vndPerUsd: number;
  monthlyBudgetVnd: number;
}

export interface UsageLedgerState {
  days: Record<string, UsageDayBucket>;
  settings: UsageBudgetSettings;
}

const STORAGE_KEY = "voxstage_usage_ledger_v1";

const DEFAULT_SETTINGS: UsageBudgetSettings = {
  usdPerMillionChars: 4.0,
  vndPerUsd: 25400,
  monthlyBudgetVnd: 500000,
};

export function getTodayDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function loadUsageLedger(): UsageLedgerState {
  if (typeof window === "undefined") {
    return { days: {}, settings: { ...DEFAULT_SETTINGS } };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { days: {}, settings: { ...DEFAULT_SETTINGS } };
    const parsed = JSON.parse(raw) as Partial<UsageLedgerState>;
    return {
      days: parsed.days && typeof parsed.days === "object" ? parsed.days : {},
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return { days: {}, settings: { ...DEFAULT_SETTINGS } };
  }
}

export function saveUsageLedger(state: UsageLedgerState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota warnings
  }
}

export function recordUsageEvent(event: {
  charsConverted: number;
  audioDurationSec: number;
  apiCalls: number;
  cacheHits?: number;
}): UsageLedgerState {
  const ledger = loadUsageLedger();
  const dateKey = getTodayDateKey();
  const existing = ledger.days[dateKey] || {
    dateKey,
    charsConverted: 0,
    audioDurationSec: 0,
    apiCalls: 0,
    cacheHits: 0,
  };

  ledger.days[dateKey] = {
    dateKey,
    charsConverted: existing.charsConverted + Math.max(0, Math.round(event.charsConverted)),
    audioDurationSec: existing.audioDurationSec + Math.max(0, event.audioDurationSec),
    apiCalls: existing.apiCalls + Math.max(0, Math.round(event.apiCalls)),
    cacheHits: existing.cacheHits + Math.max(0, Math.round(event.cacheHits || 0)),
  };

  saveUsageLedger(ledger);
  return ledger;
}

export function updateUsageBudgetSettings(settings: UsageBudgetSettings): UsageLedgerState {
  const ledger = loadUsageLedger();
  ledger.settings = {
    usdPerMillionChars: Math.max(0, Number(settings.usdPerMillionChars) || 0),
    vndPerUsd: Math.max(1000, Number(settings.vndPerUsd) || 25400),
    monthlyBudgetVnd: Math.max(1000, Number(settings.monthlyBudgetVnd) || 500000),
  };
  saveUsageLedger(ledger);
  return ledger;
}

export function resetUsageLedger(): UsageLedgerState {
  const current = loadUsageLedger();
  const fresh: UsageLedgerState = {
    days: {},
    settings: current.settings,
  };
  saveUsageLedger(fresh);
  return fresh;
}

export function estimateCostVnd(charsConverted: number, settings: UsageBudgetSettings): number {
  const usd = (charsConverted / 1_000_000) * settings.usdPerMillionChars;
  return usd * settings.vndPerUsd;
}
