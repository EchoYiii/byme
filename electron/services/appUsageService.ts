import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const USAGE_FILE = 'app-usage.jsonl';
const DEFAULT_SAMPLE_INTERVAL_MS = 60_000;

export interface AppWindowActivity {
  title: string;
  durationMs: number;
  count: number;
  lastSeenAt: number;
}

export interface AppUsageSummary {
  appName: string;
  processName: string;
  durationMs: number;
  mainOperations: AppWindowActivity[];
}

export interface DailyAppUsage {
  date: string;
  generatedAt: number;
  totalDurationMs: number;
  sampleIntervalMs: number;
  apps: AppUsageSummary[];
}

interface ForegroundSnapshot {
  appName: string;
  processName: string;
  windowTitle: string;
  timestamp: number;
}

interface AppUsageEntry {
  appName: string;
  processName: string;
  windowTitle: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
}

const WINDOWS_FOREGROUND_SCRIPT = String.raw`
$signature = @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ByMeForegroundWindow {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", SetLastError = true)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
Add-Type $signature -ErrorAction SilentlyContinue
$handle = [ByMeForegroundWindow]::GetForegroundWindow()
if ($handle -eq [IntPtr]::Zero) {
  "{}"
  exit
}
$processId = 0
[void][ByMeForegroundWindow]::GetWindowThreadProcessId($handle, [ref]$processId)
$titleBuilder = New-Object System.Text.StringBuilder 1024
[void][ByMeForegroundWindow]::GetWindowText($handle, $titleBuilder, $titleBuilder.Capacity)
$process = Get-Process -Id $processId -ErrorAction SilentlyContinue
if (-not $process) {
  "{}"
  exit
}
$appName = $process.ProcessName
try {
  $description = $process.MainModule.FileVersionInfo.FileDescription
  if ($description) {
    $appName = $description
  }
} catch {
  $appName = $process.ProcessName
}
[PSCustomObject]@{
  appName = $appName
  processName = $process.ProcessName
  windowTitle = $titleBuilder.ToString()
} | ConvertTo-Json -Compress
`;

function toLocalDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDayBounds(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map((part) => Number.parseInt(part, 10));
  const start = new Date(year, month - 1, day).getTime();
  return {
    start,
    end: start + 24 * 60 * 60 * 1000,
  };
}

function normalizeTitle(title: string) {
  const trimmed = title.trim();
  return trimmed || '无标题窗口';
}

function isSameWindow(a: ForegroundSnapshot | null, b: ForegroundSnapshot) {
  return Boolean(a && a.processName === b.processName && a.windowTitle === b.windowTitle);
}

