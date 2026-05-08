import { COLLOCATION_TRANSLATION_ZH } from '../data/collocations.zh.generated';
import { supabase } from './supabaseClient';

interface TranslationRow {
  key: string;
  translation_zh: string;
}

const translationCache = new Map<string, string>(Object.entries(COLLOCATION_TRANSLATION_ZH));

export function readCachedTranslation(key: string): string | undefined {
  return translationCache.get(key);
}

export async function getTranslationsByKeys(keys: string[]): Promise<Record<string, string>> {
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  if (uniqueKeys.length === 0) return {};

  const missingKeys = uniqueKeys.filter(key => !translationCache.has(key));

  // Use bundled zh translations as baseline; Supabase can augment/refresh missing keys.
  if (missingKeys.length > 0 && supabase) {
    const { data, error } = await supabase.rpc('get_translations', { keys: missingKeys });

    if (!error) {
      const rows = ((data ?? []) as TranslationRow[]).filter(
        (row): row is TranslationRow => typeof row?.key === 'string' && typeof row?.translation_zh === 'string'
      );

      rows.forEach(row => {
        translationCache.set(row.key, row.translation_zh);
      });
    }
  }

  return uniqueKeys.reduce<Record<string, string>>((acc, key) => {
    const value = translationCache.get(key);
    if (value) {
      acc[key] = value;
    }
    return acc;
  }, {});
}
