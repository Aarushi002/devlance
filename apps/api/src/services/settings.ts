import {
  PLATFORM_SETTING_DEFAULTS,
  PLATFORM_SETTING_KEYS,
  platformSettingSchemas,
  type PlatformSettingKey,
} from '@devlance/shared';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';

/**
 * Typed, validated platform settings with a short in-process cache. Defaults live in
 * @devlance/shared; the `platform_settings` table stores only administrator overrides.
 */
const CACHE_TTL_MS = 30_000;
let cache: { values: Record<PlatformSettingKey, number>; loadedAt: number } | null = null;

export async function getSettings(): Promise<Record<PlatformSettingKey, number>> {
  if (cache && Date.now() - cache.loadedAt < CACHE_TTL_MS) return cache.values;
  const values = { ...PLATFORM_SETTING_DEFAULTS };
  const rows = await prisma.platformSetting.findMany();
  for (const row of rows) {
    if (!(PLATFORM_SETTING_KEYS as readonly string[]).includes(row.key)) continue;
    const key = row.key as PlatformSettingKey;
    const parsed = platformSettingSchemas[key].safeParse(row.value);
    if (parsed.success) values[key] = parsed.data;
    else logger.warn({ key }, 'ignoring invalid platform setting override');
  }
  cache = { values, loadedAt: Date.now() };
  return values;
}

export async function getSetting(key: PlatformSettingKey): Promise<number> {
  return (await getSettings())[key];
}

export function invalidateSettingsCache(): void {
  cache = null;
}
