# E-Commerce Admin Panel

Admin dashboard for managing products, categories, stock, orders and customers.

Built with **Vite** + **Vanilla JS** + **Tailwind CSS** (charts by Chart.js).

## Running

The easiest way is the full stack from the repository root (`docker compose up -d --build`),
which serves this app at http://localhost:18101. Sign in with `admin@example.com` / `admin12345`.
Only accounts with admin rights can sign in.

For development with hot reload (backend still running in Docker):

```bash
npm install
npm run dev        # http://localhost:3001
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
| `VITE_API_INVENTORY` | http://localhost:18004/api/v1/inventory |
| `VITE_API_ORDERS` | http://localhost:18006/api/v1/orders |
| `VITE_API_FEED` | http://localhost:18007/api/v1/feed |

## Features

- Dashboard: revenue, orders, customers and products, monthly charts for the last 12 months,
  best sellers and recent orders (all computed from real orders; cancelled orders are not revenue)
- Products: create, edit (including stock, category and image) and delete
- Categories: create, rename, delete (only when no products use them)
- Orders: filter by status, view details, move through `PENDING → PAID → SHIPPED → DELIVERED`
  or cancel (stock is returned)
- Customers: view order history and spend, edit names, email and admin rights, delete accounts
- Sessions refresh automatically; if admin rights are revoked the session ends

## Project Structure

```
src/
├── config/        # API base URLs
├── core/          # router, event bus, theme, session + API client (token refresh)
├── lib/           # formatting/escaping and shared render helpers
├── services/      # auth, products (+ categories, stock), customers, orders
├── pages/         # admin pages
├── components/    # sidebar, modal, product form, toast
├── main.js        # entry point
└── style.css      # Tailwind styles
```

## Build

```bash
npm run build
npm run preview
```
