#!/usr/bin/env python3
"""End-to-end test of the running stack (docker compose up -d).

Exercises the main shopping flow plus the security/consistency rules:
    python scripts/e2e_test.py

Only the standard library is used. Base URLs can be overridden with env vars
(AUTH_URL, USERS_URL, ...); defaults match compose.yaml.
"""

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

URL = {
    "auth": os.getenv("AUTH_URL", "http://localhost:18001/api/v1/auth"),
    "users": os.getenv("USERS_URL", "http://localhost:18002/api/v1/users"),
    "products": os.getenv("PRODUCTS_URL", "http://localhost:18003/api/v1/products"),
    "inventory": os.getenv("INVENTORY_URL", "http://localhost:18004/api/v1/inventory"),
    "cart": os.getenv("CART_URL", "http://localhost:18005/api/v1/cart"),
    "orders": os.getenv("ORDERS_URL", "http://localhost:18006/api/v1/orders"),
    "feed": os.getenv("FEED_URL", "http://localhost:18007/api/v1/feed"),
}
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@example.com")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin12345")

# 1x1 transparent PNG
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)

passed = 0


class Response:
    def __init__(self, status: int, body: bytes) -> None:
        self.status = status
        self.raw = body
        try:
            self.json = json.loads(body) if body else None
        except json.JSONDecodeError:
            self.json = None

    def __repr__(self) -> str:
        return f"<{self.status} {self.raw[:300]!r}>"


def call(method, service, path="", *, token=None, json_body=None, form=None, files=None, headers=None):
    url = URL[service] + path
    request_headers = dict(headers or {})
    data = None
    if token:
        request_headers["Authorization"] = f"Bearer {token}"
    if json_body is not None:
        data = json.dumps(json_body).encode()
        request_headers["Content-Type"] = "application/json"
    elif form is not None or files is not None:
        boundary = uuid.uuid4().hex
        parts = []
        for key, value in (form or {}).items():
            parts.append(
                f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode()
            )
        for key, (filename, content, content_type) in (files or {}).items():
            parts.append(
                (
                    f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"; filename="{filename}"\r\n'
                    f"Content-Type: {content_type}\r\n\r\n"
                ).encode()
                + content
                + b"\r\n"
            )
        parts.append(f"--{boundary}--\r\n".encode())
        data = b"".join(parts)
        request_headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    request = urllib.request.Request(url, data=data, method=method, headers=request_headers)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return Response(response.status, response.read())
    except urllib.error.HTTPError as error:
        return Response(error.code, error.read())


def check(condition, message, response=None):
    global passed
    if not condition:
        print(f"FAIL  {message}" + (f"\n      {response!r}" if response is not None else ""))
        sys.exit(1)
    passed += 1
    print(f"ok    {message}")


def expect(response, status, message):
    check(response.status == status, f"{message} -> {status}", response)
    return response.json


def eventually(fetch, predicate, message, timeout=10.0):
    """Read models are updated asynchronously through RabbitMQ."""
    deadline = time.time() + timeout
    value = None
    while time.time() < deadline:
        value = fetch()
        if predicate(value):
            check(True, message)
            return value
        time.sleep(0.25)
    check(False, message, value)


def signup_and_login(first_name):
    email = f"{first_name.lower()}-{uuid.uuid4().hex[:8]}@example.com"
    expect(
        call("POST", "auth", "/signup", json_body={
            "first_name": first_name, "last_name": "Tester", "email": email, "password": "secret123",
        }),
        201,
        f"signup {first_name}",
    )
    tokens = expect(
        call("POST", "auth", "/login", json_body={"email": email, "password": "secret123"}),
        200,
        f"login {first_name}",
    )
    return email, tokens


def feed_product(uid):
    return call("GET", "feed", f"/products/{uid}")


