# SylvaCore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `UserProfile`, `SavedScenario`, `CapitalTranche`, and `SettlementTransaction` belongs strictly to a single verified `request.auth.uid` matching the path `{userId}` and the document's `ownerId` (or `uid` on profile).
2. **No Self-Assigned Privileges**: Users cannot write `role`, `isAdmin`, or administrative privileges onto `/users/{userId}`; admin authority is checked exclusively via `/admins/{uid}` or verified runtime operator email (`email_verified == true`).
3. **Temporal & Structural Integrity**: All `create` operations require `createdAt == request.time` and `updatedAt == request.time`, exact required+allowed keys (`hasAll` + `hasOnly`), and strict string `.size()` / numeric boundary constraints.
4. **Immutability & Terminal Locking**: `ownerId` and `createdAt` are immutable across updates. Once a `CapitalTranche` or `SettlementTransaction` reaches `status == 'settled'`, non-admin clients cannot mutate or delete it.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: `GET /users/uid_a/scenarios/s1` with `auth == null`.
2. **Cross-Tenant List Scraping**: `LIST /users/uid_b/ledger` as `uid_a`.
3. **Unverified Email Write**: `CREATE /users/uid_a/scenarios/s1` with `email_verified: false`.
4. **Shadow Field Injection**: `CREATE /users/uid_a/scenarios/s1` including `"isAdmin": true` or `"verifiedBySystem": true`.
5. **Owner Spoofing on Create**: `CREATE /users/uid_a/tranches/t1` with `"ownerId": "uid_b"`.
6. **Owner Reassignment on Update**: `UPDATE /users/uid_a/tranches/t1` changing `ownerId` to `"uid_b"`.
7. **ID Poisoning (Oversized Path ID)**: `CREATE /users/uid_a/scenarios/<150-char string>` or invalid characters (`$bad/id`).
8. **Temporal Backdating**: `CREATE /users/uid_a/ledger/tx1` with client-supplied `createdAt` instead of `request.time`.
9. **Terminal State Bypass**: `UPDATE /users/uid_a/ledger/tx1` when existing `status == 'settled'` attempting to alter `amountNzd`.
10. **Terminal Delete Attempt**: `DELETE /users/uid_a/tranches/t1` when existing `status == 'settled'`.
11. **Unbounded Array / Type Poisoning**: `CREATE /users/uid_a/scenarios/s1` with `activePluginIds` length 20 or non-string items.
12. **Negative Financial Principal Poisoning**: `CREATE /users/uid_a/tranches/t1` with `principalNzd: -500000` or `couponRatePct: 999`.
