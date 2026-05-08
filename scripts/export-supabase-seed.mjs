import fs from 'fs';

const COLL_FILE = 'src/app/data/collocations.ts';
const ZH_FILE = 'src/app/data/collocations.zh.generated.ts';
const OUT_JSON = 'supabase/seed/collocations.seed.json';
const OUT_CSV = 'supabase/seed/collocations.seed.csv';

function parseCollocations() {
  const source = fs.readFileSync(COLL_FILE, 'utf8');
  const pattern = /\{ base: (["'])(.*?)\1, target: (["'])(.*?)\3 \}/g;
  const rows = [];
  let match;

  while ((match = pattern.exec(source))) {
    const base = match[2];
    const target = match[4];
    rows.push({ base, target, key: `${base}::${target}` });
  }

  return rows;
}

function parseChineseGlossary() {
  const source = fs.readFileSync(ZH_FILE, 'utf8');
  const pattern = /^  (".*?"): (".*"),$/gm;
  const dictionary = new Map();
  let match;

  while ((match = pattern.exec(source))) {
    const key = JSON.parse(match[1]);
    const translation_zh = JSON.parse(match[2]);
    dictionary.set(key, translation_zh);
  }

  return dictionary;
}

function toCsvCell(value) {
  const escaped = String(value).replace(/"/g, '""');
  return `"${escaped}"`;
}

function ensureParent(filePath) {
  const parent = filePath.split('/').slice(0, -1).join('/');
  fs.mkdirSync(parent, { recursive: true });
}

const collocations = parseCollocations();
const glossary = parseChineseGlossary();

const rows = collocations.map(item => {
  const translation_zh = glossary.get(item.key);
  if (!translation_zh) {
    throw new Error(`Missing Chinese translation for ${item.key}`);
  }

  return {
    key: item.key,
    base: item.base,
    target: item.target,
    translation_zh,
  };
});

ensureParent(OUT_JSON);
fs.writeFileSync(OUT_JSON, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');

const csvHeader = 'key,base,target,translation_zh';
const csvRows = rows.map(row =>
  [row.key, row.base, row.target, row.translation_zh].map(toCsvCell).join(',')
);
fs.writeFileSync(OUT_CSV, `${csvHeader}\n${csvRows.join('\n')}\n`, 'utf8');

console.log(`Exported ${rows.length} rows to ${OUT_JSON} and ${OUT_CSV}`);
