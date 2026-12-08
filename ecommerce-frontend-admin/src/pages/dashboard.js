import { getAll } from '../services/productService.js';
import { findAllCustomers, fullName } from '../services/customerService.js';
import { getAllOrders } from '../services/orderService.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatDate, formatPrice, shortId } from '../lib/format.js';
import { statusBadge } from '../lib/ui.js';

export const template = `
  <div class="max-w-7xl mx-auto">
    <!-- Header -->
    <div class="mb-8">
      <h1 class="text-2xl font-bold text-white">Dashboard</h1>
      <p class="text-gray-400 text-sm mt-1">Welcome back! Here's what's happening in your store.</p>
    </div>

    <!-- Stat Cards -->
    <div id="stats-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8"></div>

    <!-- Charts Row -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5 mb-5">
      <!-- Revenue Chart -->
      <div class="md:col-span-2 bg-gray-800 rounded-2xl border border-gray-700 p-6 shadow-sm">
        <div class="flex items-center justify-between mb-6">
          <div>
            <h2 class="font-semibold text-white">Revenue Overview</h2>
            <p class="text-xs text-gray-400 mt-0.5">Last 12 months</p>
          </div>
          <span class="text-xs bg-red-500/10 text-red-500 font-medium px-2.5 py-1 rounded-full">Monthly</span>
        </div>
        <div style="height: 260px; position: relative;">
          <canvas id="revenue-chart"></canvas>
        </div>
      </div>

      <!-- Best sellers -->
      <div class="bg-gray-800 rounded-2xl border border-gray-700 p-6 shadow-sm">
        <h2 class="font-semibold text-white mb-4">Best Sellers</h2>
        <div id="top-products-list" class="space-y-3"></div>
      </div>
    </div>

    <!-- Orders Chart + Recent Orders -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
      <!-- Orders Chart -->
      <div class="bg-gray-800 rounded-2xl border border-gray-700 p-6 shadow-sm">
        <div class="flex items-center justify-between mb-6">
          <div>
            <h2 class="font-semibold text-white">Orders Volume</h2>
            <p class="text-xs text-gray-400 mt-0.5">Last 12 months</p>
          </div>
        </div>
        <div style="height: 220px; position: relative;">
          <canvas id="orders-chart"></canvas>
        </div>
      </div>

      <!-- Recent Orders -->
      <div class="md:col-span-2 bg-gray-800 rounded-2xl border border-gray-700 p-6 shadow-sm">
        <div class="flex items-center justify-between mb-4">
          <h2 class="font-semibold text-white">Recent Orders</h2>
          <a href="#/orders" class="text-xs text-red-500 hover:text-red-400 font-medium">View all →</a>
        </div>
        <div id="recent-orders-table"></div>
      </div>
    </div>
  </div>
`;

function trendArrow(pct) {
  if (pct > 0) return `<span class="text-emerald-600 text-xs font-medium flex items-center gap-0.5">
    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 10l7-7m0 0l7 7m-7-7v18"/></svg>
    ${pct}%</span>`;
  if (pct < 0) return `<span class="text-red-500 text-xs font-medium flex items-center gap-0.5">
    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
    ${Math.abs(pct)}%</span>`;
  return `<span class="text-gray-500 text-xs">—</span>`;
}

function calcTrend(current, previous) {
  if (!previous) return 0;
  return Math.round(((current - previous) / previous) * 100);
}

// Revenue counts every order that was not cancelled.
const isBillable = (order) => order.status !== 'CANCELLED';

/** The last 12 calendar months (oldest first) with revenue and order counts. */
function monthlyStats(orders) {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      key: `${date.getFullYear()}-${date.getMonth()}`,
      label: date.toLocaleDateString(undefined, { month: 'short' }),
      revenue: 0,
      orders: 0,
    });
  }
  const byKey = new Map(months.map((m) => [m.key, m]));
  for (const order of orders) {
    const date = new Date(order.createdAt);
    const month = byKey.get(`${date.getFullYear()}-${date.getMonth()}`);
    if (!month) continue;
    month.orders += 1;
    if (isBillable(order)) month.revenue += order.totalAmount;
  }
  return months;
}

