# Security Specification — IPL Mega Auction 2025

## 1. Data Invariants
1. **User Profile Ownership**: A `users/{userId}` document can only be read, created, or updated by the verified authenticated user whose `request.auth.uid == userId`. No user can list `/users`.
2. **Room Identity & Creation**: An `AuctionRoom` at `/rooms/{roomCode}` must match `^[A-Z0-9]{6}$`, have `createdByUid == request.auth.uid`, `hostUid == request.auth.uid`, `status == 'lobby'`, and server-enforced `createdAt == request.time`.
3. **Immutable Room Anchors**: `roomCode`, `createdByUid`, and `createdAt` can never change after room creation.
4. **Terminal State Lock**: Once `status == 'completed'`, an `AuctionRoom` document is permanently immutable (no further updates or deletes).
5. **Participant Master Gate**: A `RoomParticipant` at `/rooms/{roomCode}/participants/{participantId}` requires the parent `/rooms/{roomCode}` document to exist, `participantId == request.auth.uid`, and `roomCode` to match the path.
6. **Participant Presence & Reconnection**: Only a participant currently registered in `/rooms/{roomCode}/participants/{request.auth.uid}` can list the room's participants, place bids, claim/release a franchise, or perform host migration.
7. **Host Authority & Safe Host Migration**:
   - Host-only actions (`lobby` -> `live`, advancing lots, bot bids, completing auction, changing setup options) require `existing().hostUid == request.auth.uid`.
   - Host migration (`hostUid` change) is permitted ONLY when (a) the outgoing `hostUid == request.auth.uid` hands off to another registered participant in the room, OR (b) the caller is a registered participant claiming host (`incoming().hostUid == request.auth.uid`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Room Read/Write**: Unauthenticated client attempts `get /rooms/IPL25A`. Expected: `PERMISSION_DENIED`.
2. **User Profile Snooping**: User B attempts `get /users/userA` or `list /users`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on User Create**: User A creates `/users/userA` with extra ghost field `isAdmin: true`. Expected: `PERMISSION_DENIED` (`hasOnly` check).
4. **UID Spoofing on Room Create**: User A attempts to create `/rooms/ABCDEF` with `createdByUid: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Non-Server Timestamp Forgery**: User A creates `/rooms/ABCDEF` with `createdAt: new Date(0)` instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
6. **Oversized Room ID Poisoning**: User A attempts `create /rooms/AAAA...1000chars`. Expected: `PERMISSION_DENIED` (`^[A-Z0-9]{6}$`).
7. **Shadow Field Injection on Room Update**: Host updates `/rooms/ABCDEF` adding `riggedWinner: "CSK"`. Expected: `PERMISSION_DENIED` (`isValidRoom` `hasOnly`).
8. **Outsider Bid Injection**: User C (not a participant in `ABCDEF`) attempts to update `currentBidLakhs` on `/rooms/ABCDEF`. Expected: `PERMISSION_DENIED`.
9. **Post-Completion Tampering**: Host attempts to update `teams` or `status` on `/rooms/ABCDEF` after `status == 'completed'`. Expected: `PERMISSION_DENIED`.
10. **Non-Host Force Start**: Non-host participant User B attempts to change `status` from `'lobby'` to `'live'` or `queueIndex`. Expected: `PERMISSION_DENIED`.
11. **Orphan Participant Creation**: User A attempts to create `/rooms/NOPE99/participants/userA` when `/rooms/NOPE99` does not exist. Expected: `PERMISSION_DENIED`.
12. **Blanket Room Scraping**: User A calls `getDocs(collection(db, 'rooms'))` without scoping to `hostUid` or `createdByUid`. Expected: `PERMISSION_DENIED`.
