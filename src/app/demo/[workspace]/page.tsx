import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { DemoWorkspace } from '@/components/demo/DemoWorkspace';
import { ROLE_LABELS, workspaceAllowed } from '@/lib/demo/config';
import { csrf, loadDemoKeys, readSession, SESSION_COOKIE, STATE_COOKIE } from '@/lib/demo/security';
import { workspaceData } from '@/lib/demo/simulation';
import { readState } from '@/lib/demo/state';

export default async function Page({ params }: { params: Promise<{ workspace: string }> }) {
  const key = loadDemoKeys()?.key;
  if (!key) notFound();
  const jar = await cookies();
  const session = readSession(key, jar.get(SESSION_COOKIE)?.value);
  if (!session) redirect('/demo/login');
  if (!workspaceAllowed(session.role, (await params).workspace)) notFound();
  const events = readState(key, session, jar.get(STATE_COOKIE)?.value);
  return <DemoWorkspace title={ROLE_LABELS[session.role]} token={csrf(key, session)} sections={events ? workspaceData(session.role, events) : []} stateInvalid={!events} />;
}
