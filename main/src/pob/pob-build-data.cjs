'use strict';
// Gem setups and passive trees from a PoB2 build XML. Pure: no Electron or file access.
// Builds older than skill sets keep <Skill> right under <Skills>; they become set 1.

function decodeXml(val) {
  return String(val || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

function attrsOf(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/([A-Za-z_][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1]] = decodeXml(m[2] ?? m[3] ?? '');
  return out;
}

function block(xml, tag) {
  const re = new RegExp(`<${tag}\\b([^>]*?)(\\/>|>([\\s\\S]*?)<\\/${tag}>)`);
  const m = re.exec(String(xml || ''));
  return m ? { attrs: attrsOf(m[1]), body: m[3] || '' } : null;
}

function blocks(xml, tag) {
  const re = new RegExp(`<${tag}\\b([^>]*?)(\\/>|>([\\s\\S]*?)<\\/${tag}>)`, 'g');
  return [...String(xml || '').matchAll(re)].map((m) => ({ attrs: attrsOf(m[1]), body: m[3] || '' }));
}

function numberOr(v, fallback) {
  const n = Number(v);
  return v !== undefined && v !== '' && v !== 'nil' && Number.isFinite(n) ? n : fallback;
}

function parseGem(attrs) {
  const gemId = attrs.gemId || '';
  const skillId = attrs.skillId || '';
  return {
    name: attrs.nameSpec || '',
    support: /SupportGem/i.test(gemId) || /^Support/.test(skillId),
    enabled: attrs.enabled === undefined ? true : attrs.enabled === 'true',
    level: numberOr(attrs.level, null),
    quality: numberOr(attrs.quality, 0),
    gemId,
  };
}

function parseGroup(skill) {
  const a = skill.attrs;
  return {
    label: a.label || '',
    enabled: a.enabled === 'true' || a.active === 'true',
    slot: a.slot || '',
    // Skills granted by an item or a passive (not socketed by the player) have a source.
    source: a.source || '',
    gems: [...skill.body.matchAll(/<Gem\b([^>]*?)\/?>/g)].map((m) => parseGem(attrsOf(m[1]))),
  };
}

function parseSkillSets(xml) {
  const skills = block(xml, 'Skills');
  if (!skills) return [];
  const activeId = numberOr(skills.attrs.activeSkillSet, 1);
  const sets = blocks(skills.body, 'SkillSet');
  const raw = sets.length ? sets.map((s, i) => ({ id: numberOr(s.attrs.id, i + 1), title: s.attrs.title || '', body: s.body })) : [{ id: 1, title: '', body: skills.body }];
  return raw.map((s) => ({
    id: s.id,
    title: s.title,
    active: s.id === activeId,
    groups: blocks(s.body, 'Skill').map(parseGroup),
  }));
}

function parseTreeSpecs(xml) {
  const tree = block(xml, 'Tree');
  if (!tree) return [];
  const activeId = numberOr(tree.attrs.activeSpec, 1);
  return blocks(tree.body, 'Spec').map((s, i) => {
    const a = s.attrs;
    const nodes = String(a.nodes || '')
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    return {
      id: i + 1,
      title: a.title || '',
      active: i + 1 === activeId,
      treeVersion: a.treeVersion || '',
      classId: numberOr(a.classId, 0),
      ascendClassId: numberOr(a.ascendClassId, 0),
      nodes,
    };
  });
}

function parseBuildMeta(xml) {
  const b = block(xml, 'Build');
  const a = b ? b.attrs : {};
  return { className: a.className || '', ascendClassName: a.ascendClassName || '', level: numberOr(a.level, 0), targetVersion: a.targetVersion || '' };
}

function isPobXml(xml) {
  return /^\s*(?:<\?xml[\s\S]*?\?>\s*)?<PathOfBuilding2?\b/.test(String(xml || ''));
}

function parseBuildData(xml) {
  return { meta: parseBuildMeta(xml), skillSets: parseSkillSets(xml), treeSpecs: parseTreeSpecs(xml) };
}

Object.assign(exports, { parseSkillSets, parseTreeSpecs, parseBuildMeta, parseBuildData, isPobXml });
