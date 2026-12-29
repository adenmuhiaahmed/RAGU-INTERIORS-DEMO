"""Walk-in (till) sales: POST /api/pos/sales/ and sales history.

Unlike an online order, a walk-in sale is final the moment it is rung up, so stock
is deducted immediately. Prices always come from the database; the cashier can only
apply a discount, which is recorded on the sale.
"""
import re
from datetime import date as date_cls
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q, Sum
from django.db.models.functions import Greatest
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response

from pos.models import Product, Sale, SaleItem, StockMovement

from . import services
from .pos_admin import AdminPagination
from .services import OrderError

MONEY = Decimal("0.01")


# ---------- business logic ----------

@transaction.atomic
def create_sale(user, data, lines):
    key = data["idempotency_key"]
    existing = Sale.objects.filter(idempotency_key=key).first()
    if existing:
        return existing, False

    ids = [l["product_id"] for l in lines]
    # Lock the rows so two tills selling the last sofa at once cannot both succeed.
    products = {p.id: p for p in Product.objects.select_for_update().filter(id__in=ids, is_active=True)}

    priced, demand = [], {}
    for line in lines:
        product = products.get(line["product_id"])
        if not product:
            raise OrderError(
                "A product in the cart is hidden or no longer exists. Remove it to continue.",
                code="product_unavailable", details={"product_id": line["product_id"]},
            )
        if product.requires_quote:
            raise OrderError(
                f"{product.name} is a quote-only product, so it cannot be sold at the till.",
                code="quote_only", details={"product_id": product.id},
            )
        chosen = services.resolve_options(product, line.get("variations"))
        price = services.unit_price(product, chosen)
        qty = line["quantity"]
        demand[product.id] = demand.get(product.id, 0) + qty
        priced.append({
            "product": product, "quantity": qty, "unit_price": price,
            "line_total": price * qty, "variations": {o.kind: o.value for o in chosen},
        })
    for pid, qty in demand.items():
        available = products[pid].available_quantity()
        if available is not None and qty > available:
            raise OrderError(
                f"Only {available} of {products[pid].name} in stock.",
                code="insufficient_stock", details={"product_id": pid, "available": available},
            )

    subtotal = sum((l["line_total"] for l in priced), Decimal("0"))
    discount = data.get("discount") or Decimal("0")
    if discount > subtotal:
        raise OrderError("Discount cannot be more than the subtotal.", code="discount_too_large")
    total = subtotal - discount
    if total <= 0:
        raise OrderError("The sale total must be more than zero.", code="invalid_total")

    method = data["payment_method"]
    tendered = data.get("amount_tendered")
    if method == Sale.CASH:
        if tendered is None or tendered < total:
            raise OrderError("Cash received is less than the total.", code="insufficient_payment")
        change = tendered - total
    else:
        tendered, change = total, Decimal("0")

    try:
        with transaction.atomic():
            sale = Sale.objects.create(
                reference=f"TMP-{key.hex[:12]}", idempotency_key=key, source=Sale.SOURCE_SHOP,
                subtotal=subtotal, discount=discount, total_amount=total,
                payment_method=method, payment_reference=data.get("payment_reference", ""),
                amount_tendered=tendered, change_due=change,
                customer_name=data.get("customer_name", ""), customer_phone=data.get("customer_phone", ""),
                note=data.get("note", ""), cashier=user if getattr(user, "is_authenticated", False) else None,
            )
    except IntegrityError:  # same key won a race
        return Sale.objects.get(idempotency_key=key), False

    sale.reference = f"RCP-{10000 + sale.pk}"
    SaleItem.objects.bulk_create([
        SaleItem(
            sale=sale, product=l["product"], product_name=l["product"].name, sku=l["product"].sku,
            unit_price=l["unit_price"], quantity=l["quantity"], variations=l["variations"],
            line_total=l["line_total"],
        ) for l in priced
    ])
    for pid, qty in demand.items():
        product = products[pid]
        Product.objects.filter(pk=pid).update(sales_count=F("sales_count") + qty)
        if product.is_made_to_order:
            continue  # built to order: nothing on the shelf to deduct
        Product.objects.filter(pk=pid).update(stock_quantity=F("stock_quantity") - qty)
        product.refresh_from_db()
        StockMovement.objects.create(
            product=product, change=-qty, reason=StockMovement.POS_SALE,
            reference=sale.reference, balance_after=product.stock_quantity,
        )
    sale.stock_deducted = True
    sale.save(update_fields=["reference", "stock_deducted"])
    return sale, True


@transaction.atomic
def void_sale(sale_pk, reason):
    sale = Sale.objects.select_for_update().get(pk=sale_pk)
    if sale.source != Sale.SOURCE_SHOP:
        raise OrderError("Online sales are managed from the Online orders screen.", code="not_walk_in")
    if sale.status == Sale.VOIDED:
        raise OrderError("This sale is already voided.", code="already_voided")
    reason = (reason or "").strip()
    if len(reason) < 3:
        raise OrderError("Please give a reason for voiding the sale.", code="reason_required")

    # Put back exactly what was taken out, using the movement log as the record.
    for mv in StockMovement.objects.filter(reference=sale.reference, reason=StockMovement.POS_SALE):
        Product.objects.filter(pk=mv.product_id).update(stock_quantity=F("stock_quantity") - mv.change)
        product = Product.objects.get(pk=mv.product_id)
        StockMovement.objects.create(
            product=product, change=-mv.change, reason=StockMovement.POS_VOID,
            reference=sale.reference, balance_after=product.stock_quantity,
        )
    for item in sale.items.exclude(product__isnull=True):
        Product.objects.filter(pk=item.product_id).update(
            sales_count=Greatest(F("sales_count") - item.quantity, 0)
        )
    sale.status = Sale.VOIDED
    sale.voided_at = timezone.now()
    sale.void_reason = reason
    sale.save(update_fields=["status", "voided_at", "void_reason"])
    return sale


