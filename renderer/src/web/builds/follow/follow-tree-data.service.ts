import { Injectable, inject } from '@angular/core';
import { bridge, type Pob2Tree } from '../../background/bridge';
import { PobService } from '../../background/pob.service';
import { demoTree } from '../../passive-tree/tree-demo';

const DEMO_VERSION = 'demo';

// The passive tree file of a version, read once and shared by the tree drawing and the priority list.
@Injectable({ providedIn: 'root' })
export class FollowTreeData {
  private readonly pob = inject(PobService);
  private readonly cache = new Map<string, Promise<Pob2Tree | null>>();

  // null when there is no tree (no Path of Building 2); a failed read is tried again next time.
  async load(version: string): Promise<Pob2Tree | null> {
    const key = version || 'latest';
    let job = this.cache.get(key);
    if (!job) {
      // The browser test has no Path of Building: the sample build uses the sample tree.
      job =
        !bridge.isElectron && version === DEMO_VERSION
          ? Promise.resolve(demoTree())
          : this.pob.pob2Tree(version || undefined).then((r) => (r.ok ? r.data : null), () => null);
      this.cache.set(key, job);
    }
    const tree = await job;
    if (!tree) this.cache.delete(key);
    return tree;
  }
}
