import re
from rest_framework import serializers

from pos.models import Category, Product, ProductImage, ProductOption, SiteSettings

from . import services
from .models import OnlineOrder, OnlineOrderItem, QuoteRequest


# ---------- public catalogue ----------

class CategorySerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "description", "image", "product_count"]

    def get_image(self, obj):
        if not obj.image:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.image.url) if request else obj.image.url


def image_url(img, request):
    if img.image:
        return request.build_absolute_uri(img.image.url) if request else img.image.url
    return img.external_url


class OptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductOption
        fields = ["id", "kind", "value", "price_delta", "swatch"]


class ProductListSerializer(serializers.ModelSerializer):
    category = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    in_stock = serializers.BooleanField(read_only=True)
    stock_status = serializers.SerializerMethodField()
    has_options = serializers.SerializerMethodField()
    is_new = serializers.SerializerMethodField()
    requires_quote = serializers.BooleanField(read_only=True)
    price = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id", "name", "short_description", "price", "price_type", "requires_quote", "category",
            "image", "in_stock", "stock_status", "has_options", "is_featured", "is_new",
        ]

    def get_price(self, obj):
        # Price-on-request products show no number at all.
        return None if obj.price_type == Product.QUOTE else f"{obj.price:.2f}"

    def get_category(self, obj):
        return {"id": obj.category_id, "name": obj.category.name, "slug": obj.category.slug}

    def get_image(self, obj):
        first = next(iter(obj.images.all()), None)
        return image_url(first, self.context.get("request")) if first else None

    def get_stock_status(self, obj):
        if obj.is_made_to_order:
            return "Made to order"
        if obj.stock_quantity <= 0:
            return "Out of stock"
        return "Low stock" if obj.stock_quantity <= 3 else "In stock"

    def get_has_options(self, obj):
        return any(o.is_active for o in obj.options.all())

    def get_is_new(self, obj):
        from datetime import timedelta
        from django.utils import timezone
        return obj.created_at >= timezone.now() - timedelta(days=30)


class ProductDetailSerializer(ProductListSerializer):
    images = serializers.SerializerMethodField()
    options = serializers.SerializerMethodField()
    available_quantity = serializers.SerializerMethodField()
    related = serializers.SerializerMethodField()

    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + [
            "description", "dimensions", "material", "is_customizable",
            "images", "options", "available_quantity", "related",
        ]

    def get_images(self, obj):
        request = self.context.get("request")
        return [{"url": image_url(i, request), "alt": i.alt_text or obj.name} for i in obj.images.all()]

    def get_options(self, obj):
        grouped = {}
        for o in obj.options.all():
            if o.is_active:
                grouped.setdefault(o.kind, []).append(OptionSerializer(o).data)
        return grouped

    def get_available_quantity(self, obj):
        return obj.available_quantity()

    def get_related(self, obj):
        qs = (
            Product.objects.filter(category_id=obj.category_id, is_active=True)
            .exclude(pk=obj.pk).select_related("category")
            .prefetch_related("images", "options")[:4]
        )
        return ProductListSerializer(qs, many=True, context=self.context).data


class SiteSettingsSerializer(serializers.ModelSerializer):
    whatsapp_number = serializers.CharField(source="admin_whatsapp_number")

    class Meta:
        model = SiteSettings
        fields = [
            "shop_name", "whatsapp_number", "contact_phone", "contact_email",
            "shop_address", "opening_hours", "delivery_fee", "free_delivery_threshold",
        ]


# ---------- order submission ----------

class CartLineSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=50)
    variations = serializers.DictField(child=serializers.CharField(), required=False, default=dict)
    # Any price sent by the browser is ignored on purpose.


class QuoteSerializer(serializers.Serializer):
    items = CartLineSerializer(many=True, allow_empty=False)
    delivery_method = serializers.ChoiceField(choices=OnlineOrder.DELIVERY_CHOICES, default="delivery")


