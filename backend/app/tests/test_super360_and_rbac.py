import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from app.api.v1.endpoints.admin import handle_admin_dispatch
from app.api.v1.endpoints.auth import handle_auth_dispatch


class TestSuper360AndRBAC(unittest.TestCase):
    def test_super_admin_requires_super_admin_token(self):
        code_unauth, _ = handle_admin_dispatch("GET", "/api/v1/admin/stats", {}, {})
        self.assertEqual(code_unauth, 401)

        code_waiter, _ = handle_admin_dispatch(
            "GET",
            "/api/v1/admin/stats",
            {},
            {"Authorization": "Bearer mock-staff-token"},
        )
        self.assertEqual(code_waiter, 403)

        code_owner, _ = handle_admin_dispatch(
            "GET",
            "/api/v1/admin/stats",
            {},
            {"Authorization": "Bearer mock-owner-token"},
        )
        self.assertEqual(code_owner, 403)

    def test_super_admin_full_control_plan_and_status(self):
        headers = {"Authorization": "Bearer mock-admin-token"}

        code_plan, res_plan = handle_admin_dispatch(
            "POST",
            "/api/v1/admin/restaurants/rest_demo_annapurna/plan",
            {"plan_id": "growth"},
            headers,
        )
        self.assertEqual(code_plan, 200)
        self.assertTrue(res_plan["success"])
        self.assertEqual(res_plan["data"]["plan_code"], "growth")

        code_suspend, res_suspend = handle_admin_dispatch(
            "PATCH",
            "/api/v1/admin/restaurants/rest_demo_annapurna/status",
            {"is_active": False},
            headers,
        )
        self.assertEqual(code_suspend, 200)
        self.assertFalse(res_suspend["data"]["is_active"])

        # Restore active status so other tests see active demo restaurant
        code_restore, res_restore = handle_admin_dispatch(
            "PATCH",
            "/api/v1/admin/restaurants/rest_demo_annapurna/status",
            {"is_active": True},
            headers,
        )
        self.assertEqual(code_restore, 200)
        self.assertTrue(res_restore["data"]["is_active"])

    def test_super_admin_rbac_assignment_and_revocation(self):
        headers = {"Authorization": "Bearer mock-admin-token"}

        code_add, res_add = handle_admin_dispatch(
            "POST",
            "/api/v1/admin/rbac/members",
            {
                "restaurant_id": "rest_demo_annapurna",
                "user_email": "kitchen.lead@annapurna.com",
                "role": "kitchen",
                "display_name": "Chef Raghu",
            },
            headers,
        )
        self.assertEqual(code_add, 201)
        member_id = res_add["data"]["id"]
        self.assertEqual(res_add["data"]["role"], "kitchen")

        code_list, res_list = handle_admin_dispatch(
            "GET",
            "/api/v1/admin/rbac/members",
            {},
            headers,
            {"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code_list, 200)
        self.assertTrue(any(m["id"] == member_id for m in res_list["data"]))

        code_del, _ = handle_admin_dispatch(
            "DELETE",
            f"/api/v1/admin/rbac/members/{member_id}",
            {},
            headers,
        )
        self.assertEqual(code_del, 200)

    def test_separate_waiter_pin_login(self):
        code_bad, _ = handle_auth_dispatch(
            "POST",
            "/api/v1/auth/waiter-login",
            {
                "restaurant_id": "rest_demo_annapurna",
                "employee_code": "EMP-101",
                "pin_code": "9999",
            },
            {},
        )
        self.assertEqual(code_bad, 401)

        code_ok, res_ok = handle_auth_dispatch(
            "POST",
            "/api/v1/auth/waiter-login",
            {
                "restaurant_id": "rest_demo_annapurna",
                "employee_code": "EMP-101",
                "pin_code": "1234",
            },
            {},
        )
        self.assertEqual(code_ok, 200)
        self.assertEqual(res_ok["role"], "waiter")
        self.assertFalse(res_ok["user"]["is_super_admin"])
        self.assertEqual(res_ok["user"]["tenant_roles"]["rest_demo_annapurna"], "waiter")


if __name__ == "__main__":
    unittest.main()