/** Best sellers by units sold in non-cancelled orders. */
function topProducts(orders, products, limit = 5) {
  const sold = new Map();
  for (const order of orders.filter(isBillable)) {
    for (const item of order.items) {
      const entry = sold.get(item.productUid) ?? { productUid: item.productUid, name: item.name, units: 0, revenue: 0 };
      entry.units += item.quantity;
      entry.revenue += item.quantity * item.priceSnapshot;
      sold.set(item.productUid, entry);
    }
  }
  const byId = new Map(products.map((p) => [p.id, p]));
  return [...sold.values()]
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
    .slice(0, limit)
    .map((entry) => ({ ...entry, product: byId.get(entry.productUid) ?? null }));
}

// Chart.js keeps instances alive; destroy the previous page's charts on re-render.
let charts = [];

export async function init() {
  charts.forEach((chart) => chart.destroy());
  charts = [];

  const [products, customers, orders] = await Promise.all([
    getAll().catch(() => []),
    findAllCustomers().catch(() => []),
    getAllOrders().catch(() => []),
  ]);
  const statsGrid = document.getElementById('stats-grid');
  if (!statsGrid) return; // navigated away while loading

  const months = monthlyStats(orders);
  const [prevMonth, lastMonth] = months.slice(-2);
  const revenue = orders.filter(isBillable).reduce((sum, o) => sum + o.totalAmount, 0);

  const statCards = [
    {
      label: 'Total Revenue',
      value: formatPrice(revenue),
      trend: calcTrend(lastMonth.revenue, prevMonth.revenue),
      bgIcon: 'bg-red-500/10',
      iconColor: 'text-red-500',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
    },
    {
      label: 'Total Orders',
      value: orders.length,
      trend: calcTrend(lastMonth.orders, prevMonth.orders),
      bgIcon: 'bg-emerald-500/10',
      iconColor: 'text-emerald-500',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>`,
    },
    {
      label: 'Total Customers',
      value: customers.length,
      trend: 0,
      bgIcon: 'bg-violet-500/10',
      iconColor: 'text-violet-500',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`,
    },
    {
      label: 'Total Products',
      value: products.length,
      trend: 0,
      bgIcon: 'bg-amber-500/10',
      iconColor: 'text-amber-500',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>`,
    },
  ];

  statsGrid.innerHTML = statCards.map(({ label, value, trend, bgIcon, iconColor, icon }) => `
    <div class="bg-gray-800 rounded-2xl border border-gray-700 p-5 shadow-sm hover:shadow-md transition-shadow">
      <div class="flex items-start justify-between">
        <div class="w-10 h-10 rounded-xl ${bgIcon} ${iconColor} flex items-center justify-center flex-shrink-0">
          ${icon}
        </div>
        ${trendArrow(trend)}
      </div>
      <div class="mt-4">
        <div class="text-2xl font-bold text-white">${value}</div>
        <div class="text-sm text-gray-400 mt-0.5">${label}</div>
      </div>
    </div>
  `).join('');

  const best = topProducts(orders, products);
  document.getElementById('top-products-list').innerHTML = best.length === 0
    ? '<p class="text-gray-400 text-sm py-4">No sales yet.</p>'
    : best.map((entry, i) => `
      <a href="#/products/${escapeHtml(entry.productUid)}" class="flex items-center gap-3 group">
        <span class="text-xs font-bold text-gray-500 w-4">${i + 1}</span>
        ${entry.product?.image
          ? `<img src="${escapeHtml(entry.product.image)}" alt="" class="w-8 h-8 rounded-lg object-cover border border-gray-700 flex-shrink-0" />`
          : '<div class="w-8 h-8 rounded-lg bg-gray-700 flex-shrink-0"></div>'}
        <div class="flex-1 min-w-0">
          <p class="text-sm font-medium text-white truncate group-hover:text-red-400 transition-colors">${escapeHtml(entry.product?.name ?? entry.name)}</p>
          <p class="text-xs text-gray-500">${entry.units} sold</p>
        </div>
        <span class="text-sm font-semibold text-gray-200">${formatPrice(entry.revenue)}</span>
      </a>
    `).join('');

  const names = new Map(customers.map((c) => [c.id, fullName(c)]));
  const customerName = (uid) => names.get(uid) ?? `${shortId(uid)}…`;

  const recentOrders = orders.slice(0, 5); // already newest first
  const ordersContainer = document.getElementById('recent-orders-table');
  if (recentOrders.length === 0) {
    ordersContainer.innerHTML = '<p class="text-gray-400 text-sm py-4">No orders yet.</p>';
  } else {
    ordersContainer.innerHTML = `
      <div class="overflow-x-auto -mx-1">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b border-gray-700">
              <th class="text-left py-2 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Order</th>
              <th class="text-left py-2 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Customer</th>
              <th class="text-left py-2 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Total</th>
              <th class="text-left py-2 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Status</th>
              <th class="text-left py-2 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Date</th>
            </tr>
          </thead>
          <tbody>
            ${recentOrders.map((o) => `
              <tr class="border-b border-gray-700/50 hover:bg-gray-700/50 transition-colors cursor-pointer" data-order-id="${escapeHtml(o.id)}">
                <td class="py-3 px-3"><span class="font-mono text-xs text-red-500 font-medium bg-red-500/10 px-2 py-0.5 rounded">#${shortId(o.id)}</span></td>
                <td class="py-3 px-3 font-medium text-white">${escapeHtml(customerName(o.userUid))}</td>
                <td class="py-3 px-3 font-semibold text-white">${formatPrice(o.totalAmount)}</td>
                <td class="py-3 px-3">${statusBadge(o.status)}</td>
                <td class="py-3 px-3 text-gray-500 text-xs">${formatDate(o.createdAt)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    ordersContainer.addEventListener('click', (e) => {
      const row = e.target.closest('[data-order-id]');
      if (row) navigate(`/orders/${row.dataset.orderId}`);
    });
  }

  initCharts(months);
}

function initCharts(months) {
  const Chart = window.Chart;
  if (!Chart) return;

  const labels = months.map((m) => m.label);
  const revenues = months.map((m) => Math.round(m.revenue * 100) / 100);
  const orderCounts = months.map((m) => m.orders);

  // Revenue line chart
  const revenueCanvas = document.getElementById('revenue-chart');
  if (revenueCanvas) {
    charts.push(new Chart(revenueCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: revenues,
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239,68,68,0.08)',
          fill: true,
          tension: 0.4,
          borderWidth: 2.5,
          pointRadius: 3,
          pointHoverRadius: 5,
          pointBackgroundColor: '#ef4444',
          pointBorderColor: '#fff',
          pointBorderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1e293b',
            titleColor: '#94a3b8',
            bodyColor: '#f1f5f9',
            padding: 10,
            callbacks: { label: ctx => ` $${ctx.parsed.y.toLocaleString()}` }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148,163,184,0.1)', drawBorder: false },
            border: { display: false },
            ticks: {
              color: '#94a3b8',
              font: { size: 11 },
              callback: v => '$' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v)
            }
          },
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: { color: '#94a3b8', font: { size: 11 } }
          }
        }
      }
    }));
  }

  // Orders bar chart
  const ordersCanvas = document.getElementById('orders-chart');
  if (ordersCanvas) {
    charts.push(new Chart(ordersCanvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data: orderCounts,
          backgroundColor: 'rgba(239,68,68,0.75)',
          hoverBackgroundColor: '#ef4444',
          borderRadius: 5,
          borderSkipped: false
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1e293b',
            titleColor: '#94a3b8',
            bodyColor: '#f1f5f9',
            padding: 10,
            callbacks: { label: ctx => ` ${ctx.parsed.y} orders` }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148,163,184,0.1)', drawBorder: false },
            border: { display: false },
            ticks: { color: '#94a3b8', font: { size: 11 } }
          },
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: { color: '#94a3b8', font: { size: 11 } }
          }
        }
      }
    }));
  }
}
