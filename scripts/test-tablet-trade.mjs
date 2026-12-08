// Usage: npm run test:tablets
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The app imports TypeScript files without extension.
registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const { TABLET_CATEGORY, buildTabletTradeQuery, buildTabletTradeUrl, looseKey, matchTabletStats } = await import('../renderer/src/web/stash-search/tablet-trade.ts');
const { TRADE_SEARCH_BASE } = await import('../renderer/src/web/map-check/waystone-trade.ts');
const { statLines } = await import('../renderer/src/web/stash-search/mod-regex.ts');

const root = path.resolve(import.meta.dirname, '..');
let errors = 0;
let checked = 0;
const test = (name, fn) => {
  checked++;
  try {
    fn();
  } catch (err) {
    errors++;
    console.log(`ERRO: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`);
  }
};

const decode = (url) => {
  const [p, qs] = url.slice(TRADE_SEARCH_BASE.length).split('?q=');
  return { league: decodeURIComponent(p), q: JSON.parse(decodeURIComponent(qs)) };
};
const queryOf = (o) => decode(buildTabletTradeUrl('Standard', o)).q.query;
const A = { id: 'explicit.stat_a', neg: false };
const B = { id: 'explicit.stat_b', neg: false };
const C = { id: 'explicit.stat_c', neg: false };
const N = { id: 'explicit.stat_n', neg: true };

test('sem filtros: categoria de tábua, status e ordenação', () => {
  assert.equal(TABLET_CATEGORY, 'map.tablet');
  const { league, q } = decode(buildTabletTradeUrl('Standard'));
  assert.equal(league, 'Standard');
  assert.deepEqual(q, {
    query: { status: { option: 'securable' }, filters: { type_filters: { disabled: false, filters: { category: { option: 'map.tablet' } } } } },
    sort: { price: 'asc' },
  });
});

test('tipo e raridade', () => {
  const q = queryOf({ type: 'Abyss Tablet', rarity: 'rare' });
  assert.equal(q.type, 'Abyss Tablet');
  assert.deepEqual(q.filters.type_filters.filters, { category: { option: 'map.tablet' }, rarity: { option: 'rare' } });
  assert.equal(queryOf({ type: '  ', rarity: 'any' }).type, undefined);
  assert.equal(queryOf({ rarity: 'any' }).filters.type_filters.filters.rarity, undefined);
});

test('desejados "qualquer um" com mínimo; valor negativo vira máximo', () => {
  assert.deepEqual(queryOf({ want: [{ stats: [A], min: 10 }, { stats: [N], min: 20 }, { stats: [B] }], wantMode: 'any' }).stats, [
    { type: 'count', value: { min: 1 }, filters: [{ id: A.id, value: { min: 10 } }, { id: N.id, value: { max: -20 } }, { id: B.id }] },
  ]);
});

test('desejados "todos": ids alternativos ganham grupo próprio', () => {
  assert.deepEqual(queryOf({ want: [{ stats: [A], min: 5 }, { stats: [B, C] }], wantMode: 'all' }).stats, [
    { type: 'and', filters: [{ id: A.id, value: { min: 5 } }] },
    { type: 'count', value: { min: 1 }, filters: [{ id: B.id }, { id: C.id }] },
  ]);
});

test('indesejados viram grupo not, sem repetidos', () => {
  assert.deepEqual(queryOf({ avoid: [A, B, A] }).stats, [{ type: 'not', filters: [{ id: A.id }, { id: B.id }] }]);
});

test('preço e status', () => {
  const q = queryOf({ price: { currency: 'divine', min: 1, max: 5 }, status: 'online' });
  assert.deepEqual(q.filters.trade_filters, { filters: { price: { option: 'divine', min: 1, max: 5 } } });
  assert.deepEqual(q.status, { option: 'online' });
  assert.equal(queryOf({ price: { currency: 'divine' } }).filters.trade_filters, undefined);
});

