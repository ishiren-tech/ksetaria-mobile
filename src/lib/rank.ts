// Keep in step with ksetaria-api/src/utils/profileRankProgression.ts and
// ksetaria-web/src/data/profileRankProgression.js: the server stores the rank
// from XP and the client derives it again for display.

export const PROFILE_MAX_RANK = 100;
export const PROFILE_MIN_RANK = 1;

function clampRank(rank: number) {
  return Math.min(PROFILE_MAX_RANK, Math.max(PROFILE_MIN_RANK, Math.floor(Number(rank) || 1)));
}

/** Cumulative XP to be at `rank`: 5 * rank * (rank - 1). */
export function getRankXpFloor(rank: number): number {
  const safe = clampRank(rank);
  return safe <= 1 ? 0 : 5 * safe * (safe - 1);
}

export function getRankForExperience(experience: number): number {
  const xp = Math.max(0, Math.floor(Number(experience) || 0));
  let resolved = PROFILE_MIN_RANK;
  for (let rank = PROFILE_MIN_RANK; rank <= PROFILE_MAX_RANK; rank += 1) {
    if (xp >= getRankXpFloor(rank)) resolved = rank;
  }
  return resolved;
}

/** Pill colours from ksetaria-web/src/styles/themes/noir/profile.css. */
export type RankTier = {
  id: string;
  name: string;
  minRank: number;
  maxRank: number;
  text: string;
  background: string;
  border: string;
};

export const RANK_TIERS: RankTier[] = [
  {
    id: 'novice',
    name: 'Novice',
    minRank: 1,
    maxRank: 20,
    text: '#e2e8f0',
    background: 'rgba(71, 85, 105, 0.45)',
    border: 'rgba(148, 163, 184, 0.3)',
  },
  {
    id: 'apprentice',
    name: 'Apprentice',
    minRank: 21,
    maxRank: 40,
    text: '#93c5fd',
    background: 'rgba(37, 99, 235, 0.22)',
    border: 'rgba(96, 165, 250, 0.4)',
  },
  {
    id: 'master',
    name: 'Master',
    minRank: 41,
    maxRank: 60,
    text: '#ddd6fe',
    background: 'rgba(139, 92, 246, 0.2)',
    border: 'rgba(167, 139, 250, 0.35)',
  },
  {
    id: 'grand-master',
    name: 'Grand Master',
    minRank: 61,
    maxRank: 80,
    text: '#e9d5ff',
    background: 'rgba(192, 132, 252, 0.2)',
    border: 'rgba(192, 132, 252, 0.42)',
  },
  {
    id: 'legend',
    name: 'Legend',
    minRank: 81,
    maxRank: 100,
    text: '#f9a8d4',
    background: 'rgba(244, 114, 182, 0.18)',
    border: 'rgba(244, 114, 182, 0.4)',
  },
];

export function getRankTier(rank: number): RankTier {
  const value = clampRank(rank);
  return RANK_TIERS.find((tier) => value >= tier.minRank && value <= tier.maxRank) ?? RANK_TIERS[0];
}

/** "Novice · Rank 4" */
export function getRankFullLabel(rank: number): string {
  return `${getRankTier(rank).name} · Rank ${clampRank(rank)}`;
}

export function getRankProgress(experience: number) {
  const xp = Math.max(0, Math.floor(Number(experience) || 0));
  const rank = getRankForExperience(xp);
  const floor = getRankXpFloor(rank);
  const isMaxRank = rank >= PROFILE_MAX_RANK;
  const ceiling = isMaxRank ? floor : getRankXpFloor(rank + 1);
  const span = Math.max(ceiling - floor, 1);
  const progress = isMaxRank ? 1 : Math.min(1, Math.max(0, (xp - floor) / span));

  return { xp, rank, floor, ceiling, progress, xpToNext: isMaxRank ? 0 : ceiling - xp, isMaxRank };
}
