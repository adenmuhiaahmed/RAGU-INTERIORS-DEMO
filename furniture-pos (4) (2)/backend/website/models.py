import uuid

from django.db import models

from pos.models import Product


class OnlineOrder(models.Model):
    PENDING, CONFIRMED, PROCESSING, READY, COMPLETED, CANCELLED = (
        "pending", "confirmed", "processing", "ready_for_delivery", "completed", "cancelled",
    )
    STATUS_CHOICES = [
        (PENDING, "Awaiting confirmation"),
        (CONFIRMED, "Confirmed"),
        (PROCESSING, "Processing"),
        (READY, "Ready for delivery"),
        (COMPLETED, "Completed"),
        (CANCELLED, "Cancelled"),
    ]
    PAY_PENDING, PAY_PAID, PAY_REFUNDED = "pending", "paid", "refunded"
    PAYMENT_CHOICES = [(PAY_PENDING, "Pending"), (PAY_PAID, "Paid"), (PAY_REFUNDED, "Refunded")]
    DELIVERY, COLLECTION = "delivery", "collection"
    DELIVERY_CHOICES = [(DELIVERY, "Home delivery"), (COLLECTION, "Shop collection")]

    order_id = models.CharField(max_length=20, unique=True, editable=False)
    # Client-generated key makes a double-click / retry return the same order.
    idempotency_key = models.UUIDField(unique=True, default=uuid.uuid4, editable=False)

    customer_name = models.CharField(max_length=120)
    customer_phone = models.CharField(max_length=20)
    customer_whatsapp = models.CharField(max_length=20)
    customer_email = models.EmailField(blank=True)
    delivery_location = models.CharField(max_length=160, blank=True)
    delivery_address = models.CharField(max_length=300, blank=True)
    delivery_method = models.CharField(max_length=12, choices=DELIVERY_CHOICES, default=DELIVERY)
    preferred_delivery_date = models.DateField(null=True, blank=True)

    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    delivery_fee = models.DecimalField(max_digits=12, decimal_places=2)
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)

    payment_status = models.CharField(max_length=10, choices=PAYMENT_CHOICES, default=PAY_PENDING)
    order_status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=PENDING, db_index=True)
    customer_notes = models.TextField(blank=True)

    stock_deducted = models.BooleanField(default=False, editable=False)
    sale = models.OneToOneField(
        "pos.Sale", null=True, blank=True, on_delete=models.SET_NULL, related_name="online_order"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.order_id


class OnlineOrderItem(models.Model):
    order = models.ForeignKey(OnlineOrder, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, null=True, on_delete=models.SET_NULL, related_name="+")
    # Snapshots keep history accurate after the product is edited or removed.
    product_name_snapshot = models.CharField(max_length=200)
    product_price_snapshot = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField()
    selected_variations = models.JSONField(default=dict, blank=True)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)

    def __str__(self):
        return f"{self.quantity} x {self.product_name_snapshot}"


class NotificationLog(models.Model):
    """Honest record of what happened with the admin WhatsApp notification."""

    LINK_GENERATED = "link_generated"
    SENT = "sent"
    FAILED = "failed"
    STATUS_CHOICES = [
        (LINK_GENERATED, "Click-to-chat link generated (not yet sent by customer)"),
        (SENT, "Delivery confirmed by provider"),
        (FAILED, "Failed"),
    ]
    order = models.ForeignKey(OnlineOrder, on_delete=models.CASCADE, related_name="notifications")
    channel = models.CharField(max_length=30, default="whatsapp_click_to_chat")
    recipient = models.CharField(max_length=20)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES)
    detail = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class QuoteRequest(models.Model):
    """A customer asking for a price on a made-to-measure / custom product."""

    NEW, CONTACTED, QUOTED, ACCEPTED, CLOSED = "new", "contacted", "quoted", "accepted", "closed"
    STATUS_CHOICES = [
        (NEW, "New"), (CONTACTED, "Contacted"), (QUOTED, "Quote sent"),
        (ACCEPTED, "Accepted"), (CLOSED, "Closed"),
    ]
    reference = models.CharField(max_length=20, unique=True, editable=False)
    idempotency_key = models.UUIDField(unique=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(Product, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    product_name_snapshot = models.CharField(max_length=200)
    customer_name = models.CharField(max_length=120)
    customer_phone = models.CharField(max_length=20)
    customer_email = models.EmailField(blank=True)
    details = models.TextField(help_text="What the customer wants: size, materials, finish, colours, timeline.")
    approx_budget = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=NEW, db_index=True)
    quoted_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    admin_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.reference
