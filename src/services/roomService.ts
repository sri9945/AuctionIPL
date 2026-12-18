import { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  increment,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { TEAM_IDS } from '../data/teams';
import {
  AuctionMode,
  AuctionPlayer,
  AuctionRoomDoc,
  AuctionStyle,
  RoomParticipantDoc,
  SetupMode,
  TeamId,
  UserProfileDoc,
} from '../types/auction';
import {
  buildAuctionQueue,
  canTeamBid,
  createInitialTeams,
  getNextBidLakhs,
} from '../utils/auctionEngine';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { generateRoomCode } from '../utils/formatters';

const ensuredProfileCache = new Map<string, UserProfileDoc>();
const inFlightBidGuards = new Set<string>();

export async function ensureUserProfile(user: User, forceRefresh = false): Promise<UserProfileDoc> {
  if (!forceRefresh && ensuredProfileCache.has(user.uid)) {
    return ensuredProfileCache.get(user.uid)!;
  }

  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = (user.displayName || 'Auction Manager').slice(0, 64);
    const photoURL = (user.photoURL || '').slice(0, 512);

    if (!snap.exists()) {
      const profile: UserProfileDoc = {
        uid: user.uid,
        displayName,
        photoURL,
        activeRoomCode: '',
        activeTeamId: '',
        roomsPlayed: 0,
        bestSquadRating: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, profile);
      ensuredProfileCache.set(user.uid, profile);
      return profile;
    }

    const existing = snap.data() as UserProfileDoc;
    const merged: UserProfileDoc = { ...existing, displayName, photoURL };
    ensuredProfileCache.set(user.uid, merged);

    // Only issue a write when display metadata actually drifted
    if (existing.displayName !== displayName || (existing.photoURL || '') !== photoURL) {
      updateDoc(ref, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserActiveRoom(
  uid: string,
  activeRoomCode: string,
  activeTeamId: string
): Promise<void> {
  const path = `users/${uid}`;
  const cached = ensuredProfileCache.get(uid);
  if (cached) {
    ensuredProfileCache.set(uid, {
      ...cached,
      activeRoomCode: activeRoomCode.slice(0, 6),
      activeTeamId: activeTeamId.slice(0, 8),
    });
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeRoomCode: activeRoomCode.slice(0, 6),
      activeTeamId: activeTeamId.slice(0, 8),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordCompletedAuctionStats(
  uid: string,
  rating: number
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const prevBest = Number((snap.data() as UserProfileDoc).bestSquadRating || 0);
    await updateDoc(ref, {
      roomsPlayed: increment(1),
      bestSquadRating: Math.max(prevBest, Number(rating.toFixed(1))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createMultiplayerRoom(params: {
  hostUser: User;
  mode: AuctionMode;
  auctionStyle: AuctionStyle;
  setupMode: SetupMode;
  chosenTeamId: TeamId;
  startImmediately?: boolean;
}): Promise<string> {
  const { hostUser, mode, auctionStyle, setupMode, chosenTeamId, startImmediately = false } = params;
  const roomCode = generateRoomCode();
  const roomPath = `rooms/${roomCode}`;

  const queueSeed = Math.floor(Math.random() * 899999) + 100000;
  const queue = buildAuctionQueue(setupMode, queueSeed);
  const firstPlayer = queue[0];
  const timerSeconds = auctionStyle === 'accelerated' ? 9 : 16;

  const teams = createInitialTeams(setupMode);
  const displayName = (hostUser.displayName || 'Host').slice(0, 64);
  teams[chosenTeamId] = {
    ...teams[chosenTeamId],
    ownerUid: hostUser.uid,
    ownerName: displayName,
    isBot: false,
  };

  const nowMs = Date.now();
  const goLiveNow = mode === 'solo' && startImmediately;

  const roomDoc: AuctionRoomDoc = {
    roomCode,
    createdByUid: hostUser.uid,
    hostUid: hostUser.uid,
    mode,
    auctionStyle,
    setupMode,
    status: goLiveNow ? 'live' : 'lobby',
    phase: goLiveNow ? 'bidding' : 'waiting',
    timerSeconds,
    timerEndsAtMs: goLiveNow ? nowMs + timerSeconds * 1000 : 0,
    queueSeed,
    queueIndex: 0,
    currentPlayerId: firstPlayer ? firstPlayer.id : '',
    currentSetCode: firstPlayer ? firstPlayer.setCode : 'M1',
    currentBidLakhs: firstPlayer ? firstPlayer.basePriceLakhs : 200,
    highestBidderTeamId: '',
    highestBidderUid: '',
    bidSeq: 0,
    rtmCandidateTeamId: '',
    rtmOriginalBidLakhs: 0,
    rtmMatched: false,
    acceleratedUnlocked: auctionStyle === 'accelerated',
    passedTeamIds: [],
    unsoldIds: [],
    teams,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const participantDoc: RoomParticipantDoc = {
    uid: hostUser.uid,
    roomCode,
    displayName,
    teamId: chosenTeamId,
    isOnline: true,
    joinedAtMs: nowMs,
    lastSeenMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Single atomic round-trip for both room & host participant registration
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'rooms', roomCode), roomDoc);
    batch.set(doc(db, 'rooms', roomCode, 'participants', hostUser.uid), participantDoc);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, roomPath);
  }

  // Non-blocking profile sync in background so caller enters the 3D Arena immediately
  void ensureUserProfile(hostUser)
    .then(() => updateUserActiveRoom(hostUser.uid, roomCode, chosenTeamId))
    .catch(() => {});

  return roomCode;
}

export async function joinMultiplayerRoom(params: {
  roomCode: string;
  user: User;
}): Promise<{ room: AuctionRoomDoc; reclaimedTeamId: TeamId | '' }> {
  const code = params.roomCode.trim().toUpperCase();
  const roomRef = doc(db, 'rooms', code);
  const partRef = doc(db, 'rooms', code, 'participants', params.user.uid);
  const displayName = (params.user.displayName || 'Manager').slice(0, 64);

  // Parallel fetch of room & existing participant state in 1 round-trip
  let snap;
  let existingPart;
  try {
    [snap, existingPart] = await Promise.all([getDoc(roomRef), getDoc(partRef)]);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
  }

  if (!snap.exists()) {
    throw new Error(`Room ${code} was not found. Double-check the 6-character code.`);
  }

  const room = snap.data() as AuctionRoomDoc;

  // Check if user previously owned a franchise in this room (Reconnection)
  let reclaimedTeamId: TeamId | '' = '';
  for (const tid of TEAM_IDS) {
    if (room.teams[tid]?.ownerUid === params.user.uid) {
      reclaimedTeamId = tid;
      break;
    }
  }

  const nowMs = Date.now();
  const partWritePromise = (async () => {
    try {
      if (!existingPart.exists()) {
        const part: RoomParticipantDoc = {
          uid: params.user.uid,
          roomCode: code,
          displayName,
          teamId: reclaimedTeamId,
          isOnline: true,
          joinedAtMs: nowMs,
          lastSeenMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(partRef, part);
      } else {
        await updateDoc(partRef, {
          displayName,
          teamId: reclaimedTeamId || existingPart.data().teamId || '',
          isOnline: true,
          lastSeenMs: nowMs,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${code}/participants/${params.user.uid}`);
    }
  })();

  const reclaimPromise =
    reclaimedTeamId && room.status !== 'completed'
      ? (async () => {
          try {
            await runTransaction(db, async (tx) => {
              const freshSnap = await tx.get(roomRef);
              if (!freshSnap.exists()) return;
              const fresh = freshSnap.data() as AuctionRoomDoc;
              if (fresh.status === 'completed') return;
              const updatedTeams = { ...fresh.teams };
              updatedTeams[reclaimedTeamId as TeamId] = {
                ...updatedTeams[reclaimedTeamId as TeamId],
                ownerUid: params.user.uid,
                ownerName: displayName,
                isBot: false,
              };
              tx.update(roomRef, {
                teams: updatedTeams,
                updatedAt: serverTimestamp(),
              });
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
          }
        })()
      : Promise.resolve();

  await Promise.all([partWritePromise, reclaimPromise]);

  // Background user profile metadata sync
  void ensureUserProfile(params.user)
    .then(() => updateUserActiveRoom(params.user.uid, code, reclaimedTeamId))
    .catch(() => {});

  return { room, reclaimedTeamId };
}

export async function claimFranchiseInRoom(params: {
  roomCode: string;
  uid: string;
  displayName: string;
  newTeamId: TeamId;
}): Promise<void> {
  const { roomCode, uid, displayName, newTeamId } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  const partRef = doc(db, 'rooms', roomCode, 'participants', uid);

  try {
    await runTransaction(db, async (tx) => {
      const [snap, partSnap] = await Promise.all([tx.get(roomRef), tx.get(partRef)]);
      if (!snap.exists()) throw new Error('Room not found');
      const room = snap.data() as AuctionRoomDoc;
      if (room.status === 'completed') throw new Error('Auction already completed');

      const target = room.teams[newTeamId];
      if (!target.isBot && target.ownerUid && target.ownerUid !== uid) {
        throw new Error(`${newTeamId} is already managed by ${target.ownerName}`);
      }

      const updatedTeams = { ...room.teams };
      for (const tid of TEAM_IDS) {
        if (updatedTeams[tid].ownerUid === uid && tid !== newTeamId) {
          updatedTeams[tid] = {
            ...updatedTeams[tid],
            ownerUid: '',
            ownerName: '',
            isBot: true,
          };
        }
      }

      updatedTeams[newTeamId] = {
        ...updatedTeams[newTeamId],
        ownerUid: uid,
        ownerName: displayName.slice(0, 64),
        isBot: false,
      };

      tx.update(roomRef, {
        teams: updatedTeams,
        updatedAt: serverTimestamp(),
      });

      if (partSnap.exists()) {
        tx.update(partRef, {
          teamId: newTeamId,
          isOnline: true,
          lastSeenMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    void updateUserActiveRoom(uid, roomCode, newTeamId).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function placeHumanBidInRoom(params: {
  roomCode: string;
  teamId: TeamId;
  uid: string;
  player: AuctionPlayer;
  customJumpLakhs?: number;
}): Promise<void> {
  const { roomCode, teamId, uid, player, customJumpLakhs } = params;
  const guardKey = `${roomCode}:${teamId}:${player.id}`;
  if (inFlightBidGuards.has(guardKey)) return;
  inFlightBidGuards.add(guardKey);

  const roomRef = doc(db, 'rooms', roomCode);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as AuctionRoomDoc;
      if (room.status !== 'live' || room.phase !== 'bidding') return;
      if (room.currentPlayerId !== player.id) return;
      if (room.highestBidderTeamId === teamId) return;

      const team = room.teams[teamId];
      if (!team || team.ownerUid !== uid) return;

      const baseNext = getNextBidLakhs(room, player);
      const targetBid = customJumpLakhs
        ? Math.max(
            baseNext,
            (room.highestBidderTeamId ? room.currentBidLakhs : player.basePriceLakhs) + customJumpLakhs
          )
        : baseNext;

      if (!canTeamBid(team, player, targetBid)) return;

      const nextPassed = room.passedTeamIds.filter((t) => t !== teamId);
      const extendMs = Math.max(7000, room.timerSeconds * 1000);

      tx.update(roomRef, {
        currentBidLakhs: targetBid,
        highestBidderTeamId: teamId,
        highestBidderUid: uid,
        bidSeq: room.bidSeq + 1,
        timerEndsAtMs: Date.now() + extendMs,
        passedTeamIds: nextPassed,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  } finally {
    inFlightBidGuards.delete(guardKey);
  }
}

export async function passCurrentLotInRoom(params: {
  roomCode: string;
  teamId: TeamId;
}): Promise<void> {
  const { roomCode, teamId } = params;
  const roomRef = doc(db, 'rooms', roomCode);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as AuctionRoomDoc;
      if (room.status !== 'live' || room.phase !== 'bidding') return;
      if (room.highestBidderTeamId === teamId) return;
      if (room.passedTeamIds.includes(teamId)) return;

      tx.update(roomRef, {
        passedTeamIds: [...room.passedTeamIds, teamId].slice(0, 10),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function leaveRoomWithHostMigration(params: {
  room: AuctionRoomDoc;
  participants: RoomParticipantDoc[];
  uid: string;
}): Promise<void> {
  const { room, participants, uid } = params;
  const roomRef = doc(db, 'rooms', room.roomCode);

  if (room.status !== 'completed') {
    const remainingOnline = participants
      .filter((p) => p.uid !== uid && p.isOnline)
      .sort((a, b) => a.joinedAtMs - b.joinedAtMs);
    const fallbackNext = participants
      .filter((p) => p.uid !== uid)
      .sort((a, b) => a.joinedAtMs - b.joinedAtMs);

    const nextHostUid =
      room.hostUid === uid
        ? remainingOnline[0]?.uid || fallbackNext[0]?.uid || room.hostUid
        : room.hostUid;

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const fresh = snap.data() as AuctionRoomDoc;
        if (fresh.status === 'completed') return;

        const updatedTeams = { ...fresh.teams };
        for (const tid of TEAM_IDS) {
          if (updatedTeams[tid].ownerUid === uid) {
            updatedTeams[tid] = {
              ...updatedTeams[tid],
              isBot: true,
            };
          }
        }

        tx.update(roomRef, {
          teams: updatedTeams,
          hostUid: nextHostUid,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.roomCode}`);
    }
  }

  await Promise.all([
    deleteDoc(doc(db, 'rooms', room.roomCode, 'participants', uid)).catch((err) => {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `rooms/${room.roomCode}/participants/${uid}`
      );
    }),
    updateUserActiveRoom(uid, '', '').catch(() => {}),
  ]);
}

export async function sendParticipantHeartbeat(params: {
  roomCode: string;
  uid: string;
  teamId: string;
}): Promise<void> {
  const { roomCode, uid, teamId } = params;
  try {
    await updateDoc(doc(db, 'rooms', roomCode, 'participants', uid), {
      isOnline: true,
      teamId,
      lastSeenMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Heartbeat skips silently if room/participant already closed
  }
}

export async function tryAutoMigrateHost(params: {
  room: AuctionRoomDoc;
  participants: RoomParticipantDoc[];
  myUid: string;
}): Promise<void> {
  const { room, participants, myUid } = params;
  if (room.status === 'completed' || room.hostUid === myUid) return;

  const now = Date.now();
  const currentHostPart = participants.find((p) => p.uid === room.hostUid);
  const hostIsStale =
    !currentHostPart ||
    !currentHostPart.isOnline ||
    now - currentHostPart.lastSeenMs > 18000;

  if (!hostIsStale) return;

  const eligibleOnline = participants
    .filter((p) => p.uid !== room.hostUid && p.isOnline && now - p.lastSeenMs <= 18000)
    .sort((a, b) => a.joinedAtMs - b.joinedAtMs);

  if (eligibleOnline[0]?.uid === myUid) {
    try {
      await updateDoc(doc(db, 'rooms', room.roomCode), {
        hostUid: myUid,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Another participant may have raced and claimed host first
    }
  }
}
