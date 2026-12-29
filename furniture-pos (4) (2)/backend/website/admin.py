from django.contrib import admin

from .models import NotificationLog, OnlineOrder, OnlineOrderItem


class ItemInline(admin.TabularInline):
    model = OnlineOrderItem
    extra = 0
    readonly_fields = [f.name for f in OnlineOrderItem._meta.fields]
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class NotificationInline(admin.TabularInline):
    model = NotificationLog
    extra = 0
    readonly_fields = [f.name for f in NotificationLog._meta.fields]
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(OnlineOrder)
class OnlineOrderAdmin(admin.ModelAdmin):
    """Read-only here: status changes go through the API so stock stays consistent."""

    list_display = ("order_id", "customer_name", "total_amount", "order_status", "payment_status", "created_at")
    list_filter = ("order_status", "delivery_method")
    search_fields = ("order_id", "customer_name", "customer_phone")
    inlines = [ItemInline, NotificationInline]

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in OnlineOrder._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
