import React, { useEffect, useState } from 'react';
import { Mic, MicOff, Music, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { audioEngine, MusicTheme } from '../utils/audioEngine';

interface MusicControlBarProps {
  compactDark?: boolean;
}

export const MusicControlBar: React.FC<MusicControlBarProps> = ({ compactDark = false }) => {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceOn, setVoiceOn] = useState(audioEngine.getVoiceEnabled());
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

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    audioEngine.setVoiceEnabled(next);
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

  if (compactDark) {
    return (
      <div className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 bg-[#0E2352] border border-[#2C4B88] rounded-md text-[11px] text-white shrink-0">
        <button
          type="button"
          onClick={togglePlay}
          className="inline-flex items-center gap-1 font-semibold text-[#F5C451] hover:text-[#FDE68A] cursor-pointer whitespace-nowrap"
          title={playing ? 'Pause mild background music' : 'Play mild background music'}
        >
          {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span className="hidden lg:inline">{playing ? 'Music On' : 'Music'}</span>
        </button>

        <button
          type="button"
          onClick={toggleVoice}
          aria-label={voiceOn ? 'Mute auctioneer voice' : 'Enable auctioneer voice'}
          title={voiceOn ? 'Auctioneer voice on' : 'Auctioneer voice off'}
          className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded cursor-pointer whitespace-nowrap ${
            voiceOn && !muted ? 'text-[#6EE7B7] hover:text-white' : 'text-[#94A3B8]'
          }`}
        >
          {voiceOn && !muted ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
          <span className="hidden xl:inline text-[10px]">Voice</span>
        </button>

        <select
          value={theme}
          onChange={(e) => handleTheme(e.target.value as MusicTheme)}
          aria-label="Background music mood"
          className="hidden xl:inline-block bg-transparent text-[11px] font-medium text-[#DBEAFE] focus:outline-none cursor-pointer"
        >
          <option value="lounge" className="text-[#0B1D3A]">
            Lounge
          </option>
          <option value="pulse" className="text-[#0B1D3A]">
            Pulse
          </option>
          <option value="broadcast" className="text-[#0B1D3A]">
            Broadcast
          </option>
        </select>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="p-0.5 text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          {muted || volume === 0 ? (
            <VolumeX className="w-3 h-3 text-[#FCA5A5]" />
          ) : (
            <Volume2 className="w-3 h-3" />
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
          className="w-12 accent-[#F5C451] cursor-pointer hidden xl:block"
        />
      </div>
    );
  }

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
