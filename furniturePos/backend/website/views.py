import os
import secrets
from decimal import Decimal, InvalidOperation
from django.contrib.auth.models import User
from django.contrib.auth import authenticate
from django.db.models import Count, Q
from rest_framework import generics, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView
from rest_framework.response import Response

from pos.models import Category, Product, SiteSettings

from . import services
from .models import OnlineOrder, QuoteRequest
from .serializers import (
    AdminOrderDetailSerializer, AdminQuoteSerializer, PublicQuoteSerializer, QuoteCreateSerializer, AdminOrderListSerializer, CategorySerializer,
    OrderCreateSerializer, ProductDetailSerializer, ProductListSerializer,
    PublicOrderSerializer, QuoteSerializer, SiteSettingsSerializer, StatusUpdateSerializer,
)


class OrderSubmitThrottle(AnonRateThrottle):
    scope = "order_submit"


class LoginThrottle(AnonRateThrottle):
    scope = "login"


def order_error_response(exc):
    return Response(
        {"detail": exc.message, "code": exc.code, **exc.details},
        status=status.HTTP_409_CONFLICT if exc.code == "insufficient_stock" else status.HTTP_400_BAD_REQUEST,
    )


# ======================= public website API =======================

class WebsiteProductViewSet(viewsets.ReadOnlyModelViewSet):
    """GET /api/website/products/ and /api/website/products/{id}/ (active products only)."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get_queryset(self):
        qs = (
            Product.objects.filter(is_active=True, category__is_active=True)
            .select_related("category").prefetch_related("images", "options")
        )
        if self.action != "list":
            return qs
        p = self.request.query_params
        if q := p.get("search", "").strip():
            qs = qs.filter(Q(name__icontains=q) | Q(short_description__icontains=q) | Q(sku__iexact=q))
        if cat := p.get("category"):
            qs = qs.filter(category__slug=cat)
        for key, lookup in (("min_price", "price__gte"), ("max_price", "price__lte")):
            if p.get(key):
                try:
                    qs = qs.filter(**{lookup: Decimal(p[key])})
                except InvalidOperation:
                    pass
        if p.get("featured") == "1":
            qs = qs.filter(is_featured=True)
        if p.get("in_stock") == "1":
            qs = qs.filter(Q(is_made_to_order=True) | Q(stock_quantity__gt=0))
        ordering = {
            "price": ["price", "id"], "-price": ["-price", "id"],
            "popular": ["-sales_count", "-id"], "newest": ["-created_at", "-id"],
        }.get(p.get("ordering"), ["-is_featured", "-created_at", "-id"])
        return qs.order_by(*ordering)

    def get_serializer_class(self):
        return ProductListSerializer if self.action == "list" else ProductDetailSerializer


class WebsiteCategoryList(generics.ListAPIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = CategorySerializer
    pagination_class = None

    def get_queryset(self):
        return Category.objects.filter(is_active=True).annotate(
            product_count=Count("products", filter=Q(products__is_active=True))
        )


class WebsiteSettingsView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(SiteSettingsSerializer(SiteSettings.load()).data)


class CartQuoteView(APIView):
    """POST /api/website/cart/quote/ - server-side prices and stock check for the cart."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        s = QuoteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            priced, subtotal, fee, total = services.quote_cart(
                s.validated_data["items"], s.validated_data["delivery_method"]
            )
        except services.OrderError as exc:
            return order_error_response(exc)
        return Response({
            "items": [
                {"product_id": l["product"].id, "quantity": l["quantity"],
                 "unit_price": l["unit_price"], "line_total": l["line_total"],
                 "variations": l["variations"]}
                for l in priced
            ],
            "subtotal": subtotal, "delivery_fee": fee, "total": total,
        })


