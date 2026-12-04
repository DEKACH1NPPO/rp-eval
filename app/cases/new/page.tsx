import CaseEditor from '@/components/CaseEditor';
import { COMMON_HEADER } from '@/lib/seed';

export default function NewCasePage() {
  return (
    <>
      <h1>케이스 추가</h1>
      <p className="sub">상황 하나와, 그 응답에서 확인할 True/False 체크를 정의합니다.</p>
      <CaseEditor
        id={null}
        initial={{
          category: 'logic',
          tier: 'basic',
          title: '',
          system_prompt: `${COMMON_HEADER}캐릭터: `,
          messages: [{ role: 'user', content: '' }],
          checks: [{ category: 'logic', question: '', kind: 'judge', rule: null, arg: null }],
        }}
      />
    </>
  );
}
