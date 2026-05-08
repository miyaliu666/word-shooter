import fs from 'fs';

const SRC = 'src/app/data/collocations.ts';
const OUT = 'src/app/data/collocations.zh.generated.ts';

function parseCollocations() {
  const source = fs.readFileSync(SRC, 'utf8');
  const pattern = /\{ base: (["'])(.*?)\1, target: (["'])(.*?)\3 \}/g;
  const items = [];
  let match;

  while ((match = pattern.exec(source))) {
    items.push({
      base: match[2],
      target: match[4],
      key: `${match[2]}::${match[4]}`,
    });
  }

  return items;
}

function parseReadableGlossary() {
  const source = fs.readFileSync(OUT, 'utf8');
  const pattern = /^  (".*?"): (".*"),$/gm;
  const glossary = new Map();
  let match;

  while ((match = pattern.exec(source))) {
    glossary.set(JSON.parse(match[1]), JSON.parse(match[2]));
  }

  return glossary;
}

function assertNoDuplicates(items) {
  const seen = new Set();
  const duplicates = new Set();

  for (const item of items) {
    if (seen.has(item.key)) {
      duplicates.add(item.key);
    }

    seen.add(item.key);
  }

  if (duplicates.size > 0) {
    throw new Error(`Duplicate collocation keys: ${Array.from(duplicates).join(', ')}`);
  }
}

function renderGlossary(items, glossary) {
  const lines = items.map(item => {
    const zh = glossary.get(item.key);

    if (!zh?.trim()) {
      throw new Error(`Missing Chinese gloss for ${item.key}`);
    }

    return `  ${JSON.stringify(item.key)}: ${JSON.stringify(zh)},`;
  });

  return `/** Built file. Re-run \`pnpm run glossary:sync\` after updating collocation keys or Chinese glosses. */\nexport const COLLOCATION_TRANSLATION_ZH: Record<string, string> = {\n${lines.join('\n')}\n};\n`;
}

const collocations = parseCollocations();
const glossary = parseReadableGlossary();
const sourceKeys = new Set(collocations.map(item => item.key));
const extraKeys = Array.from(glossary.keys()).filter(key => !sourceKeys.has(key));

assertNoDuplicates(collocations);

if (extraKeys.length > 0) {
  throw new Error(`Chinese glossary has keys that are no longer used: ${extraKeys.join(', ')}`);
}

fs.writeFileSync(OUT, renderGlossary(collocations, glossary), 'utf8');
console.log(`Synced ${collocations.length} Chinese glosses in ${OUT}`);
