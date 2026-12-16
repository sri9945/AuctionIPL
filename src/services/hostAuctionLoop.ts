import { PLAYER_BY_ID } from '../data/players2025';
import { TEAM_IDS } from '../data/teams';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import {
  autoCompleteRemainingAuction,
  buildAuctionQueue,
  pickBotBid,
  shouldBotUseRtm,
} from '../utils/auctionEngine';
import { encodeSquadEntry } from '../utils/formatters';

export function computeNextLotState(
  room: AuctionRoomDoc,
  additionalUnsoldId?: string
): Partial<AuctionRoomDoc> {
  const queue = buildAuctionQueue(room.setupMode, room.queueSeed);
  const nextIdx = room.queueIndex + 1;
  const nextUnsold = additionalUnsoldId
    ? [...room.unsoldIds, additionalUnsoldId].slice(0, 200)
    : room.unsoldIds;

  if (nextIdx >= queue.length) {
    return {
      status: 'completed',
      phase: 'waiting',
      unsoldIds: nextUnsold,
      timerEndsAtMs: 0,
    };
  }

  const nextPlayer = queue[nextIdx];
  const durationMs = (room.auctionStyle === 'accelerated' ? 9 : 16) * 1000;

  return {
    queueIndex: nextIdx,
    currentPlayerId: nextPlayer.id,
    currentSetCode: nextPlayer.setCode,
    currentBidLakhs: nextPlayer.basePriceLakhs,
    highestBidderTeamId: '',
    highestBidderUid: '',
    bidSeq: room.bidSeq + 1,
    phase: 'bidding',
    timerEndsAtMs: Date.now() + durationMs,
    passedTeamIds: [],
    rtmCandidateTeamId: '',
    rtmOriginalBidLakhs: 0,
    rtmMatched: false,
    unsoldIds: nextUnsold,
  };
}

export function resolveLotOutcome(
  room: AuctionRoomDoc,
  player: AuctionPlayer
): Partial<AuctionRoomDoc> {
  // Nobody bid -> Unsold
  if (!room.highestBidderTeamId) {
    return {
      phase: 'unsold_banner',
      timerEndsAtMs: Date.now() + 1800,
    };
  }

  const winnerId = room.highestBidderTeamId as TeamId;
  const prevTeam = player.prevTeam;

  // Check if RTM applies (only in retention_rtm mode, prevTeam exists, winner != prevTeam, prevTeam has RTM card & purse)
  if (
    room.setupMode === 'retention_rtm' &&
    prevTeam !== 'NONE' &&
    prevTeam !== winnerId &&
    room.teams[prevTeam].rtmLeft > 0 &&
    room.teams[prevTeam].purseLakhs >= room.currentBidLakhs &&
    room.teams[prevTeam].squad.length < 25
  ) {
    return {
      phase: 'rtm_pending',
      rtmCandidateTeamId: prevTeam,
      rtmOriginalBidLakhs: room.currentBidLakhs,
      rtmMatched: false,
      timerEndsAtMs: Date.now() + 10000,
    };
  }

  // Finalize sale directly to highestBidderTeamId
  const updatedTeams = { ...room.teams };
  const buyer = updatedTeams[winnerId];
  updatedTeams[winnerId] = {
    ...buyer,
    purseLakhs: Math.max(0, buyer.purseLakhs - room.currentBidLakhs),
    squad: [...buyer.squad, encodeSquadEntry(player.id, room.currentBidLakhs, false)],
  };

  return {
    teams: updatedTeams,
    phase: 'sold_banner',
    timerEndsAtMs: Date.now() + 2000,
  };
}

export function resolveRtmDecision(
  room: AuctionRoomDoc,
  player: AuctionPlayer,
  useRtm: boolean
): Partial<AuctionRoomDoc> {
  const updatedTeams = { ...room.teams };
  const rtmTeamId = room.rtmCandidateTeamId as TeamId;
  const originalWinnerId = room.highestBidderTeamId as TeamId;
  const finalPrice = room.currentBidLakhs;

  if (useRtm && rtmTeamId && updatedTeams[rtmTeamId]?.rtmLeft > 0) {
    const rtmTeam = updatedTeams[rtmTeamId];
    updatedTeams[rtmTeamId] = {
      ...rtmTeam,
      rtmLeft: rtmTeam.rtmLeft - 1,
      purseLakhs: Math.max(0, rtmTeam.purseLakhs - finalPrice),
      squad: [...rtmTeam.squad, encodeSquadEntry(player.id, finalPrice, false)],
    };
    return {
      teams: updatedTeams,
      highestBidderTeamId: rtmTeamId,
      rtmMatched: true,
      phase: 'sold_banner',
      timerEndsAtMs: Date.now() + 2000,
    };
  }

  // Declined RTM -> goes to original winning bidder
  const buyer = updatedTeams[originalWinnerId];
  updatedTeams[originalWinnerId] = {
    ...buyer,
    purseLakhs: Math.max(0, buyer.purseLakhs - finalPrice),
    squad: [...buyer.squad, encodeSquadEntry(player.id, finalPrice, false)],
  };

  return {
    teams: updatedTeams,
    rtmMatched: false,
    phase: 'sold_banner',
    timerEndsAtMs: Date.now() + 2000,
  };
}

export function stepHostBotAction(room: AuctionRoomDoc): Partial<AuctionRoomDoc> | null {
  const player = PLAYER_BY_ID[room.currentPlayerId];
  if (!player) return null;

  if (room.phase === 'bidding') {
    const bid = pickBotBid(room, player);
    if (!bid) return null;

    const extendMs = room.auctionStyle === 'accelerated' ? 7500 : 12000;
    return {
      currentBidLakhs: bid.bidLakhs,
      highestBidderTeamId: bid.teamId,
      highestBidderUid: 'bot',
      bidSeq: room.bidSeq + 1,
      timerEndsAtMs: Date.now() + extendMs,
      passedTeamIds: room.passedTeamIds.filter((t) => t !== bid.teamId),
    };
  }

  if (room.phase === 'rtm_pending' && room.rtmCandidateTeamId) {
    const rtmTeam = room.teams[room.rtmCandidateTeamId as TeamId];
    if (rtmTeam && rtmTeam.isBot) {
      const decision = shouldBotUseRtm(rtmTeam, player, room.currentBidLakhs);
      return resolveRtmDecision(room, player, decision);
    }
  }

  return null;
}

export function finishAndAutoFillRoom(room: AuctionRoomDoc): Partial<AuctionRoomDoc> {
  const queue = buildAuctionQueue(room.setupMode, room.queueSeed);
  const unsoldSet = new Set(room.unsoldIds || []);
  const unsoldPlayers = queue.filter((p) => unsoldSet.has(p.id));
  const remaining = [...queue.slice(room.queueIndex), ...unsoldPlayers];
  const completedTeams = autoCompleteRemainingAuction(room.teams, remaining);

  return {
    teams: completedTeams,
    status: 'completed',
    phase: 'waiting',
    timerEndsAtMs: 0,
  };
}

export function allHumanTeamsPassed(room: AuctionRoomDoc): boolean {
  const humanTeamIds = TEAM_IDS.filter((id) => !room.teams[id].isBot);
  if (humanTeamIds.length === 0) return true;
  return humanTeamIds.every(
    (id) => id === room.highestBidderTeamId || room.passedTeamIds.includes(id)
  );
}
