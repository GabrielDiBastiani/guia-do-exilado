// Usage: node scripts/test-progress-export.mjs
import assert from 'node:assert/strict';
import {
  buildProgressExportBundle,
  formatProgressJson,
  formatProgressMarkdown,
  buildProgressJsonFilename,
  formatProgressDuration,
} from '../renderer/src/web/leveling/progress-export.ts';

const GENERATED_AT = '2026-12-10T10:00:00.000Z';

const SPLIT_ACT_1 = { act: 1, label: 'Ato 1', seconds: 1200, formatted: '20:00', doneSteps: 20, totalSteps: 20, recordSeconds: 1140, recordFormatted: '19:00', diffFormatted: '+01:00' };
const SPLIT_ACT_2 = { act: 2, label: 'Ato 2', seconds: 2461, formatted: '41:01', doneSteps: 18, totalSteps: 20 };

const BONUS_ITEMS = [
  { act: 1, title: '+30 Spirit', where: 'Freythorn', category: 'spirit', value: 30, completed: true },
  { act: 2, title: '+10% Lightning Resistance', where: 'The Spires of Deshar', category: 'resist', value: 10, completed: false },
];

const fixture = (over = {}) => ({
  exportedAt: GENERATED_AT,
  lang: 'pt-BR',
  character: { name: 'Bruxa Ágil', className: 'Feiticeira', level: 42, currentArea: 'Costa das Sombras', currentAct: 2 },
  run: { id: 'run-1', startedAt: GENERATED_AT, finished: false, totalSeconds: 3661, totalFormatted: '1:01:01', deaths: 3, stepsDone: 38, stepsTotal: 40 },
  splits: [SPLIT_ACT_1, SPLIT_ACT_2],
  bonuses: BONUS_ITEMS,
  ...over,
});

const lines = (md) => md.split('\n').map((line) => line.trim()).filter(Boolean);

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

