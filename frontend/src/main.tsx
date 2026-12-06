import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Safely suppress benign browser AbortErrors and user-cancelled Firebase Auth popup rejections
const isBenignBrowserError = (reason: unknown, message?: string): boolean => {
  const errObj = reason as { name?: string; code?: string; message?: string } | null | undefined;
  const msg = typeof errObj?.message === 'string' ? errObj.message : message || '';
  const code = errObj?.code || '';
  return (
    errObj?.name === 'AbortError' ||
    code === 'ERR_ABORTED' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    msg.includes('auth/popup-closed-by-user') ||
    msg.includes('auth/cancelled-popup-request') ||
    msg.includes('signal is aborted without reason') ||
    msg.includes('The user aborted a request') ||
    msg.includes('Failed to fetch')
  );
};

window.addEventListener(
  'unhandledrejection',
  (event) => {
    if (isBenignBrowserError(event.reason)) {
      event.preventDefault();
    }
  },
  true
);

window.addEventListener(
  'error',
  (event) => {
    if (isBenignBrowserError(event.error, event.message)) {
      event.preventDefault();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(<App />);
