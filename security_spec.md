# Security Specification & Dirty Dozen Invariants

## 1. Data Invariants
1. Only the verified Super Admin (`salamraihan53@gmail.com` with `email_verified == true` or registered in `/admins/{uid}`) may list, create, update, or delete `/licensed_schools/{licenseId}` records.
2. Customers cannot enumerate or `list` `/licensed_schools`. They may only `get` a single license document using its exact 64-character SHA-256 hex digest (`licenseId` derived from `province|district|schoolName|uniqueCode`).
3. Every `SchoolLicense` create/update must pass `isValidSchoolLicense(incoming())`, enforcing strict `keys().hasAll(...)` and `keys().hasOnly(...)`, string size bounds, enum checks (`School`/`Madrasa`, `Active`/`Suspended`/`Expired`), `ownerUid == request.auth.uid`, and server `request.time` timestamps.
4. `createdAt` and `ownerUid` are immutable on updates.
5. No PII (`email`, `phone`, `homeAddress`) is stored on `licensed_schools`.
6. `/admins/{userId}` can never be self-created by arbitrary users; only the bootstrapped verified Super Admin may manage it.
7. `/school_workspaces/{licenseId}` can never be listed except by Super Admin, and single-document `get`/`create`/`update` requires a valid 64-char SHA-256 `licenseId` that corresponds to an existing `Active` document in `/licensed_schools/{licenseId}`.
8. Every `SchoolWorkspace` write must pass `isValidSchoolWorkspace(incoming())`, enforcing exact top-level and `workspace` keys, non-empty `schools` array (`>= 1 && <= 10`), list size bounds, native Map/List types (no JSON string blob), immutable `id`/`licenseId`/`createdAt`, and server `request.time` timestamps.
9. `/referral_codes/{code}` may only be created, updated, deleted, or listed by the verified Super Admin; public clients may only perform exact-code `get` lookups without enumerating schools.
10. `/referral_settings/global` may only be written by the verified Super Admin; clients may only read the `global` settings document.
11. `/registration_requests/{requestId}` may only be read, listed, updated, or deleted by the verified Super Admin (protecting school contact phone PII). Public `create` requires `status == 'Pending'`, strict schema/bounds, server timestamps, and if `referralCode != ''`, an existing `/referral_codes/{referralCode}` document with `invitedCount < 5`.

## 2. Dirty Dozen Attack Payloads (Must All Be Denied)
1. Unauthenticated `list` on `/licensed_schools` -> DENIED.
2. Authenticated non-admin `list` on `/licensed_schools` -> DENIED.
3. Unauthenticated `get` with short/non-hex ID (`licensed_schools/sch-1`) -> DENIED.
4. Unauthenticated `create` on `/licensed_schools/{hex64}` -> DENIED.
5. Non-admin `create` on `/licensed_schools/{hex64}` -> DENIED.
6. Admin `create` with spoofed `ownerUid` != `request.auth.uid` -> DENIED.
7. Admin `create` with shadow field (`isBypass: true`) -> DENIED.
8. Admin `create` with oversized `schoolName` (> 200 chars) or missing required field -> DENIED.
9. Admin `create` with client-forged `createdAt` != `request.time` -> DENIED.
10. Unverified email (`email_verified == false`) matching admin email attempting write -> DENIED.
11. Non-admin updating `status` on existing license -> DENIED.
12. Privilege escalation attempt creating `/admins/{uid}` as non-admin -> DENIED.
13. Unauthenticated `list` on `/school_workspaces` -> DENIED.
14. `create` or `update` on `/school_workspaces/{hex64}` when `/licensed_schools/{hex64}` is missing or `Suspended` -> DENIED.
15. `create` on `/school_workspaces/{hex64}` with empty `workspace.schools` (`[]`), forged `createdAt`, or shadow field -> DENIED.
16. Non-admin `list` or `write` on `/referral_codes` -> DENIED.
17. Non-admin `read` or `list` on `/registration_requests` -> DENIED.
18. Public `create` on `/registration_requests/{id}` with `status: 'Approved'`, nonexistent `referralCode`, or a `referralCode` whose `invitedCount >= 5` -> DENIED.
