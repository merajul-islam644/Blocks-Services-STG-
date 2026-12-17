// Per-function run health, tracked client-side: every live call records its
// latency and response size, persisted per viewer in localStorage so the
// health line survives reloads. Server-side metrics live behind the
// admin-gated /api/fn/manage surface, so this is the honest observable set.

export type FnRun = { ms: number; bytes: number; at: number };
export type FnHealthGrade = "healthy" | "slow" | "degraded";
export type FnHealth = {
  runs: FnRun[];
  grade: FnHealthGrade;
  avgMs: number;
  lastMs: number;
  lastBytes: number;
};

const STORAGE_KEY = "blocks-app:fn-health";
const MAX_RUNS = 20;

function loadAll(): Record<string, FnRun[]> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FnRun[]>) : {};
  } catch {
    return {};
  }
}

function saveAll(all: Record<string, FnRun[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable — health stays session-only */
  }
}

function gradeOf(runs: FnRun[]): FnHealthGrade {
  const last = runs[runs.length - 1]?.ms ?? 0;
  if (last > 3000) return "degraded";
  if (last > 1200) return "slow";
  return "healthy";
}

function summarize(runs: FnRun[]): FnHealth {
  const avgMs = Math.round(runs.reduce((sum, run) => sum + run.ms, 0) / runs.length);
  const last = runs[runs.length - 1];
  return { runs, grade: gradeOf(runs), avgMs, lastMs: last.ms, lastBytes: last.bytes };
}

export function fnHealthOf(functionId: string): FnHealth | null {
  const runs = loadAll()[functionId];
  return runs && runs.length > 0 ? summarize(runs) : null;
}

export function recordFnRun(functionId: string, ms: number, bytes: number): FnHealth {
  const all = loadAll();
  const runs = [...(all[functionId] ?? []), { ms, bytes, at: Date.now() }].slice(-MAX_RUNS);
  all[functionId] = runs;
  saveAll(all);
  return summarize(runs);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
