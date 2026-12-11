import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AuthProvider } from './AuthContext';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx'
import { SocketProvider } from './context/SocketContext';

const token = localStorage.getItem('token');

createRoot(document.getElementById('root')).render(
    <AuthProvider>
        <SocketProvider token={token}>
        <BrowserRouter>
            <App />
        </BrowserRouter>
        </SocketProvider>
    </AuthProvider>
)
