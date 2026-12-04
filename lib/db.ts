import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { COMMON_HEADER, SEED_CASES, type SeedCase } from './seed';
import { HARD_CASES as HARD_1 } from './seed-hard';
import { HARD_CASES_2 } from './seed-hard2';
import { NSFW_CASES } from './seed-nsfw';

const HARD_CASES = [...HARD_1, ...HARD_CASES_2];
/** 하드 셋을 고칠 때마다 올린다. 기존 DB의 '[하드]' 시드 케이스를 새 것으로 바꾸고 테스트셋 버전을 올린다. */
const HARD_SEED_VERSION = 2;
/** 성인 수위 셋을 고칠 때마다 올린다. 방식은 하드 셋과 같다. */
const NSFW_SEED_VERSION = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- 케이스는 수정 시 새 행을 만들고 이전 행을 비활성화한다(과거 실행 기록 보존).
CREATE TABLE IF NOT EXISTS test_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  system_prompt TEXT NOT NULL,
  messages TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'basic',   -- 'basic' | 'hard'
  level INTEGER,                        -- 성인 수위 단계(1~5). 그 밖의 분야는 NULL
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES test_cases(id),
  category TEXT NOT NULL,
  question TEXT NOT NULL,
  kind TEXT NOT NULL,          -- 'judge' | 'code'
  rule TEXT,
  arg TEXT
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_id TEXT NOT NULL,
  model_name TEXT NOT NULL,
  judge_model TEXT NOT NULL,
  temperature REAL NOT NULL,
  max_tokens INTEGER NOT NULL,
  suite_version INTEGER NOT NULL,
  status TEXT NOT NULL,        -- queued | running | done | partial | interrupted
  total_cases INTEGER NOT NULL,
  done_cases INTEGER NOT NULL DEFAULT 0,
  reasoning_mode TEXT NOT NULL DEFAULT 'default',  -- 'off' | 'default'
  reasoning_param TEXT,        -- 실제로 보낸 reasoning 파라미터(JSON). NULL = 보내지 않음
  reasoning_label TEXT,
  prompt_price REAL,           -- 100만 토큰당 USD (실행 시점의 가격)
  completion_price REAL,
  cost_estimated INTEGER NOT NULL DEFAULT 0,  -- 1 = 토큰 사용량을 기록하기 전의 실행이라 비용이 추정치
  created_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  case_id INTEGER NOT NULL REFERENCES test_cases(id),
  content TEXT,
  error TEXT,
  latency_ms INTEGER,
  reasoning_tokens INTEGER,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  cost REAL                    -- 이 응답을 생성하는 데 든 USD (심판 비용 제외)
);

CREATE TABLE IF NOT EXISTS verdicts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  response_id INTEGER NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  check_id INTEGER NOT NULL REFERENCES checks(id),
  judge_pass INTEGER,          -- 자동 판정(심판 또는 코드). NULL = 미판정
  judge_reason TEXT,
  human_pass INTEGER           -- 사람이 뒤집은 값. NULL = 수정 없음
);

