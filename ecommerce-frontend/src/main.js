import './style.css';
import { initRouter, navigate, currentPath } from './core/router.js';
import { eventBus } from './core/eventBus.js';
import { clearSession, isLoggedIn } from './core/session.js';
import { renderNavbar } from './components/navbar.js';
import { renderFooter } from './components/footer.js';
import { showToast } from './components/toast.js';
import { loadCart } from './services/cartService.js';
import { loadProfile } from './services/authService.js';

// Any API call that finds the session dead lands here: one message, back to login.
eventBus.on('auth:expired', () => {
  showToast('Your session has expired. Please sign in again.', 'info');
  const path = currentPath();
  if (!path.startsWith('/login')) navigate(`/login?redirect=${encodeURIComponent(path)}`);
});

renderNavbar();
renderFooter();
initRouter();

if (isLoggedIn()) {
  loadProfile();
  loadCart().catch(() => {});
} else {
  clearSession(); // drop a stored session whose refresh token already expired
}
