import { Injectable, inject, signal } from '@angular/core';
import { bridge } from '../background/bridge';
import { IconsService } from '../background/icons.service';
import type { CraftClassData, CraftIndex, CraftItem, Omen } from './craft-types';

const CDN = 'https://web.poecdn.com';
const CACHE_KEY = 'gde.craft.prices.v1';
const CACHE_MS = 6 * 60 * 60 * 1000;

// Kept here to survive tab switches (the component is recreated on each visit).
export interface CraftSession {
  slug: string;
  baseName: string;
  ilvl: number;
  item: CraftItem | null;
  history: { item: CraftItem; used: Record<string, number>; label: string }[];
  used: Record<string, number>;
  omens: Omen[];
  keepOmens: boolean;
  repeat: number;
}

export interface MaterialInfo {
  icon: string;
  // null = no quote.
  ex: number | null;
}

// Without network, craft works with no icons and no prices.
@Injectable({ providedIn: 'root' })
export class CraftDataService {
  readonly index = signal<CraftIndex | null>(null);
  readonly error = signal('');
  readonly info = signal<Record<string, MaterialInfo>>({});
  readonly pricesReady = signal(false);
  session: CraftSession | null = null;
  // Bumped when the local icon map arrives so the screen rereads the icons.
  readonly localReady = signal(0);
  private readonly classes = new Map<string, Promise<CraftClassData>>();
  private pricesLoading = false;
  readonly exPerDivine = signal(0);

  private readonly icons = inject(IconsService);

  constructor() {
    void this.icons.load().then(() => this.localReady.update((n) => n + 1));
    // Icons and prices from last time: they show instantly (the update arrives right after).
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; info: Record<string, MaterialInfo>; ex: number } | null;
      if (c && Date.now() - c.at < CACHE_MS) {
        this.info.set(c.info);
        this.exPerDivine.set(c.ex);
      }
    } catch {
      /* no cache */
    }
  }

  async loadIndex(): Promise<void> {
    if (this.index()) return;
    try {
      this.index.set(await fetch('data/craft/index.json').then((r) => r.json()));
    } catch {
      this.error.set('index');
    }
  }

  loadClass(slug: string): Promise<CraftClassData> {
    let p = this.classes.get(slug);
    if (!p) {
      p = fetch(`data/craft/${slug}.json`).then((r) => {
        if (!r.ok) throw new Error(slug);
        return r.json() as Promise<CraftClassData>;
      });
      this.classes.set(slug, p);
      p.catch(() => this.classes.delete(slug));
    }
    return p;
  }

  info1(name: string): MaterialInfo | undefined {
    return this.info()[name.toLowerCase()];
  }

  // First icon that exists among the names (not every tier is always listed).
  iconAny(names: string[]): string {
    for (const n of names) {
      const i = this.iconOf(n);
      if (i) return i;
    }
    return '';
  }

  // Alloys are not listed on poe.ninja: use the PoE2DB image.
  iconOf(name: string): string {
    this.localReady();
    const local = this.icons.get(name);
    if (local) return local;
    if (/Alloy$/.test(name)) return this.icons.get('Sovereign Alloy');
    return this.info1(name)?.icon ?? '';
  }

  // The main process answers from memory unless the quotes are old.
  loadPrices(): void {
    if (this.pricesLoading) return;
    this.pricesLoading = true;
    void this.fetchPrices().finally(() => (this.pricesLoading = false));
  }

  private async fetchPrices(): Promise<void> {
    try {
      const l = await bridge.price.leagues();
      if (!l.ok) return;
      const out: Record<string, MaterialInfo> = { ...this.info() };
      await Promise.all(
        ['Currency', 'Essences', 'Ritual', 'Abyss', 'Expedition', 'Runes', 'SoulCores', 'Idols'].map(async (kind) => {
          try {
            const r = await bridge.price.ninja(l.data.suggested, kind);
            if (!r.ok || !r.data) return;
            const exRate = r.data.rates['exalted'] ?? 0;
            if (kind === 'Currency' && exRate) this.exPerDivine.set(exRate);
            for (const line of Object.values(r.data.lines)) out[line.name.toLowerCase()] = { icon: line.image ? CDN + line.image : '', ex: exRate ? line.value * exRate : null };
            this.info.set({ ...out });
          } catch {
            /* this category stays without icons */
          }
        }),
      );
      this.pricesReady.set(true);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), info: out, ex: this.exPerDivine() }));
      } catch {
        /* no space left */
      }
    } catch {
      /* no icons and prices */
    }
  }
}
