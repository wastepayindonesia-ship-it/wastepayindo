import { seal, unseal, type Session } from './security';
import { replay, type DemoEvent } from './simulation';

export function signState(key: Buffer, session: Session, events: DemoEvent[]) {
  return seal(key, 'state', { aud: 'wp-demo-state-v1', sid: session.sid, exp: session.exp, events });
}
export function readState(key: Buffer, session: Session, token?: string): DemoEvent[] | null {
  if (!token) return [];
  const state = unseal(key, 'state', token) as { aud?: string; sid?: string; exp?: number; events?: unknown } | null;
  return state?.aud === 'wp-demo-state-v1' && state.sid === session.sid && state.exp === session.exp ? replay(session.role, state.events) : null;
}
