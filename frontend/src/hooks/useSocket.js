import { useEffect, useState, useRef, useCallback } from 'react'
import { io } from 'socket.io-client'

/**
 * Custom hook for WebSocket connection to the Weather IoT backend
 * Handles connection, disconnection, and real-time updates
 */
export function useSocket(serverUrl) {
  const [isConnected, setIsConnected] = useState(false)
  const [liveData, setLiveData] = useState(null)
  const [alerts, setAlerts] = useState([])
  const socketRef = useRef(null)

  useEffect(() => {
    // Create socket connection
    socketRef.current = io(serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    })

    const socket = socketRef.current

    // Connection events
    socket.on('connect', () => {
      console.log('WebSocket connected')
      setIsConnected(true)
    })

    socket.on('disconnect', () => {
      console.log('WebSocket disconnected')
      setIsConnected(false)
    })

    socket.on('connect_error', (error) => {
      console.error('WebSocket connection error:', error)
      setIsConnected(false)
    })

    // Data events
    socket.on('live_update', (data) => {
      console.log('Received live data:', data)
      setLiveData(data)
    })

    socket.on('alert', (alert) => {
      console.log('Received alert:', alert)
      setAlerts((prev) => [...prev.slice(-49), alert])
    })

    socket.on('alert_batch', (alertBatch) => {
      setAlerts((prev) => [...prev, ...alertBatch].slice(-50))
    })

    // Cleanup on unmount
    return () => {
      socket.disconnect()
    }
  }, [serverUrl])

  // Request live data via WebSocket
  const requestLiveData = useCallback(() => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('request_live_data')
    }
  }, [])

  // Subscribe to alerts
  const subscribeToAlerts = useCallback(() => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('subscribe_alerts')
    }
  }, [])

  // Clear alerts
  const clearAlerts = useCallback(() => {
    setAlerts([])
  }, [])

  return {
    isConnected,
    liveData,
    alerts,
    requestLiveData,
    subscribeToAlerts,
    clearAlerts,
  }
}

export default useSocket
