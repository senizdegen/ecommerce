import { getAll, createProduct, updateProduct, deleteProduct } from '../services/productService.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { showProductFormModal } from '../components/productFormModal.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatPrice } from '../lib/format.js';
import { errorState, paginationHTML, stockBadge } from '../lib/ui.js';

export const template = `
  <div class="max-w-7xl mx-auto">
    <!-- Header -->
    <div class="flex flex-wrap items-center justify-between gap-y-3 mb-6">
      <div>
        <h1 class="text-2xl font-bold text-white">Products</h1>
        <p id="products-count" class="text-sm text-gray-400 mt-0.5"></p>
      </div>
      <button id="add-product-btn"
        class="bg-red-500 hover:bg-red-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 shadow-sm">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4"/>
        </svg>
        Add Product
      </button>
    </div>

    <!-- Filters -->
    <div class="bg-gray-800 rounded-2xl border border-gray-700 p-4 mb-5 flex flex-wrap gap-3 shadow-sm">
      <div class="relative flex-1 min-w-52">
        <svg class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0"/>
        </svg>
        <input id="search-input" type="text" placeholder="Search by name, description or category..."
          class="w-full pl-9 pr-3 py-2 border border-gray-600 rounded-xl text-sm bg-gray-700 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all" />
      </div>
    </div>

    <!-- Grid -->
    <div id="products-grid"></div>

    <!-- Pagination -->
    <div id="pagination" class="flex items-center justify-between mt-5"></div>
  </div>
`;

const CATEGORY_COLORS = {
  Electronics: 'bg-blue-500/10 text-blue-400',
  Clothing:    'bg-pink-500/10 text-pink-400',
  Books:       'bg-amber-500/10 text-amber-400',
  Home:        'bg-emerald-500/10 text-emerald-400',
};
const PLACEHOLDER = 'https://placehold.co/400x300?text=No+Image';

function productCard(p) {
  const id = escapeHtml(p.id);
  const catCls = CATEGORY_COLORS[p.categoryName] || 'bg-gray-700 text-gray-400';
  return `
    <div class="bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 group">
      <div class="relative overflow-hidden bg-gray-700 cursor-pointer" data-navigate="/products/${id}">
        <img src="${escapeHtml(p.image || PLACEHOLDER)}" alt="${escapeHtml(p.name)}"
          class="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-300" />
        <div class="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button data-action="edit" data-id="${id}"
            class="bg-gray-800 text-gray-200 hover:bg-red-500 hover:text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shadow-sm">
            Edit
          </button>
          <button data-action="delete" data-id="${id}"
            class="bg-gray-800 text-gray-200 hover:bg-red-600 hover:text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shadow-sm">
            Delete
          </button>
        </div>
      </div>
      <div class="p-4">
        ${p.categoryName ? `<span class="inline-block text-xs font-medium px-2 py-0.5 rounded-full ${catCls} mb-2">${escapeHtml(p.categoryName)}</span>` : ''}
        <h3 class="font-semibold text-white text-sm line-clamp-1 leading-snug mb-3 cursor-pointer hover:text-red-500 transition-colors"
            data-navigate="/products/${id}">${escapeHtml(p.name)}</h3>
        <div class="flex items-center justify-between">
          <span class="text-lg font-bold text-white">${formatPrice(p.price)}</span>
          ${stockBadge(p.stock)}
        </div>
      </div>
    </div>`;
}

const EMPTY_HTML = `
  <div class="bg-gray-800 rounded-2xl border border-gray-700 p-16 text-center shadow-sm">
    <svg class="w-10 h-10 text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/>
    </svg>
    <p class="text-gray-400 font-medium">No products found</p>
    <p class="text-gray-500 text-sm mt-1">Try a different search, or add a product.</p>
  </div>`;

export async function init() {
  const PAGE_SIZE = 12;
  const gridEl = document.getElementById('products-grid');
  const paginationEl = document.getElementById('pagination');
  const countEl = document.getElementById('products-count');

  let allProducts = [];
  try {
    allProducts = await getAll();
  } catch (err) {
    gridEl.innerHTML = `<div class="bg-gray-800 rounded-2xl border border-gray-700 shadow-sm">${errorState('Failed to load products', err.message)}</div>`;
    return;
  }
  let searchQuery = '';
  let currentPage = 1;

  function getFiltered() {
    const q = searchQuery.toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter((p) =>
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      (p.categoryName ?? '').toLowerCase().includes(q));
  }

  function renderGrid() {
    const filtered = getFiltered();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    currentPage = Math.min(currentPage, totalPages);
    const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    countEl.textContent = `${allProducts.length} product${allProducts.length !== 1 ? 's' : ''}`;
    gridEl.innerHTML = paginated.length === 0
      ? EMPTY_HTML
      : `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">${paginated.map(productCard).join('')}</div>`;
    paginationEl.innerHTML = filtered.length === 0
      ? ''
      : paginationHTML({ page: currentPage, totalPages, total: filtered.length, pageSize: PAGE_SIZE, noun: 'product' });
  }

  function openEditor(product = null) {
    showProductFormModal({
      product,
      onSave: async (data) => {
        if (product) {
          const updated = await updateProduct(product, data);
          allProducts = allProducts.map((p) => (p.id === updated.id ? updated : p));
          showToast('Product updated', 'success');
        } else {
          const created = await createProduct(data);
          allProducts = [created, ...allProducts];
          currentPage = 1;
          showToast('Product created', 'success');
        }
        renderGrid();
      },
    });
  }

  // Listeners are attached once; the markup inside is re-rendered freely.
  gridEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (btn) {
      const product = allProducts.find((p) => p.id === btn.dataset.id);
      if (!product) return;
      if (btn.dataset.action === 'edit') openEditor(product);
      if (btn.dataset.action === 'delete') {
        showModal({
          title: 'Delete Product',
          message: `Delete "${product.name}"? It is removed from the store, carts and stock. This cannot be undone.`,
          onConfirm: async () => {
            try {
              await deleteProduct(product.id);
              allProducts = allProducts.filter((p) => p.id !== product.id);
              renderGrid();
              showToast('Product deleted', 'success');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      }
      return;
    }
    const navEl = e.target.closest('[data-navigate]');
    if (navEl) navigate(navEl.dataset.navigate);
  });

  paginationEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.page);
    renderGrid();
  });

  document.getElementById('add-product-btn').addEventListener('click', () => openEditor());

  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    currentPage = 1;
    renderGrid();
  });

  renderGrid();
}
