import { isLoggedIn } from './session.js';
import { eventBus } from './eventBus.js';

const PROTECTED = new Set(['/cart', '/checkout', '/orders', '/profile', '/wishlist']);

// path pattern -> page module. ":id" segments become params.
const ROUTES = [
  ['/', () => import('../pages-js/home.js')],
  ['/login', () => import('../pages-js/login.js')],
  ['/products', () => import('../pages-js/products.js')],
  ['/product/:id', () => import('../pages-js/productDetail.js')],
  ['/cart', () => import('../pages-js/cart.js')],
  ['/checkout', () => import('../pages-js/checkout.js')],
  ['/orders', () => import('../pages-js/orders.js')],
  ['/orders/confirmation', () => import('../pages-js/orderConfirmation.js')],
  ['/profile', () => import('../pages-js/profile.js')],
  ['/wishlist', () => import('../pages-js/wishlist.js')],
];

function parseHash() {
  const hash = window.location.hash.slice(1) || '/';
  const [path, query = ''] = hash.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  return { path: path || '/', params };
}

function matchRoute(path) {
  const segments = path.split('/').filter(Boolean);
  for (const [pattern, loader] of ROUTES) {
    const parts = pattern.split('/').filter(Boolean);
    if (parts.length !== segments.length) continue;
    const params = {};
    const matches = parts.every((part, i) => {
      if (part.startsWith(':')) {
        params[part.slice(1)] = decodeURIComponent(segments[i]);
        return true;
      }
      return part === segments[i];
    });
    if (matches) return { loader, params };
  }
  return null;
}

/** Current route including its query, e.g. "/product/123". */
export function currentPath() {
  return window.location.hash.slice(1) || '/';
}

export function navigate(path) {
  if (currentPath() === path) handleRoute();
  else window.location.hash = path;
}

let renderToken = 0;

async function handleRoute() {
  const token = ++renderToken;
  const app = document.getElementById('app');
  const { path, params } = parseHash();
  const basePath = '/' + (path.split('/').filter(Boolean)[0] || '');

  if (PROTECTED.has(basePath) && !isLoggedIn()) {
    navigate(`/login?redirect=${encodeURIComponent(currentPath())}`);
    return;
  }

  const route = matchRoute(path);
  if (!route) {
    navigate('/');
    return;
  }

  try {
    const page = await route.loader();
    if (token !== renderToken) return; // a newer navigation started meanwhile
    app.innerHTML = page.template;
    window.scrollTo(0, 0);
    if (typeof page.init === 'function') await page.init({ ...params, ...route.params });
  } catch (error) {
    console.error('Page failed:', error);
    if (token !== renderToken) return;
    app.innerHTML = `
      <div class="max-w-md mx-auto px-6 py-24 text-center">
        <p class="text-gray-700 font-semibold mb-2">Something went wrong loading this page.</p>
        <p class="text-sm text-gray-400 mb-6">Please try again in a moment.</p>
        <a href="#/" class="text-red-500 underline text-sm">Go home</a>
      </div>`;
  }
  eventBus.emit('route:changed', path);
}

export function initRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}