async function readJsonLines<T>(filePath: string): Promise<T[]> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .reduce<T[]>((records, line) => {
        try {
          records.push(JSON.parse(line) as T);
        } catch {
          // Skip a partially written or corrupted line instead of dropping the whole file.
        }
        return records;
      }, []);
  } catch (error) {
    const nodeError = error as NodeJS.ErrnoException;
    if (nodeError.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

export class AppUsageService {
  private readonly storageDir: string;
  private readonly usagePath: string;
  private readonly sampleIntervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private currentSnapshot: ForegroundSnapshot | null = null;
  private currentStartedAt = 0;
  private enabled = true;
  private sampling = false;

  constructor(storageDir: string, sampleIntervalMs = DEFAULT_SAMPLE_INTERVAL_MS) {
    this.storageDir = storageDir;
    this.usagePath = path.join(storageDir, USAGE_FILE);
    this.sampleIntervalMs = sampleIntervalMs;
  }

  async initialize() {
    await fs.mkdir(this.storageDir, { recursive: true });
  }

  start() {
    if (this.timer) {
      return;
    }

    void this.sampleForegroundWindow();
    this.timer = setInterval(() => {
      void this.sampleForegroundWindow();
    }, this.sampleIntervalMs);
  }

  async stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    await this.flushCurrent(Date.now());
  }

  async setEnabled(enabled: boolean) {
    if (this.enabled === enabled) {
      return true;
    }

    this.enabled = enabled;
    if (!enabled) {
      await this.flushCurrent(Date.now());
      return true;
    }

    void this.sampleForegroundWindow();
    return true;
  }

  async getDailyUsage(dateKey = toLocalDateKey(new Date())): Promise<DailyAppUsage> {
    await this.flushCurrent(Date.now(), true);

    const { start, end } = getDayBounds(dateKey);
    const entries = await readJsonLines<AppUsageEntry>(this.usagePath);
    const appMap = new Map<string, AppUsageSummary>();

    for (const entry of entries) {
      const overlapStart = Math.max(entry.startedAt, start);
      const overlapEnd = Math.min(entry.endedAt, end);
      const durationMs = Math.max(0, overlapEnd - overlapStart);
      if (durationMs <= 0) {
        continue;
      }

      const key = `${entry.processName}::${entry.appName}`;
      const existing =
        appMap.get(key) ??
        ({
          appName: entry.appName,
          processName: entry.processName,
          durationMs: 0,
          mainOperations: [],
        } satisfies AppUsageSummary);

      existing.durationMs += durationMs;

      const title = normalizeTitle(entry.windowTitle);
      const operation = existing.mainOperations.find((item) => item.title === title);
      if (operation) {
        operation.durationMs += durationMs;
        operation.count += 1;
        operation.lastSeenAt = Math.max(operation.lastSeenAt, entry.endedAt);
      } else {
        existing.mainOperations.push({
          title,
          durationMs,
          count: 1,
          lastSeenAt: entry.endedAt,
        });
      }

      appMap.set(key, existing);
    }

    const apps = Array.from(appMap.values())
      .map((app) => ({
        ...app,
        mainOperations: app.mainOperations.sort((a, b) => b.durationMs - a.durationMs),
      }))
      .sort((a, b) => b.durationMs - a.durationMs);

    return {
      date: dateKey,
      generatedAt: Date.now(),
      totalDurationMs: apps.reduce((sum, app) => sum + app.durationMs, 0),
      sampleIntervalMs: this.sampleIntervalMs,
      apps,
    };
  }

  private async sampleForegroundWindow() {
    if (!this.enabled || this.sampling) {
      return;
    }

    this.sampling = true;
    try {
      const snapshot = await this.readForegroundWindow();
      const now = Date.now();
      if (!snapshot) {
        await this.flushCurrent(now);
        return;
      }

      if (isSameWindow(this.currentSnapshot, snapshot)) {
        return;
      }

      await this.flushCurrent(now);
      this.currentSnapshot = { ...snapshot, timestamp: now };
      this.currentStartedAt = now;
    } catch (error) {
      // Keep tracking best-effort; foreground-window APIs can fail on locked desktops.
      console.warn('[app-usage] Failed to sample foreground window.', error);
    } finally {
      this.sampling = false;
    }
  }

  private async readForegroundWindow(): Promise<ForegroundSnapshot | null> {
    if (os.platform() !== 'win32') {
      return null;
    }

    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS_FOREGROUND_SCRIPT],
      { windowsHide: true, timeout: 5000, maxBuffer: 64 * 1024 }
    );
    const parsed = JSON.parse(stdout.trim() || '{}') as Partial<ForegroundSnapshot>;
    if (!parsed.processName) {
      return null;
    }

    return {
      appName: parsed.appName || parsed.processName,
      processName: parsed.processName,
      windowTitle: parsed.windowTitle ?? '',
      timestamp: Date.now(),
    };
  }

  private async flushCurrent(endedAt: number, keepCurrent = false) {
    if (!this.currentSnapshot || !this.currentStartedAt) {
      return;
    }

    const durationMs = Math.max(0, endedAt - this.currentStartedAt);
    if (durationMs >= 1000) {
      const record: AppUsageEntry = {
        appName: this.currentSnapshot.appName,
        processName: this.currentSnapshot.processName,
        windowTitle: this.currentSnapshot.windowTitle,
        startedAt: this.currentStartedAt,
        endedAt,
        durationMs,
      };
      await this.appendUsageRecord(record);
    }

    if (keepCurrent) {
      this.currentStartedAt = endedAt;
      return;
    }

    this.currentSnapshot = null;
    this.currentStartedAt = 0;
  }

  private async appendUsageRecord(record: AppUsageEntry) {
    await this.initialize();
    await fs.appendFile(this.usagePath, `${JSON.stringify(record)}\n`, 'utf8');
  }
}
