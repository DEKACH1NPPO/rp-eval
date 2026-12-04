'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setVerdict } from '@/app/actions';

/** 누르면 최종 판정을 뒤집는다. 미판정이면 True로 시작한다. */
export default function VerdictButton({ id, value }: { id: number; value: boolean | null }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const cls = value == null ? 'n' : value ? 't' : 'f';
  return (
    <button
      className={`vbtn ${cls}`}
      disabled={pending}
      title="눌러서 판정 뒤집기"
      onClick={() => start(async () => { await setVerdict(id, value == null ? true : !value); router.refresh(); })}
    >
      {value == null ? '미판정' : value ? 'True' : 'False'}
    </button>
  );
}
