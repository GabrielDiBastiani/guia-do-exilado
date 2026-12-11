import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { FollowPriorityNode, FollowTree } from '../../../../../ipc/models';
import type { Pob2Tree } from '../../background/bridge';
import { TPipe } from '../../i18n/i18n';
import { nodeKind } from '../../passive-tree/tree-geometry';
import { FollowTreeData } from './follow-tree-data.service';

// When the author only gives an allocation order (no names), only the points worth a look are listed.
const MAX_ORDER_ROWS = 24;

type DotState = 'kept' | 'new' | 'set1' | 'set2' | 'later';

interface Group {
  key: string;
  title: string;
  rows: Row[];
}

interface Row {
  rank: number;
  id: number;
  name: string;
  state: DotState;
}

// Priority picks of the passive tree, as numbered circles in the colours of the tree legend.
// Pointing at one shows its name and tells the tree to show where the node is.
@Component({
  selector: 'app-follow-priority',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (groups().length) {
      <div class="bx-h">
        <h3>{{ 'follow.priority.title' | t: { stage: title() } }}</h3>
      </div>
      @for (g of groups(); track g.key) {
        <section>
          <h4>{{ g.title | t }}</h4>
          <ol>
            @for (r of g.rows; track r.id) {
              <li>
                <button
                  type="button"
                  [class]="'dot ' + r.state"
                  [attr.aria-label]="r.rank + ' ' + r.name"
                  (mouseenter)="point(r.id)"
                  (mouseleave)="point(null)"
                  (focus)="point(r.id)"
                  (blur)="point(null)"
                >
                  {{ r.rank }}
                  <span class="tip" role="tooltip">
                    <b>{{ r.name }}</b>
                  </span>
                </button>
              </li>
            }
          </ol>
        </section>
      }
    }
  `,
  styleUrls: ['./follow-box.scss', './follow-priority.component.scss'],
})
export class FollowPriorityComponent {
  private readonly data = inject(FollowTreeData);
  readonly tree = input.required<FollowTree>();
  readonly prevTree = input<FollowTree | null>(null);
  readonly priority = input<readonly FollowPriorityNode[]>([]);
  readonly title = input('');
  // Node id under the mouse (or keyboard focus), null when none.
  readonly pointed = output<number | null>();

  private readonly geo = signal<Pob2Tree | null>(null);
  protected readonly ordered = computed(() => this.priority().some((n) => n.derived));

  // Like Mobalytics: notables of the main tree and ascendancy points are two lists, each ranked from 1.
  protected readonly groups = computed<Group[]>(() => {
    const geo = this.geo();
    const ordered = this.ordered();
    const taken = new Set(this.tree().nodes);
    const before = new Set(this.prevTree()?.nodes ?? []);
    const set1 = new Set(this.tree().set1 ?? []);
    const set2 = new Set(this.tree().set2 ?? []);
    const main: Row[] = [];
    const asc: Row[] = [];
    for (const p of this.priority()) {
      const n = geo?.nodes[String(p.id)];
      const kind = n ? nodeKind(n) : null;
      // The tree file names the nodes and tells the notables apart from the travel points.
      if (ordered && (!n || (kind !== 'notable' && kind !== 'keystone'))) continue;
      const name = p.name || n?.name || '';
      if (!name) continue;
      const state: DotState = !taken.has(p.id) ? 'later' : set1.has(p.id) ? 'set1' : set2.has(p.id) ? 'set2' : before.has(p.id) ? 'kept' : 'new';
      const list = p.kind === 'ascendancy' || n?.ascendancy ? asc : main;
      if (ordered && list.length >= MAX_ORDER_ROWS) continue;
      list.push({ rank: list.length + 1, id: p.id, name, state });
    }
    return [
      { key: 'main', title: 'follow.priority.main', rows: main },
      { key: 'asc', title: 'follow.priority.asc', rows: asc },
    ].filter((g) => g.rows.length);
  });

  constructor() {
    effect(() => {
      const version = this.tree().version;
      untracked(() => void this.data.load(version).then((t) => this.tree().version === version && this.geo.set(t)));
    });
    // Another stage: the rows under the mouse are gone, so nothing is pointed at any more.
    effect(() => {
      this.groups();
      untracked(() => this.pointed.emit(null));
    });
  }

  protected point(id: number | null): void {
    this.pointed.emit(id);
  }
}
