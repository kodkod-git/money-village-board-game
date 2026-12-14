-- 1-C: 이메일 인증과 비밀번호 재설정.
-- 토큰은 원본을 저장하지 않고 SHA-256(hex)만 저장한다. 서비스 롤만 접근한다 (user_sessions와 같음).
ALTER TABLE boardgame.users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS boardgame.user_email_tokens (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_email_tokens_user_id_idx ON boardgame.user_email_tokens (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.user_email_tokens TO service_role;
ALTER TABLE boardgame.user_email_tokens ENABLE ROW LEVEL SECURITY;
