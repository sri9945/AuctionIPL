import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, firebaseAvailable, googleProvider } from './firebase';
import { PLAYER_BY_ID } from './data/players2025';
import { FRANCHISES, TEAM_IDS } from './data/teams';
import { FinalRatingsView } from './components/FinalRatingsView';
import { LandingHome } from './components/LandingHome';
import { LandscapeGate } from './components/LandscapeGate';
import { LiveAuctionArena } from './components/LiveAuctionArena';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlayerInfoModal } from './components/PlayerInfoModal';
import { PlayerPoolExplorer } from './components/PlayerPoolExplorer';
import { RoomLobby } from './components/RoomLobby';
import { SquadDeckColumns } from './components/SquadDeckColumns';
import { ActiveTab, TopBar } from './components/TopBar';
import {
  allHumanTeamsPassed,
  computeNextLotState,
  finishAndAutoFillRoom,
  resolveLotOutcome,
  resolveRtmDecision,
  stepHostBotAction,
} from './services/hostAuctionLoop';
import {
  claimFranchiseInRoom,
  createMultiplayerRoom,
  ensureUserProfile,
  joinMultiplayerRoom,
  leaveRoomWithHostMigration,
  passCurrentLotInRoom,
  placeHumanBidInRoom,
  recordCompletedAuctionStats,
  sendParticipantHeartbeat,
  tryAutoMigrateHost,
  updateUserActiveRoom,
} from './services/roomService';
import {
  AuctionPlayer,
  AuctionRoomDoc,
  AuctionStyle,
  RoomParticipantDoc,
  SetupMode,
  TeamId,
  UserProfileDoc,
} from './types/auction';
import {
  buildAuctionQueue,
  canTeamBid,
  createInitialTeams,
  evaluateAllSquads,
  getNextBidLakhs,
} from './utils/auctionEngine';
import { audioEngine } from './utils/audioEngine';
import { handleFirestoreError, OperationType } from './utils/firestoreErrors';

const LOCAL_SOLO_KEY = 'ipl_mega_auction_local_solo_v1';

