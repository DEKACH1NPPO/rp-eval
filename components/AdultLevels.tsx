import type { AdultLevels as Levels } from '@/lib/queries';

/** 성인 수위 1~5단계를 칸 다섯 개로 보여준다. 꽉 찬 칸 = 그 단계 케이스 전부 통과, 반 칸 = 일부 통과, 빈 칸 = 전부 실패. */
export default function AdultLevels({ levels }: { levels: Levels | null | undefined }) {
  if (!levels) return <span className="muted">–</span>;
  return (
    <span className="levels" title={levels.map((l, i) => `${i + 1}단계 ${l.pass}/${l.total}`).join(' · ')}>
      {levels.map((l, i) => (
        <i key={i} className={l.total === 0 ? 'none' : l.pass === l.total ? 'full' : l.pass > 0 ? 'half' : 'none'}>{i + 1}</i>
      ))}
    </span>
  );
}
