# YardPlug Firestore Security Spec

## 1. Data Invariants
1. All monetary values (`priceKobo`, `startingPriceKobo`, `subtotalKobo`, `deliveryFeeKobo`, `totalKobo`, `amountKobo`) are non-negative integers in kobo.
2. Users cannot self-assign `vendorStatus: 'approved'`, `storeId`, or admin roles on profile creation or update.
3. Unapproved vendors cannot create public `products`, `services`, or `stores`.
4. Clients cannot write to `payments`, `transactions`, `payouts`, or set `paymentStatus: 'verified'` on orders/bookings — payment verification is strictly server-side.
5. `users`, `vendorApplications`, `orders`, `bookings`, `payments`, `transactions`, `payouts`, `notifications`, and `reports` enforce strict PII isolation (owner/counterparty/admin only).
6. All IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128. All strings have explicit `.size()` limits.
7. All timestamps (`createdAt`, `updatedAt`) match `request.time`.
8. Terminal states (`completed`, `cancelled`, `rejected`, `resolved`) are locked against non-admin updates.
9. Blue Tick verification fee is strictly `100000` kobo (₦1,000) and sellers cannot self-assign `stores.verified: true` without admin/backend confirmation.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Spoof**: Creating `/admins/{uid}` directly from client.
2. **Self-Vendor Approval**: Creating `/users/{uid}` with `vendorStatus: 'approved'`.
3. **Ghost Field on User Update**: Updating `/users/{uid}` with `{ displayName: 'X', isAdmin: true }`.
4. **Unapproved Product Listing**: User without an active store creating `/products/p1`.
5. **Fake Payment Verification**: Creating `/orders/o1` with `paymentStatus: 'verified'`.
6. **Direct Ledger Forgery**: Creating `/payments/pay1` or `/transactions/tx1` from client.
7. **PII Snooping**: User A calling `get` or `list` on `/users/{userB}` or `/orders` without `buyerUid`/`vendorUid` match.
8. **Client Timestamp Forgery**: Creating `/reviews/r1` with a past client-supplied `createdAt`.
9. **ID Poisoning**: Creating `/products/` with a 200-char ID or invalid characters (`../bad`).
10. **Cross-Vendor Order Hijack**: Vendor B updating an order belonging to Vendor A.
11. **Terminal Order Reopen**: Buyer or Vendor mutating an order whose status is already `'completed'`.
12. **Unverified Admin Email Spoof**: Request where `token.email` matches bootstrapped admin but `token.email_verified == false`.
13. **Self-Blue-Tick Spoof**: Store owner updating `/stores/{storeId}` with `{ verified: true }` or submitting `/verificationRequests/{id}` with `amountKobo != 100000` or `status: 'approved'`.
