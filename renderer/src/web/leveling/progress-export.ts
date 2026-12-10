/**
 * Pure, dependency-free progress export helpers.
 *
 * This module intentionally avoids every external import so it can be loaded
 * directly by Node 22+ native type-stripping (and by Angular code) without
 * pulling in any framework runtime.
 */

export interface ProgressExportActSplit {
  act: number;
  label: string;
  seconds: number;
  formatted: string;
  doneSteps: number;
  totalSteps: number;
  recordSeconds?: number;
  recordFormatted?: string;
  diffFormatted?: string;
}

export interface ProgressExportBonus {
  act: number;
  title: string;
  where: string;
  category: string;
  value?: number;
  completed: boolean;
}

export interface ProgressExportInput {
  exportedAt: string;
  lang: 'pt-BR' | 'en';
  character: {
    name: string;
    className: string;
    level: number | null;
    currentArea: string;
    currentAct: number;
  };
  run: {
    id: string | null;
    startedAt: string | null;
    finished: boolean;
    totalSeconds: number;
    totalFormatted: string;
    deaths: number;
    stepsDone: number;
    stepsTotal: number;
  };
  splits: ProgressExportActSplit[];
  bonuses: ProgressExportBonus[];
}

export interface ProgressExportBundle {
  version: 1;
  app: 'Guia do Exilado';
  exportedAt: string;
  character: ProgressExportInput['character'];
  run: ProgressExportInput['run'];
  splits: ProgressExportActSplit[];
  bonuses: {
    completed: number;
    total: number;
    items: ProgressExportBonus[];
  };
}

interface ProgressExportLabels {
  title: string;
  overviewHeader: string;
  field: string;
  value: string;
  character: string;
  className: string;
  level: string;
  currentArea: string;
  progress: string;
  totalTime: string;
  deaths: string;
  status: string;
  statusFinished: string;
  statusInProgress: string;
  splitsSection: string;
  splitsHeader: string;
  noSplits: string;
  total: string;
  bonusesSection: string;
  noBonuses: string;
  exportedAt: string;
  act: string;
  record: string;
  diff: string;
  time: string;
  progressWord: string;
}

const LABELS: Record<'pt-BR' | 'en', ProgressExportLabels> = {
  'pt-BR': {
    title: '# Guia do Exilado — Resumo da Campanha',
    field: 'Campo',
    overviewHeader: 'Campo',
    value: 'Valor',
    character: 'Personagem',
    className: 'Classe',
    level: 'Nível',
    currentArea: 'Área atual',
    progress: 'Progresso',
    totalTime: 'Tempo total',
    deaths: 'Mortes',
    status: 'Status',
    statusFinished: 'Concluída',
    statusInProgress: 'Em andamento',
    splitsSection: '## Splits da Campanha',
    splitsHeader: '| Ato | Progresso | Tempo | Recorde | Diff |',
    noSplits: '_Nenhum split registrado._',
    total: 'Total',
    bonusesSection: '## Bônus Permanentes',
    noBonuses: '_Nenhum bônus listado._',
    exportedAt: 'Exportado em',
    act: 'Ato',
    record: 'Recorde',
    diff: 'Diff',
    time: 'Tempo',
    progressWord: 'Progresso'
  },
  en: {
    title: '# Guia do Exilado — Campaign Summary',
    field: 'Field',
    overviewHeader: 'Field',
    value: 'Value',
    character: 'Character',
    className: 'Class',
    level: 'Level',
    currentArea: 'Current Area',
    progress: 'Progress',
    totalTime: 'Total Time',
    deaths: 'Deaths',
    status: 'Status',
    statusFinished: 'Finished',
    statusInProgress: 'In progress',
    splitsSection: '## Campaign Splits',
    splitsHeader: '| Act | Progress | Time | Record | Diff |',
    noSplits: '_No splits recorded._',
    total: 'Total',
    bonusesSection: '## Permanent Bonuses',
    noBonuses: '_No bonuses listed._',
    exportedAt: 'Exported at',
    act: 'Act',
    record: 'Record',
    diff: 'Diff',
    time: 'Time',
    progressWord: 'Progress'
  }
};

function resolveLabels(lang: ProgressExportInput['lang']): ProgressExportLabels {
  return LABELS[lang] ?? LABELS['pt-BR'];
}

function toFiniteNumber(value: number | null | undefined, fallback: number = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toSafeSeconds(value: number | null | undefined): number {
  const seconds = toFiniteNumber(value, 0);
  return seconds < 0 ? 0 : seconds;
}

/**
 * Formats a duration in seconds as `H:MM:SS` when hours are present, otherwise `MM:SS`.
 * Mirrors `TimerService.formatSeconds` without importing it.
 */
export function formatProgressDuration(totalSeconds: number): string {
  const safe = Math.floor(toFiniteNumber(totalSeconds, 0));
  const clamped = safe < 0 ? 0 : safe;

  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  const pad = (value: number): string => String(value).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }

  return `${pad(minutes)}:${pad(seconds)}`;
}

