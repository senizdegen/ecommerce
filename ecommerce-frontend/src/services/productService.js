import { api, ApiError } from '../core/api.js';

function normalize(p) {
  const availableQuantity = p.available_quantity ?? 0;
  return {
    id: p.uid,
    name: p.name,
    description: p.description ?? '',
    price: Number(p.price),
    availableQuantity,
    inStock: availableQuantity > 0,
    categoryUid: p.category_uid ?? null,
    categoryName: p.category_name ?? null,
    image: p.image_url ?? null,
    createdAt: p.created_at ?? null,
  };
}

export async function getAll({ query, categoryUid } = {}) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (categoryUid) params.set('category_uid', categoryUid);
  const qs = params.toString();
  return (await api('feed', `/products${qs ? `?${qs}` : ''}`)).map(normalize);
}

export async function getByIds(ids) {
  if (ids.length === 0) return [];
  return (await api('feed', `/products?ids=${ids.map(encodeURIComponent).join(',')}`)).map(normalize);
}

/** Returns null when the product does not exist (or the id is malformed). */
export async function getById(id) {
  try {
    return normalize(await api('feed', `/products/${encodeURIComponent(id)}`));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }
}

/** Categories that currently have products, with counts. */
export async function getCategories() {
  const categories = await api('feed', '/categories');
  return categories.map((c) => ({ uid: c.uid, name: c.name, productCount: c.product_count }));
}
