import { NextResponse } from 'next/server';
import { getSetting, setSetting, suiteVersion } from '@/lib/db';
import { hasApiKey, listModels, reasoningOffPlan } from '@/lib/openrouter';
import { listRuns, suiteSize } from '@/lib/queries';
import { createRun, startRun } from '@/lib/runner';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    runs: listRuns(),
    hasKey: hasApiKey(),
    judgeDefault: getSetting('judge_model') ?? process.env.JUDGE_MODEL ?? '',
    suiteVersion: suiteVersion(),
    suite: suiteSize(),
  });
}

export async function POST(req: Request) {
  if (!hasApiKey()) return NextResponse.json({ error: 'OPENROUTER_API_KEY가 설정되지 않았습니다.' }, { status: 400 });
  const body = await req.json().catch(() => null);
  const models: { id: string; name?: string }[] = Array.isArray(body?.models) ? body.models : [];
  const judgeModel = String(body?.judgeModel ?? '').trim();
  const temperature = Number(body?.temperature ?? 0.8);
  const maxTokens = Math.round(Number(body?.maxTokens ?? 4000));
  if (!models.length || models.some((m) => !m?.id)) return NextResponse.json({ error: '평가할 모델을 선택하세요.' }, { status: 400 });
  if (!judgeModel) return NextResponse.json({ error: '심판 모델을 지정하세요.' }, { status: 400 });
  if (!(temperature >= 0 && temperature <= 2)) return NextResponse.json({ error: 'temperature는 0~2 사이여야 합니다.' }, { status: 400 });
  if (!(maxTokens >= 100 && maxTokens <= 16000)) return NextResponse.json({ error: '최대 토큰은 100~16000 사이여야 합니다.' }, { status: 400 });
  if (suiteSize().cases === 0) return NextResponse.json({ error: '활성 테스트 케이스가 없습니다.' }, { status: 400 });

  const reasoningMode = body?.reasoning === 'default' ? 'default' : 'off';
  // 추론을 끄는 방법은 모델마다 다르므로 OpenRouter의 모델 정보로 모델별 파라미터를 정한다.
  const catalog = await listModels().catch(() => []);

  setSetting('judge_model', judgeModel);
  const ids = models.map((m) => {
    const info = catalog.find((x) => x.id === m.id);
    const plan = reasoningMode === 'off' ? reasoningOffPlan(info ? info.reasoning : undefined) : { param: null, label: '모델 기본값' };
    return createRun({
      modelId: m.id, modelName: m.name || m.id, judgeModel, temperature, maxTokens,
      reasoningMode, reasoningParam: plan.param, reasoningLabel: plan.label,
      promptPrice: info?.promptPrice ?? null, completionPrice: info?.completionPrice ?? null,
    });
  });
  ids.forEach(startRun);
  return NextResponse.json({ ids });
}
