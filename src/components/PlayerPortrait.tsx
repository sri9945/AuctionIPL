import React, { useEffect, useState } from 'react';
import { FRANCHISES } from '../data/teams';
import { AuctionPlayer, TeamId } from '../types/auction';
import { countryFlagCode } from '../utils/formatters';
import { getPlayerInitials, getPlayerPhotoUrl } from '../utils/photoResolver';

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
  const photoUrl = getPlayerPhotoUrl(player.id);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [player.id, photoUrl]);

  const activeTeam =
    teamId && teamId !== 'NONE'
      ? FRANCHISES[teamId]
      : player.prevTeam !== 'NONE'
      ? FRANCHISES[player.prevTeam]
      : null;

  const jerseyMain = activeTeam ? activeTeam.primaryColor : '#0B3B8C';
  const jerseyTrim = activeTeam ? activeTeam.secondaryColor : '#C89B3C';
  const initials = getPlayerInitials(player.name);

  const dims =
    size === 'sm'
      ? 'w-11 h-11 rounded-lg'
      : size === 'lg'
      ? 'w-32 h-40 sm:w-44 sm:h-52 rounded-xl'
      : 'w-20 h-24 rounded-xl';

  const showRealPhoto = Boolean(photoUrl) && !imgFailed;

  return (
    <div
      className={`relative overflow-hidden shrink-0 border border-[#CBD8EE] bg-[#0B2353] select-none ${dims} ${className}`}
      aria-label={`${player.name} portrait`}
    >
      {showRealPhoto ? (
        <>
          <img
            src={photoUrl!}
            alt={`${player.name} portrait`}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top block bg-[#EEF4FF]"
          />
          <div
            className="absolute inset-x-0 bottom-0 h-1.5"
            style={{
              background: `linear-gradient(90deg, ${jerseyMain}, ${jerseyTrim})`,
            }}
          />
        </>
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-end relative"
          style={{
            background: `linear-gradient(160deg, #07204D 0%, ${jerseyMain} 100%)`,
          }}
        >
          <svg
            viewBox="0 0 120 140"
            className="w-full h-full block"
            role="img"
            aria-label={`${player.name} jersey emblem`}
          >
            <circle cx="60" cy="44" r="21" fill="#FFFFFF" fillOpacity="0.16" />
            <path
              d="M16 140 C18 102, 34 88, 60 88 C86 88, 102 102, 104 140 Z"
              fill="#FFFFFF"
              fillOpacity="0.18"
            />
            <path
              d="M42 88 L60 104 L78 88"
              fill="none"
              stroke={jerseyTrim}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <text
              x="60"
              y="50"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize={size === 'sm' ? '26' : '22'}
              fontWeight="800"
              fontFamily="Outfit, sans-serif"
            >
              {initials}
            </text>
            {size !== 'sm' && (
              <text
                x="60"
                y="128"
                textAnchor="middle"
                fill="#FFFFFF"
                fillOpacity="0.88"
                fontSize="16"
                fontWeight="800"
                fontFamily="JetBrains Mono, monospace"
              >
                #{player.appearance.jerseyNumber}
              </text>
            )}
          </svg>
          <div
            className="absolute inset-x-0 bottom-0 h-1.5"
            style={{ backgroundColor: jerseyTrim }}
          />
        </div>
      )}

      {size !== 'sm' && (
        <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#071B3E]/90 text-[10px] font-bold tracking-wide text-white">
          {countryFlagCode(player.country)}
        </div>
      )}

      {size === 'lg' && activeTeam && (
        <div
          className="absolute bottom-2 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-display font-bold text-white shadow-xs"
          style={{ backgroundColor: activeTeam.primaryColor }}
        >
          {activeTeam.shortName}
        </div>
      )}
    </div>
  );
};
