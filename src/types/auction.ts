export type TeamId =
  | 'CSK'
  | 'MI'
  | 'RCB'
  | 'KKR'
  | 'SRH'
  | 'RR'
  | 'DC'
  | 'PBKS'
  | 'GT'
  | 'LSG';

export type PlayerRole = 'BAT' | 'BOWL' | 'AR' | 'WK';
export type BowlingSpecialty = 'PACE' | 'SPIN' | 'NONE';

export type AuctionSetCode =
  | 'M1'
  | 'M2'
  | 'BA1'
  | 'BA2'
  | 'AL1'
  | 'AL2'
  | 'WK1'
  | 'FA1'
  | 'FA2'
  | 'SP1'
  | 'UNC';

export interface PlayerAppearance {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'fade' | 'curly' | 'long' | 'bun' | 'bald';
  beard: 'none' | 'stubble' | 'full' | 'goatee' | 'mustache';
  glasses?: boolean;
  headband?: boolean;
  jerseyNumber: number;
}

export interface PlayerStats {
  matches: number;
  runs: number;
  average: number;
  strikeRate: number;
  highScore: string;
  fifties: number;
  hundreds: number;
  wickets: number;
  economy: number;
  bestBowling: string;
  catches: number;
  iplTitles: number;
}

export interface AuctionPlayer {
  id: string;
  name: string;
  country: string;
  isOverseas: boolean;
  age: number;
  role: PlayerRole;
  bowlingSpecialty: BowlingSpecialty;
  battingStyle: string;
  bowlingStyle: string;
  setCode: AuctionSetCode;
  basePriceLakhs: number; // e.g., 200 = ₹2.00 Cr
  prevTeam: TeamId | 'NONE';
  ratingBase: number; // 70 - 98 intrinsic T20 impact rating
  retained2025By?: TeamId;
  retained2025PriceLakhs?: number;
  bio: string;
  stats: PlayerStats;
  appearance: PlayerAppearance;
}

export interface FranchiseInfo {
  id: TeamId;
  name: string;
  shortName: string;
  city: string;
  primaryColor: string;
  secondaryColor: string;
  accentText: string;
  titles: number;
  tagline: string;
}

export interface SquadAcquisition {
  playerId: string;
  priceLakhs: number;
  isRetained: boolean;
}

export interface TeamAuctionState {
  purseLakhs: number;
  rtmLeft: number;
  ownerUid: string; // "" when bot-controlled
  ownerName: string; // "" when bot-controlled
  isBot: boolean;
  squad: string[]; // compact encoded "playerId:priceLakhs:0|1"
}

export type AuctionMode = 'solo' | 'multiplayer';
export type AuctionStyle = 'standard' | 'accelerated';
export type SetupMode = 'retention_rtm' | 'fresh';
export type RoomStatus = 'lobby' | 'live' | 'completed';
export type AuctionPhase =
  | 'waiting'
  | 'bidding'
  | 'rtm_pending'
  | 'sold_banner'
  | 'unsold_banner'
  | 'paused';

export interface AuctionRoomDoc {
  roomCode: string;
  createdByUid: string;
  hostUid: string;
  mode: AuctionMode;
  auctionStyle: AuctionStyle;
  setupMode: SetupMode;
  status: RoomStatus;
  phase: AuctionPhase;
  timerSeconds: number;
  timerEndsAtMs: number;
  queueSeed: number;
  queueIndex: number;
  currentPlayerId: string;
  currentSetCode: string;
  currentBidLakhs: number;
  highestBidderTeamId: string;
  highestBidderUid: string;
  bidSeq: number;
  rtmCandidateTeamId: string;
  rtmOriginalBidLakhs: number;
  rtmMatched: boolean;
  acceleratedUnlocked: boolean;
  passedTeamIds: string[];
  unsoldIds: string[];
  teams: Record<TeamId, TeamAuctionState>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomParticipantDoc {
  uid: string;
  roomCode: string;
  displayName: string;
  teamId: string;
  isOnline: boolean;
  joinedAtMs: number;
  lastSeenMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  photoURL?: string;
  activeRoomCode?: string;
  activeTeamId?: string;
  roomsPlayed: number;
  bestSquadRating: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamRatingReport {
  teamId: TeamId;
  overallScore: number; // 1.0 - 10.0
  gradeLabel: string;
  battingScore: number;
  bowlingScore: number;
  balanceScore: number;
  valueScore: number;
  compliancePenalty: number;
  complianceNotes: string[];
  bestXIIds: string[];
  impactSubId: string | null;
  strengths: string[];
  gaps: string[];
}
