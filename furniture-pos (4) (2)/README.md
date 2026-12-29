# Furniture e-commerce + POS online orders

- `backend/`: Django + DRF. `pos` app (categories, products, images, variations, stock, sales, site settings) and `website` app (public API, online orders, POS order endpoints).
- `frontend/`: React + Vite + Tailwind + React Router + Axios storefront, plus the POS online-orders dashboard at `/admin/orders`.

## Run locally

```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo          # demo data + admin user (admin / admin12345). Change that password.
python manage.py runserver

cd frontend
npm install
npm run dev                         # http://localhost:5173 (proxies /api and /media to :8000)
```

Run tests: `cd backend && python manage.py test`

Upgrading an existing database: `python manage.py migrate` (adds walk-in sales fields and sale line items).

## Production

- Set `DATABASE_URL=postgres://user:pass@host:5432/db` (PostgreSQL). Without it, SQLite is used.
- Set `DJANGO_DEBUG=0`, `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`.
- Frontend: `VITE_API_URL=https://your-api/api npm run build`, serve `dist/`.
- Serve `/media/` (product images) from your web server or object storage.

## Day-to-day: the POS dashboard

Sign in at `/admin/login` (demo user `admin` / `admin12345`; change it). Sections:

- **Point of sale** (`/admin/pos`): the till for walk-in customers. Search by name, or scan/type a SKU and press Enter to add it straight away; tap tiles to add items (items with colour/size ask for the option first); set quantities; apply a discount (KES or %); take cash (shows change due), M-Pesa, card, bank or other; optionally record the customer and a note. Completing the sale deducts stock immediately and shows a printable receipt (80 mm thermal or A4 via the browser's print dialog). Prices always come from the database; the cashier can only discount. A double tap cannot record the sale twice. M-Pesa and card payments are **recorded, not collected**: confirm the payment on your phone/terminal first.
- **Sales** (`/admin/sales`): daily totals (walk-in vs online, by payment method, discounts, voids), searchable history, reprint any receipt, and **void** a walk-in sale (reason required; stock is returned). Online sales appear here once an online order is marked completed, and are managed from Online orders.
- **Products** (`/admin/products`): search and filter, add, edit, hide/show, delete. The form covers name, SKU, category, price, stock, descriptions, dimensions, material, photos (upload several, choose the main one) and options (colour / size / material with optional price change). Changes appear on the website immediately. A product that is on past orders cannot be deleted: hide it instead. Stock edits are logged as adjustments.
- **Categories**: create, edit, reorder, hide, delete (blocked while a category still has products).
- **Settings**: admin WhatsApp number, contact details, delivery fee, free-delivery threshold.
- **Online orders**: described below.

Django admin (`/admin/` on the backend) is still available for anything else, including the stock movement log and notification logs.

Replace the generated placeholder images and the hero photo (`Home.jsx`, `HERO`) with real photography.

## Order flow

1. Checkout posts to `POST /api/website/orders/`. The server re-prices every line from the database, checks stock, and saves a **pending** order. A per-attempt idempotency key makes double clicks safe.
2. The confirmation page shows a **click-to-chat** WhatsApp button with the pre-filled order message. The shop only receives it if the customer taps it and sends. The API reports `delivered: false` and the log records `link_generated`, never "sent".
3. Admin signs in at `/admin/orders`: confirm (stock is deducted then, and re-checked), process, mark ready, complete (creates a Sale), or cancel (returns stock). New pending orders raise a badge, polled every 15 s.

## API

Public: `GET /api/website/products/` (`search, category, min_price, max_price, ordering=price|-price|popular|newest, featured, in_stock, page`), `GET /api/website/products/{id}/`, `GET /api/website/categories/`, `GET /api/website/settings/`, `POST /api/website/cart/quote/`, `POST /api/website/orders/`, `GET /api/website/orders/{key}/` (receipt, needs the secret key).

Staff token required: `POST /api/pos/auth/login/`, `GET /api/pos/website-orders/` (+ `?status=`, `?search=`), `GET /api/pos/website-orders/{id}/`, `PATCH /api/pos/website-orders/{id}/status/`, `GET /api/pos/website-orders/summary/`, CRUD `/api/pos/categories/`, `POST /api/pos/sales/`, `GET /api/pos/sales/` (+ `?search=`, `source`, `status`, `payment_method`, `date_from`, `date_to`), `GET /api/pos/sales/{id}/`, `POST /api/pos/sales/{id}/void/`, `GET /api/pos/sales/summary/?date=`, CRUD `/api/pos/products/` (+ `POST .../images/`, `PATCH|DELETE .../images/{id}/`), `GET|PATCH /api/pos/settings/`.

## Using this with another POS

This project includes its own POS core and dashboard. To use an existing POS instead, replace the models in `pos/models.py` with yours (or point `website/services.py` and `serializers.py` at them): the fields used are name, sku, category, price, stock quantity, active flag, images and options.

## Not included (decide before launch)

- Automated WhatsApp sending (Cloud API). Chosen: click-to-chat only. `record_whatsapp_link` in `website/services.py` is where a Cloud API call and a `sent`/`failed` log entry would go.
- Taking M-Pesa/card payments inside the system (the till only records them), cash-drawer/shift reports, multiple tills with separate cashier logins beyond staff accounts, email notifications, online payments, rate limiting behind a proxy beyond DRF throttles.

## Pricing types and quotes
Each product has a pricing type (set in Admin > Products):
- **Fixed price**: added to the cart and ordered online as before.
- **Starting from**: shows "From KES x". Customers request a quote; it cannot be added to the cart.
- **Get a quote**: shows no price. Customers request a quote.

The server refuses quote-only products in carts, online orders and till sales. Quote requests arrive in Admin > Quote requests, where you set status, your quoted price and notes. After pulling this update run `python manage.py migrate`.

## Order status messages
Each time you change an online order's status (confirmed, processing, ready, completed, cancelled), the order screen shows a ready-written WhatsApp message for the customer with a "Send update on WhatsApp" button. You can edit the text first. Messages are not sent automatically: this system uses click-to-chat, so the customer receives it only when you press send in WhatsApp. Fully automatic sending would need the WhatsApp Business API (a Meta business account and approved message templates).
