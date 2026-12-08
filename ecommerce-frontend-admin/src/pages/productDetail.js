import { getById, updateProduct, deleteProduct } from '../services/productService.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { showProductFormModal } from '../components/productFormModal.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatDate, formatPrice } from '../lib/format.js';

export const template = `
  <div class="max-w-5xl mx-auto">
    <div id="product-detail-content">
      <div class="flex items-center justify-center py-20">
        <div class="animate-spin w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full"></div>
      </div>
    </div>
  </div>
`;

const CATEGORY_COLORS = {
  Electronics: 'bg-blue-500/10 text-blue-400',
  Clothing:    'bg-pink-500/10 text-pink-400',
  Books:       'bg-amber-500/10 text-amber-400',
  Home:        'bg-emerald-500/10 text-emerald-400',
};

function stockInfo(stock) {
  if (stock === null) return { cls: 'bg-gray-700 text-gray-300', label: 'Stock unknown' };
  if (stock === 0) return { cls: 'bg-red-500/10 text-red-400 ring-1 ring-red-500/30', label: 'Out of stock' };
  if (stock < 10) return { cls: 'bg-amber-500/10 text-amber-400 ring-1 ring-amber-500/30', label: `Low stock: ${stock} left` };
  return { cls: 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/30', label: `${stock} in stock` };
}

const BACK_LINK = `
  <a href="#/products" class="flex items-center gap-2 text-gray-400 hover:text-red-500 transition-colors text-sm font-medium group">
    <svg class="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
    </svg>
    Back to Products
  </a>`;

export async function init({ id }) {
  const contentEl = document.getElementById('product-detail-content');
  if (!contentEl) return;

  let product;
  try {
    product = await getById(id);
  } catch (err) {
    contentEl.innerHTML = `<div class="text-center py-20"><p class="text-red-400">${escapeHtml(err.message)}</p></div>`;
    return;
  }
  if (!product) {
    contentEl.innerHTML = `
      <div class="text-center py-20">
        <p class="text-gray-400 mb-4">Product not found.</p>
        <a href="#/products" class="text-red-500 hover:underline text-sm font-medium">← Back to Products</a>
      </div>`;
    return;
  }

  function render() {
    const catCls = CATEGORY_COLORS[product.categoryName] || 'bg-gray-700 text-gray-400';
    const stockCfg = stockInfo(product.stock);
    const name = escapeHtml(product.name);

    contentEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
        ${BACK_LINK}
        <div class="flex gap-2 flex-shrink-0">
          <button id="edit-btn"
            class="flex items-center gap-2 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors shadow-sm">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
            </svg>
            Edit Product
          </button>
          <button id="delete-btn"
            class="flex items-center gap-2 border border-red-500/40 text-red-400 hover:bg-red-500/10 px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
            </svg>
            Delete
          </button>
        </div>
      </div>

      <div class="bg-gray-800 rounded-2xl border border-gray-700 shadow-sm overflow-hidden">
        <div class="grid grid-cols-1 md:grid-cols-5 gap-0">
          <div class="md:col-span-2 bg-gray-700 flex items-center justify-center p-8 min-h-72">
            ${product.image
              ? `<img src="${escapeHtml(product.image)}" alt="${name}" class="max-w-full max-h-72 object-contain rounded-xl shadow-sm" />`
              : '<span class="text-sm text-gray-500">No image</span>'}
          </div>

          <div class="md:col-span-3 p-8">
            <div class="flex flex-wrap items-start gap-3 mb-2">
              ${product.categoryName ? `<span class="text-xs font-semibold px-2.5 py-1 rounded-full ${catCls}">${escapeHtml(product.categoryName)}</span>` : ''}
              <span class="text-xs font-semibold px-2.5 py-1 rounded-full ${stockCfg.cls}">${stockCfg.label}</span>
            </div>

            <h1 class="text-2xl font-bold text-white mt-3 mb-2 leading-snug">${name}</h1>

            <div class="mt-4 mb-6">
              <span class="text-4xl font-bold text-white">${formatPrice(product.price)}</span>
            </div>

            <div class="border-t border-gray-700 pt-5">
              <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Description</h3>
              <p class="text-gray-400 text-sm leading-relaxed whitespace-pre-line">${escapeHtml(product.description) || 'No description.'}</p>
            </div>

            <div class="border-t border-gray-700 mt-5 pt-5 grid grid-cols-2 gap-4">
              <div>
                <p class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Product ID</p>
                <p class="text-sm font-mono text-gray-300 break-all">${escapeHtml(product.id)}</p>
              </div>
              <div>
                <p class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Category</p>
                <p class="text-sm text-gray-300">${escapeHtml(product.categoryName || '—')}</p>
              </div>
              <div>
                <p class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Stock</p>
                <p class="text-sm text-gray-300">${product.stock !== null ? `${product.stock} units` : '—'}</p>
              </div>
              <div>
                <p class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Created</p>
                <p class="text-sm text-gray-300">${formatDate(product.createdAt)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('edit-btn').addEventListener('click', () => {
      showProductFormModal({
        product,
        onSave: async (data) => {
          product = await updateProduct(product, data);
          showToast('Product updated', 'success');
          render();
        },
      });
    });

    document.getElementById('delete-btn').addEventListener('click', () => {
      showModal({
        title: 'Delete Product',
        message: `Delete "${product.name}"? It is removed from the store, carts and stock. This cannot be undone.`,
        onConfirm: async () => {
          try {
            await deleteProduct(product.id);
            showToast('Product deleted', 'success');
            navigate('/products');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  }

  render();
}