test('URL compacta, liga com espaço', () => {
  const url = buildTabletTradeUrl('Rise of the Abyssal', { type: 'Ritual Tablet' });
  assert.ok(url.startsWith(TRADE_SEARCH_BASE + 'Rise%20of%20the%20Abyssal?q='));
  assert.doesNotMatch(url, /[\s{}"]/);
  assert.deepEqual(buildTabletTradeQuery({}), decode(buildTabletTradeUrl('')).q);
});

test('forma solta: singular, sem números e sem nota entre parênteses', () => {
  assert.equal(looseKey('Map contains # additional Shrines'), looseKey('Map contains an additional Shrine'));
  assert.equal(looseKey('Expeditions contain # Additional Verisium Sentries in Map'), looseKey('Expeditions contain 1 Additional Verisium Sentry in Map'));
  assert.equal(looseKey('#% increased Gold found in Map'), looseKey('#% increased Gold found in Map (Gold Piles)'));
  assert.notEqual(looseKey('#% increased Gold found in Map'), looseKey('#% increased Gold found in this Area'));
});

// Trade site lines taken from the site's stat list (explicit group).
const groups = [
  {
    id: 'explicit',
    entries: [
      { id: 'explicit.stat_2065500219', text: 'Monsters have #% increased Effectiveness' },
      { id: 'explicit.stat_2777224821', text: '#% increased Quantity of Waystones found in Map' },
      { id: 'explicit.stat_4279535856', text: 'Map has #% increased chance to contain Strongboxes' },
      { id: 'explicit.stat_57434274', text: '#% increased Experience gain in Map' },
      { id: 'explicit.stat_2282052746', text: 'Rerolling Favours at Ritual Altars in Map costs #% increased Tribute' },
      { id: 'explicit.stat_3350944114', text: 'Delirium Fog in Map dissipates #% faster' },
      { id: 'explicit.stat_1468737867', text: 'Map contains an additional Shrine' },
      { id: 'explicit.stat_3042527515', text: 'Map contains an additional Shrine' },
      { id: 'explicit.stat_1276056105', text: '#% increased Gold found in Map (Gold Piles)' },
    ],
  },
];

const tablet = JSON.parse(fs.readFileSync(path.join(root, 'renderer', 'public', 'data', 'regex', 'tablet.json'), 'utf8'));
const lines = statLines(tablet);
const defs = lines.map((l) => ({ key: l.key, texts: [l.en, ...l.alt.map((a) => a.en)] }));
const match = matchTabletStats(defs, groups);
const byPt = (pt) => {
  const l = lines.find((x) => x.pt === pt);
  assert.ok(l, `sem a linha em português "${pt}" no tablet.json`);
  return match.ids.get(l.key);
};

test('tábua real em português (EXEMPLOS_ITENS): cada mod acha o id certo', () => {
  assert.deepEqual(byPt('Monstros têm a efetividade aumentada em #%'), [{ id: 'explicit.stat_2065500219', neg: false }]);
  assert.deepEqual(byPt('Quantidade de Pedras-guia encontradas no mapa aumentada em #%'), [{ id: 'explicit.stat_2777224821', neg: false }]);
  assert.deepEqual(byPt('Mapa tem uma chance de conter caixas-forte aumentada em #%'), [{ id: 'explicit.stat_4279535856', neg: false }]);
  assert.deepEqual(byPt('Ganho de experiência no mapa aumentado em #%'), [{ id: 'explicit.stat_57434274', neg: false }]);
});

test('forma oposta no site, singular e nota entre parênteses', () => {
  assert.deepEqual(match.ids.get('Rerolling Favours at Ritual Altars in Map costs #% reduced Tribute'), [{ id: 'explicit.stat_2282052746', neg: true }]);
  assert.deepEqual(match.ids.get('Delirium Fog in Map dissipates #% slower'), [{ id: 'explicit.stat_3350944114', neg: true }]);
  assert.deepEqual(
    match.ids.get('Map contains # additional Shrines').map((s) => s.id),
    ['explicit.stat_1468737867', 'explicit.stat_3042527515'],
  );
  assert.deepEqual(match.ids.get('#% increased Gold found in Map'), [{ id: 'explicit.stat_1276056105', neg: false }]);
  assert.ok(match.missing.some((m) => m.id === 'Map has #% increased Magic Monsters'));
});

// With the cached site data (if the app already downloaded it) every tablet mod must find an id.
const cache = process.env.APPDATA && path.join(process.env.APPDATA, 'guia-do-exilado', 'price-data', 'trade-data-en.json');
if (cache && fs.existsSync(cache)) {
  test('dados do site em cache: todos os mods de tábua acham um id', () => {
    const site = JSON.parse(fs.readFileSync(cache, 'utf8'));
    const m = matchTabletStats(defs, site.stats);
    assert.deepEqual(m.missing.map((x) => x.text), []);
  });
}

if (errors) {
  console.log(`\n${errors} de ${checked} testes falharam.`);
  process.exit(1);
}
console.log(`tablet trade: ${checked} testes OK`);
