"""Order creation, status transitions and the WhatsApp click-to-chat link."""
import re
from decimal import Decimal
from urllib.parse import quote

from django.db import IntegrityError, transaction
from django.db.models import F

from pos.models import Product, ProductOption, Sale, SaleItem, SiteSettings, StockMovement

from .models import NotificationLog, OnlineOrder, OnlineOrderItem


class OrderError(Exception):
    """Raised for problems the customer should see (stock, inactive product, ...)."""

    def __init__(self, message, code="invalid_order", details=None):
        super().__init__(message)
        self.message, self.code, self.details = message, code, details or {}


# ---------- phone numbers ----------

def normalize_ke_phone(raw):
    """Return digits-only international Kenyan number (2547XXXXXXXX), or None."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("254") and len(digits) == 12:
        pass
    elif digits.startswith("0") and len(digits) == 10:
        digits = "254" + digits[1:]
    elif len(digits) == 9 and digits[0] in "17":
        digits = "254" + digits
    else:
        return None
    return digits if digits[3] in "17" else None


# ---------- pricing ----------

def unit_price(product, selected):
    """Server-side price: base price plus the price_delta of each chosen option."""
    price = product.price
    for opt in selected:
        price += opt.price_delta
    return price


def resolve_options(product, selection):
    """Map {'colour': 'Grey'} to active ProductOption rows; reject anything invalid."""
    selection = selection or {}
    options = list(product.options.filter(is_active=True))
    by_kind = {}
    for o in options:
        by_kind.setdefault(o.kind, {})[o.value] = o
    chosen = []
    for kind, values in by_kind.items():
        value = selection.get(kind)
        if value is None:
            raise OrderError(
                f"Please choose a {kind} for {product.name}.",
                code="variation_required", details={"product_id": product.id, "kind": kind},
            )
        if value not in values:
            raise OrderError(
                f"'{value}' is not an available {kind} for {product.name}.",
                code="variation_invalid", details={"product_id": product.id, "kind": kind},
            )
        chosen.append(values[value])
    unknown = set(selection) - set(by_kind)
    if unknown:
        raise OrderError(
            f"Unsupported option(s) for {product.name}: {', '.join(sorted(unknown))}.",
            code="variation_invalid", details={"product_id": product.id},
        )
    return chosen


def delivery_fee_for(subtotal, method, settings_obj):
    if method == OnlineOrder.COLLECTION:
        return Decimal("0")
    threshold = settings_obj.free_delivery_threshold
    if threshold is not None and subtotal >= threshold:
        return Decimal("0")
    return settings_obj.delivery_fee


def quote_cart(lines, method):
    """Price a cart from the DB only. Used by the cart preview and by order creation.

    lines: list of {"product_id": int, "quantity": int, "variations": dict}
    Returns (priced_lines, subtotal, delivery_fee, total). Raises OrderError.
    """
    settings_obj = SiteSettings.load()
    # Merge duplicate product+variation lines so stock is checked on the real total.
    priced, demand = [], {}
    products = {
        p.id: p for p in Product.objects.filter(
            id__in=[l["product_id"] for l in lines], is_active=True
        )
    }
    for line in lines:
        product = products.get(line["product_id"])
        if not product:
            raise OrderError(
                "One of the items is no longer available.",
                code="product_unavailable", details={"product_id": line["product_id"]},
            )
        if product.requires_quote:
            raise OrderError(
                f"{product.name} is priced on request. Please request a quote instead of ordering it online.",
                code="quote_only", details={"product_id": product.id},
            )
        chosen = resolve_options(product, line.get("variations"))
        price = unit_price(product, chosen)
        qty = line["quantity"]
        demand[product.id] = demand.get(product.id, 0) + qty
        priced.append({
            "product": product,
            "quantity": qty,
            "unit_price": price,
            "line_total": price * qty,
            "variations": {o.kind: o.value for o in chosen},
        })
    for pid, qty in demand.items():
        product = products[pid]
        available = product.available_quantity()
        if available is not None and qty > available:
            raise OrderError(
                f"Only {available} of {product.name} in stock.",
                code="insufficient_stock",
                details={"product_id": pid, "available": available},
            )
    subtotal = sum((l["line_total"] for l in priced), Decimal("0"))
    fee = delivery_fee_for(subtotal, method, settings_obj)
    return priced, subtotal, fee, subtotal + fee


# ---------- order creation ----------

@transaction.atomic
def create_order(data, lines):
    """Validate against the DB and save the order as a pending online order.

    Stock is NOT deducted here; that happens when an admin confirms the order.
    Returns (order, created). A repeated idempotency_key returns the original order.
    """
    key = data["idempotency_key"]
    existing = OnlineOrder.objects.filter(idempotency_key=key).first()
    if existing:
        return existing, False

    # Lock product rows so two simultaneous checkouts can't both pass the stock check.
    list(Product.objects.select_for_update().filter(id__in=[l["product_id"] for l in lines]))
    priced, subtotal, fee, total = quote_cart(lines, data["delivery_method"])

    try:
        with transaction.atomic():
            order = OnlineOrder.objects.create(
                order_id=f"TMP-{key.hex[:12]}",
                idempotency_key=key,
                customer_name=data["customer_name"],
                customer_phone=data["customer_phone"],
                customer_whatsapp=data["customer_whatsapp"],
                customer_email=data.get("customer_email", ""),
                delivery_location=data.get("delivery_location", ""),
                delivery_address=data.get("delivery_address", ""),
                delivery_method=data["delivery_method"],
                preferred_delivery_date=data.get("preferred_delivery_date"),
                subtotal=subtotal,
                delivery_fee=fee,
                total_amount=total,
                customer_notes=data.get("customer_notes", ""),
            )
    except IntegrityError:  # a concurrent request with the same key won the race
        return OnlineOrder.objects.get(idempotency_key=key), False

    order.order_id = f"ORD-{10000 + order.pk}"
    order.save(update_fields=["order_id"])
    OnlineOrderItem.objects.bulk_create([
        OnlineOrderItem(
            order=order,
            product=l["product"],
            product_name_snapshot=l["product"].name,
            product_price_snapshot=l["unit_price"],
            quantity=l["quantity"],
            selected_variations=l["variations"],
            subtotal=l["line_total"],
        )
        for l in priced
    ])
    record_whatsapp_link(order)
    return order, True


# ---------- WhatsApp (click-to-chat) ----------

def kes(amount):
    return f"KES {Decimal(amount):,.0f}"


def build_admin_message(order):
    lines = [
        "NEW FURNITURE ORDER", "",
        f"Order Number: #{order.order_id}", "",
        "Customer Details:",
        f"Name: {order.customer_name}",
        f"Phone: {order.customer_phone}",
        f"WhatsApp: {order.customer_whatsapp}",
    ]
    if order.delivery_method == OnlineOrder.COLLECTION:
        lines.append("Delivery: Shop collection")
    else:
        lines += [
            "Delivery: Home delivery",
            f"Delivery Location: {order.delivery_location}",
            f"Delivery Address: {order.delivery_address}",
        ]
    if order.preferred_delivery_date:
        lines.append(f"Preferred Date: {order.preferred_delivery_date:%d %b %Y}")
    lines += ["", "ORDER ITEMS:", ""]
    for i, item in enumerate(order.items.all(), 1):
        lines.append(f"{i}. {item.product_name_snapshot}")
        if item.selected_variations:
            opts = ", ".join(f"{k}: {v}" for k, v in item.selected_variations.items())
            lines.append(f"   Options: {opts}")
        lines += [f"   Quantity: {item.quantity}", f"   Price: {kes(item.product_price_snapshot)}", ""]
    lines += [
        f"Subtotal: {kes(order.subtotal)}",
        f"Delivery: {kes(order.delivery_fee)}",
        f"TOTAL: {kes(order.total_amount)}", "",
        f"Payment Status: {order.get_payment_status_display()}",
        f"Order Status: {order.get_order_status_display()}",
    ]
    if order.customer_notes:
        lines += ["", "Additional Instructions:", order.customer_notes]
    return "\n".join(lines)


def admin_whatsapp_url(order):
    number = re.sub(r"\D", "", SiteSettings.load().admin_whatsapp_number)
    return f"https://wa.me/{number}?text={quote(build_admin_message(order))}"


def customer_whatsapp_url(order, text=""):
    number = normalize_ke_phone(order.customer_whatsapp) or re.sub(r"\D", "", order.customer_whatsapp)
    url = f"https://wa.me/{number}"
    return f"{url}?text={quote(text)}" if text else url


def record_whatsapp_link(order):
    """Click-to-chat cannot confirm delivery, so the log says only that a link exists."""
    NotificationLog.objects.create(
        order=order,
        recipient=re.sub(r"\D", "", SiteSettings.load().admin_whatsapp_number),
        status=NotificationLog.LINK_GENERATED,
        detail="Click-to-chat link generated. The message reaches WhatsApp only if the "
               "customer taps it and presses send; this cannot be confirmed automatically.",
    )


# ---------- customer status updates ----------

def status_update_message(order):
    """Plain-text WhatsApp message telling the customer where their order stands. None for pending."""
    site = SiteSettings.load()
    shop = site.shop_name or "our shop"
    hi = f"Hello {order.customer_name.split()[0]}, this is {shop}."
    ref = order.order_id
    st = order.order_status
    delivery = order.delivery_method == OnlineOrder.DELIVERY
    if st == OnlineOrder.CONFIRMED:
        where = f"We will deliver to {order.delivery_location}." if delivery else "You can collect it from our shop."
        return f"{hi} Your order {ref} is confirmed. Total: KES {order.total_amount:,.0f}. {where} We will keep you updated."
    if st == OnlineOrder.PROCESSING:
        return f"{hi} Your order {ref} is now being prepared."
    if st == OnlineOrder.READY:
        if delivery:
            return f"{hi} Your order {ref} is ready for delivery to {order.delivery_location}. We will call you to arrange the delivery time."
        extra = f" {site.shop_address}." if site.shop_address else ""
        hours = f" Open {site.opening_hours}." if site.opening_hours else ""
        return f"{hi} Your order {ref} is ready for collection.{extra}{hours}"
    if st == OnlineOrder.COMPLETED:
        return f"{hi} Your order {ref} is complete. Thank you for shopping with us."
    if st == OnlineOrder.CANCELLED:
        call = f" or call {site.contact_phone}" if site.contact_phone else ""
        return f"{hi} Your order {ref} has been cancelled. If you have any questions, reply here{call}."
    return None


def record_status_notice(order):
    """Log that an update message was prepared. Click-to-chat cannot confirm it was sent."""
    if not status_update_message(order):
        return
    NotificationLog.objects.create(
        order=order, channel="whatsapp_customer_update",
        recipient=normalize_ke_phone(order.customer_whatsapp) or re.sub(r"\D", "", order.customer_whatsapp),
        status=NotificationLog.LINK_GENERATED,
        detail=f"Update for '{order.get_order_status_display()}' prepared for the customer. "
               "It reaches them only when staff press send in WhatsApp; this cannot be confirmed automatically.",
    )


# ---------- status workflow ----------

TRANSITIONS = {
    OnlineOrder.PENDING: {OnlineOrder.CONFIRMED, OnlineOrder.CANCELLED},
    OnlineOrder.CONFIRMED: {OnlineOrder.PROCESSING, OnlineOrder.CANCELLED},
    OnlineOrder.PROCESSING: {OnlineOrder.READY, OnlineOrder.CANCELLED},
    OnlineOrder.READY: {OnlineOrder.COMPLETED, OnlineOrder.CANCELLED},
    OnlineOrder.COMPLETED: set(),
    OnlineOrder.CANCELLED: set(),
}


def _deduct_stock(order):
    for item in order.items.select_related("product"):
        product = item.product
        if product is None or product.is_made_to_order:
            continue
        locked = Product.objects.select_for_update().get(pk=product.pk)
        if locked.stock_quantity < item.quantity:
            raise OrderError(
                f"Not enough stock for {item.product_name_snapshot}: "
                f"{max(locked.stock_quantity, 0)} left, order needs {item.quantity}.",
                code="insufficient_stock", details={"product_id": product.pk},
            )
        Product.objects.filter(pk=product.pk).update(stock_quantity=F("stock_quantity") - item.quantity)
        locked.refresh_from_db()
        StockMovement.objects.create(
            product=locked, change=-item.quantity, reason=StockMovement.ORDER_CONFIRMED,
            reference=order.order_id, balance_after=locked.stock_quantity,
        )
    order.stock_deducted = True


def _restore_stock(order):
    for item in order.items.select_related("product"):
        product = item.product
        if product is None or product.is_made_to_order:
            continue
        Product.objects.filter(pk=product.pk).update(stock_quantity=F("stock_quantity") + item.quantity)
        product.refresh_from_db()
        StockMovement.objects.create(
            product=product, change=item.quantity, reason=StockMovement.ORDER_CANCELLED,
            reference=order.order_id, balance_after=product.stock_quantity,
        )
    order.stock_deducted = False


@transaction.atomic
def change_status(order_pk, new_status, payment_status=None):
    order = OnlineOrder.objects.select_for_update().get(pk=order_pk)
    if new_status not in TRANSITIONS.get(order.order_status, set()):
        raise OrderError(
            f"Cannot change an order from '{order.get_order_status_display()}' to "
            f"'{dict(OnlineOrder.STATUS_CHOICES).get(new_status, new_status)}'.",
            code="invalid_transition",
        )
    if new_status == OnlineOrder.CONFIRMED:
        _deduct_stock(order)  # raises if stock ran out since the order was placed
    elif new_status == OnlineOrder.CANCELLED and order.stock_deducted:
        _restore_stock(order)
    elif new_status == OnlineOrder.COMPLETED:
        sale = Sale.objects.create(
            reference=f"SALE-{order.order_id}", source=Sale.SOURCE_ONLINE,
            subtotal=order.subtotal, total_amount=order.total_amount,
            payment_method=Sale.OTHER, customer_name=order.customer_name,
            customer_phone=order.customer_phone, note=f"Online order {order.order_id}",
        )
        SaleItem.objects.bulk_create([
            SaleItem(sale=sale, product=i.product, product_name=i.product_name_snapshot,
                     sku=i.product.sku if i.product else "", unit_price=i.product_price_snapshot,
                     quantity=i.quantity, variations=i.selected_variations, line_total=i.subtotal)
            for i in order.items.select_related("product")
        ])
        order.sale = sale
        for item in order.items.exclude(product__isnull=True):
            Product.objects.filter(pk=item.product_id).update(
                sales_count=F("sales_count") + item.quantity
            )
        order.payment_status = OnlineOrder.PAY_PAID
    if payment_status in dict(OnlineOrder.PAYMENT_CHOICES):
        order.payment_status = payment_status
    order.order_status = new_status
    order.save()
    record_status_notice(order)
    return order


# ---------- quote requests ----------

def create_quote_request(data):
    """Save a quote request. Returns (quote, created). A repeated key returns the first one."""
    from .models import QuoteRequest

    existing = QuoteRequest.objects.filter(idempotency_key=data["idempotency_key"]).first()
    if existing:
        return existing, False
    product = None
    if data.get("product_id"):
        product = Product.objects.filter(pk=data["product_id"], is_active=True).first()
        if not product:
            raise OrderError("That product is no longer available.", code="product_unavailable")
    name = product.name if product else (data.get("custom_title") or "Custom piece").strip()
    for _ in range(5):
        ref = "QT-" + "".join(__import__("secrets").choice("ABCDEFGHJKMNPQRSTUVWXYZ23456789") for _ in range(6))
        if not QuoteRequest.objects.filter(reference=ref).exists():
            break
    try:
        with transaction.atomic():
            q = QuoteRequest.objects.create(
                reference=ref, idempotency_key=data["idempotency_key"], product=product,
                product_name_snapshot=name, customer_name=data["customer_name"],
                customer_phone=data["customer_phone"], customer_email=data.get("customer_email", ""),
                details=data["details"], approx_budget=data.get("approx_budget"),
            )
    except IntegrityError:
        return QuoteRequest.objects.get(idempotency_key=data["idempotency_key"]), False
    return q, True


def quote_whatsapp_url(q):
    """Click-to-chat link to the shop. Opening it does not send anything by itself."""
    number = SiteSettings.load().admin_whatsapp_number
    text = (
        f"Hello, I would like a quote.\nReference: {q.reference}\nItem: {q.product_name_snapshot}\n"
        f"Name: {q.customer_name}\nPhone: {q.customer_phone}\nDetails: {q.details[:500]}"
    )
    return f"https://wa.me/{number}?text={quote(text)}" if number else ""
