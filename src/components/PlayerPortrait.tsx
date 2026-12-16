import React from 'react';
import { FRANCHISES } from '../data/teams';
import { AuctionPlayer, TeamId } from '../types/auction';
import { countryFlagCode } from '../utils/formatters';

interface PlayerPortraitProps {
  player: AuctionPlayer;
  teamId?: TeamId | 'NONE';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const PlayerPortrait: React.FC<PlayerPortraitProps> = ({
  player,
  teamId,
  size = 'md',
  className = '',
}) => {
  const activeTeam =
    teamId && teamId !== 'NONE'
      ? FRANCHISES[teamId]
      : player.prevTeam !== 'NONE'
      ? FRANCHISES[player.prevTeam]
      : null;

  const jerseyMain = activeTeam ? activeTeam.primaryColor : '#0B3B8C';
  const jerseyTrim = activeTeam ? activeTeam.secondaryColor : '#C89B3C';
  const { skin, hair, hairStyle, beard, glasses, headband, jerseyNumber } = player.appearance;

  const dims =
    size === 'sm'
      ? 'w-11 h-11 rounded-lg'
      : size === 'lg'
      ? 'w-36 h-44 sm:w-44 sm:h-52 rounded-xl'
      : 'w-20 h-24 rounded-xl';

  const uidSafe = player.id;

  return (
    <div
      className={`relative overflow-hidden shrink-0 border border-[#D6E1F2] bg-gradient-to-b from-[#EEF4FF] to-[#DDE8FA] select-none ${dims} ${className}`}
      aria-label={`${player.name} portrait`}
    >
      <svg
        viewBox="0 0 120 140"
        className="w-full h-full block"
        role="img"
        aria-label={`${player.name} jersey illustration`}
      >
        <defs>
          <radialGradient id={`bg-${uidSafe}`} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor={jerseyMain} stopOpacity="0.16" />
          </radialGradient>
          <linearGradient id={`jersey-${uidSafe}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={jerseyMain} />
            <stop offset="100%" stopColor="#0B1D3A" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {/* Studio backdrop */}
        <rect width="120" height="140" fill={`url(#bg-${uidSafe})`} />
        <circle cx="60" cy="48" r="42" fill={jerseyTrim} fillOpacity="0.10" />

        {/* Shoulders & IPL Jersey */}
        <path
          d="M14 140 C16 106, 33 96, 60 96 C87 96, 104 106, 106 140 Z"
          fill={`url(#jersey-${uidSafe})`}
        />
        {/* Jersey trim stripes */}
        <path
          d="M24 140 L33 103 L40 101 L33 140 Z"
          fill={jerseyTrim}
          fillOpacity="0.85"
        />
        <path
          d="M96 140 L87 103 L80 101 L87 140 Z"
          fill={jerseyTrim}
          fillOpacity="0.85"
        />

        {/* Collar */}
        <path
          d="M44 96 L60 111 L76 96"
          fill="none"
          stroke={jerseyTrim}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />

        {/* Jersey Number */}
        <text
          x="60"
          y="130"
          textAnchor="middle"
          fill="#FFFFFF"
          fillOpacity="0.92"
          fontSize="14"
          fontWeight="800"
          fontFamily="Outfit, sans-serif"
        >
          {jerseyNumber}
        </text>

        {/* Neck */}
        <rect x="49" y="76" width="22" height="24" rx="8" fill={skin} />
        <path d="M49 85 Q60 92 71 85 L71 78 L49 78 Z" fill="#000000" fillOpacity="0.10" />

        {/* Back hair for long style */}
        {hairStyle === 'long' && (
          <path
            d="M32 52 C29 74, 34 86, 40 88 L80 88 C86 86, 91 74, 88 52 Z"
            fill={hair}
          />
        )}

        {/* Ears */}
        <ellipse cx="35" cy="58" rx="4.5" ry="7" fill={skin} />
        <ellipse cx="85" cy="58" rx="4.5" ry="7" fill={skin} />

        {/* Head */}
        <path
          d="M37 50 C37 31, 83 31, 83 50 C83 69, 74 84, 60 84 C46 84, 37 69, 37 50 Z"
          fill={skin}
        />

        {/* Hair Styles */}
        {hairStyle === 'short' && (
          <path
            d="M36 49 C36 28, 84 28, 84 49 C81 39, 70 36, 60 37 C50 36, 39 39, 36 49 Z"
            fill={hair}
          />
        )}
        {hairStyle === 'fade' && (
          <path
            d="M37 46 C37 25, 83 25, 83 46 C79 35, 69 32, 60 32 C51 32, 41 35, 37 46 Z"
            fill={hair}
          />
        )}
        {hairStyle === 'curly' && (
          <path
            d="M34 50 C32 35, 42 24, 54 25 C60 21, 70 23, 76 28 C86 32, 87 42, 85 50 C80 39, 70 37, 60 38 C50 37, 40 39, 34 50 Z"
            fill={hair}
          />
        )}
        {hairStyle === 'long' && (
          <path
            d="M35 50 C35 28, 85 28, 85 50 C78 38, 68 35, 60 36 C52 35, 42 38, 35 50 Z"
            fill={hair}
          />
        )}
        {hairStyle === 'bun' && (
          <>
            <circle cx="60" cy="24" r="9" fill={hair} />
            <path
              d="M36 49 C36 28, 84 28, 84 49 C80 37, 69 34, 60 34 C51 34, 40 37, 36 49 Z"
              fill={hair}
            />
          </>
        )}

        {/* Headband */}
        {headband && (
          <rect x="37" y="38" width="46" height="5" rx="2.5" fill="#1E40AF" />
        )}

        {/* Eyebrows & Eyes */}
        <path d="M44 50 Q49 48 54 50" stroke="#1F2937" strokeWidth="2.1" fill="none" strokeLinecap="round" />
        <path d="M66 50 Q71 48 76 50" stroke="#1F2937" strokeWidth="2.1" fill="none" strokeLinecap="round" />
        <circle cx="49" cy="56" r="2.6" fill="#111827" />
        <circle cx="71" cy="56" r="2.6" fill="#111827" />
        <circle cx="49.8" cy="55.2" r="0.8" fill="#FFFFFF" />
        <circle cx="71.8" cy="55.2" r="0.8" fill="#FFFFFF" />

        {/* Glasses */}
        {glasses && (
          <g stroke="#1E293B" strokeWidth="1.5" fill="none">
            <rect x="42" y="51" width="14" height="9" rx="2.5" />
            <rect x="64" y="51" width="14" height="9" rx="2.5" />
            <line x1="56" y1="55" x2="64" y2="55" />
          </g>
        )}

        {/* Nose */}
        <path d="M60 55 L58 64 L62 64" stroke="#000000" strokeOpacity="0.22" strokeWidth="1.6" fill="none" strokeLinecap="round" />

        {/* Beard Variations */}
        {beard === 'full' && (
          <path
            d="M38 58 C38 75, 48 85, 60 85 C72 85, 82 75, 82 58 C80 65, 74 70, 66 70 L54 70 C46 70, 40 65, 38 58 Z"
            fill={hair}
            fillOpacity="0.88"
          />
        )}
        {beard === 'stubble' && (
          <path
            d="M40 61 C41 75, 49 83, 60 83 C71 83, 79 75, 80 61 C77 69, 71 74, 60 74 C49 74, 43 69, 40 61 Z"
            fill={hair}
            fillOpacity="0.28"
          />
        )}
        {beard === 'goatee' && (
          <path
            d="M52 70 C52 80, 56 84, 60 84 C64 84, 68 80, 68 70 Z"
            fill={hair}
            fillOpacity="0.88"
          />
        )}
        {beard === 'mustache' && (
          <path
            d="M50 68 Q60 64 70 68 Q65 71 60 69 Q55 71 50 68 Z"
            fill={hair}
          />
        )}

        {/* Smile */}
        <path
          d="M54 72 Q60 76 66 72"
          stroke="#FFFFFF"
          strokeOpacity="0.9"
          strokeWidth="1.8"
          fill="none"
          strokeLinecap="round"
        />
      </svg>

      {size !== 'sm' && (
        <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-white/90 text-[10px] font-semibold tracking-wide text-[#0B1D3A] shadow-xs">
          {countryFlagCode(player.country)}
        </div>
      )}
    </div>
  );
};
