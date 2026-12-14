import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const SocketCtx = createContext(null);
export const useSocket = () => useContext(SocketCtx);

export function SocketProvider({ token, children }) {
  const [socket, setSocket] = useState(null);
  const [onlineIds, setOnlineIds] = useState(new Set());

  useEffect(() => {
    if (!token) return;
    const s = io(import.meta.env.VITE_BASE_URL, { auth: { token }, transports: ["websocket"], reconnection: true, reconnectionAttempts: 5, reconnectionDelay: 1000 });
    s.on('presence:list', (ids) => setOnlineIds(new Set(ids)));
    s.on('presence:update', ({ userId, online }) =>
      setOnlineIds(prev => {
        const next = new Set(prev);
        online ? next.add(userId) : next.delete(userId);
        return next;
      }));
    setSocket(s);
    return () => s.disconnect();
  }, [token]);

  return (
    <SocketCtx.Provider value={{ socket, onlineIds, isOnline: (id) => onlineIds.has(id) }}>
      {children}
    </SocketCtx.Provider>
  );
}