# ---------- serializers ----------

class SaleLineSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=500)
    variations = serializers.DictField(child=serializers.CharField(), required=False, default=dict)
    # No price field: the server decides prices.


class SaleCreateSerializer(serializers.Serializer):
    idempotency_key = serializers.UUIDField()
    items = SaleLineSerializer(many=True, allow_empty=False, max_length=60)
    discount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), required=False, default=Decimal("0"))
    payment_method = serializers.ChoiceField(choices=Sale.PAYMENT_CHOICES)
    payment_reference = serializers.CharField(max_length=60, required=False, allow_blank=True)
    amount_tendered = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), required=False, allow_null=True)
    customer_name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    customer_phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    note = serializers.CharField(max_length=300, required=False, allow_blank=True)

    def validate_customer_phone(self, v):
        v = v.strip()
        if not v:
            return ""
        n = services.normalize_ke_phone(v)
        if not n:
            raise serializers.ValidationError("Enter a valid Kenyan phone number, or leave it blank.")
        return n

    def validate_payment_reference(self, v):
        return re.sub(r"\s+", "", v).upper()


class SaleItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SaleItem
        fields = ["product_name", "sku", "unit_price", "quantity", "variations", "line_total"]


class SaleListSerializer(serializers.ModelSerializer):
    payment_label = serializers.CharField(source="get_payment_method_display", read_only=True)
    item_count = serializers.SerializerMethodField()
    cashier_name = serializers.SerializerMethodField()

    class Meta:
        model = Sale
        fields = ["id", "reference", "source", "status", "total_amount", "payment_method", "payment_label",
                  "customer_name", "item_count", "cashier_name", "created_at"]

    def get_item_count(self, obj):
        return sum(i.quantity for i in obj.items.all())

    def get_cashier_name(self, obj):
        u = obj.cashier
        return (u.get_full_name() or u.get_username()) if u else ""


class SaleDetailSerializer(SaleListSerializer):
    items = SaleItemSerializer(many=True, read_only=True)

    class Meta(SaleListSerializer.Meta):
        fields = SaleListSerializer.Meta.fields + [
            "subtotal", "discount", "payment_reference", "amount_tendered", "change_due",
            "customer_phone", "note", "voided_at", "void_reason", "items",
        ]


# ---------- views ----------

def _err(exc):
    code = status.HTTP_409_CONFLICT if exc.code in ("insufficient_stock", "already_voided") else status.HTTP_400_BAD_REQUEST
    return Response({"detail": exc.message, "code": exc.code, **exc.details}, status=code)


class SaleViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    """/api/pos/sales/ (staff token required)."""

    permission_classes = [IsAdminUser]
    pagination_class = AdminPagination

    def get_queryset(self):
        qs = Sale.objects.select_related("cashier").prefetch_related("items")
        p = self.request.query_params
        if q := p.get("search", "").strip():
            qs = qs.filter(Q(reference__icontains=q) | Q(customer_name__icontains=q) | Q(customer_phone__icontains=q))
        for k in ("source", "status", "payment_method"):
            if p.get(k):
                qs = qs.filter(**{k: p[k]})
        for key, lookup in (("date_from", "created_at__date__gte"), ("date_to", "created_at__date__lte")):
            if p.get(key):
                try:
                    qs = qs.filter(**{lookup: date_cls.fromisoformat(p[key])})
                except ValueError:
                    pass
        return qs

    def get_serializer_class(self):
        return SaleListSerializer if self.action == "list" else SaleDetailSerializer

    def create(self, request):
        s = SaleCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = dict(s.validated_data)
        lines = [dict(l) for l in data.pop("items")]
        try:
            sale, created = create_sale(request.user, data, lines)
        except OrderError as exc:
            return _err(exc)
        sale = self.get_queryset().get(pk=sale.pk)
        return Response(
            {**SaleDetailSerializer(sale).data, "duplicate": not created},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def void(self, request, pk=None):
        self.get_object()
        try:
            sale = void_sale(pk, request.data.get("reason", ""))
        except OrderError as exc:
            return _err(exc)
        return Response(SaleDetailSerializer(self.get_queryset().get(pk=sale.pk)).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Totals for one day (default: today, shop time)."""
        try:
            day = date_cls.fromisoformat(request.query_params["date"]) if request.query_params.get("date") else timezone.localdate()
        except ValueError:
            return Response({"detail": "Use date=YYYY-MM-DD."}, status=400)
        qs = Sale.objects.filter(created_at__date=day)
        done = qs.filter(status=Sale.COMPLETED)
        by_method = {
            r["payment_method"]: {"count": r["n"], "total": r["t"]}
            for r in done.values("payment_method").annotate(n=Count("id"), t=Sum("total_amount"))
        }
        by_source = {r["source"]: r["t"] for r in done.values("source").annotate(t=Sum("total_amount"))}
        return Response({
            "date": day.isoformat(),
            "sales_count": done.count(),
            "revenue": done.aggregate(t=Sum("total_amount"))["t"] or Decimal("0"),
            "discounts": done.aggregate(t=Sum("discount"))["t"] or Decimal("0"),
            "voided_count": qs.filter(status=Sale.VOIDED).count(),
            "by_payment_method": by_method,
            "by_source": {"shop": by_source.get("shop", Decimal("0")), "online": by_source.get("online", Decimal("0"))},
        })
