import React from "react";
import { SIREN_ASSETS } from "../assets/sirenAssets";

/**
 * Bespoke Siren Tidal Harp Emblem using newly generated AI Nautilus Harp icon.
 */
export const SirenCrestLogo: React.FC<{ className?: string }> = ({ className = "w-10 h-10" }) => (
  <div
    className={`relative rounded-full overflow-hidden border border-[#a5f3fc]/55 shadow-[0_0_20px_rgba(103,232,249,0.42)] bg-[#071d2e] shrink-0 ${className}`}
  >
    <img
      src={SIREN_ASSETS.harpEmblem}
      alt="VoxStage AI Siren Harp Crest"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover scale-115"
    />
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/30"
    />
  </div>
);

/**
 * Delicate luminous filigree corner brackets matching the central glass manuscript frame.
 */
export const TidalFiligreeCorners: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]">
    {/* Top-Left */}
    <svg className="absolute -top-0.5 -left-0.5 w-11 h-11 text-[#bae6fd]/75" viewBox="0 0 48 48" fill="none">
      <path d="M4 22V8C4 5.8 5.8 4 8 4H22" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 15C8 10.5 10.5 8 15 8" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <circle cx="8" cy="8" r="2" fill="#e0f2fe" />
    </svg>
    {/* Top-Right */}
    <svg className="absolute -top-0.5 -right-0.5 w-11 h-11 text-[#bae6fd]/75" viewBox="0 0 48 48" fill="none">
      <path d="M44 22V8C44 5.8 42.2 4 40 4H26" stroke="currentColor" strokeWidth="1.2" />
      <path d="M40 15C40 10.5 37.5 8 33 8" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <circle cx="40" cy="8" r="2" fill="#e0f2fe" />
    </svg>
    {/* Bottom-Left */}
    <svg className="absolute -bottom-0.5 -left-0.5 w-11 h-11 text-[#c4b5fd]/75" viewBox="0 0 48 48" fill="none">
      <path d="M4 26V40C4 42.2 5.8 44 8 44H22" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 33C8 37.5 10.5 40 15 40" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <circle cx="8" cy="40" r="2" fill="#ddd6fe" />
    </svg>
    {/* Bottom-Right */}
    <svg className="absolute -bottom-0.5 -right-0.5 w-11 h-11 text-[#c4b5fd]/75" viewBox="0 0 48 48" fill="none">
      <path d="M44 26V40C44 42.2 42.2 44 40 44H26" stroke="currentColor" strokeWidth="1.2" />
      <path d="M40 33C40 37.5 37.5 40 33 40" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <circle cx="40" cy="40" r="2" fill="#ddd6fe" />
    </svg>
  </div>
);

/**
 * Legacy helper alias kept for secondary tabs.
 */
export const BronzeFiligreeCorners: React.FC<{ subtle?: boolean }> = () => <TidalFiligreeCorners />;

/**
 * Ornate antique-gold scrollwork corner filigree matching the Nocturnal Orbital Actor Dossier.
 */
export const GoldDossierCorners: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]">
    {/* Top-Left */}
    <svg className="absolute -top-0.5 -left-0.5 w-14 h-14 text-[#e6d3a7]" viewBox="0 0 64 64" fill="none">
      <path d="M5 34V11C5 7.5 7.5 5 11 5H34" stroke="currentColor" strokeWidth="1.25" opacity="0.85" />
      <path d="M10 24C10 14 14 10 24 10" stroke="currentColor" strokeWidth="1" opacity="0.65" />
      <path d="M13 13C17 7 24 9 20 15C16 19 8 17 13 13Z" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
      <circle cx="9.5" cy="9.5" r="2" fill="#faf0d7" />
    </svg>
    {/* Top-Right */}
    <svg className="absolute -top-0.5 -right-0.5 w-14 h-14 text-[#e6d3a7]" viewBox="0 0 64 64" fill="none">
      <path d="M59 34V11C59 7.5 56.5 5 53 5H30" stroke="currentColor" strokeWidth="1.25" opacity="0.85" />
      <path d="M54 24C54 14 50 10 40 10" stroke="currentColor" strokeWidth="1" opacity="0.65" />
      <path d="M51 13C47 7 40 9 44 15C48 19 56 17 51 13Z" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
      <circle cx="54.5" cy="9.5" r="2" fill="#faf0d7" />
    </svg>
    {/* Bottom-Left */}
    <svg className="absolute -bottom-0.5 -left-0.5 w-14 h-14 text-[#e6d3a7]" viewBox="0 0 64 64" fill="none">
      <path d="M5 30V53C5 56.5 7.5 59 11 59H34" stroke="currentColor" strokeWidth="1.25" opacity="0.85" />
      <path d="M10 40C10 50 14 54 24 54" stroke="currentColor" strokeWidth="1" opacity="0.65" />
      <circle cx="9.5" cy="54.5" r="2" fill="#faf0d7" />
    </svg>
    {/* Bottom-Right */}
    <svg className="absolute -bottom-0.5 -right-0.5 w-14 h-14 text-[#e6d3a7]" viewBox="0 0 64 64" fill="none">
      <path d="M59 30V53C59 56.5 56.5 59 53 59H30" stroke="currentColor" strokeWidth="1.25" opacity="0.85" />
      <path d="M54 40C54 50 50 54 40 54" stroke="currentColor" strokeWidth="1" opacity="0.65" />
      <circle cx="54.5" cy="54.5" r="2" fill="#faf0d7" />
    </svg>
  </div>
);

/**
 * Bioluminescent mini symmetric waveform glyph for Cast nodes & Dialogue Track cards.
 */
export const MiniSirenWave: React.FC<{
  tone: "teal" | "emerald" | "amethyst" | "amber";
  seed?: number;
  wide?: boolean;
}> = ({ tone, seed = 1, wide = false }) => {
  const barCount = wide ? 26 : 14;
  const colorMap = {
    teal: "#67e8f9",
    emerald: "#f9eed4",
    amethyst: "#c4b5fd",
    amber: "#fde68a",
  };
  const color = colorMap[tone];

  const bars = Array.from({ length: barCount }, (_, i) => {
    const centerDist = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
    const envelope = Math.max(0.18, 1 - centerDist * centerDist);
    const harmonic = 0.55 + 0.45 * Math.abs(Math.sin((i + 1) * 1.45 + seed * 2.1));
    return Math.max(18, Math.round(envelope * harmonic * 100));
  });

  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-between gap-[2px] h-6 shrink-0 opacity-90 ${
        wide ? "w-28" : "w-14"
      }`}
    >
      {bars.map((pct, i) => (
        <span
          key={i}
          style={{ height: `${pct}%`, backgroundColor: color }}
          className="flex-1 rounded-full opacity-85"
        />
      ))}
    </div>
  );
};
