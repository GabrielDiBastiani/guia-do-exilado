import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FollowItem, FollowStage } from '../../../../../ipc/models';
import { NgTemplateOutlet } from '@angular/common';
import { TPipe } from '../../i18n/i18n';
import { IconComponent } from '../../ui/icon.component';
import { FollowArtService } from './follow-art.service';

interface SlotView {
  slot: string;
  area: string;
  label: string;
  icon: string;
  fallback: string;
  item: FollowItem;
  rarity: string;
  isNew: boolean;
}

interface EmptySlot {
  slot: string;
  area: string;
  label: string;
}

type DollSlot = { empty: false; view: SlotView } | ({ empty: true } & EmptySlot);

const AREA: Record<string, string> = {
  weapon: 'wpn',
  offhand: 'off',
  helmet: 'helm',
  body: 'body',
  gloves: 'glv',
  boots: 'boot',
  amulet: 'amu',
  ring1: 'rg1',
  ring2: 'rg2',
  belt: 'belt',
};

const SLOT_ICON: Record<string, string> = {
  weapon: 'swords',
  offhand: 'shield',
  helmet: 'helmet',
  body: 'armour',
  gloves: 'glove',
  boots: 'boot',
  amulet: 'amuletIc',
  ring1: 'ringIc',
  ring2: 'ringIc',
  ring3: 'ringIc',
  belt: 'belt',
  flask: 'drop',
  charm: 'diamond',
};

// Checked in order: "Crossbow" before "Bow", "Quarterstaff" before "Staff".
const BASE_ICON: readonly [RegExp, string][] = [
  [/crossbow/i, 'crossbow'],
  [/bow/i, 'bow'],
  [/quarterstaff/i, 'qstaff'],
  [/staff/i, 'staff'],
  [/quiver/i, 'quiver'],
  [/wand/i, 'wand'],
  [/sceptre/i, 'sceptre'],
  [/spear/i, 'spear'],
  [/flail/i, 'flail'],
  [/mace|hammer|maul/i, 'mace'],
  [/axe|cleaver/i, 'axe'],
  [/claw/i, 'claw'],
  [/dagger|knife/i, 'dagger'],
  [/focus/i, 'focus'],
  [/buckler/i, 'buckler'],
  [/talisman/i, 'talisman'],
];

const RARITIES = ['normal', 'magic', 'rare', 'unique'];

const kindOf = (slot: string) => slot.replace(/\d+$/, '').replace(/^ring$/, 'ring1');
const labelOf = (kind: string) => `follow.slot.${kind.startsWith('ring') ? 'ring' : kind}`;

@Component({
  selector: 'app-follow-doll',
  imports: [TPipe, IconComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './follow-doll.component.html',
  styleUrls: ['./follow-box.scss', './follow-doll.component.scss'],
})
export class FollowDollComponent {
  private readonly art = inject(FollowArtService);
  readonly stage = input.required<FollowStage>();
  readonly prev = input<FollowStage | null>(null);
  readonly title = input('');
  protected readonly picked = signal<string | null>(null);

  private readonly views = computed<SlotView[]>(() => {
    const before = new Map((this.prev()?.items ?? []).map((i) => [i.slot, i.name]));
    const hasPrev = !!this.prev();
    return this.stage().items.map((item) => {
      const kind = kindOf(item.slot);
      const rarity = String(item.rarity).toLowerCase();
      return {
        slot: item.slot,
        area: AREA[item.slot] ?? '',
        label: labelOf(kind),
        icon: this.art.itemIcon(item.name, item.base),
        fallback: this.fallbackIcon(item, kind),
        item,
        rarity: RARITIES.includes(rarity) ? rarity : 'normal',
        isNew: hasPrev && before.get(item.slot) !== item.name,
      };
    });
  });

  // Every equipment slot keeps its place, like the game inventory; missing ones show empty.
  protected readonly doll = computed<DollSlot[]>(() => {
    const bySlot = new Map(this.views().map((v) => [v.slot, v]));
    return Object.entries(AREA).map(([slot, area]): DollSlot => {
      const view = bySlot.get(slot);
      return view ? { empty: false, view } : { empty: true, slot, area, label: labelOf(slot) };
    });
  });
  protected readonly extras = computed(() => this.views().filter((v) => !v.area));
  protected readonly detail = computed(() => this.views().find((v) => v.slot === this.picked()) ?? null);
  protected readonly newCount = computed(() => this.views().filter((v) => v.isNew).length);

  constructor() {
    this.art.load();
  }

  protected pick(slot: string): void {
    this.picked.update((p) => (p === slot ? null : slot));
  }

  protected implicits(i: FollowItem): string[] {
    return i.mods.slice(0, Math.max(0, i.implicitCount));
  }

  protected explicits(i: FollowItem): string[] {
    return i.mods.slice(Math.max(0, i.implicitCount));
  }

  private fallbackIcon(item: FollowItem, kind: string): string {
    if (kind === 'weapon' || kind === 'offhand') {
      const hit = BASE_ICON.find(([re]) => re.test(item.base) || re.test(item.name));
      if (hit) return hit[1];
    }
    return SLOT_ICON[kind] ?? 'bag';
  }
}
