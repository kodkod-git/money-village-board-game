-- 1-A단계: 관리자 계정을 통합 회원(users)으로 넓히고 서버 세션 테이블을 만든다.
-- (docs/superpowers/specs/2026-12-10-auth-foundation-1a-design.md)
-- 서버 배포 "전에" 적용한다. RLS를 켜고 정책은 두지 않는다 — service_role만 접근.

ALTER TABLE boardgame.admins RENAME TO users;

ALTER TABLE boardgame.users ALTER COLUMN username DROP NOT NULL;
ALTER TABLE boardgame.users
  ADD COLUMN email TEXT,
  ADD COLUMN display_name TEXT,
  ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'teacher', 'master')),
  ADD COLUMN deactivated_at TIMESTAMPTZ,
  ADD COLUMN last_login_at TIMESTAMPTZ,
  ADD CONSTRAINT users_login_id_present CHECK (username IS NOT NULL OR email IS NOT NULL);

-- 이메일은 서버가 항상 소문자로 저장한다. 대소문자만 다른 중복도 막는다.
CREATE UNIQUE INDEX users_email_lower_key ON boardgame.users (lower(email)) WHERE email IS NOT NULL;

UPDATE boardgame.users SET role = CASE WHEN is_super THEN 'master' ELSE 'teacher' END;

CREATE TABLE boardgame.user_sessions (
  id TEXT PRIMARY KEY,               -- 쿠키 토큰의 SHA-256(hex). 원본 토큰은 저장하지 않는다
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  remember BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_sessions_user_id_idx ON boardgame.user_sessions (user_id);
CREATE INDEX user_sessions_expires_at_idx ON boardgame.user_sessions (expires_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.user_sessions TO service_role;
ALTER TABLE boardgame.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE boardgame.users ENABLE ROW LEVEL SECURITY;

-- 검증 (적용 후 실행): master 수 = 기존 is_super=true 수, teacher 수 = 나머지
-- SELECT role, count(*) FROM boardgame.users GROUP BY role;
-- SELECT is_super, count(*) FROM boardgame.users GROUP BY is_super;
-- SELECT username FROM boardgame.users WHERE username LIKE '%@%';  -- 0행이어야 한다 (아이디에 @가 있으면 이메일 로그인과 겹친다)
-- is_super 열은 코드가 role로 모두 옮겨진 뒤 다음 마이그레이션에서 지운다.
