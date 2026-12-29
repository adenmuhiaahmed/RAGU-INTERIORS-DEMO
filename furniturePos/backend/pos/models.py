"""
POS core: the single source of truth for products, stock and shop settings.
The website reads these same tables; there is no separate website catalogue.
"""
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.utils.text import slugify


class Category(models.Model):
    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=140, unique=True, blank=True)
    description = models.CharField(max_length=300, blank=True)
    image = models.ImageField(upload_to="categories/", blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "categories"

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "category"
            slug, n = base, 2
            while Category.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{n}"
                n += 1
            self.slug = slug
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Product(models.Model):
    name = models.CharField(max_length=200)
    sku = models.CharField(max_length=60, unique=True)
    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, related_name="products"
    )
    short_description = models.CharField(max_length=300, blank=True)
    description = models.TextField(blank=True)
    price = models.DecimalField(
        max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal("0"))]
    )
    FIXED, FROM, QUOTE = "fixed", "from", "quote"
    PRICE_TYPE_CHOICES = [
        (FIXED, "Fixed price (can be ordered online)"),
        (FROM, "Starting from (price depends on the customer's requirements, quote needed)"),
        (QUOTE, "Price on request (quote needed)"),
    ]
    price_type = models.CharField(
        max_length=8, choices=PRICE_TYPE_CHOICES, default=FIXED,
        help_text="Starting-from and price-on-request products cannot be added to the cart: customers request a quote instead.",
    )
    stock_quantity = models.IntegerField(default=0)
    dimensions = models.CharField(max_length=120, blank=True, help_text="e.g. 220 x 90 x 85 cm")
    material = models.CharField(max_length=160, blank=True)
    is_customizable = models.BooleanField(default=False)
    is_made_to_order = models.BooleanField(
        default=False,
        help_text="If set, the product can be ordered regardless of stock count.",
    )
    is_active = models.BooleanField(
        default=True, help_text="Untick to remove from the website and block ordering."
    )
    is_featured = models.BooleanField(default=False)
    sales_count = models.PositiveIntegerField(
        default=0, help_text="Units sold; drives best-seller and popularity sorting."
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.sku})"

    @property
    def requires_quote(self):
        return self.price_type != self.FIXED

    @property
    def in_stock(self):
        return self.is_made_to_order or self.stock_quantity > 0

    def available_quantity(self):
        """None means unlimited (made to order)."""
        return None if self.is_made_to_order else max(self.stock_quantity, 0)


class ProductImage(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to="products/", blank=True)
    external_url = models.URLField(
        blank=True, help_text="Optional hosted image URL, used when no file is uploaded."
    )
    alt_text = models.CharField(max_length=200, blank=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]

    def clean(self):
        if not self.image and not self.external_url:
            raise ValidationError("Provide an uploaded image or an external URL.")

    def __str__(self):
        return f"Image for {self.product_id}"


class ProductOption(models.Model):
    """A selectable variation (colour / size / material) configured in the POS."""

    COLOUR, SIZE, MATERIAL = "colour", "size", "material"
    KIND_CHOICES = [(COLOUR, "Colour"), (SIZE, "Size"), (MATERIAL, "Material")]

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="options")
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    value = models.CharField(max_length=80)
    price_delta = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0"),
        help_text="Added to the base price when this option is chosen (can be negative).",
    )
    swatch = models.CharField(
        max_length=7, blank=True, help_text="Optional hex colour, e.g. #8b6f4e"
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["kind", "id"]
        unique_together = [("product", "kind", "value")]

    def __str__(self):
        return f"{self.product.name}: {self.kind}={self.value}"


class StockMovement(models.Model):
    """Audit trail for every stock change made by the system."""

    ORDER_CONFIRMED, ORDER_CANCELLED, ADJUSTMENT, POS_SALE, POS_VOID = (
        "order_confirmed", "order_cancelled", "adjustment", "pos_sale", "pos_void",
    )
    REASON_CHOICES = [
        (ORDER_CONFIRMED, "Online order confirmed"),
        (ORDER_CANCELLED, "Online order cancelled (stock returned)"),
        (ADJUSTMENT, "Manual adjustment"),
        (POS_SALE, "Walk-in sale"),
        (POS_VOID, "Walk-in sale voided (stock returned)"),
    ]
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="movements")
    change = models.IntegerField(help_text="Negative = stock out, positive = stock in.")
    reason = models.CharField(max_length=30, choices=REASON_CHOICES)
    reference = models.CharField(max_length=60, blank=True)
    balance_after = models.IntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.product.sku} {self.change:+d} ({self.reason})"


class Sale(models.Model):
    """A completed sale: walk-in till sales, and online orders once completed."""

    SOURCE_ONLINE, SOURCE_SHOP = "online", "shop"
    COMPLETED, VOIDED = "completed", "voided"
    CASH, MPESA, CARD, BANK, OTHER = "cash", "mpesa", "card", "bank", "other"
    PAYMENT_CHOICES = [
        (CASH, "Cash"), (MPESA, "M-Pesa"), (CARD, "Card"), (BANK, "Bank transfer"), (OTHER, "Other"),
    ]

    reference = models.CharField(max_length=40, unique=True)
    # Client-generated key so a double-tap on "Complete sale" cannot record two sales.
    idempotency_key = models.UUIDField(null=True, blank=True, unique=True, editable=False)
    source = models.CharField(max_length=10, default=SOURCE_SHOP)
    status = models.CharField(max_length=10, default=COMPLETED, db_index=True)

    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)

    payment_method = models.CharField(max_length=10, choices=PAYMENT_CHOICES, default=CASH)
    payment_reference = models.CharField(
        max_length=60, blank=True, help_text="e.g. M-Pesa transaction code (entered by the cashier)."
    )
    amount_tendered = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    change_due = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))

    customer_name = models.CharField(max_length=120, blank=True)
    customer_phone = models.CharField(max_length=20, blank=True)
    note = models.CharField(max_length=300, blank=True)
    cashier = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    stock_deducted = models.BooleanField(default=False, editable=False)
    voided_at = models.DateTimeField(null=True, blank=True)
    void_reason = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return self.reference


class SaleItem(models.Model):
    sale = models.ForeignKey(Sale, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, null=True, on_delete=models.SET_NULL, related_name="+")
    # Snapshots keep receipts accurate after a product is edited or removed.
    product_name = models.CharField(max_length=200)
    sku = models.CharField(max_length=60, blank=True)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField()
    variations = models.JSONField(default=dict, blank=True)
    line_total = models.DecimalField(max_digits=12, decimal_places=2)

    def __str__(self):
        return f"{self.quantity} x {self.product_name}"


class SiteSettings(models.Model):
    """Singleton of admin-configurable shop settings."""

    shop_name = models.CharField(max_length=120, default="Maple & Oak Furniture")
    admin_whatsapp_number = models.CharField(
        max_length=20, default="254700000000",
        help_text="International format, digits only, e.g. 254712345678. "
                  "Order messages are sent to this number.",
    )
    contact_phone = models.CharField(max_length=30, blank=True)
    contact_email = models.EmailField(blank=True)
    shop_address = models.CharField(max_length=250, blank=True)
    opening_hours = models.CharField(max_length=160, blank=True)
    delivery_fee = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("1000"))
    free_delivery_threshold = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        help_text="Orders at or above this subtotal get free delivery. Leave empty to disable.",
    )

    class Meta:
        verbose_name = "site settings"
        verbose_name_plural = "site settings"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):  # singleton
        pass

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return "Site settings"
