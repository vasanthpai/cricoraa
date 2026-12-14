/**
 * Form rules for teams and players. The limits mirror the checks in the database, so the scorer
 * sees a clear message instead of a server error.
 */
export const TEAM_NAME_MAX = 80;
export const SHORT_NAME_MAX = 6;
export const PLAYER_NAME_MAX = 80;
export const NICKNAME_MAX = 40;

export const GROUND_MAX = 120;
export const CONTACT_NAME_MAX = 80;

/** Where the colour picker starts for a team without a colour. */
export const FIRST_COLOUR = '#1f7a4d';

export const PLAYER_ROLES = {
  batter: 'Batter',
  bowler: 'Bowler',
  allRounder: 'All-rounder',
  keeper: 'Wicketkeeper',
} as const;
export const BATTING_STYLES = { right: 'Bats right', left: 'Bats left' } as const;
export const BOWLING_STYLES = {
  rightFast: 'Right-arm fast',
  rightMedium: 'Right-arm medium',
  offSpin: 'Off spin',
  legSpin: 'Leg spin',
  leftFast: 'Left-arm fast',
  leftMedium: 'Left-arm medium',
  leftOrthodox: 'Left-arm orthodox',
  leftWristSpin: 'Left-arm wrist spin',
} as const;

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

export type PlayerDetails = {
  role: string | null;
  batting_style: string | null;
  bowling_style: string | null;
  jersey_number: number | null;
};

const labelIn = (labels: Record<string, string>, key: string | null) =>
  key === null ? undefined : labels[key];

/** "#7 · All-rounder · Bats left · Leg spin", or "" when nothing is filled in. */
export function playerDetailsText(p: PlayerDetails): string {
  return [
    p.jersey_number !== null && `#${p.jersey_number}`,
    labelIn(PLAYER_ROLES, p.role),
    labelIn(BATTING_STYLES, p.batting_style),
    labelIn(BOWLING_STYLES, p.bowling_style),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The optional player fields; '' means not filled in. */
export function validatePlayerDetails(input: {
  role: string;
  battingStyle: string;
  bowlingStyle: string;
  jerseyNumber: string;
}): Validated<PlayerDetails> {
  const jersey = input.jerseyNumber.trim();
  if (jersey && !/^\d{1,3}$/.test(jersey)) {
    return { ok: false, error: 'Jersey number: 0 to 999.' };
  }
  return {
    ok: true,
    value: {
      role: input.role || null,
      batting_style: input.battingStyle || null,
      bowling_style: input.bowlingStyle || null,
      jersey_number: jersey ? Number(jersey) : null,
    },
  };
}

export type Contact = { name: string | null; phone: string | null };

/** The team's private contact; both fields may be empty. */
export function validateContact(input: { name: string; phone: string }): Validated<Contact> {
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (name.length > CONTACT_NAME_MAX) {
    return { ok: false, error: `Contact name: ${CONTACT_NAME_MAX} characters at most.` };
  }
  if (phone && (!/^[0-9+() -]{5,20}$/.test(phone) || phone.replace(/\D/g, '').length < 5)) {
    return { ok: false, error: 'Enter a phone number with digits only, such as +91 98765 43210.' };
  }
  return { ok: true, value: { name: name || null, phone: phone || null } };
}
