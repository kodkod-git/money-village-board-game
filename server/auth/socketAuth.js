// 소켓 연결 때 쿠키로 신원(회원·입장권)을 정해 socket.data에 둔다. 연결 자체는 막지 않는다
// (퀴즈처럼 비로그인 화면도 앱 전체에서 소켓을 연다). 실제 차단은 이벤트마다 canUseClass/canWatchClass로 한다.
// 신원은 연결 시점 기준이라, 화면이 로그인·로그아웃·입장권 발급 후 소켓을 다시 연결한다.
import { parseCookie, SESSION_COOKIE, CLASS_PASS_COOKIE } from './cookies.js'
import { verifyClassPass } from './classPass.js'

export function createSocketAuth({ sessions, secret, now = () => Date.now() }) {
  return async (socket, next) => {
    const header = socket.handshake?.headers?.cookie
    socket.data.user = null
    socket.data.classPass = null
    const sessionToken = parseCookie(header, SESSION_COOKIE)
    if (sessionToken) {
      try {
        socket.data.user = await sessions.getSessionUser(sessionToken)
      } catch (err) {
        console.error('socket session lookup error:', err)
      }
    }
    const passToken = parseCookie(header, CLASS_PASS_COOKIE)
    if (passToken) socket.data.classPass = verifyClassPass(passToken, { secret, now: now() })
    next()
  }
}
