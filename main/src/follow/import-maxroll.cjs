'use strict';
// Maxroll planner → followed build. Each profile ("Leveling", "Endgame") splits into its sub-steps (Act1, Act2...) when it has them.
const model = require('./follow-model.cjs');
const common = require('./import-common.cjs');
const { pairStages } = require('./pob-follow.cjs');
const { HOSTS } = require('./import-input.cjs');
const { fail } = require('./follow-errors.cjs');

const PLANNER_API = 'https://planners.maxroll.gg/profiles/poe2/';
const RE_GUIDE_PROFILE = /data-poe2-profile=["']([A-Za-z0-9_-]{1,80})["']/;
// Maxroll slot names that slotOf does not read; the second weapon set is left out like in PoB.
const SLOT_NAMES = {
  BodyArmour: 'Body Armour',
  Helm: 'Helmet',
  Offhand: 'Offhand',
  Weapon2: null,
  Offhand2: null,
};
const PLACEHOLDER_ITEM_NAME = 'New Item';

const arr = (v) => (Array.isArray(v) ? v : []);
const minLevel = (o) =>
  Number.isInteger(o?.buildMetadata?.minLevel) && o.buildMetadata.minLevel > 0
    ? o.buildMetadata.minLevel
    : null;

function gemOf(g) {
  const known = common.gemById(g?.id);
  return {
    name: known?.name || common.humanizeGameId(g?.id),
    support: known ? known.support : /SupportGem/.test(String(g?.id)),
    level: Number.isInteger(g?.level) && g.level > 0 ? g.level : null,
    gameId: String(g?.id || ''),
  };
}

function groupsOf(step) {
  return arr(step?.skills)
    .map((s) => ({
      label: '',
      enabled: true,
      gems: arr(s?.gems)
        .filter((g) => g?.id)
        .map(gemOf),
    }))
    .filter((g) => g.gems.length);
}

function treeOf(variant) {
  const nodes = [
    ...new Set(
      arr(variant?.history)
        .map((h) => (typeof h === 'number' ? h : Number(h?.id)))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
  return nodes.length ? { version: '', nodes } : null;
}

// Rare items in the planner are usually unnamed ("New Item") and bases are internal ids: only named items are kept.
function itemsOf(variant, items) {
  const out = [];
  for (const [rawSlot, itemId] of Object.entries(variant?.items || {})) {
    const name = Object.hasOwn(SLOT_NAMES, rawSlot) ? SLOT_NAMES[rawSlot] : rawSlot;
    const slot = name ? model.slotOf(name) : null;
    const it = items?.[itemId];
    if (!slot || !it?.name || it.name === PLACEHOLDER_ITEM_NAME) continue;
    out.push({
      slot,
      name: String(it.name),
      base: '',
      rarity: String(it.rarity || ''),
      mods: [],
      implicitCount: 0,
    });
  }
  return out;
}

function profileNotes(profile) {
  const w = profile?.widgetNotes || {};
  return common.joinNotes([
    common.richText(w.skills),
    common.richText(w.passives),
    common.richText(w.equipment),
  ]);
}

function stagesOfProfile(profile, index, items) {
  const steps = arr(profile?.skills?.steps).map((s) => ({ ...s, title: String(s?.name || '') }));
  const trees = arr(profile?.passives?.variants).map((v) => ({
    ...v,
    title: String(v?.name || ''),
  }));
  const gear = arr(profile?.equipment?.variants).map((v) => ({
    ...v,
    title: String(v?.name || ''),
  }));
  const pairs =
    steps.length || trees.length || gear.length ? pairStages(steps, trees, gear) : [{ title: '' }];
  const name = String(profile?.name || '');
  return pairs.map((p, i) => {
    // The profile's level starts its first sub-step; the others use the equipment or skill step level.
    const level =
      i === 0
        ? (minLevel(profile) ?? minLevel(p.itemSet) ?? minLevel(p.skills))
        : (minLevel(p.itemSet) ?? minLevel(p.skills));
    const sub = pairs.length > 1 ? p.title : '';
    return model.makeStage({
      id: `${index + 1}.${i + 1}`,
      title: sub && name ? `${name}: ${sub}` : name || sub,
      level,
      groups: groupsOf(p.skills),
      tree: treeOf(p.spec),
      items: itemsOf(p.itemSet, items),
      notes: i === 0 ? profileNotes(profile) : '',
    });
  });
}

// "Druid1" → "Druid": the planner keeps the class in its ascendancy code.
function classOf(profile) {
  const m = /^([A-Za-z]+)\d*$/.exec(String(profile?.ascendancy || ''));
  return m ? m[1] : '';
}

// planner = the JSON from planners.maxroll.gg (its "data" is JSON text).
function buildFromMaxrollPlanner(planner, opts = {}) {
  let data = planner?.data;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      fail('invalid');
    }
  }
  const profiles = arr(data?.profiles);
  if (!profiles.length) fail('invalid');
  const stages = profiles.flatMap((p, i) => stagesOfProfile(p, i, data.items || {}));
  return model.makeBuild({
    id: opts.id,
    name: model.cleanTitle(planner?.name) || String(profiles[0]?.name || ''),
    className: classOf(profiles[0]),
    ascendancy: '',
    sourceKind: 'maxroll',
    sourceUrl: opts.sourceUrl,
    importedAt: opts.importedAt,
    stages,
  });
}

function plannerIdFromGuide(html) {
  return RE_GUIDE_PROFILE.exec(String(html || ''))?.[1] || null;
}

// Only on the player's request (Maxroll's terms forbid automated collection): one guide page and one planner per import.
async function importMaxroll(target, opts, deps) {
  let id = target.id;
  let sourceUrl = target.url;
  if (target.kind === 'maxroll-guide') {
    id = plannerIdFromGuide(
      await deps.fetchText(target.url, { hosts: [HOSTS.maxroll], accept: 'text/html' }),
    );
    if (!id) fail('not-found');
    sourceUrl = target.url;
  }
  const planner = await deps.fetchJson(PLANNER_API + encodeURIComponent(id), {
    hosts: [HOSTS.maxrollPlanner],
  });
  return buildFromMaxrollPlanner(planner, { ...opts, sourceUrl });
}

Object.assign(exports, { buildFromMaxrollPlanner, plannerIdFromGuide, importMaxroll });
