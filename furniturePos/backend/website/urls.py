from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import TemporaryAdminSetupView
from . import pos_admin, pos_sales, views

router = DefaultRouter()
router.register("website/products", views.WebsiteProductViewSet, basename="website-products")
router.register("pos/website-orders", views.AdminOrderViewSet, basename="pos-website-orders")
router.register("pos/quotes", views.AdminQuoteViewSet, basename="pos-quotes")
router.register("pos/categories", pos_admin.AdminCategoryViewSet, basename="pos-categories")
router.register("pos/products", pos_admin.AdminProductViewSet, basename="pos-products")
router.register("pos/sales", pos_sales.SaleViewSet, basename="pos-sales")

urlpatterns = [
    path("website/categories/", views.WebsiteCategoryList.as_view()),
    path("website/settings/", views.WebsiteSettingsView.as_view()),
    path("website/cart/quote/", views.CartQuoteView.as_view()),
    path("website/orders/", views.OrderCreateView.as_view()),
    path("website/quotes/", views.QuoteRequestCreateView.as_view()),
    path("website/orders/<uuid:key>/", views.OrderReceiptView.as_view()),
    path("pos/auth/login/", views.AdminLoginView.as_view()),
    path("pos/settings/", pos_admin.AdminSettingsView.as_view()),
    path("", include(router.urls)),
    path("pos/temporary-admin-setup/", TemporaryAdminSetupView.as_view()),
]
