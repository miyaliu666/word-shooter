import fs from 'fs';

const SRC = 'src/app/data/collocations.ts';
const ZH = 'src/app/data/collocations.zh.generated.ts';

function parseCollocations() {
  const source = fs.readFileSync(SRC, 'utf8');

  if (/\btranslation\s*:/.test(source)) {
    throw new Error('collocations.ts should not contain English translation/definition fields');
  }

  const encodedMatch = source.match(/COLLOCATIONS_ENCODED\s*=\s*(["'])(.*?)\1/);
  if (encodedMatch?.[2]) {
    const decoded = Buffer.from(encodedMatch[2], 'base64').toString('utf8');
    const parsed = JSON.parse(decoded);
    if (!Array.isArray(parsed)) {
      throw new Error('Decoded collocations payload is not an array');
    }

    return parsed
      .filter(
        row =>
          typeof row === 'object' &&
          row !== null &&
          typeof row.base === 'string' &&
          typeof row.target === 'string'
      )
      .map(row => ({
        base: row.base,
        target: row.target,
        key: `${row.base}::${row.target}`,
      }));
  }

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

function parseGlossary() {
  const source = fs.readFileSync(ZH, 'utf8');

  if (/ENCODED|decodeBase64|atob/.test(source)) {
    throw new Error('Chinese glossary should use readable Chinese strings, not encoded values');
  }

  const pattern = /^  (".*?"): (".*"),$/gm;
  const glossary = new Map();
  let match;

  while ((match = pattern.exec(source))) {
    glossary.set(JSON.parse(match[1]), JSON.parse(match[2]));
  }

  return glossary;
}

function findDuplicates(values) {
  const seen = new Set();
  const duplicates = new Set();

  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
    }

    seen.add(value);
  }

  return Array.from(duplicates);
}

const collocations = parseCollocations();
const glossary = parseGlossary();
const keys = collocations.map(item => item.key);
const sourceKeySet = new Set(keys);
const duplicateKeys = findDuplicates(keys);
const missing = keys.filter(key => !glossary.has(key));
const extra = Array.from(glossary.keys()).filter(key => !sourceKeySet.has(key));
const empty = Array.from(glossary.entries()).filter(([, value]) => !value.trim()).map(([key]) => key);

if (collocations.length === 0) {
  throw new Error('No collocations found');
}

if (duplicateKeys.length > 0) {
  throw new Error(`Duplicate collocation keys: ${duplicateKeys.join(', ')}`);
}

if (missing.length > 0) {
  throw new Error(`Missing Chinese glosses: ${missing.join(', ')}`);
}

if (extra.length > 0) {
  throw new Error(`Unused Chinese glosses: ${extra.join(', ')}`);
}

if (empty.length > 0) {
  throw new Error(`Empty Chinese glosses: ${empty.join(', ')}`);
}

console.log(`Validated ${collocations.length} collocations and ${glossary.size} Chinese glosses`);