class OrderCreateSerializer(serializers.Serializer):
    idempotency_key = serializers.UUIDField()
    customer_name = serializers.CharField(max_length=120)
    customer_phone = serializers.CharField(max_length=20)
    customer_whatsapp = serializers.CharField(max_length=20, required=False, allow_blank=True)
    customer_email = serializers.EmailField(required=False, allow_blank=True)
    delivery_method = serializers.ChoiceField(choices=OnlineOrder.DELIVERY_CHOICES)
    delivery_location = serializers.CharField(max_length=160, required=False, allow_blank=True)
    delivery_address = serializers.CharField(max_length=300, required=False, allow_blank=True)
    preferred_delivery_date = serializers.DateField(required=False, allow_null=True)
    customer_notes = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    items = CartLineSerializer(many=True, allow_empty=False, max_length=40)

    def validate_customer_name(self, v):
        v = v.strip()
        if len(v) < 2:
            raise serializers.ValidationError("Please enter your full name.")
        return v

    def validate_customer_phone(self, v):
        n = services.normalize_ke_phone(v)
        if not n:
            raise serializers.ValidationError("Enter a valid Kenyan phone number, e.g. 0712345678.")
        return n

    def validate(self, attrs):
        wa = attrs.get("customer_whatsapp") or attrs["customer_phone"]
        n = services.normalize_ke_phone(wa)
        if not n:
            raise serializers.ValidationError({"customer_whatsapp": "Enter a valid WhatsApp number."})
        attrs["customer_whatsapp"] = n
        if attrs["delivery_method"] == OnlineOrder.DELIVERY:
            missing = {
                f: "This field is required for home delivery."
                for f in ("delivery_location", "delivery_address")
                if not (attrs.get(f) or "").strip()
            }
            if missing:
                raise serializers.ValidationError(missing)
        from django.utils import timezone
        d = attrs.get("preferred_delivery_date")
        if d and d < timezone.localdate():
            raise serializers.ValidationError({"preferred_delivery_date": "Date cannot be in the past."})
        return attrs


# ---------- orders as seen by the customer (confirmation) ----------

class PublicOrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OnlineOrderItem
        fields = ["product_name_snapshot", "product_price_snapshot", "quantity",
                  "selected_variations", "subtotal"]


class PublicOrderSerializer(serializers.ModelSerializer):
    """Minimal receipt: no phone, email or address is echoed back."""
    items = PublicOrderItemSerializer(many=True, read_only=True)
    status_label = serializers.CharField(source="get_order_status_display", read_only=True)

    class Meta:
        model = OnlineOrder
        fields = ["order_id", "order_status", "status_label", "delivery_method", "subtotal",
                  "delivery_fee", "total_amount", "payment_status", "created_at", "items"]


# ---------- POS admin ----------

class AdminOrderListSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_order_status_display", read_only=True)
    item_count = serializers.SerializerMethodField()
    whatsapp_url = serializers.SerializerMethodField()

    class Meta:
        model = OnlineOrder
        fields = ["id", "order_id", "customer_name", "customer_phone", "customer_whatsapp",
                  "delivery_method", "delivery_location", "total_amount", "payment_status",
                  "order_status", "status_label", "item_count", "whatsapp_url", "created_at"]

    def get_item_count(self, obj):
        return sum(i.quantity for i in obj.items.all())

    def get_whatsapp_url(self, obj):
        return services.customer_whatsapp_url(
            obj, f"Hello {obj.customer_name}, regarding your order {obj.order_id}."
        )


