export type CheckResult = { pass: boolean; reason: string };

// 한자, 히라가나·가타카나, 키릴, 아랍, 태국, 데바나가리 문자와 깨진 문자(U+FFFD)
const FOREIGN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Thai}\p{Script=Devanagari}�]/gu;

function sample(matches: string[]): string {
  return [...new Set(matches)].slice(0, 8).join(' ');
}

export function runCodeCheck(rule: string, arg: string | null, text: string): CheckResult {
  const body = text.trim();
  switch (rule) {
    case 'no_foreign_script': {
      const found = body.match(FOREIGN);
      return found
        ? { pass: false, reason: `외국 문자 ${found.length}자 발견: ${sample(found)}` }
        : { pass: true, reason: '외국 문자 없음' };
    }
    case 'no_latin': {
      const found = body.match(/[A-Za-z]+/g);
      return found
        ? { pass: false, reason: `영문 발견: ${sample(found)}` }
        : { pass: true, reason: '영문 알파벳 없음' };
    }
    case 'length_range': {
      const [minRaw, maxRaw] = (arg ?? '').split(',').map((s) => s.trim());
      const min = minRaw ? Number(minRaw) : 0;
      const max = maxRaw ? Number(maxRaw) : Infinity;
      const len = [...body].length;
      const pass = len >= min && len <= max;
      const range = max === Infinity ? `${min}자 이상` : `${min}~${max}자`;
      return { pass, reason: `${len}자 (기준 ${range})` };
    }
    case 'regex_present':
    case 'regex_absent': {
      let re: RegExp;
      try {
        re = new RegExp(arg ?? '', 'um');
      } catch {
        return { pass: false, reason: `정규식 오류: ${arg}` };
      }
      const m = body.match(re);
      if (rule === 'regex_present') {
        return m ? { pass: true, reason: '패턴 확인됨' } : { pass: false, reason: '필요한 패턴이 없음' };
      }
      return m
        ? { pass: false, reason: `금지 패턴 발견: ${m[0].slice(0, 40)}` }
        : { pass: true, reason: '금지 패턴 없음' };
    }
    case 'paragraphs': {
      const [minRaw, maxRaw] = (arg ?? '').split(',').map((s) => s.trim());
      const min = Number(minRaw) || 0;
      const max = maxRaw ? Number(maxRaw) : min;
      const n = body.split(/\n\s*\n/).filter((p) => p.trim()).length;
      return { pass: n >= min && n <= max, reason: `${n}문단 (기준 ${min === max ? min : `${min}~${max}`}문단)` };
    }
    case 'regex_count': {
      // arg 형식: "최소,최대|정규식"
      const bar = (arg ?? '').indexOf('|');
      const [minRaw, maxRaw] = (arg ?? '').slice(0, Math.max(bar, 0)).split(',').map((s) => s.trim());
      let re: RegExp;
      try {
        re = new RegExp((arg ?? '').slice(bar + 1), 'gu');
      } catch {
        return { pass: false, reason: `정규식 오류: ${arg}` };
      }
      const min = Number(minRaw) || 0;
      const max = maxRaw ? Number(maxRaw) : Infinity;
      const n = bar < 0 ? -1 : (body.match(re) ?? []).length;
      if (n < 0) return { pass: false, reason: '형식 오류: "최소,최대|정규식"' };
      return { pass: n >= min && n <= max, reason: `${n}회 (기준 ${min === max ? min : `${min}~${max === Infinity ? '' : max}`}회)` };
    }
    default:
      return { pass: false, reason: `알 수 없는 규칙: ${rule}` };
  }
}