function computePercentage(done: number, total: number): number {
  const safeTotal = Math.floor(toFiniteNumber(total, 0));
  if (safeTotal <= 0) {
    return 0;
  }

  const safeDone = Math.max(0, Math.floor(toFiniteNumber(done, 0)));
  const percentage = (safeDone / safeTotal) * 100;
  return Math.round(percentage * 10) / 10;
}

function formatPercentage(done: number, total: number): string {
  const value = computePercentage(done, total);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function escapeMarkdownCell(value: string): string {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function escapeMarkdownText(value: string): string {
  return String(value ?? '').replace(/([*_`])/g, '\\$1').trim();
}

function buildSplitRow(split: ProgressExportActSplit, labels: ProgressExportLabels): string {
  const seconds = toSafeSeconds(split.seconds);
  const doneSteps = Math.max(0, Math.floor(toFiniteNumber(split.doneSteps, 0)));
  const totalSteps = Math.max(0, Math.floor(toFiniteNumber(split.totalSteps, 0)));
  const progress = `${doneSteps}/${totalSteps} (${formatPercentage(doneSteps, totalSteps)}%)`;
  const time = split.formatted && split.formatted.length > 0 ? split.formatted : formatProgressDuration(seconds);

  let record = '—';
  if (typeof split.recordSeconds === 'number' && Number.isFinite(split.recordSeconds)) {
    record =
      split.recordFormatted && split.recordFormatted.length > 0
        ? split.recordFormatted
        : formatProgressDuration(split.recordSeconds);
  } else if (split.recordFormatted && split.recordFormatted.length > 0) {
    record = split.recordFormatted;
  }

  let diff = '—';
  if (split.diffFormatted && split.diffFormatted.length > 0) {
    diff = split.diffFormatted;
  } else if (typeof split.recordSeconds === 'number' && Number.isFinite(split.recordSeconds)) {
    const delta = seconds - split.recordSeconds;
    const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
    diff = `${sign}${formatProgressDuration(Math.abs(delta))}`;
  }

  const actLabel = split.label?.trim() || `${labels.act} ${split.act}`;
  return `| ${escapeMarkdownCell(actLabel)} | ${escapeMarkdownCell(
    progress
  )} | ${escapeMarkdownCell(time)} | ${escapeMarkdownCell(record)} | ${escapeMarkdownCell(diff)} |`;
}

function buildTotalRow(input: ProgressExportInput, labels: ProgressExportLabels): string {
  const totalSeconds = toSafeSeconds(input.run.totalSeconds);
  const doneSteps = Math.max(0, Math.floor(toFiniteNumber(input.run.stepsDone, 0)));
  const totalSteps = Math.max(0, Math.floor(toFiniteNumber(input.run.stepsTotal, 0)));
  const progress = `${doneSteps}/${totalSteps} (${formatPercentage(doneSteps, totalSteps)}%)`;
  const total =
    input.run.totalFormatted && input.run.totalFormatted.length > 0
      ? input.run.totalFormatted
      : formatProgressDuration(totalSeconds);

  return `| **${escapeMarkdownCell(labels.total)}** | ${escapeMarkdownCell(
    progress
  )} | **${escapeMarkdownCell(total)}** | — | — |`;
}

function buildSplitsSection(input: ProgressExportInput, labels: ProgressExportLabels): string[] {
  const lines: string[] = [];
  lines.push(labels.splitsSection, '');

  const hasSplits = input.splits.some((split) => toSafeSeconds(split.seconds) > 0);
  if (!hasSplits && toSafeSeconds(input.run.totalSeconds) <= 0) {
    lines.push(labels.noSplits);
    return lines;
  }

  lines.push(labels.splitsHeader);
  lines.push('| --- | --- | --- | --- | --- |');

  for (const split of input.splits) {
    lines.push(buildSplitRow(split, labels));
  }

  lines.push(buildTotalRow(input, labels));
  return lines;
}

function buildBonusesSection(input: ProgressExportInput, labels: ProgressExportLabels): string[] {
  const lines: string[] = [];
  const completed = input.bonuses.filter((bonus) => Boolean(bonus && bonus.completed)).length;
  const total = input.bonuses.length;

  lines.push(`${labels.bonusesSection} (${completed}/${total})`, '');

  if (total === 0) {
    lines.push(labels.noBonuses);
    return lines;
  }

  for (const bonus of input.bonuses) {
    const marker = bonus && bonus.completed ? 'x' : ' ';
    const act = toFiniteNumber(bonus?.act, 0);
    const title = escapeMarkdownText(String(bonus?.title ?? ''));
    const where = String(bonus?.where ?? '').trim();
    const suffix = where.length > 0 ? ` (${escapeMarkdownText(where)})` : '';
    lines.push(`- [${marker}] ${labels.act} ${act} — ${title}${suffix}`);
  }

  return lines;
}

function buildOverviewRows(input: ProgressExportInput, labels: ProgressExportLabels): string[] {
  const rows: string[][] = [];

  rows.push([labels.character, input.character.name && input.character.name.length > 0 ? input.character.name : '—']);

  const className = String(input.character.className ?? '').trim();
  if (className.length > 0) {
    rows.push([labels.className, className]);
  }

  if (input.character.level !== null && input.character.level !== undefined) {
    rows.push([labels.level, String(input.character.level)]);
  }

  rows.push([
    labels.currentArea,
    input.character.currentArea && input.character.currentArea.length > 0 ? input.character.currentArea : '—'
  ]);

  const doneSteps = Math.max(0, Math.floor(toFiniteNumber(input.run.stepsDone, 0)));
  const totalSteps = Math.max(0, Math.floor(toFiniteNumber(input.run.stepsTotal, 0)));
  rows.push([labels.progress, `${doneSteps}/${totalSteps} (${formatPercentage(doneSteps, totalSteps)}%)`]);

  const totalTime =
    input.run.totalFormatted && input.run.totalFormatted.length > 0
      ? input.run.totalFormatted
      : formatProgressDuration(toSafeSeconds(input.run.totalSeconds));
  rows.push([labels.totalTime, totalTime]);

  rows.push([labels.deaths, String(toFiniteNumber(input.run.deaths, 0))]);

  rows.push([labels.status, input.run.finished ? labels.statusFinished : labels.statusInProgress]);

  return rows.map((row) => `| ${escapeMarkdownCell(row[0])} | ${escapeMarkdownCell(row[1])} |`);
}

/**
 * Builds the structured, versioned export bundle used by the JSON export.
 */
export function buildProgressExportBundle(input: ProgressExportInput): ProgressExportBundle {
  const bonuses = Array.isArray(input.bonuses) ? input.bonuses : [];
  const splits = Array.isArray(input.splits) ? input.splits : [];

  return {
    version: 1,
    app: 'Guia do Exilado',
    exportedAt: input.exportedAt,
    character: {
      name: input.character.name,
      className: input.character.className,
      level: input.character.level,
      currentArea: input.character.currentArea,
      currentAct: input.character.currentAct
    },
    run: {
      id: input.run.id,
      startedAt: input.run.startedAt,
      finished: input.run.finished,
      totalSeconds: input.run.totalSeconds,
      totalFormatted: input.run.totalFormatted,
      deaths: input.run.deaths,
      stepsDone: input.run.stepsDone,
      stepsTotal: input.run.stepsTotal
    },
    splits,
    bonuses: {
      completed: bonuses.filter((bonus) => Boolean(bonus && bonus.completed)).length,
      total: bonuses.length,
      items: bonuses
    }
  };
}

/**
 * Serializes the export bundle as pretty-printed JSON.
 */
export function formatProgressJson(input: ProgressExportInput): string {
  return JSON.stringify(buildProgressExportBundle(input), null, 2);
}

/**
 * Renders a human-readable Markdown summary of the run, localized for `pt-BR` and `en`.
 */
export function formatProgressMarkdown(input: ProgressExportInput): string {
  const labels = resolveLabels(input.lang);
  const lines: string[] = [];

  lines.push(labels.title, '');

  const overview = buildOverviewRows(input, labels);
  lines.push(`| ${labels.overviewHeader} | ${labels.value} |`);
  lines.push('| --- | --- |');
  for (const row of overview) {
    lines.push(row);
  }
  lines.push('');

  const splits = buildSplitsSection(input, labels);
  for (const line of splits) {
    lines.push(line);
  }
  lines.push('');

  const bonuses = buildBonusesSection(input, labels);
  for (const line of bonuses) {
    lines.push(line);
  }
  lines.push('');

  lines.push('---');
  lines.push(`_${labels.exportedAt} ${input.exportedAt} via Guia do Exilado_`);

  return lines.join('\n');
}

function slugify(value: string): string {
  const normalized = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .trim();

  return normalized.length > 0 ? normalized : 'campanha';
}

function extractDatePart(exportedAt: string): string {
  const raw = String(exportedAt ?? '').trim();
  if (raw.length === 0) {
    return 'export';
  }

  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getUTCFullYear();
    const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const day = String(parsed.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return 'export';
}

/**
 * Builds a safe, deterministic JSON filename for the exported progress.
 */
export function buildProgressJsonFilename(characterName: string, exportedAt: string): string {
  const slug = slugify(characterName);
  const date = extractDatePart(exportedAt);
  return `guia-do-exilado-progresso-${slug}-${date}.json`;
}