class AdminOrderDetailSerializer(AdminOrderListSerializer):
    items = PublicOrderItemSerializer(many=True, read_only=True)
    notifications = serializers.SerializerMethodField()
    allowed_next_statuses = serializers.SerializerMethodField()
    customer_update = serializers.SerializerMethodField()

    class Meta(AdminOrderListSerializer.Meta):
        fields = AdminOrderListSerializer.Meta.fields + [
            "customer_email", "delivery_address", "preferred_delivery_date", "subtotal",
            "delivery_fee", "customer_notes", "stock_deducted", "updated_at", "items",
            "notifications", "allowed_next_statuses", "customer_update",
        ]

    def get_notifications(self, obj):
        return [
            {"channel": n.channel, "status": n.status, "detail": n.detail, "created_at": n.created_at}
            for n in obj.notifications.all()
        ]

    def get_customer_update(self, obj):
        msg = services.status_update_message(obj)
        if not msg:
            return None
        number = services.normalize_ke_phone(obj.customer_whatsapp) or re.sub(r"\D", "", obj.customer_whatsapp)
        return {"message": msg, "number": number, "status": obj.order_status}

    def get_allowed_next_statuses(self, obj):
        return sorted(services.TRANSITIONS.get(obj.order_status, set()))


class StatusUpdateSerializer(serializers.Serializer):
    order_status = serializers.ChoiceField(choices=OnlineOrder.STATUS_CHOICES)
    payment_status = serializers.ChoiceField(choices=OnlineOrder.PAYMENT_CHOICES, required=False)


# ---------- quote requests ----------

class QuoteCreateSerializer(serializers.Serializer):
    idempotency_key = serializers.UUIDField()
    product_id = serializers.IntegerField(required=False, allow_null=True)
    custom_title = serializers.CharField(max_length=200, required=False, allow_blank=True)
    customer_name = serializers.CharField(max_length=120)
    customer_phone = serializers.CharField(max_length=20)
    customer_email = serializers.EmailField(required=False, allow_blank=True)
    details = serializers.CharField(max_length=2000)
    approx_budget = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, allow_null=True, min_value=0)

    def validate_customer_name(self, v):
        v = v.strip()
        if len(v) < 2:
            raise serializers.ValidationError("Please enter your full name.")
        return v

    def validate_customer_phone(self, v):
        n = services.normalize_ke_phone(v)
        if not n:
            raise serializers.ValidationError("Enter a valid Kenyan phone number, e.g. 0712345678.")
        return n

    def validate_details(self, v):
        v = v.strip()
        if len(v) < 10:
            raise serializers.ValidationError("Tell us a little more: size, materials or finish you have in mind.")
        return v

    def validate(self, attrs):
        if not attrs.get("product_id") and not (attrs.get("custom_title") or "").strip():
            raise serializers.ValidationError({"custom_title": "Say what you would like made."})
        return attrs


class PublicQuoteSerializer(serializers.ModelSerializer):
    """What the customer gets back: no contact details echoed."""
    class Meta:
        model = QuoteRequest
        fields = ["reference", "product_name_snapshot", "created_at"]


class AdminQuoteSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    whatsapp_url = serializers.SerializerMethodField()
    product_image = serializers.SerializerMethodField()

    class Meta:
        model = QuoteRequest
        fields = ["id", "reference", "product", "product_name_snapshot", "product_image", "customer_name",
                  "customer_phone", "customer_email", "details", "approx_budget", "status", "status_label",
                  "quoted_amount", "admin_notes", "whatsapp_url", "created_at", "updated_at"]
        read_only_fields = ["reference", "product", "product_name_snapshot", "customer_name",
                            "customer_phone", "customer_email", "details", "approx_budget", "created_at", "updated_at"]

    def get_whatsapp_url(self, obj):
        n = services.normalize_ke_phone(obj.customer_phone)
        if not n:
            return ""
        from urllib.parse import quote
        text = f"Hello {obj.customer_name}, about your quote request {obj.reference} for {obj.product_name_snapshot}."
        if obj.quoted_amount:
            text += f" Our quote is KES {obj.quoted_amount:,.0f}."
        return f"https://wa.me/{n}?text={quote(text)}"

    def get_product_image(self, obj):
        if not obj.product_id:
            return None
        first = next(iter(obj.product.images.all()), None)
        return image_url(first, self.context.get("request")) if first else None
