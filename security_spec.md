# Security Specification — Markaz At-Ta'allum Firebase Firestore

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are explicitly denied (`allow read, write: if false`).
2. **Verified Identity**: All writes require an authenticated user with `request.auth.token.email_verified == true`.
3. **Quiz Ownership & Bounds**: A quiz must carry `authorUid == request.auth.uid`, valid server timestamps (`createdAt == request.time`, `updatedAt == request.time`), strictly bounded strings, and 1..25 valid question items (`questionCount == questions.size()`). Only the quiz author or a verified admin may update or delete it.
4. **Quiz Visibility**: Students may only read/list quizzes with `status == 'published'`; draft quizzes are readable only by their `authorUid` or an admin.
5. **Attempt Consistency & Immutability**: A `quiz_attempts/{attemptId}` document cannot be created unless the referenced `/quizzes/{quizId}` exists, is `published`, and `incoming().quizAuthorUid == get(/quizzes/{quizId}).data.authorUid`. Once created (`status == 'completed'`), an attempt can NEVER be updated (`allow update: if false`).
6. **Profile Isolation**: `user_profiles/{uid}` is strictly owner-only (or admin) on `get`, denies `list`, forbids PII fields (`email`, `phone`), and caps `photoDataUrl` to 45,000 bytes matching JPEG base64 format.
7. **Admin Registry**: Only verified admins (bootstrapped owner email `lutpiisigmaa85@gmail.com` with `email_verified == true`, or existing `admins/{uid}` document) may write `admins/{uid}`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Shadow Field Injection on Quiz**: Creating a quiz with extra ghost field `isAdmin: true`.
2. **Identity Spoofing on Quiz**: Creating a quiz with `authorUid: "victim_teacher_uid"` while signed in as `"attacker_uid"`.
3. **Unverified Email Write**: Creating a quiz or profile with `email_verified: false`.
4. **Client Timestamp Tampering**: Creating a quiz with a forged past `createdAt` instead of `request.time`.
5. **Draft Quiz Scraping**: Listing `/quizzes` without filtering `status == 'published'` as a non-author student.
6. **Oversized Question Array / DoW**: Creating a quiz with 30 questions (`> 25`) or a 5KB title.
7. **Orphaned Attempt Write**: Creating a `quiz_attempts` record referencing a non-existent `quizId: "fake_quiz_999"`.
8. **Teacher Attribution Spoofing on Attempt**: Creating an attempt with `quizAuthorUid` different from the actual quiz's `authorUid`.
9. **Score Tampering (Terminal State Bypass)**: Updating an existing `quiz_attempts/{attemptId}` to change `score` from `60` to `100`.
10. **Cross-User Profile Read (PII/Avatar Leak)**: Performing `get` on `/user_profiles/other_uid` as a non-admin user.
11. **Profile Photo Size Exhaustion**: Updating `/user_profiles/{uid}` with a 200KB string or non-JPEG script payload in `photoDataUrl`.
12. **Privilege Escalation on Admin Registry**: Non-admin user attempting to write `/admins/{selfUid}` to grant themselves admin privileges.
