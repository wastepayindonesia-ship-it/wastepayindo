import { handleDriverTaskGet, handleDriverTaskReport } from '@/lib/server/driver-task-handlers';

export const dynamic = 'force-dynamic';

// A customer code locates an already assigned active stop; it never grants
// authority to create a task, take over another driver or edit completed work.
export const GET = handleDriverTaskGet;
export async function POST(request: Request) {
  return handleDriverTaskReport(request);
}
