import { getAll, getCategories, createCategory, updateCategory, deleteCategory } from '../services/productService.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { escapeHtml } from '../lib/format.js';
import { errorState } from '../lib/ui.js';

export const template = `
  <div class="max-w-4xl mx-auto">
    <div class="flex flex-wrap items-center justify-between gap-y-3 mb-6">
      <div>
        <h1 class="text-2xl font-bold text-white">Categories</h1>
        <p id="categories-count" class="text-sm text-gray-400 mt-0.5"></p>
      </div>
      <button id="add-category-btn"
        class="bg-red-500 hover:bg-red-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 shadow-sm">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4"/>
        </svg>
        Add Category
      </button>
    </div>

    <div class="bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden shadow-sm">
      <div id="categories-list">
        <div class="flex items-center justify-center py-16">
          <div class="animate-spin w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full"></div>
        </div>
      </div>
    </div>
  </div>
`;

const INPUT_CLS = 'w-full border border-gray-600 rounded-xl px-3 py-2.5 text-sm bg-gray-700 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all';

/** Create / rename dialog. `onSave` is awaited; errors keep the dialog open. */
function showCategoryForm({ category = null, onSave }) {
  const container = document.getElementById('modal-container');
  container.innerHTML = `
    <div id="cf-overlay" class="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form id="cf-form" class="bg-gray-800 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-gray-700 w-full sm:max-w-md p-5 space-y-4" novalidate>
        <h2 class="text-base font-bold text-white">${category ? 'Edit Category' : 'Add Category'}</h2>
        <div>
          <label class="block text-sm font-medium text-gray-300 mb-1.5" for="cf-name">Name</label>
          <input id="cf-name" type="text" maxlength="60" value="${escapeHtml(category?.name)}" class="${INPUT_CLS}" placeholder="e.g. Electronics" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-300 mb-1.5" for="cf-description">Description <span class="text-gray-500">(optional)</span></label>
          <textarea id="cf-description" rows="2" maxlength="500" class="${INPUT_CLS} resize-none">${escapeHtml(category?.description)}</textarea>
        </div>
        <p id="cf-error" class="hidden text-sm text-red-400"></p>
        <div class="flex gap-3 pt-1">
          <button type="button" id="cf-cancel"
            class="flex-1 px-4 py-2.5 border border-gray-600 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-700 hover:text-white transition-colors">Cancel</button>
          <button type="submit" id="cf-submit"
            class="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-60">
            ${category ? 'Save Changes' : 'Create Category'}
          </button>
        </div>
      </form>
    </div>`;

  const $ = (id) => document.getElementById(id);
  let saving = false;
  const close = () => { if (!saving) container.innerHTML = ''; };
  $('cf-cancel').addEventListener('click', close);
  $('cf-overlay').addEventListener('click', (e) => { if (e.target.id === 'cf-overlay') close(); });
  $('cf-name').focus();

  $('cf-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('cf-name').value.trim();
    const description = $('cf-description').value.trim();
    if (!name) {
      $('cf-error').textContent = 'Name is required.';
      $('cf-error').classList.remove('hidden');
      return;
    }
    saving = true;
    $('cf-submit').disabled = true;
    try {
      await onSave({ name, description });
      saving = false;
      close();
    } catch (err) {
      saving = false;
      $('cf-submit').disabled = false;
      $('cf-error').textContent = err.message;
      $('cf-error').classList.remove('hidden');
    }
  });
}

export async function init() {
  const listEl = document.getElementById('categories-list');
  let categories = [];
  let counts = new Map();

  async function load() {
    const [cats, products] = await Promise.all([getCategories(), getAll()]);
    categories = cats;
    counts = new Map();
    for (const p of products) {
      if (p.categoryUid) counts.set(p.categoryUid, (counts.get(p.categoryUid) ?? 0) + 1);
    }
  }

  function render() {
    document.getElementById('categories-count').textContent =
      `${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}`;
    if (categories.length === 0) {
      listEl.innerHTML = '<div class="p-16 text-center text-gray-400 text-sm">No categories yet. Add one to group your products.</div>';
      return;
    }
    listEl.innerHTML = `
      <ul class="divide-y divide-gray-700/50">
        ${categories.map((c) => {
          const count = counts.get(c.uid) ?? 0;
          return `
            <li class="px-5 py-4 flex items-center gap-4">
              <div class="flex-1 min-w-0">
                <p class="font-semibold text-white truncate">${escapeHtml(c.name)}</p>
                ${c.description ? `<p class="text-xs text-gray-400 truncate mt-0.5">${escapeHtml(c.description)}</p>` : ''}
              </div>
              <span class="text-xs text-gray-400 flex-shrink-0">${count} product${count !== 1 ? 's' : ''}</span>
              <div class="flex gap-1 flex-shrink-0">
                <button data-action="edit" data-uid="${escapeHtml(c.uid)}"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-300 hover:bg-gray-700 transition-colors">Edit</button>
                <button data-action="delete" data-uid="${escapeHtml(c.uid)}" ${count > 0 ? 'disabled title="Move or delete its products first"' : ''}
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent">Delete</button>
              </div>
            </li>`;
        }).join('')}
      </ul>`;
  }

  /** Refresh after a change. The change itself already succeeded, so only warn on failure. */
  async function reload() {
    try {
      await load();
      render();
    } catch {
      showToast('Saved, but the list could not be refreshed. Reload the page.', 'error');
    }
  }

  try {
    await load();
  } catch (err) {
    listEl.innerHTML = errorState('Failed to load categories', err.message);
    return;
  }
  render();

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const category = categories.find((c) => c.uid === btn.dataset.uid);
    if (!category) return;

    if (btn.dataset.action === 'edit') {
      showCategoryForm({
        category,
        onSave: async (data) => {
          await updateCategory(category.uid, data);
          showToast('Category updated', 'success');
          await reload();
        },
      });
    } else if (btn.dataset.action === 'delete') {
      showModal({
        title: 'Delete Category',
        message: `Delete the category "${category.name}"?`,
        onConfirm: async () => {
          try {
            await deleteCategory(category.uid);
            showToast('Category deleted', 'success');
            await reload();
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    }
  });

  document.getElementById('add-category-btn').addEventListener('click', () => {
    showCategoryForm({
      onSave: async (data) => {
        await createCategory(data);
        showToast('Category created', 'success');
        await reload();
      },
    });
  });
}
