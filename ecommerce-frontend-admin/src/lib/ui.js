// Small render helpers shared by the admin pages.
import { escapeHtml } from './format.js';

export const STATUS_CONFIG = {
  PENDING:   { cls: 'bg-amber-500/10 text-amber-400 ring-1 ring-amber-500/30',       dot: 'bg-amber-500' },
  PAID:      { cls: 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/30', dot: 'bg-emerald-500' },
  SHIPPED:   { cls: 'bg-blue-500/10 text-blue-400 ring-1 ring-blue-500/30',          dot: 'bg-blue-500' },
  DELIVERED: { cls: 'bg-violet-500/10 text-violet-400 ring-1 ring-violet-500/30',    dot: 'bg-violet-500' },
  CANCELLED: { cls: 'bg-red-500/10 text-red-400 ring-1 ring-red-500/30',             dot: 'bg-red-500' },
};

export function statusBadge(status, large = false) {
  const cfg = STATUS_CONFIG[status] || { cls: 'bg-gray-700 text-gray-300', dot: 'bg-gray-400' };
  const size = large ? 'px-3 py-1.5 text-sm font-semibold' : 'px-2.5 py-1 text-xs font-medium';
  return `<span class="inline-flex items-center gap-1.5 rounded-full ${size} ${cfg.cls}">
    <span class="w-1.5 h-1.5 rounded-full ${cfg.dot} flex-shrink-0"></span>${escapeHtml(status)}
  </span>`;
}

const AVATAR_COLORS = ['bg-red-500', 'bg-violet-500', 'bg-emerald-500', 'bg-amber-500', 'bg-pink-500', 'bg-cyan-500', 'bg-rose-500'];

/** Stable colour per id (works for UUIDs and any other string). */
export function avatarColor(id) {
  let hash = 0;
  for (const ch of String(id ?? '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function stockBadge(stock) {
  if (stock === null || stock === undefined) {
    return '<span class="text-xs font-medium bg-gray-700 text-gray-400 px-2 py-0.5 rounded-full">Stock unknown</span>';
  }
  if (stock === 0) return '<span class="text-xs font-medium bg-red-500/10 text-red-400 px-2 py-0.5 rounded-full">Out of stock</span>';
  if (stock < 10) return `<span class="text-xs font-medium bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded-full">Low: ${stock}</span>`;
  return `<span class="text-xs font-medium bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded-full">${stock} in stock</span>`;
}

/** Prev/next pager markup; buttons carry data-page. */
export function paginationHTML({ page, totalPages, total, pageSize, noun }) {
  if (totalPages <= 1) {
    return `<span class="text-sm text-gray-400">${total} ${noun}${total !== 1 ? 's' : ''}</span>`;
  }
  const btn = (label, target, disabled) => `
    <button data-page="${target}" ${disabled ? 'disabled' : ''}
      class="px-4 py-2 border border-gray-600 rounded-xl text-sm font-medium bg-gray-800 text-gray-300 ${disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-gray-700'} transition-colors">${label}</button>`;
  return `
    <span class="text-sm text-gray-400">${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}</span>
    <div class="flex gap-2">
      ${btn('Prev', page - 1, page <= 1)}
      <span class="px-3 py-2 text-sm font-medium text-gray-400">${page} / ${totalPages}</span>
      ${btn('Next', page + 1, page >= totalPages)}
    </div>`;
}

export function errorState(title, message) {
  return `
    <div class="p-16 text-center">
      <p class="text-red-400 font-medium">${escapeHtml(title)}</p>
      <p class="text-gray-500 text-sm mt-1">${escapeHtml(message)}</p>
    </div>`;
}
