import { getCategories } from '../services/productService.js';
import { escapeHtml } from '../lib/format.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * Create / edit product dialog.
 * `onSave(data)` is awaited; if it throws, its message is shown and the dialog stays open.
 * data = { name, price, description, categoryUid, image, removeImage, stock }
 */
export async function showProductFormModal({ product = null, onSave }) {
  const isEdit = product !== null;
  const container = document.getElementById('modal-container');
  if (!container) return;

  let categories = [];
  try {
    categories = await getCategories();
  } catch {
    categories = [];
  }

  const inputCls = 'w-full border border-gray-600 rounded-xl px-3 py-2.5 text-sm bg-gray-700 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all';
  const labelCls = 'block text-sm font-medium text-gray-300 mb-1.5';

  const categoryOptions = `<option value="">No category</option>` + categories.map((cat) => `
    <option value="${escapeHtml(cat.uid)}" ${product?.categoryUid === cat.uid ? 'selected' : ''}>${escapeHtml(cat.name)}</option>
  `).join('');

  container.innerHTML = `
    <div id="pf-overlay" class="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div class="bg-gray-800 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-gray-700 w-full sm:max-w-lg max-h-[92vh] flex flex-col" role="dialog" aria-modal="true">

        <div class="flex items-center justify-between px-5 py-4 border-b border-gray-700 flex-shrink-0">
          <h2 class="text-base font-bold text-white">${isEdit ? 'Edit Product' : 'Add Product'}</h2>
          <button id="pf-close" class="text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-gray-700 transition-colors" aria-label="Close">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <div class="overflow-y-auto flex-1 px-5 py-5">
          <form id="product-form" class="space-y-4" novalidate>
            <div>
              <label class="${labelCls}" for="pf-name">Product Name</label>
              <input type="text" id="pf-name" maxlength="200" value="${escapeHtml(product?.name)}"
                class="${inputCls}" placeholder="e.g. Wireless Headphones" />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="${labelCls}" for="pf-price">Price ($)</label>
                <input type="number" id="pf-price" value="${product ? product.price.toFixed(2) : ''}" min="0.01" step="0.01"
                  class="${inputCls}" placeholder="0.00" />
              </div>
              <div>
                <label class="${labelCls}" for="pf-stock">Available Quantity</label>
                <input type="number" id="pf-stock" min="0" step="1" value="${product?.stock ?? ''}"
                  class="${inputCls}" placeholder="0" />
              </div>
            </div>

            <div>
              <label class="${labelCls}" for="pf-category">Category</label>
              <select id="pf-category" class="${inputCls} cursor-pointer">${categoryOptions}</select>
            </div>

            <div>
              <label class="${labelCls}" for="pf-description">Description</label>
              <textarea id="pf-description" rows="3" maxlength="5000"
                class="${inputCls} resize-none" placeholder="Product description...">${escapeHtml(product?.description)}</textarea>
            </div>

            <div>
              <label class="${labelCls}" for="pf-image">Product Image</label>
              <div id="pf-preview-wrap" class="${product?.image ? '' : 'hidden'} mb-2 rounded-xl overflow-hidden bg-gray-900 border border-gray-600">
                <img id="pf-image-preview" src="${escapeHtml(product?.image)}" alt="Preview" class="w-full h-36 object-contain" />
              </div>
              <input type="file" id="pf-image" accept="${IMAGE_TYPES.join(',')}"
                class="w-full text-sm text-gray-400 border border-gray-600 rounded-xl bg-gray-700
                  file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0
                  file:bg-red-500 file:text-white file:text-xs file:font-semibold
                  hover:file:bg-red-600 file:cursor-pointer cursor-pointer transition-all" />
              <p class="text-xs text-gray-500 mt-1.5">
                ${isEdit ? 'Leave empty to keep the current image.' : 'Optional.'} JPEG, PNG, WebP or GIF, up to 5 MB.
              </p>
              ${product?.image ? `
                <label class="mt-2 flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
                  <input type="checkbox" id="pf-remove-image" class="accent-red-500" /> Remove current image
                </label>` : ''}
            </div>

            <p id="pf-error" class="hidden text-sm text-red-400"></p>
          </form>
        </div>

        <div class="flex gap-3 px-5 py-4 border-t border-gray-700 flex-shrink-0">
          <button type="button" id="pf-cancel"
            class="flex-1 px-4 py-2.5 border border-gray-600 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-700 hover:text-white transition-colors">
            Cancel
          </button>
          <button type="submit" form="product-form" id="pf-submit"
            class="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm disabled:opacity-60">
            ${isEdit ? 'Save Changes' : 'Create Product'}
          </button>
        </div>
      </div>
    </div>
  `;

  const $ = (id) => document.getElementById(id);
  let previewUrl = null;
  let saving = false;

  const close = () => {
    if (saving) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    container.innerHTML = '';
  };
  const showError = (message) => {
    $('pf-error').textContent = message;
    $('pf-error').classList.remove('hidden');
  };

  $('pf-close').addEventListener('click', close);
  $('pf-cancel').addEventListener('click', close);
  $('pf-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'pf-overlay') close();
  });

  $('pf-image').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (file) {
      previewUrl = URL.createObjectURL(file);
      $('pf-image-preview').src = previewUrl;
      $('pf-preview-wrap').classList.remove('hidden');
    } else if (product?.image) {
      $('pf-image-preview').src = product.image;
    } else {
      $('pf-preview-wrap').classList.add('hidden');
    }
  });

  $('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('pf-error').classList.add('hidden');

    const name = $('pf-name').value.trim();
    const priceRaw = $('pf-price').value.trim();
    const stockRaw = $('pf-stock').value.trim();
    const image = $('pf-image').files[0] || null;

    if (!name) return showError('Product name is required.');
    if (!/^\d+(\.\d{1,2})?$/.test(priceRaw) || Number(priceRaw) <= 0) {
      return showError('Price must be a positive amount with at most 2 decimals.');
    }
    if (!/^\d+$/.test(stockRaw)) return showError('Available quantity must be a whole number (0 or more).');
    if (image && !IMAGE_TYPES.includes(image.type)) return showError('Image must be JPEG, PNG, WebP or GIF.');
    if (image && image.size > MAX_IMAGE_BYTES) return showError('Image must be 5 MB or smaller.');

    const submit = $('pf-submit');
    saving = true;
    submit.disabled = true;
    try {
      await onSave({
        name,
        price: Number(priceRaw).toFixed(2),
        description: $('pf-description').value.trim(),
        categoryUid: $('pf-category').value || null,
        image,
        removeImage: $('pf-remove-image')?.checked ?? false,
        stock: Number.parseInt(stockRaw, 10),
      });
      saving = false;
      close();
    } catch (err) {
      saving = false;
      submit.disabled = false;
      showError(err.message || 'Could not save the product.');
    }
  });
}
