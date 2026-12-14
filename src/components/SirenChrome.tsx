import React from "react";

/**
 * Custom Siren Crest Emblem SVG matching the Siren Fairy Tale & Dark Fantasy aesthetic.
 */
export const SirenCrestLogo: React.FC<{ className?: string }> = ({ className = "w-10 h-10" }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="sirenGlow" cx="50%" cy="40%" r="60%">
        <stop offset="0%" stopColor="#00FFB2" stopOpacity="0.45" />
        <stop offset="60%" stopColor="#00E5FF" stopOpacity="0.16" />
        <stop offset="100%" stopColor="#04090E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="sirenLine" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#7DF9FF" />
        <stop offset="50%" stopColor="#00FFB2" />
        <stop offset="100%" stopColor="#D4AF37" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="22" fill="url(#sirenGlow)" />
    <circle cx="24" cy="24" r="20.5" stroke="url(#sirenLine)" strokeWidth="1.1" strokeOpacity="0.6" />
    {/* Flowing siren wave & acoustic crest */}
    <path
      d="M14 31C16.5 23 20 15 26 12C29.5 10.2 33 12 32.5 16C32 19.5 28 21.5 26 24.5C24.2 27.2 26 30.5 30 32.5C25.5 34.5 19.5 34 14 31Z"
      stroke="url(#sirenLine)"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="rgba(0, 229, 255, 0.12)"
    />
    {/* Acoustic soundwave bars */}
    <path
      d="M12 24V24.1M15.5 20.5V27.5M19 18V30M22.5 21V27M34 21.5V26.5M37 23V25"
      stroke="#67E8F9"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <circle cx="27.5" cy="15.5" r="1.4" fill="#FDE68A" />
  </svg>
);

/**
 * Delicate Art Nouveau bronze filigree corners overlaid cleanly on framed studio panels.
 */
export const BronzeFiligreeCorners: React.FC<{ subtle?: boolean }> = ({ subtle = false }) => {
  const strokeColor = subtle ? "rgba(212, 175, 55, 0.42)" : "rgba(212, 175, 55, 0.68)";
  return (
    <>
      {/* Top-Left */}
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="pointer-events-none absolute top-1 left-1 w-6 h-6"
        aria-hidden="true"
      >
        <path
          d="M2 24V7C2 4.2 4.2 2 7 2H24M6 15C6 9.5 9.5 6 15 6"
          stroke={strokeColor}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle cx="6" cy="6" r="1.4" fill={strokeColor} />
      </svg>
      {/* Top-Right */}
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="pointer-events-none absolute top-1 right-1 w-6 h-6 -scale-x-100"
        aria-hidden="true"
      >
        <path
          d="M2 24V7C2 4.2 4.2 2 7 2H24M6 15C6 9.5 9.5 6 15 6"
          stroke={strokeColor}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle cx="6" cy="6" r="1.4" fill={strokeColor} />
      </svg>
      {/* Bottom-Left */}
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="pointer-events-none absolute bottom-1 left-1 w-6 h-6 -scale-y-100"
        aria-hidden="true"
      >
        <path
          d="M2 24V7C2 4.2 4.2 2 7 2H24M6 15C6 9.5 9.5 6 15 6"
          stroke={strokeColor}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle cx="6" cy="6" r="1.4" fill={strokeColor} />
      </svg>
      {/* Bottom-Right */}
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="pointer-events-none absolute bottom-1 right-1 w-6 h-6 -scale-x-100 -scale-y-100"
        aria-hidden="true"
      >
        <path
          d="M2 24V7C2 4.2 4.2 2 7 2H24M6 15C6 9.5 9.5 6 15 6"
          stroke={strokeColor}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle cx="6" cy="6" r="1.4" fill={strokeColor} />
      </svg>
    </>
  );
};

/**
 * Bioluminescent mini symmetric waveform glyph for Cast cards & Dialogue Track cards.
 */
export const MiniSirenWave: React.FC<{
  tone: "teal" | "emerald" | "amethyst" | "amber";
  seed?: number;
  wide?: boolean;
}> = ({ tone, seed = 1, wide = false }) => {
  const barCount = wide ? 28 : 15;
  const colorMap = {
    teal: "#38BDF8",
    emerald: "#00FFB2",
    amethyst: "#C084FC",
    amber: "#FBBF24",
  };
  const stroke = colorMap[tone];

  const bars = Array.from({ length: barCount }, (_, i) => {
    const centerDist = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
    const envelope = Math.max(0.16, 1 - centerDist * centerDist);
    const harmonic = 0.55 + 0.45 * Math.abs(Math.sin((i + 1) * 1.45 + seed * 2.1));
    return Math.max(3, Math.round(envelope * harmonic * 24));
  });

  const width = wide ? 116 : 56;
  const step = width / barCount;

  return (
    <svg
      width={width}
      height={26}
      viewBox={`0 0 ${width} 26`}
      className="shrink-0 opacity-90"
      aria-hidden="true"
    >
      <line x1="0" y1="13" x2={width} y2="13" stroke={stroke} strokeOpacity="0.22" strokeWidth="1" />
      {bars.map((h, i) => {
        const x = i * step + step / 2;
        const y1 = 13 - h / 2;
        const y2 = 13 + h / 2;
        return (
          <line
            key={i}
            x1={x}
            y1={y1}
            x2={x}
            y2={y2}
            stroke={stroke}
            strokeWidth={wide ? "1.8" : "1.6"}
            strokeLinecap="round"
            strokeOpacity={0.6 + (h / 24) * 0.4}
          />
        );
      })}
    </svg>
  );
};