export default function App() {
  const [authReady, setAuthReady] = useState(!firebaseAvailable);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('floor');
  const [activeRoomCode, setActiveRoomCode] = useState<string>('');
  const [firestoreRoom, setFirestoreRoom] = useState<AuctionRoomDoc | null>(null);
  const [participants, setParticipants] = useState<RoomParticipantDoc[]>([]);

  const [localSoloRoom, setLocalSoloRoom] = useState<AuctionRoomDoc | null>(null);
  const [activeLocalTeamId, setActiveLocalTeamId] = useState<TeamId | ''>('');
  const [hasLocalSoloSave, setHasLocalSoloSave] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingJoinCode, setPendingJoinCode] = useState<string>('');

  const [inspected, setInspected] = useState<{
    player: AuctionPlayer;
    teamId?: TeamId;
    priceLakhs?: number;
  } | null>(null);

  const prevBidSeqRef = useRef<number>(-1);
  const prevPhaseRef = useRef<string>('');
  const statsRecordedRoomRef = useRef<string>('');

  const activeRoom = firestoreRoom || localSoloRoom;
  const isLocalMode = Boolean(localSoloRoom && !firestoreRoom);
  const myUid = user?.uid || 'local-player';

  const localHumanTeams: TeamId[] = useMemo(() => {
    if (!isLocalMode || !localSoloRoom) return [];
    return TEAM_IDS.filter((tid) => !localSoloRoom.teams[tid]?.isBot);
  }, [isLocalMode, localSoloRoom]);

  const myTeamId: TeamId | '' = useMemo(() => {
    if (!activeRoom) return '';
    if (isLocalMode) {
      if (activeLocalTeamId && !activeRoom.teams[activeLocalTeamId]?.isBot) {
        return activeLocalTeamId;
      }
      return localHumanTeams[0] || '';
    }
    for (const tid of TEAM_IDS) {
      if (activeRoom.teams[tid]?.ownerUid === myUid && !activeRoom.teams[tid]?.isBot) {
        return tid;
      }
    }
    return '';
  }, [activeRoom, isLocalMode, activeLocalTeamId, localHumanTeams, myUid]);

  const isHost = Boolean(activeRoom && (isLocalMode || activeRoom.hostUid === myUid));

  // Check localStorage solo/pass-play save & ?room= URL param on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCAL_SOLO_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as AuctionRoomDoc;
        if (parsed?.roomCode && parsed?.teams) {
          setHasLocalSoloSave(true);
        }
      }
    } catch {
      // Ignore corrupt local storage
    }

    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room')?.trim().toUpperCase();
    if (urlRoom && /^[A-Z0-9]{6}$/.test(urlRoom)) {
      setPendingJoinCode(urlRoom);
    }
  }, []);

  // Auth State Subscription (guarded when Firebase is unavailable)
  useEffect(() => {
    if (!firebaseAvailable || !auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const prof = await ensureUserProfile(nextUser);
          setProfile(prof);
        } catch (err) {
          console.error(err);
        }
      } else {
        setProfile(null);
        setFirestoreRoom(null);
        setParticipants([]);
        setActiveRoomCode('');
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Auto-join ?room=XXXXXX once authenticated
  useEffect(() => {
    if (!authReady || !user || !pendingJoinCode || activeRoomCode) return;
    const code = pendingJoinCode;
    setPendingJoinCode('');
    handleJoinRoom(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user, pendingJoinCode]);

  // Live Firestore Room Listener
  useEffect(() => {
    if (!firebaseAvailable || !db || !authReady || !user || !activeRoomCode) {
      setFirestoreRoom(null);
      return;
    }

    const roomPath = `rooms/${activeRoomCode}`;
    const unsubRoom = onSnapshot(
      doc(db, 'rooms', activeRoomCode),
      (snap) => {
        if (!snap.exists()) {
          setFirestoreRoom(null);
          return;
        }
        const data = snap.data() as AuctionRoomDoc;
        setFirestoreRoom(data);
        if (data.status === 'completed' && prevPhaseRef.current !== 'completed') {
          setActiveTab('ratings');
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, roomPath)
    );

    const partPath = `rooms/${activeRoomCode}/participants`;
    const partQuery = query(collection(db, 'rooms', activeRoomCode, 'participants'), limit(25));
    const unsubParts = onSnapshot(
      partQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RoomParticipantDoc);
        setParticipants(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, partPath)
    );

    return () => {
      unsubRoom();
      unsubParts();
    };
  }, [authReady, user, activeRoomCode]);

  // Sound FX + Spoken Auctioneer Callouts on Bid / Sold / Unsold transitions
  useEffect(() => {
    if (!activeRoom) return;
    if (
      prevBidSeqRef.current !== -1 &&
      activeRoom.bidSeq > prevBidSeqRef.current &&
      activeRoom.phase === 'bidding' &&
      activeRoom.highestBidderTeamId
    ) {
      audioEngine.playBidChime();
      const leadF = FRANCHISES[activeRoom.highestBidderTeamId as TeamId];
      audioEngine.announceBid(activeRoom.currentBidLakhs, leadF?.shortName);
    }
    prevBidSeqRef.current = activeRoom.bidSeq;

    if (prevPhaseRef.current !== activeRoom.phase) {
      if (activeRoom.phase === 'sold_banner') {
        audioEngine.playGavelSold();
        const leadF = activeRoom.highestBidderTeamId
          ? FRANCHISES[activeRoom.highestBidderTeamId as TeamId]
          : null;
        audioEngine.announceHammer(true, leadF?.name, activeRoom.currentBidLakhs);
      } else if (activeRoom.phase === 'unsold_banner') {
        audioEngine.playUnsoldTone();
        audioEngine.announceHammer(false);
      }
    }
    prevPhaseRef.current = activeRoom.phase;
  }, [activeRoom]);

  // Record user stats when a room completes
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'completed' || !user) return;
    if (statsRecordedRoomRef.current === activeRoom.roomCode) return;
    statsRecordedRoomRef.current = activeRoom.roomCode;

    const reports = evaluateAllSquads(activeRoom.teams);
    const myReport = reports.find((r) => r.teamId === myTeamId) || reports[0];
    if (myReport) {
      recordCompletedAuctionStats(user.uid, myReport.overallScore).catch(() => {});
      updateUserActiveRoom(user.uid, '', '').catch(() => {});
    }
  }, [activeRoom, user, myTeamId]);

  // Presence Heartbeat + Automatic Host Migration (every 6s in Firestore room)
  useEffect(() => {
    if (!user || !firestoreRoom || firestoreRoom.status === 'completed') return;
    const interval = window.setInterval(() => {
      sendParticipantHeartbeat({
        roomCode: firestoreRoom.roomCode,
        uid: user.uid,
        teamId: myTeamId || '',
      });
      tryAutoMigrateHost({
        room: firestoreRoom,
        participants,
        myUid: user.uid,
      });
    }, 6000);
    return () => clearInterval(interval);
  }, [user, firestoreRoom, participants, myTeamId]);

  // Persist Local Solo / Pass & Play Room to localStorage
  useEffect(() => {
    if (!localSoloRoom) return;
    try {
      localStorage.setItem(LOCAL_SOLO_KEY, JSON.stringify(localSoloRoom));
      setHasLocalSoloSave(true);
    } catch {
      // Ignore quota errors
    }
  }, [localSoloRoom]);

  // Host / Local Solo Auction Timer & Bot Driver
  const commitHostPatch = useCallback(
    async (patch: Partial<AuctionRoomDoc>) => {
      if (isLocalMode) {
        setLocalSoloRoom((prev) => (prev ? { ...prev, ...patch } : prev));
        return;
      }
      if (!firestoreRoom || !user || firestoreRoom.hostUid !== user.uid) return;
      try {
        await updateDoc(doc(db, 'rooms', firestoreRoom.roomCode), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${firestoreRoom.roomCode}`);
      }
    },
    [isLocalMode, firestoreRoom, user]
  );

  useEffect(() => {
    if (!activeRoom || !isHost) return;
    if (activeRoom.status !== 'live' || activeRoom.phase === 'paused') return;

    const player = PLAYER_BY_ID[activeRoom.currentPlayerId];
    if (!player) return;

    const now = Date.now();

    if (activeRoom.phase === 'sold_banner' || activeRoom.phase === 'unsold_banner') {
      const waitMs = Math.max(150, activeRoom.timerEndsAtMs - now);
      const t = window.setTimeout(() => {
        const nextPatch = computeNextLotState(
          activeRoom,
          activeRoom.phase === 'unsold_banner' ? player.id : undefined
        );
        commitHostPatch(nextPatch);
      }, waitMs);
      return () => clearTimeout(t);
    }

    if (activeRoom.phase === 'rtm_pending') {
      const rtmTeam = activeRoom.teams[activeRoom.rtmCandidateTeamId as TeamId];
      if (rtmTeam?.isBot) {
        const t = window.setTimeout(() => {
          const patch = stepHostBotAction(activeRoom);
          if (patch) commitHostPatch(patch);
        }, 1200);
        return () => clearTimeout(t);
      }
      const waitMs = Math.max(200, activeRoom.timerEndsAtMs - now);
      const t = window.setTimeout(() => {
        commitHostPatch(resolveRtmDecision(activeRoom, player, false));
      }, waitMs);
      return () => clearTimeout(t);
    }

    if (activeRoom.phase === 'bidding') {
      const botDelay = activeRoom.auctionStyle === 'accelerated' ? 1350 : 2250;
      const botTick = window.setTimeout(() => {
        const botPatch = stepHostBotAction(activeRoom);
        if (botPatch) {
          commitHostPatch(botPatch);
        } else if (allHumanTeamsPassed(activeRoom) || now >= activeRoom.timerEndsAtMs) {
          commitHostPatch(resolveLotOutcome(activeRoom, player));
        }
      }, botDelay);

      const expiryWait = Math.max(200, activeRoom.timerEndsAtMs - now);
      const expiryTick = window.setTimeout(() => {
        commitHostPatch(resolveLotOutcome(activeRoom, player));
      }, expiryWait);

      return () => {
        clearTimeout(botTick);
        clearTimeout(expiryTick);
      };
    }
  }, [activeRoom, isHost, commitHostPatch]);

  // --- Handlers ---
  const handleSignIn = async () => {
    setErrorMsg('');
    if (!firebaseAvailable || !auth) {
      setErrorMsg(
        'Online rooms are unavailable in this static session. Use "vs PC (AI)" or "Pass & Play" to play immediately.'
      );
      return;
    }
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain' || code === 'auth/operation-not-supported-in-this-environment') {
        setErrorMsg(
          'Google Sign-In is not enabled on this domain yet. You can play right away with "vs PC (AI)" or "Pass & Play" friends mode with zero sign-in.'
        );
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Could not complete Google Sign-In.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMsg('');
    if (firestoreRoom && user) {
      await leaveRoomWithHostMigration({
        room: firestoreRoom,
        participants,
        uid: user.uid,
      }).catch(() => {});
    }
    if (auth) {
      await signOut(auth);
    }
    setActiveRoomCode('');
    setFirestoreRoom(null);
    setActiveTab('floor');
  };

  const handleStartSolo = async ({
    teamId,
    auctionStyle,
    setupMode,
  }: {
    teamId: TeamId;
    auctionStyle: AuctionStyle;
    setupMode: SetupMode;
  }) => {
    setErrorMsg('');
    if (user && firebaseAvailable && db) {
      setBusy(true);
      try {
        const code = await createMultiplayerRoom({
          hostUser: user,
          mode: 'solo',
          auctionStyle,
          setupMode,
          chosenTeamId: teamId,
        });
        const queueSeed = Math.floor(Math.random() * 899999) + 100000;
        const queue = buildAuctionQueue(setupMode, queueSeed);
        const first = queue[0];
        const durationMs = (auctionStyle === 'accelerated' ? 9 : 16) * 1000;
        await updateDoc(doc(db, 'rooms', code), {
          status: 'live',
          phase: 'bidding',
          queueSeed,
          queueIndex: 0,
          currentPlayerId: first.id,
          currentSetCode: first.setCode,
          currentBidLakhs: first.basePriceLakhs,
          timerEndsAtMs: Date.now() + durationMs,
          updatedAt: serverTimestamp(),
        });
        setLocalSoloRoom(null);
        setActiveRoomCode(code);
        setActiveTab('floor');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to start solo auction.');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Instant Offline/Local Solo vs PC
    const queueSeed = Math.floor(Math.random() * 899999) + 100000;
    const queue = buildAuctionQueue(setupMode, queueSeed);
    const first = queue[0];
    const timerSeconds = auctionStyle === 'accelerated' ? 9 : 16;
    const teams = createInitialTeams(setupMode);
    teams[teamId] = {
      ...teams[teamId],
      ownerUid: 'local-player',
      ownerName: 'You',
      isBot: false,
    };

    const soloDoc: AuctionRoomDoc = {
      roomCode: 'SOLOPC',
      createdByUid: 'local-player',
      hostUid: 'local-player',
      mode: 'solo',
      auctionStyle,
      setupMode,
      status: 'live',
      phase: 'bidding',
      timerSeconds,
      timerEndsAtMs: Date.now() + timerSeconds * 1000,
      queueSeed,
      queueIndex: 0,
      currentPlayerId: first.id,
      currentSetCode: first.setCode,
      currentBidLakhs: first.basePriceLakhs,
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
    };

    setLocalSoloRoom(soloDoc);
    setActiveLocalTeamId(teamId);
    setActiveRoomCode('');
    setActiveTab('floor');
  };

  const handleStartPassAndPlay = ({
    teamIds,
    teamOwners,
    auctionStyle,
    setupMode,
  }: {
    teamIds: TeamId[];
    teamOwners: Partial<Record<TeamId, string>>;
    auctionStyle: AuctionStyle;
    setupMode: SetupMode;
  }) => {
    setErrorMsg('');
    const queueSeed = Math.floor(Math.random() * 899999) + 100000;
    const queue = buildAuctionQueue(setupMode, queueSeed);
    const first = queue[0];
    const timerSeconds = auctionStyle === 'accelerated' ? 9 : 16;
    const teams = createInitialTeams(setupMode);

    teamIds.forEach((tid, idx) => {
      teams[tid] = {
        ...teams[tid],
        ownerUid: 'local-player',
        ownerName: teamOwners[tid] || `Friend ${idx + 1}`,
        isBot: false,
      };
    });

    const passDoc: AuctionRoomDoc = {
      roomCode: 'PASSNV',
      createdByUid: 'local-player',
      hostUid: 'local-player',
      mode: 'multiplayer',
      auctionStyle,
      setupMode,
      status: 'live',
      phase: 'bidding',
      timerSeconds,
      timerEndsAtMs: Date.now() + timerSeconds * 1000,
      queueSeed,
      queueIndex: 0,
      currentPlayerId: first.id,
      currentSetCode: first.setCode,
      currentBidLakhs: first.basePriceLakhs,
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
    };

    setFirestoreRoom(null);
    setActiveRoomCode('');
    setLocalSoloRoom(passDoc);
    setActiveLocalTeamId(teamIds[0]);
    setActiveTab('floor');
  };

  const handleResumeLocalSolo = () => {
    try {
      const saved = localStorage.getItem(LOCAL_SOLO_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as AuctionRoomDoc;
        const firstHuman = TEAM_IDS.find((tid) => !parsed.teams[tid]?.isBot) || '';
        setLocalSoloRoom({
          ...parsed,
          timerEndsAtMs: Date.now() + parsed.timerSeconds * 1000,
        });
        setActiveLocalTeamId(firstHuman);
        setActiveTab(parsed.status === 'completed' ? 'ratings' : 'floor');
      }
    } catch {
      setErrorMsg('Saved local session could not be restored.');
    }
  };

  const handleCreateRoom = async ({
    teamId,
    auctionStyle,
    setupMode,
  }: {
    teamId: TeamId;
    auctionStyle: AuctionStyle;
    setupMode: SetupMode;
  }) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      const code = await createMultiplayerRoom({
        hostUser: user,
        mode: 'multiplayer',
        auctionStyle,
        setupMode,
        chosenTeamId: teamId,
      });
      setLocalSoloRoom(null);
      setActiveRoomCode(code);
      setActiveTab('floor');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (roomCode: string) => {
    if (!user) {
      setPendingJoinCode(roomCode);
      await handleSignIn();
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      const { room } = await joinMultiplayerRoom({ roomCode, user });
      setLocalSoloRoom(null);
      setActiveRoomCode(room.roomCode);
      setActiveTab(room.status === 'completed' ? 'ratings' : 'floor');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimTeam = async (teamId: TeamId) => {
    if (!activeRoom || !user) return;
    setBusy(true);
    try {
      await claimFranchiseInRoom({
        roomCode: activeRoom.roomCode,
        uid: user.uid,
        displayName: user.displayName || 'Manager',
        newTeamId: teamId,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not claim franchise.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateLobbySettings = async (
    auctionStyle: AuctionStyle,
    setupMode: SetupMode
  ) => {
    if (!firestoreRoom || !isHost) return;
    setBusy(true);
    try {
      const nextSeed = firestoreRoom.queueSeed;
      const queue = buildAuctionQueue(setupMode, nextSeed);
      const first = queue[0];
      const nextTeams =
        setupMode !== firestoreRoom.setupMode
          ? (() => {
              const fresh = createInitialTeams(setupMode);
              for (const tid of TEAM_IDS) {
                if (!firestoreRoom.teams[tid].isBot && firestoreRoom.teams[tid].ownerUid) {
                  fresh[tid] = {
                    ...fresh[tid],
                    ownerUid: firestoreRoom.teams[tid].ownerUid,
                    ownerName: firestoreRoom.teams[tid].ownerName,
                    isBot: false,
                  };
                }
              }
              return fresh;
            })()
          : firestoreRoom.teams;

      await updateDoc(doc(db, 'rooms', firestoreRoom.roomCode), {
        auctionStyle,
        setupMode,
        timerSeconds: auctionStyle === 'accelerated' ? 9 : 16,
        acceleratedUnlocked: auctionStyle === 'accelerated',
        currentPlayerId: first.id,
        currentSetCode: first.setCode,
        currentBidLakhs: first.basePriceLakhs,
        teams: nextTeams,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${firestoreRoom.roomCode}`);
    } finally {
      setBusy(false);
    }
  };

  const handleStartLobbyAuction = async () => {
    if (!firestoreRoom || !isHost) return;
    setBusy(true);
    try {
      const durationMs = (firestoreRoom.auctionStyle === 'accelerated' ? 9 : 16) * 1000;
      await updateDoc(doc(db, 'rooms', firestoreRoom.roomCode), {
        status: 'live',
        phase: 'bidding',
        timerEndsAtMs: Date.now() + durationMs,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${firestoreRoom.roomCode}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceBid = async (jumpLakhs?: number) => {
    if (!activeRoom || !myTeamId) return;
    const player = PLAYER_BY_ID[activeRoom.currentPlayerId];
    if (!player) return;

    if (isLocalMode) {
      setLocalSoloRoom((prev) => {
        if (!prev || prev.phase !== 'bidding') return prev;
        if (prev.highestBidderTeamId === myTeamId) return prev;
        const baseNext = getNextBidLakhs(prev, player);
        const target = jumpLakhs
          ? Math.max(
              baseNext,
              (prev.highestBidderTeamId ? prev.currentBidLakhs : player.basePriceLakhs) +
                jumpLakhs
            )
          : baseNext;
        if (!canTeamBid(prev.teams[myTeamId], player, target)) return prev;
        return {
          ...prev,
          currentBidLakhs: target,
          highestBidderTeamId: myTeamId,
          highestBidderUid: myUid,
          bidSeq: prev.bidSeq + 1,
          timerEndsAtMs: Date.now() + Math.max(7000, prev.timerSeconds * 1000),
          passedTeamIds: prev.passedTeamIds.filter((t) => t !== myTeamId),
        };
      });
      return;
    }

    if (!user) return;
    await placeHumanBidInRoom({
      roomCode: activeRoom.roomCode,
      teamId: myTeamId,
      uid: user.uid,
      player,
      customJumpLakhs: jumpLakhs,
    });
  };

  const handlePassLot = async () => {
    if (!activeRoom || !myTeamId) return;
    if (isLocalMode) {
      setLocalSoloRoom((prev) => {
        if (!prev || prev.phase !== 'bidding') return prev;
        if (prev.highestBidderTeamId === myTeamId || prev.passedTeamIds.includes(myTeamId)) {
          return prev;
        }
        return {
          ...prev,
          passedTeamIds: [...prev.passedTeamIds, myTeamId],
        };
      });
      return;
    }
    await passCurrentLotInRoom({ roomCode: activeRoom.roomCode, teamId: myTeamId });
  };

  const handleRtmDecision = async (useRtm: boolean) => {
    if (!activeRoom) return;
    const player = PLAYER_BY_ID[activeRoom.currentPlayerId];
    if (!player) return;
    const patch = resolveRtmDecision(activeRoom, player, useRtm);

    if (isLocalMode) {
      setLocalSoloRoom((prev) => (prev ? { ...prev, ...patch } : prev));
      return;
    }

    try {
      await updateDoc(doc(db, 'rooms', activeRoom.roomCode), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoom.roomCode}`);
    }
  };

  const handleTogglePause = () => {
    if (!activeRoom || !isHost) return;
    if (activeRoom.phase === 'paused') {
      commitHostPatch({
        phase: 'bidding',
        timerEndsAtMs: Date.now() + activeRoom.timerSeconds * 1000,
      });
    } else if (activeRoom.phase === 'bidding') {
      commitHostPatch({ phase: 'paused' });
    }
  };

  const handleToggleStyle = (style: AuctionStyle) => {
    if (!activeRoom || !isHost) return;
    const timerSeconds = style === 'accelerated' ? 9 : 16;
    commitHostPatch({
      auctionStyle: style,
      timerSeconds,
      acceleratedUnlocked: style === 'accelerated',
    });
  };

  const handleSkipToEndAndRate = async () => {
    if (!activeRoom || !isHost) return;
    setBusy(true);
    try {
      const patch = finishAndAutoFillRoom(activeRoom);
      await commitHostPatch(patch);
      setActiveTab('ratings');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (isLocalMode) {
      setLocalSoloRoom(null);
      setActiveLocalTeamId('');
      setActiveTab('floor');
      return;
    }
    if (firestoreRoom && user) {
      setBusy(true);
      try {
        await leaveRoomWithHostMigration({
          room: firestoreRoom,
          participants,
          uid: user.uid,
        });
      } finally {
        setBusy(false);
      }
    }
    setActiveRoomCode('');
    setFirestoreRoom(null);
    setActiveTab('floor');
  };

  const handlePlayAgain = () => {
    if (isLocalMode) {
      localStorage.removeItem(LOCAL_SOLO_KEY);
      setHasLocalSoloSave(false);
      setLocalSoloRoom(null);
      setActiveLocalTeamId('');
    } else {
      setActiveRoomCode('');
      setFirestoreRoom(null);
    }
    setActiveTab('floor');
  };

  const isLive3DFloor = Boolean(
    activeRoom && activeRoom.status === 'live' && activeTab === 'floor'
  );

  return (
    <div
      className={`bg-[#F6F8FC] text-[#0B1D3A] flex flex-col ${
        isLive3DFloor ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      <OfflineIndicator />
      <LandscapeGate />

      {!isLive3DFloor && (
        <TopBar
          user={user}
          activeTab={activeTab}
          inRoom={Boolean(activeRoom)}
          isCompleted={Boolean(activeRoom?.status === 'completed')}
          firebaseReady={firebaseAvailable}
          onSelectTab={setActiveTab}
          onGoHome={() => setActiveTab('floor')}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
      )}

      {/* Compact Narrow Navigation Strip (only under 640px when not on full-screen 3D floor) */}
      {!isLive3DFloor && (activeRoom || activeTab === 'pool') && (
        <div className="sm:hidden bg-white border-b border-[#DCE5F4] px-3 py-1.5 flex items-center gap-2 overflow-x-auto shrink-0">
          {[
            { id: 'floor' as ActiveTab, label: 'Floor', enabled: true },
            { id: 'squads' as ActiveTab, label: 'Squads', enabled: Boolean(activeRoom) },
            { id: 'pool' as ActiveTab, label: 'Players', enabled: true },
            {
              id: 'ratings' as ActiveTab,
              label: 'Ratings',
              enabled: Boolean(activeRoom?.status === 'completed'),
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={!t.enabled}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                activeTab === t.id
                  ? 'bg-[#0B3B8C] text-white'
                  : 'bg-[#EEF4FF] text-[#0B3B8C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className={isLive3DFloor ? 'flex-1 min-h-0 overflow-hidden' : 'flex-1'}>
        {activeTab === 'pool' ? (
          <PlayerPoolExplorer
            room={activeRoom}
            onInspectPlayer={(player, teamId, priceLakhs) =>
              setInspected({ player, teamId, priceLakhs })
            }
          />
        ) : activeTab === 'squads' && activeRoom ? (
          <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-6">
            <SquadDeckColumns
              room={activeRoom}
              myTeamId={myTeamId}
              onInspectPlayer={(player, teamId, priceLakhs) =>
                setInspected({ player, teamId, priceLakhs })
              }
            />
          </div>
        ) : activeTab === 'ratings' && activeRoom?.status === 'completed' ? (
          <FinalRatingsView
            room={activeRoom}
            myTeamId={myTeamId}
            onPlayAgain={handlePlayAgain}
            onInspectPlayer={(player, teamId, priceLakhs) =>
              setInspected({ player, teamId, priceLakhs })
            }
          />
        ) : activeRoom ? (
          activeRoom.status === 'lobby' ? (
            <RoomLobby
              room={activeRoom}
              participants={participants}
              myUid={myUid}
              isHost={isHost}
              busy={busy}
              onClaimTeam={handleClaimTeam}
              onUpdateSettings={handleUpdateLobbySettings}
              onStartAuction={handleStartLobbyAuction}
              onLeaveRoom={handleLeaveRoom}
            />
          ) : activeRoom.status === 'completed' ? (
            <FinalRatingsView
              room={activeRoom}
              myTeamId={myTeamId}
              onPlayAgain={handlePlayAgain}
              onInspectPlayer={(player, teamId, priceLakhs) =>
                setInspected({ player, teamId, priceLakhs })
              }
            />
          ) : (
            <LiveAuctionArena
              room={activeRoom}
              participants={participants}
              myUid={myUid}
              myTeamId={myTeamId}
              localHumanTeams={localHumanTeams}
              isHost={isHost}
              busy={busy}
              onSelectLocalTeam={setActiveLocalTeamId}
              onPlaceBid={handlePlaceBid}
              onPassLot={handlePassLot}
              onRtmDecision={handleRtmDecision}
              onTogglePause={handleTogglePause}
              onToggleStyle={handleToggleStyle}
              onSkipToEndAndRate={handleSkipToEndAndRate}
              onClaimTeam={handleClaimTeam}
              onOpenPool={() => setActiveTab('pool')}
              onLeaveRoom={handleLeaveRoom}
              onInspectPlayer={(player, teamId, priceLakhs) =>
                setInspected({ player, teamId, priceLakhs })
              }
            />
          )
        ) : (
          <LandingHome
            user={user}
            profile={profile}
            hasLocalSoloSave={hasLocalSoloSave}
            busy={busy}
            errorMsg={errorMsg}
            onSignIn={handleSignIn}
            onStartSolo={handleStartSolo}
            onStartPassAndPlay={handleStartPassAndPlay}
            onResumeLocalSolo={handleResumeLocalSolo}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onReconnectRoom={handleJoinRoom}
          />
        )}
      </div>

      {!isLive3DFloor && (
        <footer className="border-t border-[#DCE5F4] bg-white py-4 px-4 sm:px-6 text-xs text-[#64748B]">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>IPL Mega Auction Arena · 2025 Player Edition</span>
            <span>10 Franchises · Role-Sorted Sets · Automated 1–10 Squad Rating</span>
          </div>
        </footer>
      )}

      <PlayerInfoModal
        player={inspected?.player || null}
        currentTeamId={inspected?.teamId}
        soldPriceLakhs={inspected?.priceLakhs}
        onClose={() => setInspected(null)}
      />
    </div>
  );
}
