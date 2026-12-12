/** Dónde se guarda el diario de la aventura. */
const KEY = 'crisol.diario';

interface Saved {
  readonly items: readonly string[];
  readonly marks: readonly string[];
}

/**
 * El diario de la aventura: las cosas que llevas (con su imagen) y las marcas de lo que ya pasó
 * (hablaste con el niño, viste la ronda). Las dos cosas responden a `has`, así que una línea del
 * guion o una salida pueden pedir cualquiera. Se guarda en el celular.
 */
export class AdventureJournal {
  private readonly items: string[];
  private readonly marks: Set<string>;

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(),
  ) {
    const saved = load(this.storage);
    this.items = [...saved.items];
    this.marks = new Set(saved.marks);
  }

  /** Lo que llevas, en el orden en que llegó. */
  get things(): readonly string[] {
    return this.items;
  }

  has(id: string): boolean {
    return this.marks.has(id) || this.items.includes(id);
  }

  /** Suma una cosa al diario; `false` si ya estaba. */
  gain(item: string): boolean {
    if (this.items.includes(item)) return false;
    this.items.push(item);
    this.save();
    return true;
  }

  mark(id: string): void {
    if (this.marks.has(id)) return;
    this.marks.add(id);
    this.save();
  }

  /** Para empezar la aventura de nuevo. */
  clear(): void {
    this.items.length = 0;
    this.marks.clear();
    this.save();
  }

  private save(): void {
    const data: Saved = { items: this.items, marks: [...this.marks] };
    try {
      this.storage?.setItem(KEY, JSON.stringify(data));
    } catch {
      // Sin espacio o en modo privado: el diario dura lo que dure la visita.
    }
  }
}

function load(storage: Pick<Storage, 'getItem'> | null): Saved {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { items: [], marks: [] };
    const parsed = JSON.parse(raw) as Partial<Saved>;
    const strings = (list: unknown): string[] =>
      Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    return { items: strings(parsed.items), marks: strings(parsed.marks) };
  } catch {
    return { items: [], marks: [] };
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
