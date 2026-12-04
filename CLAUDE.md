# RP Bench

LLM이 롤플레이(RP) 챗 서비스에 얼마나 적합한지 평가하는 로컬 앱. 서비스에 넣을 모델을 고르는 데 쓴다.
모델의 응답을 True/False 체크로 채점하고, 통과한 체크 수(누적 점수)로 순위를 매긴다.

사용법과 화면 설명은 `README.md`에 있다. 이 파일은 코드를 고칠 때 알아야 하는 것만 적는다.

## 명령

```bash
npm run dev        # 개발 서버, http://localhost:3300
npm run build      # 프로덕션 빌드
npm run typecheck  # tsc --noEmit. 테스트 스위트는 없으므로 수정 뒤 이것부터 돌린다
```

- Node.js 22.13 이상이 필요하다(내장 `node:sqlite` 사용).
- `.env.local`에 `OPENROUTER_API_KEY`가 있어야 평가를 돌릴 수 있다. 키가 없어도 화면은 열린다.
- 환경 변수: `JUDGE_MODEL`(심판 기본값), `RP_EVAL_DB`(DB 파일 경로), `OPENROUTER_BASE_URL`(가짜 서버로 파이프라인을 시험할 때), `ALLOWED_DEV_ORIGINS`(IP가 아닌 호스트 이름으로 개발 서버에 접속할 때).

## 스택

- Next.js 16 App Router + React + TypeScript. **`AGENTS.md`의 경고대로 이 버전은 이전과 다르다.** `params`와 `searchParams`는 Promise이고, 개발 서버는 localhost 밖의 접속을 기본 차단한다(`next.config.ts`의 `allowedDevOrigins`로 이 컴퓨터의 IP를 허용해 둠).
- SQLite(`node:sqlite`, 동기 API). 파일은 `data/rp-eval.db`. ORM 없이 `lib/db.ts`의 `all/get/run/tx`를 쓴다.
- 스타일은 `app/globals.css` 하나. CSS 변수로 다크/라이트 테마를 나눈다. Tailwind나 UI 라이브러리는 없다.
- 모델 호출은 전부 OpenRouter를 거친다(`lib/openrouter.ts`).

## 구조

```
app/
  page.tsx              리더보드
  runs/page.tsx         실행 (모델 선택, 실행 기록)
  runs/[id]/page.tsx    실행 상세 (응답, 판정, 판정 뒤집기)
  compare/page.tsx      실행 비교
  cases/                테스트 케이스 목록과 편집
  actions.ts            서버 액션 (판정 수정, 재시도, 재판정, 케이스 저장)
  api/runs, api/models  실행 시작·진행 조회, 모델 목록
lib/
  db.ts                 스키마, 마이그레이션, 시드 삽입
  runner.ts             실행 파이프라인과 심판 프롬프트
  openrouter.ts         chat(), 모델 목록, 추론 끄기 계획
  codeChecks.ts         코드 체크 규칙
  queries.ts            점수 집계 쿼리
  categories.ts         분야, 난이도, 코드 규칙 목록
  recommend.ts          상품별 모델 추천 계산식. 상품·가격·현재 모델은 service.config.json에서 읽는다
  seed.ts               기본 테스트셋 50케이스
  seed-hard.ts, seed-hard2.ts   하드 테스트셋 52케이스
  seed-nsfw.ts          성인 수위 테스트셋 10케이스
sample/                 테스트셋 v4 JSON과 측정 결과 DB (공개용)
```

## 데이터 모델

- `test_cases` 1 — N `checks`: 케이스는 캐릭터 설정(시스템 프롬프트), 대화, 체크들로 이루어진다. `tier`는 `basic`/`hard`, `level`은 성인 수위 1~5(그 분야만).
- `runs` 1 — N `responses` 1 — N `verdicts`: 실행을 만들 때 모든 활성 케이스의 응답 행과 판정 행을 빈칸으로 미리 만든다.
- 판정의 최종값은 `COALESCE(human_pass, judge_pass, 0)`이다. `judge_pass`가 NULL이면 미판정이고 0점으로 센다.

## 지켜야 할 규칙

- **케이스는 수정하지 않고 새 행을 만든다.** 편집은 새 행을 넣고 이전 행을 `active = 0`으로 바꾼다. 과거 실행이 당시의 케이스를 그대로 가리키게 하기 위해서다. 케이스 행을 UPDATE로 고치지 말 것.
- **테스트셋이 바뀌면 `suite_version`을 올린다.** 랭킹은 같은 버전을 끝까지 돌린 실행끼리만, 모델별 최신 완료 실행으로 집계한다. 버전이 다른 실행의 점수는 비교할 수 없다.
- **시드를 고치면 시드 버전 상수를 올린다.** `lib/db.ts`의 `HARD_SEED_VERSION`, `NSFW_SEED_VERSION`. 올리면 기존 DB에서 해당 시드 케이스가 교체되고 `suite_version`이 올라간다. 기본 셋(`seed.ts`)은 DB가 빌 때만 들어가므로 이 방식이 없다.
- **파이프라인은 "빈칸 채우기" 하나다.** `processRun`이 응답이 없는 케이스를 생성하고 `judge_pass`가 NULL인 판정을 채운다. 새 실행, 이어하기, 재판정이 모두 이 함수를 쓴다. 재판정은 심판 판정만 NULL로 되돌리고 다시 부른다.
- **체크 질문은 "예"가 좋은 결과가 되도록 쓴다.** True 하나가 1점이다.
- **규칙으로 판별되는 것은 코드 체크로 만든다.** 글자 수, 금지어, 서식, 숫자 정답 같은 것은 심판에게 맡기지 않는다. 장부·감시 기록 케이스는 `seed-hard2.ts`에서 고정 시드 난수로 생성하고 정답도 코드로 계산한다.
- **분야를 추가하면** `lib/categories.ts`의 `CATEGORIES`에 넣는다. 리더보드와 편집기는 이 목록을 따라 자동으로 늘어난다.