try {
  // 1. formatProgressDuration
  check('formatProgressDuration formata segundos em mm:ss e h:mm:ss', () => {
    assert.equal(formatProgressDuration(0), '00:00', 'zero vira 00:00');
    assert.equal(formatProgressDuration(-5), '00:00', 'negativo é truncado em zero');
    assert.equal(formatProgressDuration(65), '01:05', '65s vira 01:05');
    assert.equal(formatProgressDuration(3661), '1:01:01', '3661s vira 1:01:01');
  });

  const pt = formatProgressMarkdown(fixture());

  // 2. Markdown em pt-BR
  check('formatProgressMarkdown em pt-BR monta o resumo completo', () => {
    assert.ok(pt.includes('# Guia do Exilado — Resumo da Campanha'), 'cabeçalho pt-BR');
    assert.ok(pt.includes('Bruxa Ágil'), 'nome do personagem');
    assert.ok(pt.includes('Feiticeira'), 'classe do personagem');
    assert.ok(pt.includes('42'), 'nível do personagem');
    assert.ok(pt.includes('%'), 'porcentagem de progresso');
    assert.ok(pt.includes('1:01:01'), 'tempo total formatado');
    assert.ok(pt.includes('3'), 'contagem de mortes');
    for (const split of [SPLIT_ACT_1, SPLIT_ACT_2]) {
      assert.ok(pt.includes(split.label), `linha do split do ${split.label}`);
    }
    assert.ok(pt.includes('**Total'), 'linha Total em negrito');
    assert.ok(pt.includes('(1/2)'), 'cabeçalho de bônus permanentes com contagem');
    assert.ok(pt.includes('- [x]'), 'bônus concluído marcado');
    assert.ok(pt.includes('- [ ]'), 'bônus pendente desmarcado');
    const tail = lines(pt).at(-1);
    assert.ok(tail.startsWith('_Exportado em ') && tail.endsWith(' via Guia do Exilado_'), 'rodapé em pt-BR sem underscore duplicado');
    assert.ok(pt.includes('| Ato | Progresso | Tempo | Recorde | Diff |'), 'cabeçalho da tabela com pipes externos');
  });

  const en = formatProgressMarkdown(fixture({ lang: 'en', run: { ...fixture().run, finished: true } }));

  // 3. Markdown em en
  check('formatProgressMarkdown em en usa cabeçalhos e rodapé em inglês', () => {
    assert.ok(en.includes('# Guia do Exilado — Campaign Summary'), 'cabeçalho en');
    assert.ok(en.includes('Time'), 'coluna Time');
    assert.ok(en.includes('Deaths'), 'coluna Deaths');
    assert.ok(en.includes('Total'), 'coluna/linha Total');
    assert.ok(en.includes('Finished'), 'status Finished');
    assert.ok(!en.includes('Resumo da Campanha'), 'sem texto em português');
    const tail = lines(en).at(-1);
    assert.ok(tail.startsWith('_Exported at ') && tail.endsWith(' via Guia do Exilado_'), 'rodapé em en sem underscore duplicado');
    assert.ok(en.includes('| Act | Progress | Time | Record | Diff |'), 'cabeçalho da tabela en com pipes externos');
  });

  // 4. Fallbacks com splits/bônus vazios
  check('formatProgressMarkdown cai em texto de fallback sem splits nem bônus', () => {
    const emptyRun = { id: null, startedAt: null, finished: false, totalSeconds: 0, totalFormatted: '00:00', deaths: 0, stepsDone: 0, stepsTotal: 40 };
    const empty = formatProgressMarkdown(fixture({ run: emptyRun, splits: [], bonuses: [] }));
    assert.ok(empty.includes('_Nenhum split registrado._'), 'fallback de splits em pt-BR');
    assert.ok(empty.includes('00:00'), 'tempo total zero');
    assert.ok(!empty.includes('- [x]') && !empty.includes('- [ ]'), 'sem caixas de bônus');

    const emptyEn = formatProgressMarkdown(fixture({ lang: 'en', run: emptyRun, splits: [], bonuses: [] }));
    assert.ok(emptyEn.includes('_No splits recorded._'), 'fallback de splits em en');
  });

  // 5. formatProgressJson
  check('formatProgressJson emite um ProgressExportBundle válido', () => {
    const input = fixture();
    const bundle = buildProgressExportBundle(input);
    const json = formatProgressJson(input);
    const parsed = JSON.parse(json);
    assert.deepEqual(parsed, bundle, 'o JSON serializa o bundle sem perdas');
    assert.equal(parsed.version, 1, 'versão do formato');
    assert.equal(parsed.app, 'Guia do Exilado', 'nome do app');
    assert.equal(parsed.character.name, 'Bruxa Ágil', 'nome do personagem');
    assert.equal(parsed.run.deaths, 3, 'mortes na run');
    assert.equal(parsed.splits.length, 2, 'splits da run');
    assert.equal(parsed.bonuses.completed, 1, 'bônus concluídos');
    assert.equal(parsed.bonuses.total, 2, 'total de bônus');
    assert.equal(parsed.bonuses.items.length, 2, 'itens de bônus');
  });

  // 6. buildProgressJsonFilename
  check('buildProgressJsonFilename saneia o nome e cai em campanha sem nome', () => {
    assert.equal(
      buildProgressJsonFilename('Bruxa Ágil!', GENERATED_AT),
      'guia-do-exilado-progresso-bruxa-agil-2026-12-10.json',
      'remove acentos, pontuação e espaços',
    );
    assert.equal(
      buildProgressJsonFilename('', GENERATED_AT),
      'guia-do-exilado-progresso-campanha-2026-12-10.json',
      'nome vira fallback',
    );
    assert.equal(
      buildProgressJsonFilename('   ', GENERATED_AT),
      'guia-do-exilado-progresso-campanha-2026-12-10.json',
      'espaços só também viram fallback',
    );
  });

  console.log(`\nexportação de progresso: 6 grupos, ${passed} assertions OK`);
  process.exit(0);
} catch (error) {
  console.error(`\nexportação de progresso: FALHOU após ${passed} grupos`);
  console.error(error);
  process.exit(1);
}
