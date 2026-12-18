import React, { useState } from 'react';
import { Box, Check, Link2, RotateCcw, Upload, X } from 'lucide-react';
import {
  clearSlotBinary,
  DEFAULT_STUDIO_SLOTS,
  saveSlotBinary,
  saveStudioSlotsConfig,
  STUDIO_SLOT_DEFAULTS,
  StudioModelSlot,
  StudioSlotsState,
} from '../three/gltfAssetLoader';

interface StudioModelsModalProps {
  open: boolean;
  slots: StudioSlotsState;
  detectedClips: Partial<Record<StudioModelSlot, string[]>>;
  slotErrors: Partial<Record<StudioModelSlot, string>>;
  onUpdateSlots: (next: StudioSlotsState) => void;
  onClose: () => void;
}

const SLOT_ORDER: StudioModelSlot[] = ['auctioneer', 'centerpiece', 'stageProp'];

export const StudioModelsModal: React.FC<StudioModelsModalProps> = ({
  open,
  slots,
  detectedClips,
  slotErrors,
  onUpdateSlots,
  onClose,
}) => {
  const [urlDrafts, setUrlDrafts] = useState<Partial<Record<StudioModelSlot, string>>>({});
  const [uploadingSlot, setUploadingSlot] = useState<StudioModelSlot | null>(null);

  if (!open) return null;

  const commitSlots = (next: StudioSlotsState) => {
    saveStudioSlotsConfig(next);
    onUpdateSlots(next);
  };

  const handleFileUpload = async (slot: StudioModelSlot, file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const buffer = await file.arrayBuffer();
      await saveSlotBinary(slot, buffer);
      const next: StudioSlotsState = {
        ...slots,
        [slot]: {
          slot,
          sourceType: 'file',
          fileName: file.name,
          scaleMultiplier: slots[slot]?.scaleMultiplier || 1,
          preferredClip: undefined,
        },
      };
      commitSlots(next);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleApplyUrl = async (slot: StudioModelSlot) => {
    const raw = (urlDrafts[slot] ?? slots[slot]?.url ?? '').trim();
    if (!raw) return;
    await clearSlotBinary(slot);
    const next: StudioSlotsState = {
      ...slots,
      [slot]: {
        slot,
        sourceType: 'url',
        url: raw,
        scaleMultiplier: slots[slot]?.scaleMultiplier || 1,
        preferredClip: undefined,
      },
    };
    commitSlots(next);
  };

  const handleResetSlot = async (slot: StudioModelSlot) => {
    await clearSlotBinary(slot);
    setUrlDrafts((prev) => ({ ...prev, [slot]: '' }));
    const next: StudioSlotsState = {
      ...slots,
      [slot]: { ...DEFAULT_STUDIO_SLOTS[slot] },
    };
    commitSlots(next);
  };

  const handleScaleChange = (slot: StudioModelSlot, scaleMultiplier: number) => {
    const next: StudioSlotsState = {
      ...slots,
      [slot]: {
        ...slots[slot],
        scaleMultiplier,
      },
    };
    commitSlots(next);
  };

  const handleClipChange = (slot: StudioModelSlot, preferredClip: string) => {
    const next: StudioSlotsState = {
      ...slots,
      [slot]: {
        ...slots[slot],
        preferredClip,
      },
    };
    commitSlots(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="3D Studio Models"
      data-testid="studio-models-modal"
      className="fixed inset-0 z-50 bg-[#040D21]/85 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-[#091B42] border border-[#D4AF37]/45 rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden text-white shadow-2xl">
        <div className="bg-[#061433] border-b border-[#1E3B78] px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Box className="w-5 h-5 text-[#F5C451] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-white truncate">
                3D Broadcast Stage Studio (.GLB / .GLTF)
              </h2>
              <p className="text-[11px] text-[#93C5FD] truncate">
                Drop rigged Blender/ReadyPlayerMe .glb assets or keep built-in stadium rigs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close 3D Studio"
            className="p-1.5 rounded-lg bg-[#122D65] border border-[#3B64B0] text-white hover:bg-[#1B4291] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 squad-scroll">
          {SLOT_ORDER.map((slot) => {
            const meta = STUDIO_SLOT_DEFAULTS[slot];
            const cfg = slots[slot] || DEFAULT_STUDIO_SLOTS[slot];
            const clips = detectedClips[slot] || [];
            const err = slotErrors[slot];
            const isCustom = cfg.sourceType !== 'procedural';

            return (
              <div
                key={slot}
                className="rounded-xl border border-[#22438A] bg-[#0B204B] p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-xs sm:text-sm font-extrabold text-white">
                        {meta.label}
                      </h3>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          isCustom
                            ? 'bg-[#059669]/25 text-[#34D399] border border-[#10B981]/40'
                            : 'bg-[#17367A] text-[#93C5FD]'
                        }`}
                      >
                        {cfg.sourceType === 'file'
                          ? `GLB: ${cfg.fileName || 'Custom File'}`
                          : cfg.sourceType === 'url'
                          ? 'Custom GLB URL'
                          : 'Built-In PBR Rig'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#93C5FD] mt-0.5">{meta.description}</p>
                  </div>

                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => void handleResetSlot(slot)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#12316E] hover:bg-[#1A4396] border border-[#3B64B0] text-[10px] font-bold text-[#FDE68A] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Default</span>
                    </button>
                  )}
                </div>

                {err && (
                  <p className="text-[11px] text-[#FCA5A5] bg-[#450A0A]/70 border border-[#991B1B] rounded-md px-2.5 py-1.5">
                    {err}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E7C44F] text-[#061534] text-xs font-extrabold cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingSlot === slot ? 'Loading...' : 'Upload .GLB'}</span>
                    <input
                      type="file"
                      accept=".glb,.gltf"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleFileUpload(slot, file);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <div className="relative flex-1 min-w-0">
                      <Link2 className="w-3.5 h-3.5 text-[#93C5FD] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="url"
                        value={urlDrafts[slot] ?? (cfg.sourceType === 'url' ? cfg.url || '' : '')}
                        onChange={(e) =>
                          setUrlDrafts((prev) => ({ ...prev, [slot]: e.target.value }))
                        }
                        placeholder="https://.../model.glb (Draco & Meshopt supported)"
                        className="w-full pl-8 pr-2.5 py-1.5 bg-[#061433] border border-[#2C4B88] rounded-lg text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5C451]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleApplyUrl(slot)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Load</span>
                    </button>
                  </div>
                </div>

                {isCustom && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#1E3B78]">
                    <label className="flex items-center gap-2 text-[11px] text-[#CBD5E1]">
                      <span>Scale</span>
                      <input
                        type="range"
                        min={0.5}
                        max={2}
                        step={0.05}
                        value={cfg.scaleMultiplier || 1}
                        onChange={(e) => handleScaleChange(slot, Number(e.target.value))}
                        className="accent-[#F5C451] w-24"
                      />
                      <span className="font-mono-num font-bold text-[#F5C451]">
                        {(cfg.scaleMultiplier || 1).toFixed(2)}x
                      </span>
                    </label>

                    {clips.length > 0 && (
                      <label className="flex items-center gap-2 text-[11px] text-[#CBD5E1]">
                        <span>Animation</span>
                        <select
                          value={cfg.preferredClip || clips[0]}
                          onChange={(e) => handleClipChange(slot, e.target.value)}
                          className="bg-[#061433] border border-[#2C4B88] rounded px-2 py-1 text-xs text-white"
                        >
                          {clips.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
