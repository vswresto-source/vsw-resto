# Security Specification for VSW QR Restaurant OS

## 1. Data Invariants
1. **Multi-Tenant Isolation**: Every category, menu item, table, and order belongs strictly to a `restaurantId`. Restaurant owners can only modify records belonging to their restaurant.
2. **Public QR Menu Boundary**: Customers can read active restaurant details and active menu items for the scanned restaurant without authentication.
3. **Customer Order Privacy**: Customers submit orders linked to an unguessable table QR token and a generated client-side `customerSessionToken`. Only the customer holding that specific `customerSessionToken` (or authorized restaurant staff/kitchen) can read or track the order.
4. **Authoritative Order State Machine**:
   - Initial status MUST be `pending`.
   - Allowed status transitions:
     - `pending` -> `accepted` | `rejected`
     - `accepted` -> `preparing` | `cancelled`
     - `preparing` -> `ready` | `cancelled`
     - `ready` -> `served`
   - Terminal states `served`, `rejected`, `cancelled` cannot be reopened.
5. **No Fake Online Payments**: Orders are created with `paymentStatus: 'counter_unpaid'`. Only staff/owners can transition payment status at the counter.
6. **Integer Currency Integrity**: All amounts (`subtotalPaise`, `gstPaise`, `totalPaise`, `pricePaise`) are stored as non-negative integers representing Indian paise. Floating points are strictly disallowed.
7. **Anti-Tampering on Tables**: Table QR tokens must be unique, non-trivial strings (length >= 12, <= 64). Customers cannot write or modify tables.
8. **Contact & Demo Inquiries**: Anyone can submit a demo enquiry with valid fields and consent, but enquiries cannot be updated or deleted by arbitrary users.

## 2. The "Dirty Dozen" Threat Payloads (Must be blocked)
1. **Payload 1 (Cross-Tenant Hijack)**: User A updates menu item belonging to Restaurant B by spoofing `restaurantId`. -> REJECTED
2. **Payload 2 (Ghost Field Injection)**: An attacker creates an order with an extra unauthorized field `isPaid: true` or `vipDiscount: 100`. -> REJECTED
3. **Payload 3 (Float Price Tamper)**: Creating a menu item with floating-point price `pricePaise: 99.95`. -> REJECTED
4. **Payload 4 (Negative Price / Exploit)**: Submitting an order with `totalPaise: -50000`. -> REJECTED
5. **Payload 5 (Unauthenticated Menu Deletion)**: Anonymous user attempting to delete a restaurant's categories. -> REJECTED
6. **Payload 6 (Skip Status Machine)**: Customer directly updating an order status from `pending` to `served`. -> REJECTED
7. **Payload 7 (Modify Terminal Order)**: Updating an order that is already in terminal state `served` or `cancelled`. -> REJECTED
8. **Payload 8 (Foreign Order Snooping)**: Customer scanning Table 1 attempting to query or read Table 4's order without matching `customerSessionToken`. -> REJECTED
9. **Payload 9 (Self-Role Elevation)**: User creating a `restaurantMember` document assigning themselves `role: 'owner'` without authorization. -> REJECTED
10. **Payload 10 (Junk ID DOS Attack)**: Submitting an entity with a 2KB garbage string as document ID. -> REJECTED
11. **Payload 11 (Customer Table Token Tamper)**: Customer trying to modify the table's `qrToken` or status. -> REJECTED
12. **Payload 12 (Abusive Enquiry Mutation)**: Public user attempting to overwrite or delete existing sales enquiries. -> REJECTED
