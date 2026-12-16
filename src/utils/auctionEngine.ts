import { PLAYER_BY_ID, PLAYERS_2025, SET_ORDER } from '../data/players2025';
import {
  FRESH_MEGA_PURSE_LAKHS,
  MAX_OVERSEAS,
  MAX_SQUAD_SIZE,
  MIN_SQUAD_SIZE,
  RETENTION_PURSE_LAKHS,
  TEAM_IDS,
} from '../data/teams';
import {
  AuctionPlayer,
  AuctionRoomDoc,
  SetupMode,
  SquadAcquisition,
  TeamAuctionState,
  TeamId,
  TeamRatingReport,
} from '../types/auction';
import { decodeSquadEntry, encodeSquadEntry, getBidIncrementLakhs } from './formatters';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildAuctionQueue(setupMode: SetupMode, queueSeed: number): AuctionPlayer[] {
  const rand = mulberry32(queueSeed);
  const pool = PLAYERS_2025.filter((p) =>
    setupMode === 'retention_rtm' ? !p.retained2025By : true
  );

  const ordered: AuctionPlayer[] = [];
  for (const setCode of SET_ORDER) {
    const inSet = pool.filter((p) => p.setCode === setCode);
    ordered.push(...seededShuffle(inSet, rand));
  }
  return ordered;
}

export function createInitialTeams(setupMode: SetupMode): Record<TeamId, TeamAuctionState> {
  const teams = {} as Record<TeamId, TeamAuctionState>;
  for (const id of TEAM_IDS) {
    if (setupMode === 'retention_rtm') {
      const retentions = PLAYERS_2025.filter((p) => p.retained2025By === id);
      const { purseLakhs, rtmLeft } = RETENTION_PURSE_LAKHS[id];
      teams[id] = {
        purseLakhs,
        rtmLeft,
        ownerUid: '',
        ownerName: '',
        isBot: true,
        squad: retentions.map((p) =>
          encodeSquadEntry(p.id, p.retained2025PriceLakhs ?? p.basePriceLakhs, true)
        ),
      };
    } else {
      teams[id] = {
        purseLakhs: FRESH_MEGA_PURSE_LAKHS,
        rtmLeft: 0,
        ownerUid: '',
        ownerName: '',
        isBot: true,
        squad: [],
      };
    }
  }
  return teams;
}

export function getDecodedSquad(team: TeamAuctionState): SquadAcquisition[] {
  return team.squad.map(decodeSquadEntry).filter((s) => Boolean(PLAYER_BY_ID[s.playerId]));
}

export function getTeamCounts(team: TeamAuctionState) {
  const items = getDecodedSquad(team);
  let overseas = 0;
  let bat = 0;
  let bowl = 0;
  let ar = 0;
  let wk = 0;
  let pacers = 0;
  let spinners = 0;

  for (const item of items) {
    const p = PLAYER_BY_ID[item.playerId];
    if (!p) continue;
    if (p.isOverseas) overseas++;
    if (p.role === 'BAT') bat++;
    if (p.role === 'BOWL') bowl++;
    if (p.role === 'AR') ar++;
    if (p.role === 'WK') wk++;
    if (p.bowlingSpecialty === 'PACE') pacers++;
    if (p.bowlingSpecialty === 'SPIN') spinners++;
  }

  return {
    total: items.length,
    overseas,
    bat,
    bowl,
    ar,
    wk,
    pacers,
    spinners,
  };
}

export function canTeamBid(
  team: TeamAuctionState,
  player: AuctionPlayer,
  bidLakhs: number
): boolean {
  const counts = getTeamCounts(team);
  if (counts.total >= MAX_SQUAD_SIZE) return false;
  if (player.isOverseas && counts.overseas >= MAX_OVERSEAS) return false;
  // Reserve minimum ₹30 L per remaining mandatory slot up to 15
  const minTarget = 15;
  const remainingSlotsAfterThis = Math.max(0, minTarget - (counts.total + 1));
  const minReserve = remainingSlotsAfterThis * 30;
  return team.purseLakhs - bidLakhs >= minReserve;
}

export function getNextBidLakhs(room: AuctionRoomDoc, player: AuctionPlayer): number {
  if (!room.highestBidderTeamId) {
    return player.basePriceLakhs;
  }
  return room.currentBidLakhs + getBidIncrementLakhs(room.currentBidLakhs);
}

