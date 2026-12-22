# Security Specification — PROSMED 2027 Private Campaign Inbox

## 1. Data Invariants
1. **Strict Candidate-Only Read Isolation**: Only the verified candidate account (`niantidiane621@gmail.com` with `email_verified == true`) may `get` or `list` documents in `/campaign_messages/{messageId}`. Unauthenticated visitors and authenticated classmates with any other email MUST receive `PERMISSION_DENIED` on all reads and list queries.
2. **Write-Only Classmate Submission**: Visitors may `create` a new document in `/campaign_messages/{messageId}` ONLY with the exact 5 allowed fields (`theme`, `author`, `message`, `status`, `createdAt`), where `status == 'new'`, `createdAt == request.time`, `theme` is in the 4-item allowlist, `author.size() <= 80`, `2 <= message.size() <= 1500`, and `messageId` matches `^[a-zA-Z0-9_\-]+$` with `size() <= 128`.
3. **Candidate-Only Triage & Deletion**: Only `isAdmin()` may `update` (strictly limited to `status` transitioning between `'new'` and `'read'` while keeping `theme`, `author`, `message`, and `createdAt` immutable) or `delete` messages.
4. **Global Default Deny**: Any path not explicitly matched is denied for all reads and writes.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. Unauthenticated `list` on `/campaign_messages` -> DENIED (blocks message scraping).
2. Authenticated non-admin classmate (`camarade@gmail.com`, verified) `list` on `/campaign_messages` -> DENIED.
3. Authenticated non-admin classmate `get` on `/campaign_messages/msg_1` -> DENIED.
4. Email spoofing: authenticated user with `email == 'niantidiane621@gmail.com'` and `email_verified == false` attempting `list` -> DENIED.
5. Shadow field on `create`: valid payload plus `isAdmin: true` -> DENIED (`keys().hasOnly(...)`).
6. Initial status bypass on `create`: `status: 'read'` instead of `'new'` -> DENIED.
7. Client timestamp forgery on `create`: `createdAt` set to past/future timestamp instead of `request.time` -> DENIED.
8. Oversized message body on `create`: `message` with 2,500 characters (> 1500) -> DENIED.
9. Oversized author string on `create`: `author` with 200 characters (> 80) -> DENIED.
10. Invalid theme injection on `create`: `theme: 'Arbitrary Theme'` -> DENIED.
11. Poisoned document ID on `create`: `messageId` containing spaces/slashes or > 128 chars -> DENIED.
12. Unauthorized `update` or `delete` by non-admin, or admin attempting to mutate immutable `message`/`createdAt` fields -> DENIED.
