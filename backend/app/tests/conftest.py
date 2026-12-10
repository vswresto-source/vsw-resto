"""
Pytest session fixture for VSW Restaurant OS backend tests.
Configures test-only SQLite isolation, creates SQLAlchemy 2 schema tables,
and seeds the isolated demo fixture ONLY for automated test execution.
"""

import os
import sys

# Configure isolated test environment BEFORE any app module imports
TEST_DB_PATH = "/tmp/vsw_pytest_stage1.db"
os.environ["ENVIRONMENT"] = "test"
os.environ["ALLOW_MOCK_AUTH"] = "true"
os.environ["TEST_DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
os.environ["RATE_LIMIT_ENABLED"] = "true"

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

import pytest

if os.path.exists(TEST_DB_PATH):
    os.remove(TEST_DB_PATH)

import app.models  # noqa: E402, F401
from app.core.security import hash_secret  # noqa: E402
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.models.menu import MenuCategory, MenuItem  # noqa: E402
from app.models.order import Order, OrderItem  # noqa: E402
from app.models.restaurant import Branch, Restaurant, RestaurantMember, RestaurantSetting  # noqa: E402
from app.models.table import RestaurantTable  # noqa: E402
from app.models.waiter import WaiterModel  # noqa: E402


def _seed_test_fixtures() -> None:
    db = SessionLocal()
    try:
        demo = db.query(Restaurant).filter(Restaurant.id == "rest_demo_annapurna").first()
        if not demo:
            db.add(
                Restaurant(
                    id="rest_demo_annapurna",
                    name="Annapurna Pure Veg",
                    tagline="Authentic Indian Cuisine",
                    owner_id="usr_demo_owner",
                    owner_email="owner@annapurna.com",
                    owner_name="V. S. Wagaraj",
                    phone="+91 98450 12345",
                    address="100 Feet Road, Indiranagar",
                    city="Bengaluru",
                    state="Karnataka",
                    pin_code="560038",
                    currency="INR",
                    gst_percentage=5.0,
                    phonepe_upi_vpa="annapurna.resto@ybl",
                    phonepe_merchant_id="M_ANNAPURNA_VSW",
                    payment_policy="hybrid",
                    is_active=True,
                    is_demo=True,
                )
            )
            db.flush()
            db.add(
                Branch(
                    id="br_anna_01",
                    restaurant_id="rest_demo_annapurna",
                    name="Annapurna Indiranagar Main",
                    branch_code="BLR-IND-01",
                    phone="+91 98450 12345",
                    address="100 Feet Road, Indiranagar, Bengaluru",
                    is_main_branch=True,
                    is_active=True,
                )
            )
            db.add(
                Branch(
                    id="br_anna_express_02",
                    restaurant_id="rest_demo_annapurna",
                    name="Annapurna Express Koramangala",
                    branch_code="BLR-KOR-02",
                    phone="+91 98450 12346",
                    address="80 Feet Road, Koramangala, Bengaluru",
                    is_main_branch=False,
                    is_active=True,
                )
            )
            db.add(
                RestaurantMember(
                    id="mem_test_owner_01",
                    user_id="owner_demo_annapurna",
                    user_email="owner@annapurna.com",
                    display_name="V. S. Wagaraj",
                    restaurant_id="rest_demo_annapurna",
                    branch_id=None,
                    role="owner",
                    is_active=True,
                )
            )
            db.add(
                RestaurantMember(
                    id="mem_test_waiter_01",
                    user_id="staff_waiter_ramesh",
                    user_email="ramesh.waiter@annapurna.com",
                    display_name="Ramesh Kumar (W-01)",
                    restaurant_id="rest_demo_annapurna",
                    branch_id=None,
                    role="waiter",
                    is_active=True,
                )
            )
            db.add(
                RestaurantSetting(
                    restaurant_id="rest_demo_annapurna",
                    timezone="Asia/Kolkata",
                    auto_accept_orders=False,
                    allow_customer_order_cancel=False,
                    service_charge_percent=0.0,
                    packaging_charge_paise=0,
                    kot_print_enabled=True,
                    kds_pin_hash=hash_secret("1234"),
                )
            )
            default_waiter_pin_hash = hash_secret("1234")
            for wid, wname, wphone, wcode, wsec, wserved in [
                ("wtr_1", "Rajesh Kumar", "+91 98765 43210", "EMP-101", "Main Dining Hall, Garden Patio", 42),
                ("wtr_2", "Suresh Patel", "+91 98765 43211", "EMP-102", "AC Family Section", 38),
                ("wtr_3", "Ankit Sharma", "+91 98765 43212", "EMP-103", "Rooftop Lounge, Main Dining Hall", 29),
            ]:
                db.add(
                    WaiterModel(
                        id=wid,
                        restaurant_id="rest_demo_annapurna",
                        branch_id="br_anna_01",
                        name=wname,
                        phone=wphone,
                        employee_code=wcode,
                        pin_hash=default_waiter_pin_hash,
                        assigned_sections=wsec,
                        is_active=True,
                        total_orders_served=wserved,
                    )
                )
            db.flush()

            test_categories = [
                ("cat_starters", "Starters & Chaat", "Appetizers & crisp bites", 1),
                ("cat_main_course", "Main Course Curries", "Rich North Indian gravies", 2),
                ("cat_tandoor_breads", "Tandoor Breads & Rice", "Fresh naans & biryanis", 3),
                ("cat_south_indian", "South Indian Tiffin", "Crispy dosas & tiffins", 4),
                ("cat_beverages", "Beverages & Lassi", "Traditional drinks", 5),
                ("cat_desserts", "Indian Desserts", "Classic sweets", 6),
            ]
            for cid, cname, cdesc, sorder in test_categories:
                db.add(
                    MenuCategory(
                        id=cid,
                        restaurant_id="rest_demo_annapurna",
                        name=cname,
                        description=cdesc,
                        sort_order=sorder,
                        is_active=True,
                    )
                )
            db.flush()

            test_items = [
                ("item_paneer_tikka", "cat_starters", "Paneer Tikka Shashlik", "Char-grilled cottage cheese cubes", 22000, True, True),
                ("item_crispy_corn", "cat_starters", "Crispy Chilli Corn", "Golden fried sweet corn tossed in spices", 18000, True, True),
                ("item_hara_bhara", "cat_starters", "Hara Bhara Kebab", "Spinach & green pea patties", 19000, True, False),
                ("item_paneer_butter", "cat_main_course", "Paneer Butter Masala", "Creamy tomato makhani gravy", 26000, True, False),
                ("item_dal_makhani", "cat_main_course", "Dal Makhani", "Slow-simmered black lentils", 23000, True, False),
                ("item_veg_dum_biryani", "cat_tandoor_breads", "Subz Dum Biryani", "Fragrant basmati rice cooked with veggies", 25000, True, True),
                ("item_butter_naan", "cat_tandoor_breads", "Butter Garlic Naan", "Tandoor flatbread brushed with butter", 6500, True, False),
                ("item_masala_dosa", "cat_south_indian", "Ghee Roast Masala Dosa", "Crispy fermented crepe with potato masala", 14000, True, False),
                ("item_idli_vada", "cat_south_indian", "Idli Vada Combo", "Steamed idlis with crispy medu vada", 12000, True, False),
                ("item_mango_lassi", "cat_beverages", "Alphonso Mango Lassi", "Chilled yogurt smoothie", 11000, True, False),
                ("item_masala_chai", "cat_beverages", "Kulhad Masala Chai", "Spiced Indian brewed tea", 4000, True, False),
                ("item_gulab_jamun", "cat_desserts", "Warm Gulab Jamun (2 pcs)", "Milk solids dumplings in cardamom syrup", 13000, True, False),
            ]
            for iid, cid, iname, idesc, price, is_veg, is_spicy in test_items:
                db.add(
                    MenuItem(
                        id=iid,
                        restaurant_id="rest_demo_annapurna",
                        category_id=cid,
                        name=iname,
                        description=idesc,
                        price_paise=price,
                        is_veg=is_veg,
                        is_spicy=is_spicy,
                        is_available=True,
                    )
                )

            test_tables = [
                ("tbl_anna_01", "1", 4, "Main Dining Hall", "qr_anna_tbl_01_secure98x"),
                ("tbl_anna_02", "2", 4, "Main Dining Hall", "qr_anna_tbl_02_secure77k"),
                ("tbl_anna_03", "3", 2, "Window Bay", "qr_anna_tbl_03_secure11a"),
                ("tbl_anna_04", "4", 6, "Family Section", "qr_anna_tbl_04_secure22b"),
                ("tbl_anna_05", "5", 4, "Main Dining Hall", "qr_anna_tbl_05_secure33c"),
                ("tbl_anna_06", "6", 4, "Patio", "qr_anna_tbl_06_secure44d"),
                ("tbl_anna_07", "7", 2, "Patio", "qr_anna_tbl_07_secure55e"),
                ("tbl_anna_08", "8", 8, "Private Dining", "qr_anna_tbl_08_secure42v"),
            ]
            for tid, tnum, cap, sec, qtok in test_tables:
                db.add(
                    RestaurantTable(
                        id=tid,
                        restaurant_id="rest_demo_annapurna",
                        branch_id="br_anna_01",
                        table_number=tnum,
                        capacity=cap,
                        section=sec,
                        qr_token=qtok,
                        is_active=True,
                    )
                )
            db.flush()

            db.add(
                Order(
                    id="ord_demo_live_01",
                    order_number="VSW-ORD-DEMO-101",
                    restaurant_id="rest_demo_annapurna",
                    branch_id="br_anna_01",
                    table_id="tbl_anna_02",
                    table_number="2",
                    qr_token="qr_anna_tbl_02_secure77k",
                    customer_session_token="cust_demo_session_01",
                    customer_name="Aarav Sharma",
                    customer_phone="+91 98450 54321",
                    item_count=3,
                    subtotal_paise=55000,
                    gst_paise=2750,
                    total_paise=57750,
                    currency="INR",
                    status="preparing",
                    payment_status="counter_unpaid",
                    payment_method="counter_cash",
                )
            )
            db.flush()
            db.add(
                OrderItem(
                    id="ord_item_demo_01",
                    order_id="ord_demo_live_01",
                    menu_item_id="item_paneer_butter",
                    name="Paneer Butter Masala",
                    price_paise=26000,
                    quantity=1,
                    subtotal_paise=26000,
                    is_veg=True,
                )
            )
            db.add(
                OrderItem(
                    id="ord_item_demo_02",
                    order_id="ord_demo_live_01",
                    menu_item_id="item_butter_naan",
                    name="Butter Garlic Naan",
                    price_paise=6500,
                    quantity=2,
                    subtotal_paise=13000,
                    is_veg=True,
                )
            )
            db.add(
                OrderItem(
                    id="ord_item_demo_03",
                    order_id="ord_demo_live_01",
                    menu_item_id="item_dal_makhani",
                    name="Dal Makhani",
                    price_paise=23000,
                    quantity=1,
                    subtotal_paise=23000,
                    is_veg=True,
                )
            )
            db.commit()
    finally:
        db.close()


@pytest.fixture(scope="session", autouse=True)
def initialize_test_database():
    Base.metadata.create_all(bind=engine)
    _seed_test_fixtures()
    yield
    if os.path.exists(TEST_DB_PATH):
        try:
            os.remove(TEST_DB_PATH)
        except OSError:
            pass
