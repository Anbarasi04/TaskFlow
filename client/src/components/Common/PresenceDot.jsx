import { useSocket } from '../../context/SocketContext';
import './PresenceDot.css';

export default function PresenceDot({ userId, size = 10 }) {
  const { isOnline } = useSocket();
  const on = isOnline(userId);
  return <span className={`presence ${on ? 'on' : 'off'}`}
               title={on ? 'Online' : 'Offline'} />;
}