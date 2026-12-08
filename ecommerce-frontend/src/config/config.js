// Base URLs of each API router. Override with VITE_API_* at build time (see .env.example).
const env = import.meta.env;

export const config = {
  APP_NAME: 'Shopify',
  API: {
    auth: env.VITE_API_AUTH ?? 'http://localhost:18001/api/v1/auth',
    users: env.VITE_API_USERS ?? 'http://localhost:18002/api/v1/users',
    products: env.VITE_API_PRODUCTS ?? 'http://localhost:18003/api/v1/products',
    cart: env.VITE_API_CART ?? 'http://localhost:18005/api/v1/cart',
    orders: env.VITE_API_ORDERS ?? 'http://localhost:18006/api/v1/orders',
    feed: env.VITE_API_FEED ?? 'http://localhost:18007/api/v1/feed',
  },
};
