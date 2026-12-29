"""POS back-office API for managing the catalogue (staff token required).

These endpoints edit the same tables the website reads, so a change made here
appears on the storefront immediately.
"""
import re

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Q
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.generics import RetrieveUpdateAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response

from pos.models import Category, Product, ProductImage, ProductOption, SiteSettings, StockMovement

from .models import OnlineOrderItem

MAX_IMAGE_BYTES = 5 * 1024 * 1024


class AdminPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


# ---------- categories ----------

class AdminCategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "description", "image", "sort_order", "is_active", "product_count"]
        read_only_fields = ["slug"]

    def validate_image(self, f):
        if f and getattr(f, "size", 0) > MAX_IMAGE_BYTES:
            raise serializers.ValidationError("Image must be 5 MB or smaller.")
        return f


class AdminCategoryViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = Category.objects.annotate(product_count=Count("products"))
    serializer_class = AdminCategorySerializer
    pagination_class = None

    def destroy(self, request, *args, **kwargs):
        cat = self.get_object()
        if cat.products.exists():
            return Response(
                {"detail": "This category still has products. Move or remove them first, or hide the category instead."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)


# ---------- products ----------

class AdminOptionSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)

    class Meta:
        model = ProductOption
        fields = ["id", "kind", "value", "price_delta", "swatch", "is_active"]
        # uniqueness is checked across the whole list in the product serializer
        validators = []

    def validate_value(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Option value cannot be empty.")
        return v

    def validate_swatch(self, v):
        if v and not re.fullmatch(r"#[0-9a-fA-F]{6}", v):
            raise serializers.ValidationError("Use a hex colour like #8b6f4e.")
        return v


class AdminImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ["id", "url", "alt_text", "sort_order"]

    def get_url(self, obj):
        request = self.context.get("request")
        if obj.image:
            return request.build_absolute_uri(obj.image.url) if request else obj.image.url
        return obj.external_url


class AdminProductSerializer(serializers.ModelSerializer):
    options = AdminOptionSerializer(many=True, required=False)
    price = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)
    images = AdminImageSerializer(many=True, read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    image = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id", "name", "sku", "category", "category_name", "short_description", "description",
            "price", "price_type", "stock_quantity", "dimensions", "material", "is_customizable",
            "is_made_to_order", "is_active", "is_featured", "sales_count",
            "created_at", "updated_at", "options", "images", "image",
        ]
        read_only_fields = ["sales_count", "created_at", "updated_at"]

    def get_image(self, obj):
        first = next(iter(obj.images.all()), None)
        if not first:
            return None
        return AdminImageSerializer(first, context=self.context).data["url"]

    def validate_price(self, v):
        if v < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return v

    def validate(self, attrs):
        # Fixed and starting-from products need a real price; price-on-request ones do not.
        ptype = attrs.get("price_type", getattr(self.instance, "price_type", Product.FIXED))
        price = attrs.get("price", getattr(self.instance, "price", None))
        if ptype == Product.QUOTE:
            attrs.setdefault("price", price or 0)
        elif not price or price <= 0:
            raise serializers.ValidationError({"price": "Price must be greater than zero."})
        return attrs

    def validate_stock_quantity(self, v):
        if v < 0:
            raise serializers.ValidationError("Stock cannot be negative.")
        return v

    def validate_name(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Name is required.")
        return v

    def validate_options(self, items):
        seen = set()
        for o in items:
            key = (o["kind"], o["value"].lower())
            if key in seen:
                raise serializers.ValidationError(f"Duplicate option: {o['kind']} {o['value']}.")
            seen.add(key)
        return items

    @staticmethod
    def _sync_options(product, items):
        existing = {o.id: o for o in product.options.all()}
        keep = {i["id"] for i in items if "id" in i}
        if keep - existing.keys():
            raise serializers.ValidationError({"options": "Unknown option id."})
        product.options.exclude(id__in=keep).delete()
        for i in items:
            data = {k: v for k, v in i.items() if k != "id"}
            if "id" in i:
                opt = existing[i["id"]]
                for k, v in data.items():
                    setattr(opt, k, v)
                opt.save()
            else:
                ProductOption.objects.create(product=product, **data)

    @staticmethod
    def _log_stock(product, change, reason=StockMovement.ADJUSTMENT):
        if change:
            StockMovement.objects.create(
                product=product, change=change, reason=reason,
                reference="admin edit", balance_after=product.stock_quantity,
            )

    @transaction.atomic
    def create(self, validated):
        options = validated.pop("options", [])
        product = Product.objects.create(**validated)
        self._sync_options(product, options)
        self._log_stock(product, product.stock_quantity)
        return product

    @transaction.atomic
    def update(self, instance, validated):
        options = validated.pop("options", None)
        old = instance.stock_quantity
        product = super().update(instance, validated)
        if options is not None:
            self._sync_options(product, options)
        self._log_stock(product, product.stock_quantity - old)
        return product


class AdminProductViewSet(viewsets.ModelViewSet):
    """/api/pos/products/ - includes inactive products, unlike the public API."""

    permission_classes = [IsAdminUser]
    serializer_class = AdminProductSerializer
    pagination_class = AdminPagination

    def get_queryset(self):
        qs = Product.objects.select_related("category").prefetch_related("images", "options").order_by("-updated_at", "-id")
        p = self.request.query_params
        if q := p.get("search", "").strip():
            qs = qs.filter(Q(name__icontains=q) | Q(sku__icontains=q))
        if p.get("category"):
            qs = qs.filter(category_id=p["category"])
        if p.get("active") in ("0", "1"):
            qs = qs.filter(is_active=p["active"] == "1")
        if p.get("stock") == "out":
            qs = qs.filter(is_made_to_order=False, stock_quantity__lte=0)
        elif p.get("stock") == "low":
            qs = qs.filter(is_made_to_order=False, stock_quantity__gt=0, stock_quantity__lte=3)
        return qs

    def destroy(self, request, *args, **kwargs):
        product = self.get_object()
        if OnlineOrderItem.objects.filter(product=product).exists():
            return Response(
                {"detail": "This product is on past orders, so it cannot be deleted. Untick 'Active' to hide it instead."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="images")
    def add_images(self, request, pk=None):
        product = self.get_object()
        files = request.FILES.getlist("image")
        if not files:
            return Response({"detail": "Choose at least one image."}, status=400)
        checker = serializers.ImageField()  # verifies the bytes really are an image
        for f in files:
            if f.size > MAX_IMAGE_BYTES:
                return Response({"detail": f"{f.name} is larger than 5 MB."}, status=400)
            try:
                checker.run_validation(f)
            except (serializers.ValidationError, DjangoValidationError):
                return Response({"detail": f"{f.name} is not a valid image."}, status=400)
            f.seek(0)
        start = product.images.count()
        for n, f in enumerate(files):
            ProductImage.objects.create(product=product, image=f, alt_text=product.name, sort_order=start + n)
        product = self.get_queryset().get(pk=product.pk)
        return Response(AdminProductSerializer(product, context={"request": request}).data, status=201)

    @action(detail=True, methods=["patch", "delete"], url_path=r"images/(?P<image_id>\d+)")
    def image_detail(self, request, pk=None, image_id=None):
        product = self.get_object()
        img = generics_get(product.images, image_id)
        if request.method == "DELETE":
            if img.image:
                img.image.delete(save=False)
            img.delete()
        else:  # PATCH {"main": true} moves it to the front
            if request.data.get("main") in (True, "true", "1", 1):
                ordered = [img] + [i for i in product.images.all() if i.pk != img.pk]
                for n, i in enumerate(ordered):
                    if i.sort_order != n:
                        i.sort_order = n
                        i.save(update_fields=["sort_order"])
        product = self.get_queryset().get(pk=product.pk)
        return Response(AdminProductSerializer(product, context={"request": request}).data)


def generics_get(manager, pk):
    from django.shortcuts import get_object_or_404
    return get_object_or_404(manager.all(), pk=pk)


# ---------- shop settings ----------

class AdminSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SiteSettings
        exclude = ["id"]

    def validate_admin_whatsapp_number(self, v):
        digits = re.sub(r"\D", "", v)
        if digits.startswith("0") and len(digits) == 10:
            digits = "254" + digits[1:]
        if not 11 <= len(digits) <= 15:
            raise serializers.ValidationError(
                "Enter the number in international format, e.g. 254712345678.")
        return digits

    def validate_delivery_fee(self, v):
        if v < 0:
            raise serializers.ValidationError("Delivery fee cannot be negative.")
        return v


class AdminSettingsView(RetrieveUpdateAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = AdminSettingsSerializer
    http_method_names = ["get", "patch", "put", "head", "options"]

    def get_object(self):
        return SiteSettings.load()
