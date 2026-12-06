/**
 * Lo que el libro recuerda de sus propuestas: las que rechazaste ("No, gracias", no vuelven) y
 * la última que viste (si hay otra, la cinta del plan lleva una gota de lacre). Se guarda en
 * `crisol.propuestas`.
 */
const STORAGE_KEY = 'crisol.propuestas';

export class AdviceMemory {
  private readonly dismissed: Set<string>;
  private seenKey: string | null;

  constructor() {
    const saved = load();
    this.dismissed = new Set(saved.dismissed);
    this.seenKey = saved.seen;
  }

  isDismissed(key: string): boolean {
    return this.dismissed.has(key);
  }

  dismiss(key: string): void {
    this.dismissed.add(key);
    this.save();
  }

  /** Si esta propuesta ya se leyó (no lleva lacre). */
  isSeen(key: string): boolean {
    return this.seenKey === key;
  }

  markSeen(key: string): void {
    if (this.seenKey === key) return;
    this.seenKey = key;
    this.save();
  }

  private save(): void {
    try {
      const data = { dismissed: [...this.dismissed], seen: this.seenKey };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Sin almacenamiento: lo rechazado vuelve en la próxima visita.
    }
  }
}

function load(): { dismissed: string[]; seen: string | null } {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return { dismissed: [], seen: null };
    const rec = raw as Record<string, unknown>;
    const dismissed = Array.isArray(rec.dismissed)
      ? rec.dismissed.filter((k): k is string => typeof k === 'string')
      : [];
    return { dismissed, seen: typeof rec.seen === 'string' ? rec.seen : null };
  } catch {
    return { dismissed: [], seen: null };
  }
}
