/**
 * Form rules for teams and players. The limits mirror the checks in the database, so the scorer
 * sees a clear message instead of a server error.
 */
export const TEAM_NAME_MAX = 80;
export const SHORT_NAME_MAX = 6;
export const PLAYER_NAME_MAX = 80;
export const NICKNAME_MAX = 40;

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

/** "Royal Strikers" → "RS"; "Warriors" → "WAR". Shown on scorecards where space is short. */
export function suggestShortName(name: string): string {
  const words = name
    .toUpperCase()
    .split(/\s+/)
    .map((word) => word.replace(/[^A-Z0-9]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0]!.slice(0, 3);
  return words
    .map((word) => word[0])
    .join('')
    .slice(0, SHORT_NAME_MAX);
}

export function validateTeam(input: {
  name: string;
  shortName: string;
}): Validated<{ name: string; short_name: string | null }> {
  const name = input.name.trim();
  const shortName = input.shortName.trim().toUpperCase();
  if (!name) return { ok: false, error: 'Enter a team name.' };
  if (name.length > TEAM_NAME_MAX) {
    return { ok: false, error: `Team name: ${TEAM_NAME_MAX} characters at most.` };
  }
  if (shortName.length > SHORT_NAME_MAX) {
    return { ok: false, error: `Short name: ${SHORT_NAME_MAX} characters at most.` };
  }
  return { ok: true, value: { name, short_name: shortName || null } };
}

export function validatePlayer(input: {
  name: string;
  nickname: string;
}): Validated<{ name: string; nickname: string | null }> {
  const name = input.name.trim();
  const nickname = input.nickname.trim();
  if (!name) return { ok: false, error: 'Enter the player’s name.' };
  if (name.length > PLAYER_NAME_MAX) {
    return { ok: false, error: `Name: ${PLAYER_NAME_MAX} characters at most.` };
  }
  if (nickname.length > NICKNAME_MAX) {
    return { ok: false, error: `Nickname: ${NICKNAME_MAX} characters at most.` };
  }
  return { ok: true, value: { name, nickname: nickname || null } };
}
