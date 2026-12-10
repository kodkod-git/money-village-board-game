import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'

let sharedSocket = null

// 소켓 신원은 연결할 때 쿠키로 정해진다. 로그인·로그아웃·입장권 발급 뒤 새 쿠키로 다시 연결한다.
export function reconnectSharedSocket() {
  if (!sharedSocket) return
  sharedSocket.disconnect()
  sharedSocket.connect()
}

export default function useSocket() {
  const [isConnected, setIsConnected] = useState(false)
  const socketRef = useRef(null)

  useEffect(() => {
    if (!sharedSocket) {
      sharedSocket = io({ transports: ['websocket'] })
    }
    socketRef.current = sharedSocket

    const onConnect = () => setIsConnected(true)
    const onDisconnect = () => setIsConnected(false)

    socketRef.current.on('connect', onConnect)
    socketRef.current.on('disconnect', onDisconnect)
    if (socketRef.current.connected) setIsConnected(true)

    return () => {
      socketRef.current.off('connect', onConnect)
      socketRef.current.off('disconnect', onDisconnect)
    }
  }, [])

  return { socket: socketRef.current, isConnected }
}