/**
 * Intelligent Bot Auction Valuation Engine
 * Evaluates all bot-controlled franchises and returns the winning bot bid (if any).
 */
export function pickBotBid(
  room: AuctionRoomDoc,
  player: AuctionPlayer
): { teamId: TeamId; bidLakhs: number } | null {
  const nextBid = getNextBidLakhs(room, player);
  const candidates: { teamId: TeamId; score: number }[] = [];

  for (const teamId of TEAM_IDS) {
    const team = room.teams[teamId];
    if (!team || !team.isBot) continue;
    if (room.highestBidderTeamId === teamId) continue;
    if (room.passedTeamIds.includes(teamId)) continue;
    if (!canTeamBid(team, player, nextBid)) continue;

    const counts = getTeamCounts(team);

    // Intrinsic player value in Lakhs derived from ratingBase + set + role scarcity
    let fairMaxLakhs = player.basePriceLakhs;
    if (player.ratingBase >= 95) fairMaxLakhs = 2250;
    else if (player.ratingBase >= 92) fairMaxLakhs = 1750;
    else if (player.ratingBase >= 89) fairMaxLakhs = 1300;
    else if (player.ratingBase >= 86) fairMaxLakhs = 900;
    else if (player.ratingBase >= 83) fairMaxLakhs = 550;
    else fairMaxLakhs = 260;

    // Need multiplier
    let needBoost = 1.0;
    if (player.role === 'WK' && counts.wk === 0) needBoost += 0.25;
    if (player.role === 'WK' && counts.wk >= 3) needBoost -= 0.35;
    if (player.bowlingSpecialty === 'PACE' && counts.pacers < 4) needBoost += 0.18;
    if (player.bowlingSpecialty === 'SPIN' && counts.spinners < 2) needBoost += 0.18;
    if (player.role === 'AR' && counts.ar < 3) needBoost += 0.16;
    if (player.role === 'BAT' && counts.bat < 4) needBoost += 0.14;

    // Purse discipline: bots with smaller purses cap earlier unless low on total players
    const purseFactor = Math.min(1.25, Math.max(0.5, team.purseLakhs / 6000));
    const urgencyFactor = counts.total < 12 && room.queueIndex > 65 ? 1.22 : 1.0;

    // Deterministic slight personality per team+player so bids feel lively and varied
    const hash =
      (teamId.charCodeAt(0) * 31 + player.id.charCodeAt(1) * 17 + player.id.charCodeAt(2) * 13) %
      100;
    const personality = 0.86 + (hash / 100) * 0.28;

    const teamCeiling = Math.round(fairMaxLakhs * needBoost * purseFactor * urgencyFactor * personality);
    if (nextBid <= teamCeiling) {
      candidates.push({
        teamId,
        score: teamCeiling - nextBid + (hash % 40),
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { teamId: candidates[0].teamId, bidLakhs: nextBid };
}

export function shouldBotUseRtm(
  team: TeamAuctionState,
  player: AuctionPlayer,
  matchedBidLakhs: number
): boolean {
  if (!team.isBot || team.rtmLeft <= 0) return false;
  if (!canTeamBid(team, player, matchedBidLakhs)) return false;

  let threshold = 600;
  if (player.ratingBase >= 93) threshold = 1900;
  else if (player.ratingBase >= 90) threshold = 1450;
  else if (player.ratingBase >= 86) threshold = 950;

  return matchedBidLakhs <= threshold && team.purseLakhs - matchedBidLakhs >= 800;
}

/**
 * Automated Bot Completion for Remaining Unclaimed Lots ("End & Auto-Fill")
 */
export function autoCompleteRemainingAuction(
  teamsInput: Record<TeamId, TeamAuctionState>,
  remainingPlayers: AuctionPlayer[]
): Record<TeamId, TeamAuctionState> {
  const teams: Record<TeamId, TeamAuctionState> = JSON.parse(JSON.stringify(teamsInput));

  for (const player of remainingPlayers) {
    // Only fill teams that still need players (especially under MIN_SQUAD_SIZE)
    const eligible = TEAM_IDS.filter((id) => {
      const t = teams[id];
      const counts = getTeamCounts(t);
      return counts.total < 20 && canTeamBid(t, player, player.basePriceLakhs);
    });

    if (eligible.length === 0) continue;

    eligible.sort((a, b) => {
      const ca = getTeamCounts(teams[a]).total;
      const cb = getTeamCounts(teams[b]).total;
      if (ca !== cb) return ca - cb;
      return teams[b].purseLakhs - teams[a].purseLakhs;
    });

    const winnerId = eligible[0];
    const price = Math.min(
      teams[winnerId].purseLakhs,
      Math.max(player.basePriceLakhs, Math.round(player.basePriceLakhs * 1.2))
    );
    if (!canTeamBid(teams[winnerId], player, price)) continue;

    teams[winnerId].purseLakhs -= price;
    teams[winnerId].squad.push(encodeSquadEntry(player.id, price, false));
  }

  return teams;
}

/**
 * Final Stage 1.0 - 10.0 Squad Rating Engine
 */
export function evaluateAllSquads(
  teams: Record<TeamId, TeamAuctionState>
): TeamRatingReport[] {
  const reports: TeamRatingReport[] = [];

  for (const teamId of TEAM_IDS) {
    const team = teams[teamId];
    const acquisitions = getDecodedSquad(team);
    const players = acquisitions
      .map((a) => ({ player: PLAYER_BY_ID[a.playerId], price: a.priceLakhs }))
      .filter((x): x is { player: AuctionPlayer; price: number } => Boolean(x.player));

    // Pick Best XI (max 4 overseas, >= 1 WK, balanced bowling)
    const sortedByImpact = [...players].sort((a, b) => b.player.ratingBase - a.player.ratingBase);
    const xi: AuctionPlayer[] = [];
    let xiOverseas = 0;

    // 1. Ensure best WK first
    const bestWk = sortedByImpact.find((x) => x.player.role === 'WK');
    if (bestWk) {
      xi.push(bestWk.player);
      if (bestWk.player.isOverseas) xiOverseas++;
    }

    // 2. Ensure at least 4 dedicated bowling options (BOWL or AR)
    for (const item of sortedByImpact) {
      if (xi.length >= 11) break;
      if (xi.some((p) => p.id === item.player.id)) continue;
      if (item.player.role !== 'BOWL' && item.player.role !== 'AR') continue;
      if (item.player.isOverseas && xiOverseas >= 4) continue;
      const bowlCount = xi.filter((p) => p.role === 'BOWL' || p.role === 'AR').length;
      if (bowlCount >= 5) break;
      xi.push(item.player);
      if (item.player.isOverseas) xiOverseas++;
    }

    // 3. Fill remaining XI slots with highest impact available
    for (const item of sortedByImpact) {
      if (xi.length >= 11) break;
      if (xi.some((p) => p.id === item.player.id)) continue;
      if (item.player.isOverseas && xiOverseas >= 4) continue;
      xi.push(item.player);
      if (item.player.isOverseas) xiOverseas++;
    }

    const impactSub =
      sortedByImpact.find((x) => !xi.some((p) => p.id === x.player.id))?.player ?? null;

    const counts = getTeamCounts(team);
    const battersInXi = xi.filter((p) => p.role === 'BAT' || p.role === 'WK' || p.role === 'AR');
    const bowlersInXi = xi.filter((p) => p.role === 'BOWL' || p.role === 'AR');
    const pacersInXi = bowlersInXi.filter((p) => p.bowlingSpecialty === 'PACE');
    const spinnersInXi = bowlersInXi.filter((p) => p.bowlingSpecialty === 'SPIN');

    const avgBatRating =
      battersInXi.length > 0
        ? battersInXi.reduce((s, p) => s + p.ratingBase, 0) / battersInXi.length
        : 65;
    const avgBowlRating =
      bowlersInXi.length > 0
        ? bowlersInXi.reduce((s, p) => s + p.ratingBase, 0) / bowlersInXi.length
        : 65;

    const battingScore = Math.min(
      10,
      Math.max(1, ((avgBatRating - 72) / 22) * 8.2 + Math.min(2, battersInXi.length * 0.35))
    );
    const bowlingScore = Math.min(
      10,
      Math.max(
        1,
        ((avgBowlRating - 72) / 22) * 7.6 +
          (pacersInXi.length >= 2 ? 1.2 : pacersInXi.length * 0.5) +
          (spinnersInXi.length >= 1 ? 1.2 : 0)
      )
    );

    // Balance & Bench Depth
    let balanceRaw = 5.5;
    if (counts.total >= MIN_SQUAD_SIZE) balanceRaw += 1.5;
    else if (counts.total >= 14) balanceRaw += 0.8;
    if (counts.wk >= 2) balanceRaw += 0.8;
    else if (counts.wk === 1) balanceRaw += 0.4;
    if (counts.ar >= 3) balanceRaw += 1.0;
    else if (counts.ar >= 2) balanceRaw += 0.6;
    if (counts.pacers >= 4 && counts.spinners >= 2) balanceRaw += 1.2;
    const balanceScore = Math.min(10, Math.max(1, balanceRaw));

    // Value / Purse Efficiency
    const avgImpactAll =
      players.length > 0
        ? players.reduce((s, x) => s + x.player.ratingBase, 0) / players.length
        : 70;
    const valueScore = Math.min(
      10,
      Math.max(1, ((avgImpactAll - 74) / 18) * 8.5 + (xi.length === 11 ? 1.5 : 0))
    );

    // Compliance penalties
    let penalty = 0;
    const complianceNotes: string[] = [];
    if (counts.total < 15) {
      penalty += 1.8;
      complianceNotes.push(`Under 15-player minimum (${counts.total}/18)`);
    } else if (counts.total < MIN_SQUAD_SIZE) {
      penalty += 0.5;
      complianceNotes.push(`Light bench (${counts.total}/18 recommended)`);
    }
    if (counts.wk === 0) {
      penalty += 1.4;
      complianceNotes.push('No specialist wicketkeeper');
    }
    if (bowlersInXi.length < 5) {
      penalty += 0.9;
      complianceNotes.push('Fewer than 5 bowling options in XI');
    }
    if (counts.overseas > MAX_OVERSEAS) {
      penalty += 2.0;
      complianceNotes.push('Exceeded 8 overseas limit');
    }

    const rawOverall =
      battingScore * 0.34 +
      bowlingScore * 0.34 +
      balanceScore * 0.2 +
      valueScore * 0.12 -
      penalty;

    const overallScore = Number(Math.min(10, Math.max(1, rawOverall)).toFixed(1));

    let gradeLabel = 'Rebuilding';
    if (overallScore >= 9.0) gradeLabel = 'Championship Contender';
    else if (overallScore >= 8.2) gradeLabel = 'Playoff Powerhouse';
    else if (overallScore >= 7.2) gradeLabel = 'Balanced Challenger';
    else if (overallScore >= 6.0) gradeLabel = 'Competitive Core';

    const strengths: string[] = [];
    const gaps: string[] = [];
    if (battingScore >= 8.2) strengths.push('Explosive top & middle-order firepower');
    else if (battingScore < 6.8) gaps.push('Needs higher-impact top-order batting');

    if (bowlingScore >= 8.2) strengths.push('Complete pace & spin attack');
    else if (bowlingScore < 6.8) gaps.push('Thin death-overs or spin wicket-taking');

    if (counts.ar >= 3) strengths.push('Deep all-rounder flexibility');
    if (counts.wk >= 2) strengths.push('Strong wicketkeeping cover');
    if (counts.pacers < 3) gaps.push('Light fast-bowling depth');
    if (counts.spinners < 2) gaps.push('Limited specialist spin options');
    if (counts.total < MIN_SQUAD_SIZE && gaps.length === 0) {
      gaps.push('Bench depth slightly below 18-player mark');
    }

    reports.push({
      teamId,
      overallScore,
      gradeLabel,
      battingScore: Number(battingScore.toFixed(1)),
      bowlingScore: Number(bowlingScore.toFixed(1)),
      balanceScore: Number(balanceScore.toFixed(1)),
      valueScore: Number(valueScore.toFixed(1)),
      compliancePenalty: Number(penalty.toFixed(1)),
      complianceNotes,
      bestXIIds: xi.map((p) => p.id),
      impactSubId: impactSub?.id ?? null,
      strengths,
      gaps,
    });
  }

  reports.sort((a, b) => b.overallScore - a.overallScore);
  return reports;
}