class OrderCreateView(APIView):
    """POST /api/website/orders/ - save a pending online order."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [OrderSubmitThrottle]

    def post(self, request):
        s = OrderCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = dict(s.validated_data)
        lines = [dict(l) for l in data.pop("items")]
        try:
            order, created = services.create_order(data, lines)
        except services.OrderError as exc:
            return order_error_response(exc)
        return Response(
            {
                "order": PublicOrderSerializer(order).data,
                # Click-to-chat: the customer must tap this and press send in WhatsApp.
                # We never claim the shop received it.
                "whatsapp": {
                    "mode": "click_to_chat",
                    "url": services.admin_whatsapp_url(order),
                    "delivered": False,
                },
                "duplicate": not created,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class QuoteRequestCreateView(APIView):
    """POST /api/website/quotes/ - a customer asks for a price on a custom or quote-only product."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [OrderSubmitThrottle]

    def post(self, request):
        s = QuoteCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            q, created = services.create_quote_request(dict(s.validated_data))
        except services.OrderError as exc:
            return order_error_response(exc)
        return Response(
            {
                "quote": PublicQuoteSerializer(q).data,
                # Click-to-chat only: nothing is sent until the customer presses send in WhatsApp.
                "whatsapp": {"mode": "click_to_chat", "url": services.quote_whatsapp_url(q), "delivered": False},
                "duplicate": not created,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class OrderReceiptView(APIView):
    """GET /api/website/orders/{idempotency_key}/ - receipt for the confirmation page.

    The key is a random UUID only the ordering browser knows, so order numbers
    cannot be used to read other customers' orders.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, key):
        order = generics.get_object_or_404(OnlineOrder, idempotency_key=key)
        return Response({
            "order": PublicOrderSerializer(order).data,
            "whatsapp": {"mode": "click_to_chat", "url": services.admin_whatsapp_url(order), "delivered": False},
        })


# ======================= POS admin API =======================

class AdminLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [LoginThrottle]

    def post(self, request):
        user = authenticate(
            username=request.data.get("username", ""), password=request.data.get("password", "")
        )
        if not user or not user.is_staff:
            return Response({"detail": "Invalid credentials."}, status=status.HTTP_400_BAD_REQUEST)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "username": user.get_username()})

class TemporaryAdminSetupView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        setup_secret = os.environ.get("ADMIN_SETUP_SECRET", "")
        supplied_secret = request.headers.get("X-Setup-Secret", "")

        if not setup_secret or not secrets.compare_digest(
            setup_secret, supplied_secret
        ):
            return Response(
                {"detail": "Unauthorized."},
                status=status.HTTP_403_FORBIDDEN
            )

        username = request.data.get("username", "").strip()
        password = request.data.get("password", "")

        if not username or len(password) < 12:
            return Response(
                {"detail": "Provide a username and a password of at least 12 characters."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if User.objects.filter(username=username).exists():
            return Response(
                {"detail": "Username already exists."},
                status=status.HTTP_400_BAD_REQUEST
            )

        user = User.objects.create_user(
            username=username,
            password=password,
            is_staff=True
        )

        return Response(
            {"detail": "Staff account created.", "username": user.username},
            status=status.HTTP_201_CREATED
        )

class AdminOrderViewSet(viewsets.ReadOnlyModelViewSet):
    """/api/pos/website-orders/ (staff token required)."""

    permission_classes = [IsAdminUser]
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        qs = OnlineOrder.objects.prefetch_related("items", "notifications")
        p = self.request.query_params
        if st := p.get("status"):
            qs = qs.filter(order_status=st)
        if q := p.get("search", "").strip():
            qs = qs.filter(
                Q(order_id__icontains=q) | Q(customer_name__icontains=q) | Q(customer_phone__icontains=q)
            )
        return qs

    def get_serializer_class(self):
        return AdminOrderListSerializer if self.action == "list" else AdminOrderDetailSerializer

    @action(detail=False, methods=["get"])
    def summary(self, request):
        counts = dict(
            OnlineOrder.objects.values_list("order_status").annotate(n=Count("id"))
        )
        return Response({
            "pending": counts.get(OnlineOrder.PENDING, 0),
            "counts": {k: counts.get(k, 0) for k, _ in OnlineOrder.STATUS_CHOICES},
            "total": sum(counts.values()),
            "latest_pending_id": (
                OnlineOrder.objects.filter(order_status=OnlineOrder.PENDING)
                .order_by("-id").values_list("id", flat=True).first()
            ),
        })

    @action(detail=True, methods=["patch"], url_path="status")
    def set_status(self, request, pk=None):
        s = StatusUpdateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        order = self.get_object()
        try:
            order = services.change_status(
                order.pk, s.validated_data["order_status"], s.validated_data.get("payment_status")
            )
        except services.OrderError as exc:
            return order_error_response(exc)
        order = self.get_queryset().get(pk=order.pk)
        return Response(AdminOrderDetailSerializer(order, context={"request": request}).data)


class AdminQuoteViewSet(viewsets.ModelViewSet):
    """/api/pos/quotes/ (staff token required). PATCH to set status, quoted amount and notes."""

    permission_classes = [IsAdminUser]
    http_method_names = ["get", "patch", "head", "options"]
    serializer_class = AdminQuoteSerializer

    def get_queryset(self):
        qs = QuoteRequest.objects.select_related("product").prefetch_related("product__images")
        p = self.request.query_params
        if st := p.get("status"):
            qs = qs.filter(status=st)
        if q := p.get("search", "").strip():
            qs = qs.filter(
                Q(reference__icontains=q) | Q(customer_name__icontains=q)
                | Q(customer_phone__icontains=q) | Q(product_name_snapshot__icontains=q)
            )
        return qs

    def partial_update(self, request, *args, **kwargs):
        allowed = {"status", "quoted_amount", "admin_notes"}
        if set(request.data) - allowed:
            return Response({"detail": "Only status, quoted amount and notes can be changed."}, status=400)
        return super().partial_update(request, *args, **kwargs)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        counts = dict(QuoteRequest.objects.values_list("status").annotate(n=Count("id")))
        return Response({
            "new": counts.get(QuoteRequest.NEW, 0),
            "counts": {k: counts.get(k, 0) for k, _ in QuoteRequest.STATUS_CHOICES},
            "total": sum(counts.values()),
        })