def main():
    # ------------------------------------------------------------ accounts
    admin = expect(
        call("POST", "auth", "/login", json_body={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}),
        200,
        "bootstrap admin can log in",
    )
    check(admin["user"]["is_admin"] is True, "login response says the admin is an admin")
    admin_token = admin["access_token"]

    alice_email, alice = signup_and_login("Alice")
    _, bob = signup_and_login("Bob")
    alice_token, bob_token = alice["access_token"], bob["access_token"]
    alice_uid = alice["user"]["uid"]

    expect(call("POST", "auth", "/signup", json_body={
        "first_name": "A", "last_name": "B", "email": alice_email, "password": "secret123",
    }), 409, "duplicate signup is rejected")
    expect(call("POST", "auth", "/login", json_body={"email": alice_email, "password": "wrong-pass"}),
           401, "wrong password is rejected")

    profile = eventually(
        lambda: call("GET", "users", "/me", token=alice_token),
        lambda r: r.status == 200,
        "user profile is created from the user.created event",
    ).json
    check(profile["first_name"] == "Alice", "profile has the signup name")
    check(profile["created_at"].endswith(("Z", "+00:00")), "timestamps carry an explicit UTC offset")

    expect(call("PATCH", "users", "/me", token=alice_token, json_body={"first_name": "Alicia"}),
           200, "user updates own name")
    expect(call("GET", "users", f"/{alice_uid}", token=bob_token), 403, "user cannot read another profile")
    expect(call("GET", "users", "/", token=alice_token), 403, "non-admin cannot list users")
    expect(call("GET", "users", "/", token=admin_token), 200, "admin can list users")

    # token handling
    expect(call("GET", "auth", "/me"), 401, "missing token -> 401")
    bad = call("GET", "auth", "/me", token="not-a-jwt")
    check(bad.status == 401 and bad.json["detail"] == "Invalid token", "garbage token -> 401 Invalid token", bad)
    refreshed = expect(call("POST", "auth", "/refresh", json_body={"refresh_token": alice["refresh_token"]}),
                       200, "refresh token issues new tokens")
    expect(call("GET", "auth", "/me", token=refreshed["access_token"]), 200, "refreshed access token works")
    expect(call("POST", "auth", "/refresh", json_body={"refresh_token": alice_token}),
           401, "access token cannot be used as refresh token")
    expect(call("GET", "auth", "/me", token=alice["refresh_token"]),
           401, "refresh token cannot be used as access token")

    expect(call("POST", "auth", "/me/password", token=alice_token,
                json_body={"current_password": "nope", "new_password": "secret456"}),
           400, "password change needs the current password")
    expect(call("POST", "auth", "/me/password", token=alice_token,
                json_body={"current_password": "secret123", "new_password": "secret456"}),
           204, "password change")
    expect(call("POST", "auth", "/login", json_body={"email": alice_email, "password": "secret456"}),
           200, "login with the new password")

    # ------------------------------------------------------------ catalog
    category_name = f"Mugs {uuid.uuid4().hex[:6]}"
    category = expect(call("POST", "products", "/categories", token=admin_token,
                           json_body={"name": category_name}), 201, "admin creates a category")
    expect(call("POST", "products", "/categories", token=alice_token, json_body={"name": "Hack"}),
           403, "non-admin cannot create categories")
    expect(call("POST", "products", "/categories", token=admin_token, json_body={"name": category_name.upper()}),
           409, "category names are unique (case-insensitive)")

    expect(call("POST", "products", "/", token=admin_token, form={
        "name": "Bad", "price": "-1", "available_quantity": "1"}), 422, "negative price is rejected")
    expect(call("POST", "products", "/", token=admin_token,
                form={"name": "Bad", "price": "1", "available_quantity": "1"},
                files={"image": ("x.txt", b"hello", "text/plain")}), 415, "non-image upload is rejected")

    product = expect(call("POST", "products", "/", token=admin_token,
                          form={"name": "Coffee Mug", "description": "Ceramic", "price": "9.99",
                                "available_quantity": "3", "category_uid": category["uid"]},
                          files={"image": ("mug.png", PNG, "image/png")}),
                     201, "admin creates a product with image")
    product_uid = product["uid"]
    check(product["category"]["name"] == category_name, "product response includes its category")

    with urllib.request.urlopen(product["image_url"], timeout=10) as image:
        check(image.status == 200, "uploaded image is publicly readable")

    eventually(lambda: feed_product(product_uid),
               lambda r: r.status == 200 and r.json["available_quantity"] == 3
               and r.json["category_name"] == category_name,
               "feed receives the new product with stock and category")
    eventually(lambda: call("GET", "inventory", f"/{product_uid}"),
               lambda r: r.status == 200 and r.json["available_quantity"] == 3,
               "inventory row is created from product.created")

    search = expect(call("GET", "feed", "/products?q=coffee"), 200, "feed search")
    check(any(p["uid"] == product_uid for p in search), "search finds the product by name")
    batch = expect(call("GET", "feed", f"/products?ids={product_uid}"), 200, "feed lookup by ids")
    check(len(batch) == 1, "ids lookup returns exactly the requested product")
    expect(call("GET", "feed", "/products/not-a-uuid"), 422, "invalid uuid -> 422 instead of 500")

    renamed = f"{category_name} (renamed)"
    expect(call("PATCH", "products", f"/categories/{category['uid']}", token=admin_token,
                json_body={"name": renamed}), 200, "admin renames category")
    eventually(lambda: feed_product(product_uid), lambda r: r.json["category_name"] == renamed,
               "category rename reaches the feed")
    expect(call("DELETE", "products", f"/categories/{category['uid']}", token=admin_token),
           409, "category with products cannot be deleted")

    expect(call("PATCH", "products", f"/{product_uid}", token=admin_token,
                form={"clear_category": "true", "remove_image": "true"}), 200, "admin clears category and image")
    eventually(lambda: feed_product(product_uid),
               lambda r: r.json["category_uid"] is None and r.json["image_url"] is None,
               "cleared fields are cleared in the feed too")

    # ------------------------------------------------------------ inventory guard rails
    expect(call("POST", "inventory", "/internal/reserve",
                json_body={"items": [{"product_uid": product_uid, "quantity": 1}]}),
           403, "internal reserve endpoint requires the internal key")
    expect(call("PUT", "inventory", f"/{product_uid}/stock", token=alice_token,
                json_body={"available_quantity": 999}), 403, "non-admin cannot set stock")

    # ------------------------------------------------------------ cart
    expect(call("POST", "cart", "/items", token=alice_token,
                json_body={"product_uid": product_uid, "quantity": 5}), 409, "cannot add more than in stock")
    item = expect(call("POST", "cart", "/items", token=alice_token,
                       json_body={"product_uid": product_uid, "quantity": 1}), 201, "add to cart")
    item = expect(call("POST", "cart", "/items", token=alice_token,
                       json_body={"product_uid": product_uid, "quantity": 1}), 201, "add same product again")
    check(item["quantity"] == 2, "same product merges into one cart line")
    expect(call("PATCH", "cart", f"/items/{item['uid']}", token=bob_token, json_body={"quantity": 1}),
           404, "another user cannot change my cart item")
    expect(call("DELETE", "cart", f"/items/{item['uid']}", token=bob_token),
           404, "another user cannot delete my cart item")

    # ------------------------------------------------------------ checkout
    order = expect(call("POST", "orders", "/checkout", token=alice_token), 201, "checkout")
    order_uid = order["order"]["uid"]
    check(order["order"]["total_amount"] == "19.98", "order total uses server-side prices", order)
    check(order["items"][0]["product_name"] == "Coffee Mug", "order item keeps the product name")
    cart = expect(call("GET", "cart", "/me", token=alice_token), 200, "get cart")
    check(cart["items"] == [], "cart is emptied after checkout")
    eventually(lambda: feed_product(product_uid), lambda r: r.json["available_quantity"] == 1,
               "feed shows stock reduced by the reservation")

    # out of stock: bob wants 1, alice holds 2 of 3 reserved, 1 left -> ok; then another 1 -> 409
    expect(call("POST", "cart", "/items", token=bob_token,
                json_body={"product_uid": product_uid, "quantity": 1}), 201, "bob adds the last unit")
    expect(call("PUT", "inventory", f"/{product_uid}/stock", token=admin_token,
                json_body={"available_quantity": 0}), 200, "admin sets stock to 0")
    sold_out = call("POST", "orders", "/checkout", token=bob_token)
    check(sold_out.status == 409 and "Not enough stock" in sold_out.json["detail"],
          "checkout when sold out -> 409 with a clear message (was 503)", sold_out)
    expect(call("PUT", "inventory", f"/{product_uid}/stock", token=admin_token,
                json_body={"available_quantity": 1}), 200, "admin restores stock to 1")

    # ------------------------------------------------------------ order permissions
    expect(call("GET", "orders", "/admin", token=alice_token), 403, "non-admin cannot list all orders")
    expect(call("PATCH", "orders", f"/admin/{order_uid}/status", token=alice_token,
                json_body={"status": "PAID"}), 403, "non-admin cannot mark an order paid")
    expect(call("GET", "orders", f"/{order_uid}", token=bob_token), 404, "user cannot read another user's order")
    expect(call("GET", "orders", f"/admin/{order_uid}", token=admin_token), 200, "admin reads any order")

    # ------------------------------------------------------------ status lifecycle + stock effects
    expect(call("PATCH", "orders", f"/admin/{order_uid}/status", token=admin_token,
                json_body={"status": "DELIVERED"}), 400, "invalid transition PENDING -> DELIVERED is rejected")
    expect(call("PATCH", "orders", f"/admin/{order_uid}/status", token=admin_token,
                json_body={"status": "PAID"}), 200, "admin marks order PAID")
    stock = expect(call("GET", "inventory", f"/{product_uid}"), 200, "read stock")
    check(stock["reserved_quantity"] == 0 and stock["available_quantity"] == 1,
          "PAID confirms the reservation (reserved stock is sold)", stock)
    expect(call("POST", "orders", f"/{order_uid}/cancel", token=alice_token),
           400, "user cannot cancel a paid order")
    expect(call("PATCH", "orders", f"/admin/{order_uid}/status", token=admin_token,
                json_body={"status": "CANCELLED"}), 200, "admin cancels the paid order")
    stock = expect(call("GET", "inventory", f"/{product_uid}"), 200, "read stock")
    check(stock["available_quantity"] == 3, "cancelling a paid order returns stock", stock)

    second = expect(call("POST", "orders", "/checkout", token=bob_token), 201, "bob checks out")
    stock = expect(call("GET", "inventory", f"/{product_uid}"), 200, "read stock")
    check(stock["reserved_quantity"] == 1, "bob's order reserved one unit", stock)
    expect(call("POST", "orders", f"/{second['order']['uid']}/cancel", token=bob_token),
           200, "user cancels own pending order")
    stock = expect(call("GET", "inventory", f"/{product_uid}"), 200, "read stock")
    check(stock["reserved_quantity"] == 0 and stock["available_quantity"] == 3,
          "cancelling a pending order releases the reservation", stock)

    # ------------------------------------------------------------ deletion cascades
    expect(call("POST", "cart", "/items", token=bob_token,
                json_body={"product_uid": product_uid, "quantity": 1}), 201, "bob adds product to cart")
    expect(call("DELETE", "products", f"/{product_uid}", token=admin_token), 204, "admin deletes the product")
    eventually(lambda: feed_product(product_uid), lambda r: r.status == 404, "product disappears from the feed")
    eventually(lambda: call("GET", "cart", "/me", token=bob_token), lambda r: r.json["items"] == [],
               "deleted product is removed from carts")
    expect(call("DELETE", "products", f"/categories/{category['uid']}", token=admin_token),
           204, "empty category can be deleted")

    # ------------------------------------------------------------ admin account management
    expect(call("PATCH", "auth", f"/users/{alice_uid}", token=alice_token, json_body={"is_admin": True}),
           403, "user cannot make themselves admin")
    expect(call("PATCH", "auth", f"/users/{alice_uid}", token=admin_token, json_body={"is_admin": True}),
           200, "admin grants admin rights")
    promoted = expect(call("POST", "auth", "/refresh", json_body={"refresh_token": alice["refresh_token"]}),
                      200, "refresh after promotion")
    check(promoted["user"]["is_admin"] is True, "refreshed token reflects the new role")
    eventually(lambda: call("GET", "users", f"/{alice_uid}", token=admin_token),
               lambda r: r.json["is_admin"] is True, "role change reaches the users service")
    expect(call("DELETE", "auth", f"/users/{alice_uid}", token=admin_token), 204, "admin deletes a user")
    eventually(lambda: call("GET", "users", f"/{alice_uid}", token=admin_token),
               lambda r: r.status == 404, "deleted user's profile is removed")
    expect(call("POST", "auth", "/refresh", json_body={"refresh_token": alice["refresh_token"]}),
           401, "deleted user's refresh token stops working")

    print(f"\nAll {passed} checks passed.")


if __name__ == "__main__":
    main()
