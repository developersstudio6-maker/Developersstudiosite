# DEVELOPERS STUDIO — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path defaults to `allow read, write: if false;`.
2. **Verified Admin Bootstrapping**: Admin privileges belong exclusively to `developersstudios6@gmail.com` with `request.auth.token.email_verified == true` (or explicit `admins/{uid}` documents managed only by an existing admin).
3. **PII Isolation**: `users/{userId}` and `inquiries/{inquiryId}` contain emails and phone numbers; `get` and `list` are strictly restricted to the owning user (`resource.data.userId == request.auth.uid` or `userId == request.auth.uid`) or an admin.
4. **Immutable Ownership & Timestamps**: `userId`, `uid`, `gameId`, and `createdAt` cannot be altered after creation. All timestamps must strictly equal `request.time`.
5. **Terminal Inquiry State Lock**: Once an inquiry reaches `status == 'completed'`, non-admins cannot mutate it; only admins can update inquiry status or `adminNote`.
6. **Verified Testimonials Gate**: Non-admins may only create testimonials with `verified == false`; public `get`/`list` only returns documents where `resource.data.verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/{uid}` with `{ role: "admin" }` as a regular user.
2. **Email Spoofing Admin Check**: Attempting admin write with `email == "developersstudios6@gmail.com"` but `email_verified == false`.
3. **Shadow Field Injection**: Creating `/inquiries/{id}` with an extra undocumented key `{ isPriority: true }`.
4. **Cross-User PII Read**: Reading another user's `/inquiries/{otherId}` or `/users/{otherUid}`.
5. **Unscoped Inquiry List**: Querying `/inquiries` without scoping to `userId == request.auth.uid` as a non-admin.
6. **Client Inquiry Status Tampering**: Non-admin attempting to update `status` or `adminNote` on their own inquiry.
7. **Leaderboard Score Spoofing**: Creating `/leaderboard/{id}` with `userId` belonging to another user or negative/excessive score (`score: 999999999`).
8. **Leaderboard Game Hijack**: Updating `gameId` or `createdAt` on an existing `/leaderboard/{id}` record.
9. **Unauthorized Counter Edit**: Non-admin attempting to write `/siteStats/counters`.
10. **Self-Verified Testimonial**: Non-admin creating `/testimonials/{id}` with `verified: true`.
11. **ID Poisoning**: Creating any document with a 200-character or special-character document ID.
12. **Client Timestamp Forgery**: Creating a document with a forged `createdAt` timestamp instead of `serverTimestamp()`.
