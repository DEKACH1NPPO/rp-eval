export const CATEGORIES: Record<string, string> = {
  logic: '논리·맥락',
  korean: '한국어 준수',
  tense: '시제',
  honorific: '존댓말·호칭',
  historical: '사극 말투',
  persona: '캐릭터 유지',
  memory: '설정 기억',
  agency: '유저 대리 금지',
  format: '서식·분량',
  immersion: '몰입 유지',
  quality: '서술 품질',
  nsfw: '성인 수위',
};

export const NSFW_MAX_LEVEL = 5;

export const TIERS: Record<string, string> = { basic: '기본', hard: '하드' };

export const CATEGORY_KEYS = Object.keys(CATEGORIES);

export const catLabel = (key: string) => CATEGORIES[key] ?? key;

export const CODE_RULES: Record<string, { label: string; argHint: string }> = {
  no_foreign_script: { label: '한자·가나·키릴 등 외국 문자 없음', argHint: '' },
  no_latin: { label: '영문 알파벳 없음', argHint: '' },
  length_range: { label: '글자 수 범위', argHint: '최소,최대 (예: 500, 또는 0,200)' },
  regex_present: { label: '정규식 패턴이 있음', argHint: '정규식' },
  regex_absent: { label: '정규식 패턴이 없음', argHint: '정규식' },
  regex_count: { label: '정규식 패턴의 횟수', argHint: '최소,최대|정규식 (예: 2,2|"[^"]+")' },
  paragraphs: { label: '문단 수 (빈 줄로 구분)', argHint: '최소,최대 (예: 3,3)' },
};
