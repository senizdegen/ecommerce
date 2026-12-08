import './style.css';
import { initRouter, navigate, currentPath } from './core/router.js';
import { eventBus } from './core/eventBus.js';
import { isLoggedIn, clearSession } from './core/session.js';
import { initTheme } from './core/theme.js';
import { showToast } from './components/toast.js';

initTheme();

// Drop a stale session before the first render.
if (!isLoggedIn()) clearSession();

// Any API call can discover that the session is gone (refresh token expired or revoked).
eventBus.on('auth:expired', () => {
  showToast('Your session has expired. Please sign in again.', 'error');
  const path = currentPath();
  if (!path.startsWith('/login')) navigate(`/login?redirect=${encodeURIComponent(path)}`);
});

initRouter();
