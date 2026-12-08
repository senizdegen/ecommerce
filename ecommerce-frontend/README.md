# E-Commerce Frontend

Customer-facing frontend for browsing products, managing the cart and wishlist, and placing orders.

Built with **Vite** + **Vanilla JS** + **Tailwind CSS**.

## Running

The easiest way is the full stack from the repository root (`docker compose up -d --build`),
which serves this app at http://localhost:18100.

For development with hot reload (backend still running in Docker):

```bash
npm install
npm run dev        # http://localhost:3000
```

## Configuration

API base URLs are read from `VITE_API_*` variables at build time; the defaults in
`src/config/config.js` match the Docker Compose ports. To override them, copy `.env.example`
to `.env` and edit it.

| Variable | Default |
|----------|---------|
| `VITE_API_AUTH` | http://localhost:18001/api/v1/auth |
| `VITE_API_USERS` | http://localhost:18002/api/v1/users |
| `VITE_API_PRODUCTS` | http://localhost:18003/api/v1/products |
| `VITE_API_CART` | http://localhost:18005/api/v1/cart |
| `VITE_API_ORDERS` | http://localhost:18006/api/v1/orders |
| `VITE_API_FEED` | http://localhost:18007/api/v1/feed |

## Features

- Product listing with search and category filters (served by the Feed service)
- Product details with live stock
- Cart with stock limits, checkout and order history (pending orders can be cancelled)
- Wishlist (stored per user in the browser)
- Profile editing and password change
- Sessions refresh automatically; when a session really ends, the user is sent to the login page
  and brought back to the page they were on

## Project Structure

```
src/
├── config/        # API base URLs
├── core/          # router, event bus, session + API client (token refresh)
├── lib/           # formatting/escaping helpers, shared product actions
├── services/      # one module per backend service
├── pages-js/      # pages
├── components/    # navbar, footer, cards, toast, modal
├── main.js        # entry point
└── style.css      # Tailwind styles
```

All API calls go through `core/api.js`, which attaches the access token, refreshes it when it
is about to expire (one refresh shared by concurrent requests), and turns error responses into
readable messages. Values from the API are always passed through `escapeHtml` before rendering.

## Build

```bash
npm run build
npm run preview
```