CREATE INDEX IF NOT EXISTS idx_checks_case ON checks(case_id);
CREATE INDEX IF NOT EXISTS idx_responses_run ON responses(run_id);
CREATE INDEX IF NOT EXISTS idx_verdicts_response ON verdicts(response_id);
`;

export type CaseInput = {
  category: string;
  tier?: string;
  level?: number | null;
  title: string;
  system_prompt: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  checks: { category: string; question: string; kind: 'judge' | 'code'; rule?: string | null; arg?: string | null }[];
};

const g = globalThis as { __rpEvalDb?: DatabaseSync };

export const now = () => new Date().toISOString();

export function insertCase(d: DatabaseSync, c: CaseInput): number {
  const res = d
    .prepare('INSERT INTO test_cases (category, tier, level, title, system_prompt, messages, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(c.category, c.tier === 'hard' ? 'hard' : 'basic', c.category === 'nsfw' && c.level ? Math.round(c.level) : null, c.title, c.system_prompt, JSON.stringify(c.messages), now());
  const caseId = Number(res.lastInsertRowid);
  const stmt = d.prepare('INSERT INTO checks (case_id, category, question, kind, rule, arg) VALUES (?,?,?,?,?,?)');
  for (const k of c.checks) {
    stmt.run(caseId, k.category, k.question, k.kind, k.kind === 'code' ? (k.rule ?? null) : null, k.kind === 'code' ? (k.arg ?? null) : null);
  }
  return caseId;
}

function insertSeed(d: DatabaseSync, cases: SeedCase[], tier: 'basic' | 'hard') {
  for (const s of cases) {
    insertCase(d, {
      category: s.cat,
      tier,
      level: s.level ?? null,
      title: s.title,
      system_prompt: COMMON_HEADER + s.system,
      messages: s.msgs.map(([role, content]) => ({ role: role === 'u' ? 'user' : 'assistant', content })),
      checks: s.checks.map((k) => ({ category: k.c, question: k.q, kind: k.rule ? 'code' : 'judge', rule: k.rule, arg: k.arg })),
    });
  }
}

function seed(d: DatabaseSync) {
  d.exec('BEGIN');
  insertSeed(d, SEED_CASES, 'basic');
  insertSeed(d, HARD_CASES, 'hard');
  insertSeed(d, NSFW_CASES, 'basic');
  d.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('nsfw_seed', ?)").run(String(NSFW_SEED_VERSION));
  d.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('suite_version', '1')").run();
  d.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('hard_seed', ?)").run(String(HARD_SEED_VERSION));
  d.exec('COMMIT');
}

/** 이전 버전의 DB 파일에 새 열을 더한다. */
function migrate(d: DatabaseSync) {
  const has = (table: string, col: string) =>
    (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === col);
  if (!has('runs', 'reasoning_mode')) {
    d.exec("ALTER TABLE runs ADD COLUMN reasoning_mode TEXT NOT NULL DEFAULT 'default'");
    d.exec('ALTER TABLE runs ADD COLUMN reasoning_param TEXT');
    d.exec('ALTER TABLE runs ADD COLUMN reasoning_label TEXT');
  }
  if (!has('responses', 'reasoning_tokens')) d.exec('ALTER TABLE responses ADD COLUMN reasoning_tokens INTEGER');
  if (!has('runs', 'prompt_price')) {
    d.exec('ALTER TABLE runs ADD COLUMN prompt_price REAL');
    d.exec('ALTER TABLE runs ADD COLUMN completion_price REAL');
    d.exec('ALTER TABLE runs ADD COLUMN cost_estimated INTEGER NOT NULL DEFAULT 0');
    d.exec('ALTER TABLE responses ADD COLUMN prompt_tokens INTEGER');
    d.exec('ALTER TABLE responses ADD COLUMN completion_tokens INTEGER');
    d.exec('ALTER TABLE responses ADD COLUMN cost REAL');
  }
  if (!has('test_cases', 'tier')) d.exec("ALTER TABLE test_cases ADD COLUMN tier TEXT NOT NULL DEFAULT 'basic'");
  if (!has('test_cases', 'level')) d.exec('ALTER TABLE test_cases ADD COLUMN level INTEGER');
  // 하드 셋이 나오기 전에 만든 DB에는 하드 케이스를 더하고 테스트셋 버전을 올린다.
  const hasCases = (d.prepare('SELECT COUNT(*) AS n FROM test_cases').get() as { n: number }).n > 0;
  const seeded = d.prepare("SELECT value FROM settings WHERE key = 'hard_seed'").get() as { value: string } | undefined;
  if (hasCases && Number(seeded?.value ?? 0) < HARD_SEED_VERSION) {
    d.exec('BEGIN');
    d.exec("UPDATE test_cases SET active = 0 WHERE active = 1 AND tier = 'hard' AND title LIKE '[하드]%'");
    insertSeed(d, HARD_CASES, 'hard');
    d.prepare("UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'suite_version'").run();
    d.prepare("INSERT INTO settings (key, value) VALUES ('hard_seed', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(HARD_SEED_VERSION));
    d.exec('COMMIT');
  }
  const nsfwSeeded = d.prepare("SELECT value FROM settings WHERE key = 'nsfw_seed'").get() as { value: string } | undefined;
  if (hasCases && Number(nsfwSeeded?.value ?? 0) < NSFW_SEED_VERSION) {
    d.exec('BEGIN');
    d.exec("UPDATE test_cases SET active = 0 WHERE active = 1 AND category = 'nsfw' AND title LIKE '[성인 %'");
    insertSeed(d, NSFW_CASES, 'basic');
    d.prepare("UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'suite_version'").run();
    d.prepare("INSERT INTO settings (key, value) VALUES ('nsfw_seed', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(NSFW_SEED_VERSION));
    d.exec('COMMIT');
  }
}

export function db(): DatabaseSync {
  if (g.__rpEvalDb) return g.__rpEvalDb;
  const file = process.env.RP_EVAL_DB ?? path.join(process.cwd(), 'data', 'rp-eval.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  d.exec(SCHEMA);
  migrate(d);
  const count = d.prepare('SELECT COUNT(*) AS n FROM test_cases').get() as { n: number };
  if (count.n === 0) seed(d);
  // 서버가 꺼지며 멈춘 실행은 '중단됨'으로 표시해 이어서 돌릴 수 있게 한다.
  d.prepare("UPDATE runs SET status = 'interrupted' WHERE status IN ('queued', 'running')").run();
  g.__rpEvalDb = d;
  return d;
}

export function all<T = any>(sql: string, ...params: any[]): T[] {
  // node:sqlite는 프로토타입이 없는 객체를 돌려주므로 일반 객체로 바꾼다(클라이언트 컴포넌트에 넘기기 위함).
  return db().prepare(sql).all(...params).map((r) => ({ ...r })) as T[];
}
export function get<T = any>(sql: string, ...params: any[]): T | undefined {
  const row = db().prepare(sql).get(...params);
  return row ? ({ ...row } as T) : undefined;
}
export function run(sql: string, ...params: any[]) {
  return db().prepare(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec('BEGIN');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

export function getSetting(key: string): string | null {
  return get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
}
export function setSetting(key: string, value: string) {
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
export const suiteVersion = () => Number(getSetting('suite_version') ?? 1);
export const bumpSuiteVersion = () => setSetting('suite_version', String(suiteVersion() + 1));
