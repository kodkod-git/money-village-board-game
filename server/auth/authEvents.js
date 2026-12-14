// 부정 이용 대응용 접속 기록. 이메일·입력한 아이디·비밀번호는 남기지 않는다.
const DAY_MS = 24 * 60 * 60 * 1000
const RETENTION_DAYS = 365

export function createAuthEvents({ db, now = () => new Date() }) {
  return {
    // 기다리지 않는다. 저장이 실패해도 요청은 그대로 진행한다.
    record(type, { userId = null, ip = null } = {}) {
      Promise.resolve()
        .then(() => db.insertAuthEvent({ userId, type, ip }))
        .catch(err => console.error('auth event failed:', type, err?.message ?? err))
    },
    pruneOld: () => db.deleteAuthEventsBefore(new Date(now().getTime() - RETENTION_DAYS * DAY_MS).toISOString()),
  }
}

// 접속 기록을 주입받지 않은 라우터(기존 테스트 등)용
export const noopAuthEvents = { record() {}, pruneOld: async () => {} }
