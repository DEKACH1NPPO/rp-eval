import RunLauncher from '@/components/RunLauncher';

export const dynamic = 'force-dynamic';

export default function RunsPage() {
  return (
    <>
      <h1>실행</h1>
      <p className="sub">모델을 골라 현재 테스트셋 전체를 돌립니다. 응답 생성, 코드 체크, 심판 판정이 차례로 진행되고 결과는 모두 기록됩니다.</p>
      <RunLauncher />
    </>
  );
}
