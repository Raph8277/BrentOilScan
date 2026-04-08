import fs from "node:fs";
import path from "node:path";
import type { ServerHistoryPoint } from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
const HISTORY_FILE = path.join(DATA_DIR, "history.json");
const MAX_POINTS = 2000;

let store: ServerHistoryPoint[] | null = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function load(): ServerHistoryPoint[] {
  if (store !== null) {
    return store;
  }

  try {
    ensureDataDir();

    if (fs.existsSync(HISTORY_FILE)) {
      const raw = fs.readFileSync(HISTORY_FILE, "utf-8");
      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        store = parsed as ServerHistoryPoint[];
      } else {
        store = [];
      }
    } else {
      store = [];
    }
  } catch {
    store = [];
  }

  return store;
}

function persist() {
  try {
    ensureDataDir();
    const tempFile = `${HISTORY_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(store), "utf-8");
    fs.renameSync(tempFile, HISTORY_FILE);
  } catch {
    // data stays in memory if disk write fails
  }
}

export function recordPoint(point: ServerHistoryPoint) {
  const points = load();
  points.push(point);

  if (points.length > MAX_POINTS) {
    store = points.slice(-MAX_POINTS);
  }

  persist();
}

export function queryHistory(periodMs: number): ServerHistoryPoint[] {
  const points = load();
  const cutoff = Date.now() - periodMs;

  return points.filter(
    (point) => new Date(point.timestamp).getTime() >= cutoff
  );
}
