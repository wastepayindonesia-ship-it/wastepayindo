import { createHmac, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { DEMO_ROLES, type DemoRole } from './config';

export const SESSION_COOKIE = '__Host-wp_demo';
export const STATE_COOKIE = '__Host-wp_demo_state';
export const SESSION_SECONDS = 20 * 60;
export const CHALLENGE_SECONDS = 180;
export type Session = { aud: 'wp-demo-session-v1'; sid: string; role: DemoRole; exp: number };
type Challenge = { aud: 'wp-demo-login-v1'; nonce: string; exp: number };
type Credential = { salt: string; hash: string };
type Config = { key: Buffer; credentials: Record<DemoRole, Credential> };

export function loadDemoKeys(env = process.env): Config | null {
  try {
    const secret = env.WASTEPAY_DEMO_SESSION_SECRET ?? '';
    if (!/^[a-f0-9]{64}$/.test(secret)) return null;
    const credentials: Record<DemoRole, Credential> = JSON.parse(env.WASTEPAY_DEMO_PASSWORD_HASHES ?? 'null');
    if (!credentials || Object.keys(credentials).length !== DEMO_ROLES.length || DEMO_ROLES.some(role => {
      const item = credentials[role];
      return !item || typeof item.salt !== 'string' || !/^[a-f0-9]{32}$/.test(item.salt) ||
        typeof item.hash !== 'string' || !/^[a-f0-9]{64}$/.test(item.hash);
    })) return null;
    if (new Set(DEMO_ROLES.map(role => credentials[role].salt)).size !== DEMO_ROLES.length) return null;
    return { key: Buffer.from(secret, 'hex'), credentials };
  } catch { return null; }
}

function mac(key: Buffer, value: string) { return createHmac('sha256', key).update(value).digest('base64url'); }
export function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function seal(key: Buffer, purpose: string, data: unknown): string {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${payload}.${mac(key, `${purpose}:${payload}`)}`;
}
export function unseal(key: Buffer, purpose: string, token: string | undefined): unknown {
  if (!token || token.length > 3700 || !/^[\w-]+\.[\w-]+$/.test(token)) return null;
  const [p, sig] = token.split('.');
  if (!same(mac(key, `${purpose}:${p}`), sig)) return null;
  try { return JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch { return null; }
}
const seconds = () => Math.floor(Date.now() / 1000);
export function newSession(key: Buffer, role: DemoRole) {
  const session: Session = { aud: 'wp-demo-session-v1', sid: randomBytes(24).toString('base64url'), role, exp: seconds() + SESSION_SECONDS };
  return seal(key, 'session', session);
}
export function readSession(key: Buffer, token?: string): Session | null {
  const s = unseal(key, 'session', token) as Partial<Session> | null;
  return s && s.aud === 'wp-demo-session-v1' && typeof s.sid === 'string' && /^[\w-]{32}$/.test(s.sid) &&
    DEMO_ROLES.includes(s.role as DemoRole) && Number.isSafeInteger(s.exp) && Number(s.exp) > seconds() ? s as Session : null;
}
export const csrf = (key: Buffer, session: Session) => mac(key, `csrf:${session.sid}:${session.exp}`);
export function makeChallenge(key: Buffer) {
  const challenge: Challenge = { aud: 'wp-demo-login-v1', nonce: randomBytes(18).toString('base64url'), exp: seconds() + CHALLENGE_SECONDS };
  return seal(key, 'challenge', challenge);
}
// The work is bound to one username/password guess. Replaying a solved guess cannot probe new passwords.
// SSO plus proof-of-work is a stateless abuse cost, not a distributed account/IP quota.
export function proofValid(key: Buffer, challenge: string, username: string, password: string, work: number) {
  const c = unseal(key, 'challenge', challenge) as Partial<Challenge> | null;
  if (!c || c.aud !== 'wp-demo-login-v1' || !Number.isSafeInteger(c.exp) || Number(c.exp) <= seconds() ||
      !Number.isSafeInteger(work) || work < 0 || work > 2 ** 31 - 1) return false;
  const d = createHash('sha256').update(JSON.stringify([challenge, username, password, work])).digest();
  return d[0] === 0 && (d[1] & 0xfe) === 0;
}
export async function authenticate(config: Config, username: string, password: string): Promise<DemoRole | null> {
  const role = DEMO_ROLES.find(r => `demo.${r}` === username);
  const { salt, hash } = config.credentials[role ?? 'superadmin'];
  const derived = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 },
      (err, result) => err ? reject(err) : resolve(result));
  });
  const valid = timingSafeEqual(derived, Buffer.from(hash, 'hex'));
  return valid && role ? role : null;
}
