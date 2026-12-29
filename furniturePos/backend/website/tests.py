import uuid
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APITestCase

from pos.models import Category, Product, ProductOption, Sale, SiteSettings, StockMovement
from website.models import OnlineOrder


class OrderFlowTests(APITestCase):
    def setUp(self):
        cache.clear()  # reset rate-limit counters between tests
        s = SiteSettings.load()
        s.admin_whatsapp_number = "254711111111"
        s.delivery_fee = Decimal("1000")
        s.save()
        cat = Category.objects.create(name="Sofas")
        self.sofa = Product.objects.create(
            name="Sofa", sku="S1", category=cat, price=Decimal("45000"), stock_quantity=3)
        self.table = Product.objects.create(
            name="Table", sku="T1", category=cat, price=Decimal("8000"), stock_quantity=10)
        ProductOption.objects.create(product=self.sofa, kind="colour", value="Grey", price_delta=Decimal("2000"))
        ProductOption.objects.create(product=self.sofa, kind="colour", value="Beige")
        self.staff = get_user_model().objects.create_user("boss", password="pw12345678", is_staff=True)

    def payload(self, **over):
        data = {
            "idempotency_key": str(uuid.uuid4()),
            "customer_name": "John Doe", "customer_phone": "0712345678",
            "delivery_method": "delivery", "delivery_location": "Nairobi",
            "delivery_address": "Westlands", "customer_notes": "Deliver Saturday",
            "items": [
                {"product_id": self.sofa.id, "quantity": 1, "variations": {"colour": "Grey"}},
                {"product_id": self.table.id, "quantity": 1},
            ],
        }
        data.update(over)
        return data

    def place(self, **over):
        return self.client.post("/api/website/orders/", self.payload(**over), format="json")

    def login(self):
        self.client.credentials(HTTP_AUTHORIZATION="Token " + self.client.post(
            "/api/pos/auth/login/", {"username": "boss", "password": "pw12345678"}).data["token"])

    # --- placing orders ---
    def test_order_saved_pending_with_server_prices_and_no_stock_change(self):
        r = self.place(items=[
            {"product_id": self.sofa.id, "quantity": 1, "variations": {"colour": "Grey"}, "price": 1},
            {"product_id": self.table.id, "quantity": 1},
        ])
        self.assertEqual(r.status_code, 201, r.data)
        o = OnlineOrder.objects.get()
        self.assertEqual(o.subtotal, Decimal("55000"))  # 45000 + 2000 + 8000, client price ignored
        self.assertEqual(o.total_amount, Decimal("56000"))
        self.assertEqual(o.order_status, "pending")
        self.assertRegex(o.order_id, r"^ORD-\d+$")
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.stock_quantity, 3)  # not deducted yet
        self.assertFalse(r.data["whatsapp"]["delivered"])
        self.assertIn("wa.me/254711111111", r.data["whatsapp"]["url"])
        self.assertEqual(o.notifications.get().status, "link_generated")
        self.assertNotIn("customer_phone", r.data["order"])

    def test_duplicate_submission_returns_same_order(self):
        p = self.payload()
        a = self.client.post("/api/website/orders/", p, format="json")
        b = self.client.post("/api/website/orders/", p, format="json")
        self.assertEqual(a.status_code, 201)
        self.assertEqual(b.status_code, 200)
        self.assertTrue(b.data["duplicate"])
        self.assertEqual(OnlineOrder.objects.count(), 1)

    def test_rejects_more_than_stock(self):
        r = self.place(items=[{"product_id": self.sofa.id, "quantity": 4, "variations": {"colour": "Beige"}}])
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.data["code"], "insufficient_stock")
        self.assertEqual(OnlineOrder.objects.count(), 0)

    def test_split_lines_cannot_bypass_stock(self):
        lines = [{"product_id": self.sofa.id, "quantity": 2, "variations": {"colour": c}} for c in ("Grey", "Beige")]
        self.assertEqual(self.place(items=lines).status_code, 409)

    def test_inactive_product_blocked(self):
        self.table.is_active = False
        self.table.save()
        self.assertEqual(self.place().status_code, 400)

    def test_variation_required_and_validated(self):
        r = self.place(items=[{"product_id": self.sofa.id, "quantity": 1}])
        self.assertEqual(r.data["code"], "variation_required")
        r = self.place(items=[{"product_id": self.sofa.id, "quantity": 1, "variations": {"colour": "Pink"}}])
        self.assertEqual(r.data["code"], "variation_invalid")

    def test_validation_errors(self):
        self.assertEqual(self.place(customer_phone="123").status_code, 400)
        self.assertEqual(self.place(delivery_address="").status_code, 400)
        self.assertEqual(self.place(items=[]).status_code, 400)

    def test_collection_has_no_delivery_fee_and_needs_no_address(self):
        r = self.place(delivery_method="collection", delivery_location="", delivery_address="")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(OnlineOrder.objects.get().delivery_fee, Decimal("0"))

    def test_whatsapp_message_contents(self):
        from website.services import build_admin_message
        self.place()
        msg = build_admin_message(OnlineOrder.objects.get())
        for text in ("NEW FURNITURE ORDER", "Order Number: #ORD-", "Name: John Doe", "Sofa",
                     "KES 47,000", "Subtotal: KES 55,000", "TOTAL: KES 56,000",
                     "Payment Status: Pending", "Deliver Saturday"):
            self.assertIn(text, msg)

    # --- admin workflow ---
    def test_admin_endpoints_require_staff(self):
        self.place()
        self.assertIn(self.client.get("/api/pos/website-orders/").status_code, (401, 403))
        self.assertIn(self.client.get("/api/pos/website-orders/1/").status_code, (401, 403))

    def test_confirm_deducts_stock_cancel_restores(self):
        oid = self.place().data["order"]["order_id"]
        self.login()
        pk = OnlineOrder.objects.get(order_id=oid).pk
        r = self.client.patch(f"/api/pos/website-orders/{pk}/status/", {"order_status": "confirmed"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.stock_quantity, 2)
        r = self.client.patch(f"/api/pos/website-orders/{pk}/status/", {"order_status": "cancelled"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.stock_quantity, 3)
        self.assertEqual(StockMovement.objects.count(), 4)

    def test_confirm_blocked_when_stock_gone(self):
        self.place()
        Product.objects.filter(pk=self.sofa.pk).update(stock_quantity=0)
        self.login()
        pk = OnlineOrder.objects.get().pk
        r = self.client.patch(f"/api/pos/website-orders/{pk}/status/", {"order_status": "confirmed"}, format="json")
        self.assertEqual(r.status_code, 409)
        self.assertEqual(OnlineOrder.objects.get().order_status, "pending")

    def test_full_lifecycle_creates_sale_and_rejects_bad_transition(self):
        self.place()
        self.login()
        pk = OnlineOrder.objects.get().pk
        url = f"/api/pos/website-orders/{pk}/status/"
        self.assertEqual(self.client.patch(url, {"order_status": "completed"}, format="json").status_code, 400)
        for st in ("confirmed", "processing", "ready_for_delivery", "completed"):
            self.assertEqual(self.client.patch(url, {"order_status": st}, format="json").status_code, 200, st)
        o = OnlineOrder.objects.get()
        self.assertIsNotNone(o.sale)
        self.assertEqual(o.payment_status, "paid")
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.sales_count, 1)

    def test_price_change_does_not_alter_past_orders(self):
        self.place()
        self.table.price = Decimal("9999")
        self.table.name = "Renamed"
        self.table.save()
        item = OnlineOrder.objects.get().items.get(product=self.table)
        self.assertEqual(item.product_price_snapshot, Decimal("8000"))
        self.assertEqual(item.product_name_snapshot, "Table")

    # --- catalogue ---
    def test_catalogue_hides_inactive_and_filters(self):
        self.table.is_active = False
        self.table.save()
        r = self.client.get("/api/website/products/")
        self.assertEqual([p["name"] for p in r.data["results"]], ["Sofa"])
        self.assertEqual(self.client.get("/api/website/products/?search=sofa").data["count"], 1)
        self.assertEqual(self.client.get("/api/website/products/?min_price=50000").data["count"], 0)

    def test_receipt_lookup_needs_secret_key(self):
        key = self.payload()["idempotency_key"]
        self.client.post("/api/website/orders/", self.payload(idempotency_key=key), format="json")
        self.assertEqual(self.client.get(f"/api/website/orders/{key}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/website/orders/{uuid.uuid4()}/").status_code, 404)


class CatalogueAdminTests(APITestCase):
    """Product / category / settings management from the POS dashboard."""

    def setUp(self):
        cache.clear()  # reset rate-limit counters between tests
        User = get_user_model()
        User.objects.create_user("boss", password="pw12345678", is_staff=True)
        self.cat = Category.objects.create(name="Beds")
        self.client.credentials(HTTP_AUTHORIZATION="Token " + self.client.post(
            "/api/pos/auth/login/", {"username": "boss", "password": "pw12345678"}).data["token"])

    def body(self, **over):
        d = {"name": "Oak Bed", "sku": "BED-1", "category": self.cat.id, "price": "30000.00",
             "stock_quantity": 5, "options": [
                 {"kind": "size", "value": "Queen", "price_delta": "0"},
                 {"kind": "size", "value": "King", "price_delta": "5000"}]}
        d.update(over)
        return d

    @staticmethod
    def png():
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile
        from PIL import Image
        b = io.BytesIO()
        Image.new("RGB", (20, 20), "#c9a97c").save(b, "PNG")
        return SimpleUploadedFile("bed.png", b.getvalue(), content_type="image/png")

    def test_requires_staff(self):
        self.client.credentials()
        for url in ("/api/pos/products/", "/api/pos/categories/", "/api/pos/settings/"):
            self.assertIn(self.client.get(url).status_code, (401, 403))

    def test_create_product_with_options_logs_stock_and_shows_on_website(self):
        r = self.client.post("/api/pos/products/", self.body(), format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(len(r.data["options"]), 2)
        self.assertEqual(StockMovement.objects.get().change, 5)
        pub = self.client.get("/api/website/products/")
        self.assertEqual(pub.data["count"], 1)

    def test_validation_and_duplicates(self):
        self.client.post("/api/pos/products/", self.body(), format="json")
        self.assertEqual(self.client.post("/api/pos/products/", self.body(), format="json").status_code, 400)  # sku
        dup = self.body(sku="X", options=[{"kind": "size", "value": "A"}, {"kind": "size", "value": "a"}])
        self.assertEqual(self.client.post("/api/pos/products/", dup, format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/pos/products/", self.body(sku="Y", price="0"), format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/pos/products/", self.body(sku="Z", stock_quantity=-1), format="json").status_code, 400)

    def test_update_price_stock_options_and_deactivate(self):
        pid = self.client.post("/api/pos/products/", self.body(), format="json").data["id"]
        opts = self.client.get(f"/api/pos/products/{pid}/").data["options"]
        r = self.client.patch(f"/api/pos/products/{pid}/", {
            "price": "32000", "stock_quantity": 2,
            "options": [{**opts[0], "price_delta": "100"}]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(len(r.data["options"]), 1)  # the omitted option was removed
        self.assertEqual(StockMovement.objects.first().change, -3)
        self.assertEqual(self.client.get(f"/api/website/products/{pid}/").data["price"], "32000.00")
        self.client.patch(f"/api/pos/products/{pid}/", {"is_active": False}, format="json")
        self.assertEqual(self.client.get(f"/api/website/products/{pid}/").status_code, 404)
        self.assertEqual(self.client.get("/api/pos/products/?active=0").data["count"], 1)

    def test_image_upload_main_and_delete(self):
        pid = self.client.post("/api/pos/products/", self.body(), format="json").data["id"]
        r = self.client.post(f"/api/pos/products/{pid}/images/", {"image": [self.png(), self.png()]}, format="multipart")
        self.assertEqual(r.status_code, 201, r.data)
        ids = [i["id"] for i in r.data["images"]]
        self.assertEqual(len(ids), 2)
        r = self.client.patch(f"/api/pos/products/{pid}/images/{ids[1]}/", {"main": True}, format="json")
        self.assertEqual(r.data["images"][0]["id"], ids[1])
        self.assertEqual(self.client.delete(f"/api/pos/products/{pid}/images/{ids[0]}/").data["images"].__len__(), 1)
        from django.core.files.uploadedfile import SimpleUploadedFile
        bad = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        self.assertEqual(self.client.post(f"/api/pos/products/{pid}/images/", {"image": bad}, format="multipart").status_code, 400)

    def test_cannot_delete_product_with_orders_but_can_delete_unused(self):
        pid = self.client.post("/api/pos/products/", self.body(options=[]), format="json").data["id"]
        other = self.client.post("/api/pos/products/", self.body(sku="B2", options=[]), format="json").data["id"]
        self.client.credentials()
        self.client.post("/api/website/orders/", {
            "idempotency_key": str(uuid.uuid4()), "customer_name": "Jo Doe", "customer_phone": "0712345678",
            "delivery_method": "collection", "items": [{"product_id": pid, "quantity": 1}]}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION="Token " + self.client.post(
            "/api/pos/auth/login/", {"username": "boss", "password": "pw12345678"}).data["token"])
        self.assertEqual(self.client.delete(f"/api/pos/products/{pid}/").status_code, 409)
        self.assertEqual(self.client.delete(f"/api/pos/products/{other}/").status_code, 204)

    def test_category_crud_and_protection(self):
        r = self.client.post("/api/pos/categories/", {"name": "Sofas", "sort_order": 2}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["slug"], "sofas")
        cid = r.data["id"]
        self.assertEqual(self.client.patch(f"/api/pos/categories/{cid}/", {"is_active": False}, format="json").status_code, 200)
        self.assertNotIn("Sofas", [c["name"] for c in self.client.get("/api/website/categories/").data])
        self.client.post("/api/pos/products/", self.body(category=cid, options=[]), format="json")
        self.assertEqual(self.client.delete(f"/api/pos/categories/{cid}/").status_code, 409)

    def test_settings_update_normalises_whatsapp(self):
        r = self.client.patch("/api/pos/settings/", {"admin_whatsapp_number": "0712 345 678", "delivery_fee": "1500"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(self.client.get("/api/website/settings/").data["whatsapp_number"], "254712345678")
        self.assertEqual(self.client.patch("/api/pos/settings/", {"admin_whatsapp_number": "12"}, format="json").status_code, 400)


class WalkInSaleTests(APITestCase):
    def setUp(self):
        cache.clear()
        get_user_model().objects.create_user("till", password="pw12345678", is_staff=True)
        cat = Category.objects.create(name="Sofas")
        self.sofa = Product.objects.create(name="Sofa", sku="S1", category=cat, price=Decimal("45000"), stock_quantity=3)
        self.table = Product.objects.create(name="Table", sku="T1", category=cat, price=Decimal("8000"), stock_quantity=10)
        self.custom = Product.objects.create(name="Custom", sku="C1", category=cat, price=Decimal("30000"),
                                             stock_quantity=0, is_made_to_order=True)
        ProductOption.objects.create(product=self.table, kind="size", value="Big", price_delta=Decimal("500"))
        self.login()

    def login(self):
        t = self.client.post("/api/pos/auth/login/", {"username": "till", "password": "pw12345678"}).data["token"]
        self.client.credentials(HTTP_AUTHORIZATION="Token " + t)

    def sale(self, **over):
        d = {"idempotency_key": str(uuid.uuid4()), "payment_method": "cash", "amount_tendered": "60000",
             "items": [{"product_id": self.sofa.id, "quantity": 1},
                       {"product_id": self.table.id, "quantity": 1, "variations": {"size": "Big"}}]}
        d.update(over)
        return self.client.post("/api/pos/sales/", d, format="json")

    def test_requires_staff(self):
        self.client.credentials()
        self.assertIn(self.client.post("/api/pos/sales/", {}, format="json").status_code, (401, 403))
        self.assertIn(self.client.get("/api/pos/sales/").status_code, (401, 403))

    def test_cash_sale_prices_stock_change_and_receipt_number(self):
        r = self.sale(amount_tendered="70000", items=[{"product_id": self.sofa.id, "quantity": 1, "unit_price": 1},
                             {"product_id": self.table.id, "quantity": 2, "variations": {"size": "Big"}}])
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(Decimal(r.data["subtotal"]), Decimal("62000"))  # 45000 + 2 x 8500, client price ignored
        self.assertEqual(Decimal(r.data["total_amount"]), Decimal("62000"))
        self.sale_ok = r.data
        self.assertRegex(r.data["reference"], r"^RCP-\d+$")
        self.sofa.refresh_from_db(); self.table.refresh_from_db()
        self.assertEqual((self.sofa.stock_quantity, self.table.stock_quantity), (2, 8))
        self.assertEqual(self.sofa.sales_count, 1)
        self.assertEqual(StockMovement.objects.filter(reason="pos_sale").count(), 2)

    def test_cash_change_and_insufficient_cash(self):
        r = self.sale(amount_tendered="60000")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Decimal(r.data["change_due"]), Decimal("6500"))  # 60000 - 53500
        self.assertEqual(self.sale(amount_tendered="1000").data["code"], "insufficient_payment")
        self.assertEqual(self.sale(amount_tendered=None).status_code, 400)

    def test_mpesa_needs_no_tendered_and_normalises_reference(self):
        r = self.sale(payment_method="mpesa", amount_tendered=None, payment_reference=" qk12 abc ")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["payment_reference"], "QK12ABC")
        self.assertEqual(Decimal(r.data["change_due"]), Decimal("0"))

    def test_discount_rules(self):
        r = self.sale(discount="3500", amount_tendered="50000")
        self.assertEqual(Decimal(r.data["total_amount"]), Decimal("50000"))
        self.assertEqual(self.sale(discount="999999").data["code"], "discount_too_large")
        self.assertEqual(self.sale(discount="-1").status_code, 400)

    def test_stock_limits_and_split_lines(self):
        r = self.sale(items=[{"product_id": self.sofa.id, "quantity": 4}])
        self.assertEqual(r.status_code, 409)
        r = self.sale(items=[{"product_id": self.sofa.id, "quantity": 2}, {"product_id": self.sofa.id, "quantity": 2}])
        self.assertEqual(r.status_code, 409)
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.stock_quantity, 3)
        self.assertEqual(Sale.objects.count(), 0)

    def test_made_to_order_does_not_touch_stock_and_variation_required(self):
        self.assertEqual(self.sale(items=[{"product_id": self.custom.id, "quantity": 1}], amount_tendered="30000").status_code, 201)
        self.custom.refresh_from_db()
        self.assertEqual(self.custom.stock_quantity, 0)
        self.assertEqual(self.sale(items=[{"product_id": self.table.id, "quantity": 1}]).data["code"], "variation_required")

    def test_hidden_product_cannot_be_sold(self):
        self.table.is_active = False
        self.table.save()
        self.assertEqual(self.sale().status_code, 400)

    def test_double_submit_creates_one_sale(self):
        key = str(uuid.uuid4())
        a, b = self.sale(idempotency_key=key), self.sale(idempotency_key=key)
        self.assertEqual((a.status_code, b.status_code), (201, 200))
        self.assertTrue(b.data["duplicate"])
        self.assertEqual(Sale.objects.count(), 1)
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.stock_quantity, 2)  # deducted once

    def test_void_restores_stock_once(self):
        sid = self.sale().data["id"]
        self.assertEqual(self.client.post(f"/api/pos/sales/{sid}/void/", {"reason": ""}, format="json").data["code"], "reason_required")
        r = self.client.post(f"/api/pos/sales/{sid}/void/", {"reason": "Customer changed mind"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["status"], "voided")
        self.sofa.refresh_from_db(); self.table.refresh_from_db()
        self.assertEqual((self.sofa.stock_quantity, self.table.stock_quantity, self.sofa.sales_count), (3, 10, 0))
        self.assertEqual(self.client.post(f"/api/pos/sales/{sid}/void/", {"reason": "again"}, format="json").status_code, 409)
        self.sofa.refresh_from_db()
        self.assertEqual(self.sofa.stock_quantity, 3)

    def test_void_not_allowed_for_online_sales(self):
        online = Sale.objects.create(reference="SALE-X", source="online", total_amount=Decimal("100"))
        self.assertEqual(self.client.post(f"/api/pos/sales/{online.id}/void/", {"reason": "oops"}, format="json").data["code"], "not_walk_in")

    def test_history_filters_and_summary(self):
        self.sale(); self.sale(payment_method="mpesa", amount_tendered=None, discount="500")
        sid = self.sale().data["id"]
        self.client.post(f"/api/pos/sales/{sid}/void/", {"reason": "mistake"}, format="json")
        self.assertEqual(self.client.get("/api/pos/sales/").data["count"], 3)
        self.assertEqual(self.client.get("/api/pos/sales/?status=voided").data["count"], 1)
        self.assertEqual(self.client.get("/api/pos/sales/?payment_method=mpesa").data["count"], 1)
        s = self.client.get("/api/pos/sales/summary/").data
        self.assertEqual(s["sales_count"], 2)
        self.assertEqual(s["voided_count"], 1)
        self.assertEqual(Decimal(str(s["revenue"])), Decimal("53500") + Decimal("53000"))
        self.assertEqual(s["by_payment_method"]["mpesa"]["count"], 1)
        self.assertEqual(self.client.get("/api/pos/sales/summary/?date=nope").status_code, 400)

    def test_online_order_completion_still_records_a_sale_with_items(self):
        self.client.credentials()
        r = self.client.post("/api/website/orders/", {
            "idempotency_key": str(uuid.uuid4()), "customer_name": "Jo Doe", "customer_phone": "0712345678",
            "delivery_method": "collection", "items": [{"product_id": self.sofa.id, "quantity": 1}]}, format="json")
        self.login()
        pk = OnlineOrder.objects.get().pk
        for st in ("confirmed", "processing", "ready_for_delivery", "completed"):
            self.client.patch(f"/api/pos/website-orders/{pk}/status/", {"order_status": st}, format="json")
        sale = Sale.objects.get(source="online")
        self.assertEqual(sale.items.count(), 1)
        self.assertEqual(sale.customer_name, "Jo Doe")


class QuoteOnlyTests(APITestCase):
    def setUp(self):
        cache.clear()
        s = SiteSettings.load()
        s.admin_whatsapp_number = "254711111111"
        s.save()
        cat = Category.objects.create(name="Custom")
        self.fixed = Product.objects.create(name="Chair", sku="C1", category=cat, price=Decimal("5000"), stock_quantity=5)
        self.from_p = Product.objects.create(name="Wardrobe", sku="W1", category=cat, price=Decimal("75000"),
                                             is_made_to_order=True, price_type="from")
        self.quote_p = Product.objects.create(name="Bookshelf", sku="B1", category=cat, price=Decimal("30000"),
                                              is_made_to_order=True, price_type="quote")
        self.staff = get_user_model().objects.create_user("boss", password="pw12345678", is_staff=True)

    def quote_payload(self, **over):
        d = {"idempotency_key": str(uuid.uuid4()), "product_id": self.from_p.id, "customer_name": "Jane Doe",
             "customer_phone": "0712345678", "details": "3 metre wardrobe, oak finish, sliding doors"}
        d.update(over)
        return d

    def test_public_price_display(self):
        r = self.client.get(f"/api/website/products/{self.quote_p.id}/")
        self.assertIsNone(r.data["price"])
        self.assertTrue(r.data["requires_quote"])
        r = self.client.get(f"/api/website/products/{self.from_p.id}/")
        self.assertEqual(Decimal(r.data["price"]), Decimal("75000"))
        self.assertEqual(r.data["price_type"], "from")
        self.assertFalse(self.client.get(f"/api/website/products/{self.fixed.id}/").data["requires_quote"])

    def test_cart_and_order_reject_quote_only(self):
        for p in (self.from_p, self.quote_p):
            r = self.client.post("/api/website/cart/quote/", {"items": [{"product_id": p.id, "quantity": 1}]}, format="json")
            self.assertEqual(r.status_code, 400)
            self.assertEqual(r.data["code"], "quote_only")
        r = self.client.post("/api/website/orders/", {
            "idempotency_key": str(uuid.uuid4()), "customer_name": "A B", "customer_phone": "0712345678",
            "delivery_method": "collection", "items": [{"product_id": self.quote_p.id, "quantity": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(OnlineOrder.objects.count(), 0)

    def test_till_rejects_quote_only(self):
        self.client.force_authenticate(self.staff)
        r = self.client.post("/api/pos/sales/", {
            "idempotency_key": str(uuid.uuid4()), "payment_method": "card", "discount": "0",
            "items": [{"product_id": self.from_p.id, "quantity": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(Sale.objects.count(), 0)

    def test_quote_request_created_once(self):
        d = self.quote_payload()
        r1 = self.client.post("/api/website/quotes/", d, format="json")
        r2 = self.client.post("/api/website/quotes/", d, format="json")
        self.assertEqual((r1.status_code, r2.status_code), (201, 200))
        self.assertEqual(r1.data["quote"]["reference"], r2.data["quote"]["reference"])
        self.assertFalse(r1.data["whatsapp"]["delivered"])
        self.assertIn("wa.me/254711111111", r1.data["whatsapp"]["url"])
        self.assertNotIn("customer_phone", r1.data["quote"])
        from website.models import QuoteRequest
        self.assertEqual(QuoteRequest.objects.count(), 1)

    def test_quote_request_validation(self):
        r = self.client.post("/api/website/quotes/", self.quote_payload(customer_phone="123", details="x"), format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("customer_phone", r.data)
        r = self.client.post("/api/website/quotes/", self.quote_payload(product_id=None), format="json")
        self.assertIn("custom_title", r.data)
        r = self.client.post("/api/website/quotes/", self.quote_payload(product_id=None, custom_title="Corner TV unit"), format="json")
        self.assertEqual(r.status_code, 201)

    def test_admin_quotes_protected_and_editable(self):
        q = self.client.post("/api/website/quotes/", self.quote_payload(), format="json").data["quote"]
        self.assertEqual(self.client.get("/api/pos/quotes/").status_code, 401)
        self.client.force_authenticate(self.staff)
        rows = self.client.get("/api/pos/quotes/").data["results"] if "results" in self.client.get("/api/pos/quotes/").data else self.client.get("/api/pos/quotes/").data
        self.assertEqual(rows[0]["reference"], q["reference"])
        pk = rows[0]["id"]
        r = self.client.patch(f"/api/pos/quotes/{pk}/", {"status": "quoted", "quoted_amount": "82000"}, format="json")
        self.assertEqual((r.status_code, r.data["status"]), (200, "quoted"))
        self.assertEqual(self.client.patch(f"/api/pos/quotes/{pk}/", {"customer_name": "Hacker"}, format="json").status_code, 400)
        self.assertEqual(self.client.get("/api/pos/quotes/summary/").data["counts"]["quoted"], 1)

    def test_admin_product_price_rules(self):
        self.client.force_authenticate(self.staff)
        base = {"name": "Bed", "sku": "BED1", "category": self.fixed.category_id}
        self.assertEqual(self.client.post("/api/pos/products/", {**base, "price_type": "fixed"}, format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/pos/products/", {**base, "price_type": "from", "price": "0"}, format="json").status_code, 400)
        r = self.client.post("/api/pos/products/", {**base, "price_type": "quote"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)


class StatusUpdateMessageTests(APITestCase):
    def setUp(self):
        cache.clear()
        cat = Category.objects.create(name="Beds")
        self.p = Product.objects.create(name="Bed", sku="B9", category=cat, price=Decimal("20000"), stock_quantity=5)
        self.staff = get_user_model().objects.create_user("boss2", password="pw12345678", is_staff=True)
        r = self.client.post("/api/website/orders/", {
            "idempotency_key": str(uuid.uuid4()), "customer_name": "Amina Wanjiru", "customer_phone": "0712345678",
            "delivery_method": "delivery", "delivery_location": "Nairobi", "delivery_address": "Kilimani",
            "items": [{"product_id": self.p.id, "quantity": 1}]}, format="json")
        self.oid = OnlineOrder.objects.get(order_id=r.data["order"]["order_id"]).pk
        self.client.force_authenticate(self.staff)

    def test_each_status_change_prepares_a_message_and_logs_it_honestly(self):
        d = self.client.get(f"/api/pos/website-orders/{self.oid}/").data
        self.assertIsNone(d["customer_update"])  # pending: nothing to tell yet
        for st, word in [("confirmed", "confirmed"), ("processing", "being prepared"),
                         ("ready_for_delivery", "ready for delivery"), ("completed", "complete")]:
            r = self.client.patch(f"/api/pos/website-orders/{self.oid}/status/", {"order_status": st}, format="json")
            self.assertEqual(r.status_code, 200, r.data)
            u = r.data["customer_update"]
            self.assertIn(word, u["message"])
            self.assertTrue(u["message"].startswith("Hello Amina"))
            self.assertEqual(u["number"], "254712345678")
        logs = OnlineOrder.objects.get(pk=self.oid).notifications.filter(channel="whatsapp_customer_update")
        self.assertEqual(logs.count(), 4)
        self.assertFalse(logs.exclude(status="link_generated").exists())  # never claims it was sent

    def test_cancel_message(self):
        r = self.client.patch(f"/api/pos/website-orders/{self.oid}/status/", {"order_status": "cancelled"}, format="json")
        self.assertIn("cancelled", r.data["customer_update"]["message"])
