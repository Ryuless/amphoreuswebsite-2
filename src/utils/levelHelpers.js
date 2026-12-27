/**
 * Computes the character level from cumulative XP using Amphoreus progression curve.
 * @param {number} xp Total accumulated XP.
 * @returns {number} 1-based level integer.
 */
export function computeLevelFromXp(xp) {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, Number(xp) || 0) / 25)) + 1);
}

/**
 * Calculates level floor/next-level thresholds and progress ratio for UI meters.
 * @param {number} xp Total accumulated XP.
 * @param {number|null} explicitLevel Optional stored level override.
 * @returns {{level: number, safeXp: number, currentBaseXp: number, nextTotalXp: number, inLevelXp: number, span: number, ratio: number, percent: number}}
 */
export function getLevelProgress(xp = 0, explicitLevel = null) {
  const safeXp = Math.max(0, Number(xp) || 0);
  const level = Math.max(1, Number(explicitLevel) || computeLevelFromXp(safeXp));
  const currentBaseXp = Math.pow(level - 1, 2) * 25;
  const nextTotalXp = Math.pow(level, 2) * 25;
  const span = Math.max(25, nextTotalXp - currentBaseXp);
  const inLevelXp = Math.max(0, safeXp - currentBaseXp);
  const ratio = Math.max(0, Math.min(1, inLevelXp / span));
  const percent = Math.min(100, Math.round(ratio * 100));
  return { level, safeXp, currentBaseXp, nextTotalXp, inLevelXp, span, ratio, percent };
}
