import { notFound } from 'next/navigation';
import { DemoLogin } from '@/components/demo/DemoLogin';
import { loadDemoKeys } from '@/lib/demo/security';
export default function DemoLoginPage() {
  if (!loadDemoKeys()) notFound();
  return <DemoLogin />;
}
