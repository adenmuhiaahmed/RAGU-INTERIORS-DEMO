"""Load demo furniture data. Images are generated placeholders: replace them with
real product photography from the Django admin (Products > Images)."""
import io
import random
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.utils import timezone
from datetime import timedelta
from PIL import Image, ImageDraw, ImageFont

from pos.models import Category, Product, ProductImage, ProductOption, SiteSettings

CATEGORIES = [
    "Sofas & Couches", "Beds", "Wardrobes", "Dining Tables", "Dining Chairs",
    "Coffee Tables", "TV Stands", "Office Furniture", "Cabinets", "Mattresses",
    "Outdoor Furniture", "Custom-Made Furniture",
]

# (name, category, price, stock, dims, material, short description, options)
PRODUCTS = [
    ("Nairobi 5-Seater Sofa", "Sofas & Couches", 45000, 6, "260 x 95 x 85 cm", "Hardwood frame, linen fabric",
     "Deep-seat five-seater with removable covers.", {"colour": [("Oatmeal", 0), ("Charcoal", 2000), ("Sage", 2000)]}),
    ("Karen 3-Seater Sofa", "Sofas & Couches", 32000, 4, "200 x 90 x 82 cm", "Hardwood frame, velvet",
     "Compact three-seater with soft velvet finish.", {"colour": [("Taupe", 0), ("Forest", 1500)]}),
    ("Lamu Platform Bed", "Beds", 38000, 5, "Queen / King", "Mahogany",
     "Low-profile solid mahogany bed with headboard.", {"size": [("Queen 5x6", 0), ("King 6x6", 6000)]}),
    ("Kisumu Upholstered Bed", "Beds", 42500, 3, "Queen 5x6", "Plywood, linen",
     "Tall padded headboard in a soft neutral weave.", {"colour": [("Beige", 0), ("Grey", 0)]}),
    ("Mombasa 3-Door Wardrobe", "Wardrobes", 52000, 3, "180 x 55 x 210 cm", "MDF, oak veneer",
     "Three doors, mirror panel and hanging rails.", {}),
    ("Naivasha Sliding Wardrobe", "Wardrobes", 68000, 2, "220 x 60 x 230 cm", "MDF, matte lacquer",
     "Sliding doors that save floor space.", {"colour": [("White", 0), ("Walnut", 3000)]}),
    ("Embu 6-Seater Dining Table", "Dining Tables", 56000, 4, "180 x 90 x 76 cm", "Solid mahogany",
     "Seats six comfortably; hand-finished top.", {"size": [("6-seater", 0), ("8-seater", 12000)]}),
    ("Thika Round Dining Table", "Dining Tables", 34000, 5, "120 cm round", "Oak veneer, steel base",
     "Round table that suits smaller dining rooms.", {}),
    ("Savannah Dining Chair", "Dining Chairs", 6500, 24, "45 x 52 x 90 cm", "Beech, fabric seat",
     "Curved back with a padded seat.", {"colour": [("Natural", 0), ("Black", 500)]}),
    ("Nyeri Cane Chair", "Dining Chairs", 7800, 12, "46 x 54 x 88 cm", "Rattan, teak",
     "Woven cane back for a light, airy look.", {}),
    ("Kilifi Coffee Table", "Coffee Tables", 8000, 10, "110 x 60 x 42 cm", "Mango wood",
     "Low rectangular table with lower shelf.", {}),
    ("Marble Top Coffee Table", "Coffee Tables", 18500, 4, "100 x 55 x 45 cm", "Marble, brass",
     "Statement marble top on a brass frame.", {}),
    ("Westlands TV Stand", "TV Stands", 24000, 7, "180 x 40 x 55 cm", "MDF, oak veneer",
     "Holds TVs to 75 inches, with cable management.", {"colour": [("Oak", 0), ("Walnut", 1500)]}),
    ("Floating TV Unit", "TV Stands", 29500, 3, "200 x 35 x 30 cm", "Lacquered MDF",
     "Wall-mounted unit with soft-close drawers.", {}),
    ("Executive Office Desk", "Office Furniture", 36000, 5, "160 x 75 x 76 cm", "Solid wood, leather top",
     "Spacious desk with three drawers.", {}),
    ("Ergonomic Office Chair", "Office Furniture", 15500, 14, "65 x 65 x 110 cm", "Mesh, steel",
     "Adjustable lumbar support and arms.", {"colour": [("Black", 0), ("Grey", 0)]}),
    ("Kitchen Storage Cabinet", "Cabinets", 27000, 6, "90 x 40 x 180 cm", "MDF, laminate",
     "Tall cabinet with four shelves.", {}),
    ("Glass Display Cabinet", "Cabinets", 39000, 2, "100 x 40 x 190 cm", "Hardwood, tempered glass",
     "Lit display cabinet for crockery and collectibles.", {}),
    ("Orthopaedic Mattress", "Mattresses", 28000, 15, "6 x 6 ft, 10 in", "High-density foam",
     "Firm support for a good night's sleep.", {"size": [("5x6", 0), ("6x6", 4000)]}),
    ("Pillow-Top Mattress", "Mattresses", 36000, 8, "6 x 6 ft, 12 in", "Memory foam, spring",
     "Plush top layer over pocket springs.", {"size": [("5x6", 0), ("6x6", 5000)]}),
    ("Teak Garden Bench", "Outdoor Furniture", 19500, 6, "150 x 55 x 85 cm", "Treated teak",
     "Weather-resistant bench for patios.", {}),
    ("Rattan Patio Set", "Outdoor Furniture", 58000, 3, "Sofa, 2 chairs, table", "PE rattan, aluminium",
     "Four-piece outdoor lounge set with cushions.", {"colour": [("Brown", 0), ("Grey", 0)]}),
    ("Made-to-Measure Bookshelf", "Custom-Made Furniture", 30000, 0, "Built to your size", "Your choice of wood",
     "Tell us the space; we build to fit. Price is a starting estimate.", {}),
    ("Custom Wardrobe", "Custom-Made Furniture", 75000, 0, "Built to your size", "Your choice of finish",
     "Fitted wardrobe designed around your room.", {}),
]

