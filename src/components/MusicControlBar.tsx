import React, { useEffect, useState } from 'react';
import { Music, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { audioEngine, MusicTheme } from '../utils/audioEngine';

export const MusicControlBar: React.FC = () => {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.25);
  const [theme, setTheme] = useState<MusicTheme>('lounge');

  useEffect(() => {
    return () => {
      audioEngine.stopMusic();
    };
  }, []);

  const togglePlay = () => {
    if (playing) {
      audioEngine.stopMusic();
      setPlaying(false);
    } else {
      audioEngine.setMuted(muted);
      audioEngine.setVolume(volume);
      audioEngine.setTheme(theme);
      audioEngine.startMusic();
      setPlaying(true);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioEngine.setMuted(next);
  };

  const handleVolume = (v: number) => {
    setVolume(v);
    audioEngine.setVolume(v);
    if (v > 0 && muted) {
      setMuted(false);
      audioEngine.setMuted(false);
    }
  };

  const handleTheme = (t: MusicTheme) => {
    setTheme(t);
    audioEngine.setTheme(t);
  };

  return (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-[#DCE5F4] rounded-lg text-xs text-[#0B1D3A]">
      <button
        type="button"
        onClick={togglePlay}
        className="inline-flex items-center gap-1.5 font-semibold text-[#0B3B8C] hover:text-[#1E40AF] cursor-pointer whitespace-nowrap shrink-0"
        title={playing ? 'Pause mild background music' : 'Play mild background music'}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        <span>{playing ? 'Music On' : 'Mild Music'}</span>
      </button>

      <span className="text-[#CBD5E1]" aria-hidden="true">
        |
      </span>

      <select
        value={theme}
        onChange={(e) => handleTheme(e.target.value as MusicTheme)}
        aria-label="Background music mood"
        className="bg-transparent text-xs font-medium text-[#334155] focus:outline-none cursor-pointer"
      >
        <option value="lounge">Lounge</option>
        <option value="pulse">Pulse</option>
        <option value="broadcast">Broadcast</option>
      </select>

      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        className="p-1 text-[#475569] hover:text-[#0B3B8C] cursor-pointer"
      >
        {muted || volume === 0 ? (
          <VolumeX className="w-3.5 h-3.5 text-[#DC2626]" />
        ) : (
          <Volume2 className="w-3.5 h-3.5" />
        )}
      </button>

      <input
        type="range"
        min={0}
        max={0.6}
        step={0.05}
        value={muted ? 0 : volume}
        onChange={(e) => handleVolume(Number(e.target.value))}
        aria-label="Music volume"
        className="w-14 accent-[#0B3B8C] cursor-pointer hidden sm:block"
      />
      <Music className="w-3 h-3 text-[#C89B3C] hidden sm:block" aria-hidden="true" />
    </div>
  );
};
