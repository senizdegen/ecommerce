// The products service is the source of truth for the catalog; stock lives in inventory.
import { api, ApiError } from '../core/api.js';

function normalize(p, stock = null) {
  return {
    id: p.uid,
    name: p.name,
    description: p.description ?? '',
    price: Number(p.price),
    image: p.image_url ?? null,
    categoryUid: p.category_uid ?? null,
    categoryName: p.category?.name ?? null,
    createdAt: p.created_at ?? null,
    stock, // available quantity, null while unknown
  };
}

const path = (id) => `/${encodeURIComponent(id)}`;

export async function getAll() {
  const [products, feed] = await Promise.all([
    api('products', '/'),
    // The feed carries stock for every product in one request.
    api('feed', '/products').catch(() => []),
  ]);
  const stock = new Map(feed.map((p) => [p.uid, p.available_quantity]));
  return products.map((p) => normalize(p, stock.get(p.uid) ?? null));
}

/** Returns null when the product does not exist. */
export async function getById(id) {
  let product;
  try {
    product = await api('products', path(id));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }
  const inventory = await api('inventory', path(id)).catch(() => null);
  return normalize(product, inventory?.available_quantity ?? null);
}

export async function createProduct({ name, price, description, categoryUid, image, stock }) {
  const form = new FormData();
  form.append('name', name);
  form.append('price', price);
  form.append('description', description);
  form.append('available_quantity', String(stock));
  if (categoryUid) form.append('category_uid', categoryUid);
  if (image) form.append('image', image);
  return normalize(await api('products', '/', { method: 'POST', form, auth: true }), stock);
}

/**
 * Apply the changed fields of `changes` to `product`:
 *   name, price, description, categoryUid (null = no category), image (File),
 *   removeImage (bool), stock (int).
 */
export async function updateProduct(product, changes) {
  const form = new FormData();
  if (changes.name !== product.name) form.append('name', changes.name);
  if (Number(changes.price) !== product.price) form.append('price', changes.price);
  if (changes.description !== product.description) form.append('description', changes.description);
  if (changes.categoryUid !== product.categoryUid) {
    if (changes.categoryUid) form.append('category_uid', changes.categoryUid);
    else form.append('clear_category', 'true');
  }
  if (changes.image) form.append('image', changes.image);
  else if (changes.removeImage) form.append('remove_image', 'true');

  let updated = product;
  if ([...form.keys()].length > 0) {
    updated = normalize(await api('products', path(product.id), { method: 'PATCH', form, auth: true }), product.stock);
  }
  if (changes.stock !== product.stock) {
    updated = { ...updated, stock: await setStock(product.id, changes.stock) };
  }
  return updated;
}

export async function deleteProduct(id) {
  await api('products', path(id), { method: 'DELETE', auth: true });
}

/** Set the available quantity; returns the stored value. */
export async function setStock(id, quantity) {
  const data = await api('inventory', `${path(id)}/stock`, {
    method: 'PUT',
    body: { available_quantity: quantity },
    auth: true,
  });
  return data.available_quantity;
}

// ------------------------------------------------------------ categories

export async function getCategories() {
  const categories = await api('products', '/categories');
  return categories
    .map((c) => ({ uid: c.uid, name: c.name, description: c.description ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createCategory({ name, description }) {
  return api('products', '/categories', { method: 'POST', body: { name, description: description || null }, auth: true });
}

export async function updateCategory(uid, { name, description }) {
  return api('products', `/categories/${encodeURIComponent(uid)}`, {
    method: 'PATCH',
    body: { name, description: description || null },
    auth: true,
  });
}

export async function deleteCategory(uid) {
  await api('products', `/categories/${encodeURIComponent(uid)}`, { method: 'DELETE', auth: true });
}
