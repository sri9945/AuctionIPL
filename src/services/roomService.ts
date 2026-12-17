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

export async function ensureUserProfile(user: User): Promise<UserProfileDoc> {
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
      return profile;
    }

    const existing = snap.data() as UserProfileDoc;
    await updateDoc(ref, {
      displayName,
      photoURL,
      updatedAt: serverTimestamp(),
    });
    return { ...existing, displayName, photoURL };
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
}): Promise<string> {
  const { hostUser, mode, auctionStyle, setupMode, chosenTeamId } = params;
  const roomCode = generateRoomCode();
  const roomPath = `rooms/${roomCode}`;
  const partPath = `rooms/${roomCode}/participants/${hostUser.uid}`;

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

  const roomDoc: AuctionRoomDoc = {
    roomCode,
    createdByUid: hostUser.uid,
    hostUid: hostUser.uid,
    mode,
    auctionStyle,
    setupMode,
    status: 'lobby',
    phase: 'waiting',
    timerSeconds,
    timerEndsAtMs: 0,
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

  try {
    await setDoc(doc(db, 'rooms', roomCode), roomDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, roomPath);
  }

  const nowMs = Date.now();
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

  try {
    await setDoc(doc(db, 'rooms', roomCode, 'participants', hostUser.uid), participantDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, partPath);
  }

  await ensureUserProfile(hostUser);
  await updateUserActiveRoom(hostUser.uid, roomCode, chosenTeamId);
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

  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
  }

  if (!snap.exists()) {
    throw new Error(`Room ${code} was not found. Double-check the 6-character code.`);
  }

  const room = snap.data() as AuctionRoomDoc;
  if (room.status === 'completed') {
    // Allow viewing completed room via participant registration, or handle read-only
  }

  // Check if user previously owned a franchise in this room (Reconnection!)
  let reclaimedTeamId: TeamId | '' = '';
  for (const tid of TEAM_IDS) {
    if (room.teams[tid]?.ownerUid === params.user.uid) {
      reclaimedTeamId = tid;
      break;
    }
  }

  const nowMs = Date.now();
  let existingPart;
  try {
    existingPart = await getDoc(partRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}/participants/${params.user.uid}`);
  }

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

  // Reclaim team from temporary bot if auction is still active
  if (reclaimedTeamId && room.status !== 'completed') {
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
  }

  await ensureUserProfile(params.user);
  await updateUserActiveRoom(params.user.uid, code, reclaimedTeamId);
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
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('Room not found');
      const room = snap.data() as AuctionRoomDoc;
      if (room.status === 'completed') throw new Error('Auction already completed');

      const target = room.teams[newTeamId];
      if (!target.isBot && target.ownerUid && target.ownerUid !== uid) {
        throw new Error(`${newTeamId} is already managed by ${target.ownerName}`);
      }

      const updatedTeams = { ...room.teams };
      // Release any previously held team by this user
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
    });

    await updateDoc(partRef, {
      teamId: newTeamId,
      isOnline: true,
      lastSeenMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    await updateUserActiveRoom(uid, roomCode, newTeamId);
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
        ? Math.max(baseNext, (room.highestBidderTeamId ? room.currentBidLakhs : player.basePriceLakhs) + customJumpLakhs)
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

        // Keep ownerUid intact if live so player can reconnect, OR revert to bot temporarily while offline!
        // Note: setting isBot: true while keeping ownerUid allows bot takeover immediately AND reconnection!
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

  try {
    await deleteDoc(doc(db, 'rooms', room.roomCode, 'participants', uid));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `rooms/${room.roomCode}/participants/${uid}`
    );
  }

  await updateUserActiveRoom(uid, '', '');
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