TONES = [("#d9c9b3", "#a68a64"), ("#e8dfd0", "#8b6f4e"), ("#cfc3b0", "#5e4b3a"), ("#ddd5c7", "#3d3a36")]
SWATCHES = {"oatmeal": "#d8cdb9", "charcoal": "#3d3a36", "sage": "#9aa58a", "taupe": "#a89a8a",
            "forest": "#3f5a46", "beige": "#d9c9b3", "grey": "#9a9a98", "white": "#f4f1ec",
            "walnut": "#5b3f2a", "natural": "#c9a97c", "black": "#222222", "oak": "#b98b56",
            "brown": "#6b4a30"}


def placeholder(name, tone_idx, variant):
    light, dark = TONES[tone_idx % len(TONES)]
    w, h = 900, 700
    img = Image.new("RGB", (w, h), light)
    d = ImageDraw.Draw(img)
    for y in range(h):  # soft vertical gradient
        t = y / h
        c = tuple(int(int(light[i:i + 2], 16) * (1 - t * 0.25)) for i in (1, 3, 5))
        d.line([(0, y), (w, y)], fill=c)
    d.rectangle([0, int(h * 0.72), w, h], fill=dark)  # floor
    x0 = 150 + variant * 40
    d.rounded_rectangle([x0, 330, w - x0, 500], 24, fill=dark)  # abstract furniture block
    d.rounded_rectangle([x0 + 20, 260, w - x0 - 20, 360], 24, fill=light)
    try:
        font = ImageFont.load_default(size=34)
    except TypeError:
        font = ImageFont.load_default()
    d.text((40, 40), name, fill="#2b2926", font=font)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=82)
    return ContentFile(buf.getvalue())


class Command(BaseCommand):
    help = "Seed demo categories, products, settings and an admin user."

    def add_arguments(self, parser):
        parser.add_argument("--admin-password", default="admin12345")

    def handle(self, *args, **opts):
        random.seed(7)
        s = SiteSettings.load()
        s.shop_name = "Maple & Oak Furniture"
        s.admin_whatsapp_number = "254700000000"  # CHANGE in Django admin > Site settings
        s.contact_phone = "+254 700 000 000"
        s.contact_email = "hello@example.com"
        s.shop_address = "Ngong Road, Nairobi, Kenya"
        s.opening_hours = "Mon-Sat 8:30am - 6:00pm"
        s.free_delivery_threshold = Decimal("100000")
        s.save()

        cats = {}
        for i, name in enumerate(CATEGORIES):
            cats[name], _ = Category.objects.get_or_create(name=name, defaults={"sort_order": i})

        for n, (name, cat, price, stock, dims, mat, short, opts_) in enumerate(PRODUCTS):
            product, created = Product.objects.get_or_create(
                sku=f"FUR-{1000 + n}",
                defaults=dict(
                    name=name, category=cats[cat], price=Decimal(price), stock_quantity=stock,
                    dimensions=dims, material=mat, short_description=short,
                    description=f"{short} Crafted with {mat.lower()}. Dimensions: {dims}. "
                                "Delivered and assembled by our team.",
                    is_made_to_order=(stock == 0),
                    price_type=({'Made-to-Measure Bookshelf': 'quote', 'Custom Wardrobe': 'from'}.get(name, 'fixed')), is_customizable=(cat == "Custom-Made Furniture"),
                    is_featured=(n % 4 == 0), sales_count=random.randint(0, 40),
                ),
            )
            if not created:
                continue
            if n % 5 == 0:  # make a few "new arrivals" and some older stock
                pass
            else:
                Product.objects.filter(pk=product.pk).update(
                    created_at=timezone.now() - timedelta(days=random.randint(35, 200))
                )
            for v in range(3):
                img = ProductImage(product=product, sort_order=v, alt_text=f"{name} view {v + 1}")
                img.image.save(f"{product.sku}-{v}.jpg", placeholder(name, n + v, v), save=True)
            for kind, values in opts_.items():
                for value, delta in values:
                    ProductOption.objects.create(
                        product=product, kind=kind, value=value, price_delta=Decimal(delta),
                        swatch=SWATCHES.get(value.lower(), "") if kind == "colour" else "",
                    )

        User = get_user_model()
        if not User.objects.filter(username="admin").exists():
            User.objects.create_superuser("admin", "admin@example.com", opts["admin_password"])
            self.stdout.write("Created admin user 'admin'.")
        self.stdout.write(self.style.SUCCESS(
            f"Seeded {Category.objects.count()} categories, {Product.objects.count()} products."))
