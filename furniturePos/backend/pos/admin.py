from django.contrib import admin

from .models import (
    Category, Product, ProductImage, ProductOption, Sale, SiteSettings, StockMovement,
)


class ImageInline(admin.TabularInline):
    model = ProductImage
    extra = 1


class OptionInline(admin.TabularInline):
    model = ProductOption
    extra = 1


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "sort_order", "is_active")
    list_editable = ("sort_order", "is_active")
    search_fields = ("name",)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "sku", "category", "price", "stock_quantity", "is_active", "is_featured")
    list_filter = ("category", "is_active", "is_featured", "is_made_to_order")
    search_fields = ("name", "sku")
    inlines = [ImageInline, OptionInline]


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ("created_at", "product", "change", "reason", "reference", "balance_after")
    list_filter = ("reason",)
    readonly_fields = [f.name for f in StockMovement._meta.fields]

    def has_add_permission(self, request):
        return False


@admin.register(Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ("reference", "source", "total_amount", "created_at")


@admin.register(SiteSettings)
class SiteSettingsAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return not SiteSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False
