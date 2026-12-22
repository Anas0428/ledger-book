import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { META_KEY_BY_TEXT } from './metaMap.js';

/**
 * Translate English metadata/settings text coming from the API without
 * changing the stored English values used for validation and persistence.
 */
export function translateMeta(t, text) {
  if (text === null || text === undefined) return text;
  const key = META_KEY_BY_TEXT[text];
  if (!key) return text;
  return t(`meta.${key}`, { defaultValue: text });
}

export function useMetaT() {
  const { t } = useTranslation();
  return useCallback((text) => translateMeta(t, text), [t]);
}
