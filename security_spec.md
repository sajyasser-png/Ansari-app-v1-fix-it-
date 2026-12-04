# Ansari Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` stores email and account profile data; only the verified owner (`request.auth.uid == userId`) or a verified admin may read it. Blanket `list` on `/users` is denied.
2. **Master Gate Ownership**: A thread at `/users/{userId}/threads/{threadId}` cannot be created, updated, read via `get`, or deleted unless `/users/{userId}` exists and `userId == request.auth.uid == ownerId`.
3. **Message Relational Integrity**: A message at `/users/{userId}/threads/{threadId}/messages/{messageId}` requires the parent thread to exist and match `ownerId == request.auth.uid` and `threadId == threadId`.
4. **Strict Keys & Anti-Shadow Writes**: Every `create` checks both `hasAll(...)` and `hasOnly(...)`; every `update` wraps with `isValid[Entity](incoming())` and uses action-based `affectedKeys().hasOnly([...])` plus immutable field checks (`createdAt`, `ownerId`, `uid`, `threadId`, `role`).
5. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Verified Accounts Only**: All client writes require `request.auth != null && request.auth.token.email_verified == true`.
7. **No Unbounded Arrays**: Messages live in a subcollection; `documents` on a message is capped at `<= 15` maps; `messages` on a share snapshot is capped at `1..40` maps.
8. **Immutable Shares & No Share Scraping**: `/shares/{shareId}` allows `get` by valid `shareId`, denies `list` and `update`, and restricts `delete` to `ownerId` or `isAdmin()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Profile Create**: Creating `/users/{uid}` with extra field `isAdmin: true`.
2. **Identity Spoofing on Thread Create**: User A creating `/users/{uidA}/threads/t1` with `ownerId: uidB`.
3. **Orphaned Thread Write**: Creating `/users/{uidA}/threads/t1` before `/users/{uidA}` exists.
4. **Orphaned Message Write**: Creating `/users/{uidA}/threads/missing/messages/m1` where parent thread does not exist.
5. **PII Cross-User Read**: User B attempting `get` on `/users/{uidA}`.
6. **Unverified Admin Email Spoof**: User with `email: 'sajyasser@gmail.com'` and `email_verified: false` attempting admin read.
7. **Timestamp Forgery**: Creating a thread with backdated `createdAt` (`!= request.time`).
8. **Immortal Field Mutation**: Updating a thread to alter `ownerId` or `createdAt`.
9. **Value Poisoning on Allowed Update Field**: Updating thread `name` to a 5,000-character string or a boolean.
10. **ID Poisoning**: Creating a thread with document ID `"bad/id$123"` or >128 chars.
11. **Array Exhaustion**: Creating a message with 16 elements in `documents`, or a non-map element at `documents[0]`.
12. **Share Enumeration / Mutation**: Running `list` on `/shares`, or updating an existing `/shares/{shareId}` snapshot.