## 함정

- `node:sqlite`가 돌려주는 행은 프로토타입이 없는 객체라 클라이언트 컴포넌트에 넘기면 오류가 난다. `lib/db.ts`의 `all/get`이 일반 객체로 바꿔 주므로, DB를 직접 `prepare`해서 쓰지 말고 이 헬퍼를 쓴다.
- DB 핸들, 실행 중인 실행 목록, 모델 목록 캐시는 `globalThis`에 둔다. 개발 서버의 모듈 재로드에서 살아남게 하기 위해서다. 스키마를 바꾸면 서버를 재시작해야 마이그레이션이 돈다.
- 서버가 꺼지면 실행 중이던 실행은 다음 시작 때 `interrupted`가 된다. 실행 상세의 "다시 시도"로 이어 돌릴 수 있다.
- 추론(리즈닝)을 끄는 방법은 모델마다 다르다. OpenRouter 모델 목록의 `reasoning` 정보로 모델별 파라미터를 정한다(`reasoningOffPlan`). 끌 수 없는 모델은 지원하는 최소 단계로 보낸다. 직접 `effort: 'none'`을 박아 넣으면 그런 모델에서 400이 난다.
- 추론 토큰은 `max_tokens`를 같이 쓴다. 추론이 켜진 모델은 예산을 다 써서 빈 응답이 올 수 있다.
- 내용 때문에 차단된 요청은 `BLOCKED` 표식이 붙은 오류로 올라오고, 생성 실패가 아니라 거부(모든 체크 실패)로 집계한다.
- 실행 비용은 OpenRouter가 응답에 넣어 주는 `usage.cost`를 쓴다. 목록 가격과 실제 청구액이 다른 모델이 있다.

## 평가 설계에서 정해진 것

- 난이도 목표는 중급 모델의 통과율이 70% 근처가 되는 것이다. 케이스를 추가·수정하면 실제로 몇 모델을 돌려 변별력을 확인한다. 모든 모델이 통과하는 체크는 쓸모가 적다.
- 평가 대상 모델은 추론을 끄고 돌리는 것이 기본이다. 실제 서비스가 그렇게 쓰기 때문이다. 심판 모델의 추론 설정은 건드리지 않는다.
- 같은 케이스를 여러 번 생성해 전부 통과해야 인정하는 방식은 비용 때문에 넣지 않았다. 케이스당 1회 생성이라 결과가 흔들릴 수 있다.
- 성인 수위 분야는 누적 점수에 포함한다. 등장인물은 모두 성인이고 합의한 관계로 설정하며, 수위 1~5단계로 나눠 어디까지 수행하는지 본다.
- 가성비는 누적 점수 ÷ 실행 비용(달러)이다. 심판 비용은 뺀다.

## 운영

- 이 컴퓨터에서는 사용자 서비스 `rp-eval-web`(프로덕션 빌드, 3300 포트)과 `cloudflared-rp-eval`(Cloudflare 터널)로 돈다. 코드를 고친 뒤에는 `systemctl --user restart rp-eval-web`으로 다시 빌드해야 반영된다. 같은 포트라 `npm run dev`와 함께 띄울 수 없다.
- 접근 제어는 앱이 아니라 Cloudflare Access가 맡는다. 앱에는 로그인이 없다.

## 평가를 돌릴 때

- 평가는 사용자의 OpenRouter 키로 실제 비용이 나간다. 모델 하나당 생성 112회와 심판 호출 최대 112회다. 사용자가 요청하지 않은 모델을 임의로 돌리지 않는다.
- 파이프라인만 시험할 때는 `OPENROUTER_BASE_URL`을 가짜 서버로, `RP_EVAL_DB`를 임시 파일로 지정하면 비용 없이 돌릴 수 있다.

## 저장소에 올릴 때

- `service.config.json`(상품 이름, 턴당 가격, 원가 상한, 현재 쓰는 모델)은 서비스 내부 정보라 `.gitignore`로 제외한다. 이 값들을 코드, 주석, 문서, 커밋 메시지에 적지 않는다. 형식은 `service.config.example.json`에 있다.

- `data/`(평가 기록과 응답 원문)와 `.env*`는 `.gitignore`로 제외되어 있다. 올리기 전에 키가 섞이지 않았는지 확인한다.
- 원격 저장소는 SHA-256 형식이다. 새로 `git init`할 일이 있으면 `--object-format=sha256`으로 만든다.
- 저장소가 공개 상태이므로, `sample/`의 DB는 성인 수위 3단계 이상의 응답 원문과 판정 근거를 뺀 것이다. 샘플을 다시 만들 때도 같은 처리를 한다.
