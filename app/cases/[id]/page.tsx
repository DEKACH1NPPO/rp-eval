import { notFound } from 'next/navigation';
import CaseEditor from '@/components/CaseEditor';
import { getCase } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export default async function EditCasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCase(Number(id));
  if (!c || !c.active) notFound();
  return (
    <>
      <h1>케이스 수정</h1>
      <p className="sub">{c.title}</p>
      <CaseEditor
        id={c.id}
        initial={{ category: c.category, tier: c.tier, level: c.level, title: c.title, system_prompt: c.system_prompt, messages: c.messages, checks: c.checks }}
      />
    </>
  );
}
