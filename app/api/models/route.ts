import { NextResponse } from 'next/server';
import { listModels } from '@/lib/openrouter';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    // 배치 전용(:batch)과 무료(:free) 변형은 평가 대상이 아니므로 선택 목록에서 뺀다.
    const models = (await listModels()).filter((m) => !/:(batch|free)$|^openrouter\/free$/i.test(m.id));
    return NextResponse.json({ models });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
