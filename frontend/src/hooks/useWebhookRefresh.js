import { useEffect } from 'react'

// Simulated webhook handler: in production, swap to real EventSource/WebSocket
export default function useWebhookRefresh(onRefresh) {
  useEffect(() => {
    // Poll every 30s as a fallback while webhook/websocket is not connected
    const interval = setInterval(() => {
      if (onRefresh) onRefresh()
    }, 30000)

    return () => clearInterval(interval)
  }, [onRefresh])
}
