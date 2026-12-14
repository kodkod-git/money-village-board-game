-- 2단계: 회원가입·동의 기록·접속 기록·탈퇴.
-- 추가만 하므로 지금 운영 중인 코드 앞에서 먼저 실행해도 안전하다. 새 코드를 배포하기 전에 반드시 실행한다.
ALTER TABLE boardgame.users
  ADD COLUMN IF NOT EXISTS self_signup BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signup_role TEXT CHECK (signup_role IN ('parent', 'teacher', 'other')),
  ADD COLUMN IF NOT EXISTS affiliation TEXT,
  ADD COLUMN IF NOT EXISTS terms_version TEXT,
  ADD COLUMN IF NOT EXISTS privacy_version TEXT,
  ADD COLUMN IF NOT EXISTS marketing_agreed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ;

-- 누가, 어떤 버전에, 언제 동의했는지. 추가만 하고, 철회는 withdrawn_at으로 남긴다.
CREATE TABLE IF NOT EXISTS boardgame.user_consents (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('age_14', 'terms', 'privacy', 'marketing')),
  version TEXT NOT NULL,
  agreed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS user_consents_user_id_idx ON boardgame.user_consents (user_id);

-- 부정 이용 대응용 접속 기록. 1년이 지나면 지운다. 이메일·입력한 아이디는 남기지 않는다.
CREATE TABLE IF NOT EXISTS boardgame.auth_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES boardgame.users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_events_created_at_idx ON boardgame.auth_events (created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.user_consents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.auth_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE boardgame.user_consents_id_seq, boardgame.auth_events_id_seq TO service_role;
ALTER TABLE boardgame.user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE boardgame.auth_events ENABLE ROW LEVEL SECURITY;
