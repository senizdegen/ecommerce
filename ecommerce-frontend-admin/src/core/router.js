import { isLoggedIn } from './session.js';
import { renderSidebar } from '../components/sidebar.js';

const PUBLIC_ROUTES = ['/login'];

const routes = {
  '/': () => import('../pages/dashboard.js'),
  '/login': () => import('../pages/login.js'),
  '/dashboard': () => import('../pages/dashboard.js'),
  '/products': () => import('../pages/products.js'),
  '/categories': () => import('../pages/categories.js'),
  '/customers': () => import('../pages/customers.js'),
  '/orders': () => import('../pages/orders.js'),
};

const detailRoutes = {
  '/products': () => import('../pages/productDetail.js'),
  '/customers': () => import('../pages/customerDetail.js'),
  '/orders': () => import('../pages/orderDetail.js'),
};

function parseHash() {
  const hash = window.location.hash.slice(1) || '/';
  const [path, query = ''] = hash.split('?');
  return { path: path || '/', params: Object.fromEntries(new URLSearchParams(query)) };
}

/** Current route path including the query string (used for login redirects). */
export function currentPath() {
  return window.location.hash.slice(1) || '/';
}

export function navigate(path) {
  if (window.location.hash === `#${path}`) handleRoute();
  else window.location.hash = path;
}

let renderToken = 0;

async function handleRoute() {
  const token = ++renderToken;
  const app = document.getElementById('app');
  const { path, params } = parseHash();
  const segments = path.split('/').filter(Boolean);
  const basePath = `/${segments[0] ?? ''}`;
  const isPublic = PUBLIC_ROUTES.includes(basePath);

  if (!isPublic && !isLoggedIn()) {
    const redirect = path === '/' ? '' : `?redirect=${encodeURIComponent(currentPath())}`;
    navigate(`/login${redirect}`);
    return;
  }

  let loader = routes[basePath] ?? routes['/dashboard'];
  const routeParams = { ...params };
  if (segments.length === 2 && detailRoutes[basePath]) {
    loader = detailRoutes[basePath];
    routeParams.id = decodeURIComponent(segments[1]);
  }

  const mobileHeader = document.getElementById('mobile-header');
  const mainContent = document.getElementById('main-content');
  if (mobileHeader) mobileHeader.classList.toggle('hidden', isPublic);
  if (mainContent) mainContent.classList.toggle('pt-14', !isPublic);
  renderSidebar();

  try {
    const { template, init } = await loader();
    if (token !== renderToken) return; // a newer navigation started meanwhile
    app.innerHTML = template;
    window.scrollTo(0, 0);
    if (typeof init === 'function') await init(routeParams);
  } catch (err) {
    if (token !== renderToken) return;
    console.error('Router error:', err);
    app.innerHTML = '<div class="p-8 text-center text-red-400">This page failed to load. <a href="#/dashboard" class="underline">Go to the dashboard</a></div>';
  }
}

export function initRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}
