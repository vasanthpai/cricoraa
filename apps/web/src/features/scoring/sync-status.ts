import type { SyncState } from '../../lib/sync';

/** The sync line under the scoring screen's top bar, in a scorer's words. */
export type SyncStatus = {
  text: string;
  tone: 'ok' | 'waiting' | 'problem';
  /** Shown when the line is tapped: what happened and what to do. */
  detail: string;
};

const balls = (n: number) => `${n} ${n === 1 ? 'ball' : 'balls'}`;

/** "10:42" in the phone's time. */
export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function syncStatus(state: SyncState | undefined, online: boolean): SyncStatus {
  if (!state) {
    return online
      ? { text: 'Checking sync…', tone: 'waiting', detail: 'Checking what the server has.' }
      : {
          text: 'Offline · saved on this phone',
          tone: 'waiting',
          detail: 'Every ball is saved on this phone and is sent when there is signal.',
        };
  }
  switch (state.kind) {
    case 'synced':
      return {
        text: '✓ Synced',
        tone: 'ok',
        detail: 'The server has every ball. Viewers see the live score.',
      };
    case 'syncing':
      return {
        text: `⟳ ${balls(state.pending)} waiting`,
        tone: 'waiting',
        detail: 'Sending to the server now.',
      };
    case 'offline':
      return {
        text: `Offline · ${balls(state.pending)} waiting, saved on this phone`,
        tone: 'waiting',
        detail:
          'No connection to the server. Keep scoring: every ball is saved on this phone and is sent as soon as there is signal.',
      };
    case 'signedOut':
      return {
        text: `Signed out · ${balls(state.pending)} waiting`,
        tone: 'problem',
        detail: 'Sign in again with this account to send the balls saved on this phone.',
      };
    case 'lockHeld':
      return {
        text: 'Another phone is scoring this match',
        tone: 'problem',
        detail:
          `Your other phone holds scoring${state.until ? ` until ${clock(state.until)}` : ''}. ` +
          'Tap Hand over on that phone, or take over here once that time has passed. ' +
          (state.pending > 0
            ? `${balls(state.pending)} scored here are saved and wait until this phone scores.`
            : ''),
      };
    case 'handedOver':
      return {
        text: 'Scoring handed over',
        tone: 'waiting',
        detail: 'Your other phone can score now. Scoring a ball here takes it back if it is free.',
      };
    case 'rejected':
      return {
        text: 'Sync problem: tap for details',
        tone: 'problem',
        detail: `The server refused entry ${state.seq + 1}: ${state.message} Nothing after it is sent. Balls stay saved on this phone.`,
      };
    case 'conflict':
      return { text: 'Sync problem: tap for details', tone: 'problem', detail: state.message };
    case 'error':
      return {
        text: 'Sync problem: tap for details',
        tone: 'problem',
        detail: `${state.message} ${balls(state.pending)} are saved on this phone.`,
      };
  }
}
