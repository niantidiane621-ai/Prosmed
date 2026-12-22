import React, { useEffect, useId, useRef } from 'react';
import { evaluateEcgWaveform } from '../utils/heartbeatAudio';

export const DEFAULT_EMBLEM_URL = '/assets/prosmed_106_emblem.jpg';
export const DEFAULT_EMBLEM_SCALE = 1.125;

interface ProsmedEmblemProps {
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  size?: number;
  inverted?: boolean;
  watermark?: boolean;
  /** Real-time synchronized heartbeat intensity [0..1] driven by intro ECG clock */
  heartbeatBump?: number;
  /** Continuous phase (in cardiac cycles) for locking the inner-heart ECG monitor to the intro */
  ecgClockCycles?: number;
  /** Gentle ambient cardiac pulse + live sweeping ECG monitor inside the heart */
  ambientBeat?: boolean;
}

/**
 * Real bedside-monitor style sweeping ECG oscilloscope rendered directly inside
 * the crimson heart of the PROSMED 106 medallion (phosphor persistence + erase gap + glowing dot).
 */
const InnerHeartEcgMonitor: React.FC<{
  ecgClockCycles?: number;
  accentColor: string;
}> = ({ ecgClockCycles, accentColor }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cyclesRef = useRef<number | undefined>(ecgClockCycles);
  cyclesRef.current = ecgClockCycles;

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const startAt = performance.now();
    let rafId = 0;

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(40, Math.floor(rect.width));
        const h = Math.max(18, Math.floor(rect.height));

        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);

          // True cardiac monitor sweep: 1 full sweep across the heart = 1.65 cardiac cycles
          const cycles =
            cyclesRef.current !== undefined
              ? cyclesRef.current
              : (now - startAt) / 1040;
          const cyclesAcrossWidth = 1.45;
          const headNorm = ((cycles / cyclesAcrossWidth) % 1 + 1) % 1;
          const eraseGapNorm = 0.13; // realistic ICU monitor blanking bar ahead of cursor

          const midY = h * 0.56;
          const amp = h * 0.42;
          const segments = Math.max(64, Math.floor(w * 1.25));

          // Draw segmented trace with authentic phosphor decay behind the moving scan head
          for (let i = 0; i < segments; i++) {
            const x0 = (i / segments) * w;
            const x1 = ((i + 1) / segments) * w;
            const norm = i / segments;

            // Distance behind the sweep head (wrapping around 0..1)
            const distBehind = (headNorm - norm + 1) % 1;
            // Erase gap immediately ahead of the scanning beam
            if (distBehind > 1 - eraseGapNorm) continue;

            // Phosphor persistence fades smoothly from bright head (distBehind=0) to tail
            const persistence = Math.pow(1 - distBehind / (1 - eraseGapNorm), 1.45);
            // Soft feather near left/right edges of the heart silhouette
            const edgeFade = Math.min(1, Math.min(norm / 0.12, (1 - norm) / 0.12));
            const alpha = Math.max(0.06, persistence * edgeFade);

            const c0 = norm * cyclesAcrossWidth;
            const c1 = ((i + 1) / segments) * cyclesAcrossWidth;
            const y0 = midY - evaluateEcgWaveform(c0) * amp;
            const y1 = midY - evaluateEcgWaveform(c1) * amp;

            // Warm crimson-gold phosphor glow
            ctx.strokeStyle = `rgba(255, 232, 166, ${(alpha * 0.95).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.2, h * 0.068);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }

          // Glowing scanning electron dot right at headNorm
          const headX = headNorm * w;
          const headY = midY - evaluateEcgWaveform(headNorm * cyclesAcrossWidth) * amp;
          const dotEdge = Math.min(1, Math.min(headNorm / 0.08, (1 - headNorm) / 0.08));
          if (dotEdge > 0.1) {
            const haloR = Math.max(4, h * 0.24);
            const g = ctx.createRadialGradient(headX, headY, 0, headX, headY, haloR);
            g.addColorStop(0, `rgba(255, 255, 255, ${(0.98 * dotEdge).toFixed(3)})`);
            g.addColorStop(0.42, `${accentColor}CC`);
            g.addColorStop(1, 'rgba(255, 220, 140, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(headX, headY, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(headX, headY, Math.max(1.4, h * 0.065), 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [accentColor]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: '50%',
        top: '51%',
        width: '48%',
        height: '25%',
        transform: 'translate(-50%, -50%)',
        pointerEvents: 'none',
        filter: 'drop-shadow(0 0 4px rgba(255, 224, 142, 0.9))',
      }}
    />
  );
};

function adjustHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Emblem component for PROSMED 2027 · Promotion 106.
 * Renders the circular heraldic medallion crest (heart, hands, caduceus,
 * graduation cap, laurel wreath, PROSMED 2027, 106) by default, supports
 * custom uploaded logos, live cardiac heartbeat + real inner-heart ECG monitor,
 * and vector watermarks.
 */
export const ProsmedEmblem: React.FC<ProsmedEmblemProps> = ({
  logoUrl,
  primaryColor,
  accentColor,
  size = 48,
  inverted = false,
  watermark = false,
  heartbeatBump = 0,
  ecgClockCycles,
  ambientBeat = false,
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt="Logo PROSMED"
        referrerPolicy="no-referrer"
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          display: 'block',
          flexShrink: 0,
        }}
      />
    );
  }

  if (!watermark) {
    const bump = Math.max(0, Math.min(1, heartbeatBump));
    const liveActive = bump > 0.002;
    const showInnerMonitor = ecgClockCycles !== undefined || ambientBeat || liveActive;
    const emblemScale = liveActive ? 1 + bump * 0.052 : 1;
    const heartCoreScale = 1 + bump * 0.2;
    const innerImgScale = DEFAULT_EMBLEM_SCALE * (1 + bump * 0.042);

    return (
      <div
        className={ambientBeat && !liveActive ? 'animate-prosmed-ambient-beat' : undefined}
        style={{
          width: size,
          height: size,
          borderRadius: '9999px',
          overflow: 'hidden',
          position: 'relative',
          flexShrink: 0,
          backgroundColor: '#0A2142',
          transform: liveActive ? `scale(${emblemScale.toFixed(4)})` : undefined,
          willChange: liveActive ? 'transform, box-shadow' : undefined,
          boxShadow: liveActive
            ? `0 0 0 ${1 + bump * 1.8}px rgba(230, 196, 114, ${(0.58 + bump * 0.4).toFixed(3)}), 0 0 ${Math.round(20 + bump * 46)}px rgba(214, 72, 92, ${(0.25 + bump * 0.54).toFixed(3)}), 0 6px 24px rgba(0, 0, 0, 0.45)`
            : inverted
              ? '0 0 0 1.5px rgba(230, 196, 114, 0.72), 0 6px 20px rgba(0, 0, 0, 0.4)'
              : '0 0 0 1px rgba(181, 139, 62, 0.45), 0 3px 10px rgba(17, 37, 69, 0.2)',
        }}
      >
        <img
          src={DEFAULT_EMBLEM_URL}
          alt="Emblème PROSMED 2027, Promotion 106"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '50% 50%',
            transform: `scale(${innerImgScale.toFixed(4)})`,
            transformOrigin: '50% 51%',
            filter: liveActive
              ? `brightness(${(1 + bump * 0.15).toFixed(3)}) saturate(${(1 + bump * 0.24).toFixed(3)})`
              : undefined,
            display: 'block',
          }}
        />

        {/* Living crimson-gold heart core glow aligned directly over the heart in the medallion */}
        {(liveActive || ambientBeat) && (
          <div
            aria-hidden="true"
            className={ambientBeat && !liveActive ? 'animate-prosmed-heart-glow' : undefined}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50.5%',
              width: '48%',
              height: '44%',
              transform: `translate(-50%, -50%) scale(${heartCoreScale.toFixed(4)})`,
              borderRadius: '9999px',
              pointerEvents: 'none',
              mixBlendMode: 'screen',
              opacity: liveActive ? Number((bump * 0.88).toFixed(3)) : undefined,
              background:
                'radial-gradient(circle at 50% 48%, rgba(255, 224, 152, 0.88) 0%, rgba(235, 68, 96, 0.62) 45%, rgba(212, 175, 95, 0) 76%)',
            }}
          />
        )}

        {/* Real moving cardiac-monitor ECG sweeping right inside the crimson heart */}
        {showInnerMonitor && (
          <InnerHeartEcgMonitor ecgClockCycles={ecgClockCycles} accentColor={accentColor} />
        )}
      </div>
    );
  }

  const mainStroke = inverted ? '#F5F1E8' : primaryColor;
  const ecgCut = inverted ? adjustHex(primaryColor, -14) : '#F5F1E8';
  const heartLight = adjustHex(accentColor, 38);
  const heartDark = adjustHex(accentColor, -26);
  const ringGradId = `ring-${uid}`;
  const heartGradId = `heart-${uid}`;

  // 36 engraved coin-edge beads placed along r=56
  const beads = Array.from({ length: 36 }, (_, i) => {
    const angle = (i * Math.PI * 2) / 36;
    const isCardinal = i % 9 === 0;
    return {
      cx: Number((60 + Math.cos(angle) * 55.8).toFixed(2)),
      cy: Number((60 + Math.sin(angle) * 55.8).toFixed(2)),
      r: isCardinal ? 1.45 : 0.72,
    };
  });

  // Symmetrical laurel leaves curving along left and right inner rim
  const leafAngles = [144, 159, 174, 189, 204, 219];
  const makeLeafPair = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const bx = 60 + Math.cos(rad) * 44.5;
    const by = 60 + Math.sin(rad) * 44.5;
    const mirrorBx = 120 - bx;
    return { bx, by, mirrorBx, deg };
  };
  const leaves = leafAngles.map(makeLeafPair);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Emblème PROSMED 106, cœur, mains, laurier et tracé ECG"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={ringGradId} x1="12" y1="8" x2="108" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={heartLight} />
          <stop offset="50%" stopColor={accentColor} />
          <stop offset="100%" stopColor={heartDark} />
        </linearGradient>
        <linearGradient id={heartGradId} x1="44" y1="24" x2="76" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={heartLight} />
          <stop offset="48%" stopColor={accentColor} />
          <stop offset="100%" stopColor={heartDark} />
        </linearGradient>
      </defs>

      {/* Outer medallion hairline & engraved coin beads */}
      <circle cx="60" cy="60" r="58.2" stroke={`url(#${ringGradId})`} strokeWidth="1.9" />
      <circle cx="60" cy="60" r="52.6" stroke={`url(#${ringGradId})`} strokeWidth="1.1" strokeOpacity={0.9} />
      <circle
        cx="60"
        cy="60"
        r="49.2"
        stroke={mainStroke}
        strokeWidth="0.75"
        strokeOpacity={inverted ? 0.36 : 0.25}
      />

      {beads.map((b, i) => (
        <circle
          key={i}
          cx={b.cx}
          cy={b.cy}
          r={b.r}
          fill={i % 9 === 0 ? accentColor : mainStroke}
          fillOpacity={i % 9 === 0 ? 0.95 : inverted ? 0.42 : 0.32}
        />
      ))}

      {/* Symmetrical botanical laurel branches (honor & medicine) */}
      <path
        d="M34 90 C21 79, 15.5 64, 17 48 C18.2 37, 23 28, 30 22"
        stroke={`url(#${ringGradId})`}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeOpacity={0.85}
      />
      <path
        d="M86 90 C99 79, 104.5 64, 103 48 C101.8 37, 97 28, 90 22"
        stroke={`url(#${ringGradId})`}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeOpacity={0.85}
      />

      {leaves.map(({ bx, by, mirrorBx, deg }, idx) => (
        <g key={idx}>
          {/* Left leaf */}
          <path
            d="M0 0 C3.8 -2.8, 7.6 -2.6, 10.2 0 C7.6 2.6, 3.8 2.8, 0 0 Z"
            fill={`url(#${ringGradId})`}
            fillOpacity={0.88}
            transform={`translate(${bx.toFixed(1)}, ${by.toFixed(1)}) rotate(${deg - 115})`}
          />
          {/* Right mirrored leaf */}
          <path
            d="M0 0 C3.8 -2.8, 7.6 -2.6, 10.2 0 C7.6 2.6, 3.8 2.8, 0 0 Z"
            fill={`url(#${ringGradId})`}
            fillOpacity={0.88}
            transform={`translate(${mirrorBx.toFixed(1)}, ${by.toFixed(1)}) rotate(${295 - deg})`}
          />
        </g>
      ))}

      {/* Apex honor star above the heart */}
      <polygon
        points="60,13.5 61.5,17.2 65.2,18.7 61.5,20.2 60,23.9 58.5,20.2 54.8,18.7 58.5,17.2"
        fill={accentColor}
      />

      {/* Sculpted left welcoming hand cradling the heart */}
      <path
        d="M32.5 39.5 C30.4 47.6, 33.4 55.8, 42.6 60.4 C47.8 63.0, 53.5 63.4, 58.2 62.6"
        stroke={mainStroke}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M36.6 43.2 C36.2 49.4, 39.5 54.8, 46.5 58.0 C50.0 59.6, 53.4 60.0, 56.2 59.6"
        stroke={mainStroke}
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeOpacity={inverted ? 0.65 : 0.55}
      />
      {/* Left delicate thumb curving softly beneath the heart lobe */}
      <path
        d="M33.2 47.5 C36.5 47.0, 39.2 49.0, 41.2 52.2"
        stroke={mainStroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={0.82}
      />

      {/* Sculpted right welcoming hand cradling the heart */}
      <path
        d="M87.5 39.5 C89.6 47.6, 86.6 55.8, 77.4 60.4 C72.2 63.0, 66.5 63.4, 61.8 62.6"
        stroke={mainStroke}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M83.4 43.2 C83.8 49.4, 80.5 54.8, 73.5 58.0 C70.0 59.6, 66.6 60.0, 63.8 59.6"
        stroke={mainStroke}
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeOpacity={inverted ? 0.65 : 0.55}
      />
      {/* Right delicate thumb curving softly beneath the heart lobe */}
      <path
        d="M86.8 47.5 C83.5 47.0, 80.8 49.0, 78.8 52.2"
        stroke={mainStroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={0.82}
      />

      {/* Central beveled metallic heart */}
      <path
        d="M60 56.2 C60 56.2, 43.4 45.8, 43.4 35.4 C43.4 29.0, 48.2 24.8, 53.5 24.8 C56.8 24.8, 59.0 26.8, 60 29.0 C61.0 26.8, 63.2 24.8, 66.5 24.8 C71.8 24.8, 76.6 29.0, 76.6 35.4 C76.6 45.8, 60 56.2, 60 56.2 Z"
        fill={`url(#${heartGradId})`}
      />
      {/* Subtle inner luminous rim on left lobe for carved jewel depth */}
      <path
        d="M47.8 34.8 C47.8 31.3, 50.2 28.8, 53.2 28.8"
        stroke="#FFFFFF"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeOpacity={0.48}
      />

      {/* Outer precision ECG wings extending toward the hands */}
      <path
        d="M27.5 39.2 L43.4 39.2 M76.6 39.2 L92.5 39.2"
        stroke={accentColor}
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <circle cx="27.2" cy="39.2" r="1.55" fill={accentColor} />
      <circle cx="92.8" cy="39.2" r="1.55" fill={accentColor} />

      {/* Precision ECG heartbeat trace slicing cleanly across the heart */}
      <path
        d="M41.5 39.2 L48.2 39.2 L51.4 34.8 L54.6 45.4 L58.6 30.2 L62.4 44.2 L65.4 39.2 L78.5 39.2"
        stroke={ecgCut}
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Refined hairline divider separating emblem from monogram */}
      <line x1="36" y1="68.5" x2="54.2" y2="68.5" stroke={`url(#${ringGradId})`} strokeWidth="1.15" />
      <polygon points="60,65.6 62.9,68.5 60,71.4 57.1,68.5" fill={accentColor} />
      <line x1="65.8" y1="68.5" x2="84" y2="68.5" stroke={`url(#${ringGradId})`} strokeWidth="1.15" />

      {/* Monumental refined serif "106" monogram */}
      <text
        x="60"
        y="91.5"
        textAnchor="middle"
        fill={mainStroke}
        fontFamily="'Playfair Display', Georgia, serif"
        fontWeight="700"
        fontSize="26.5"
        letterSpacing="-0.5"
      >
        106
      </text>

      {/* Bottom delicate ribbon finial */}
      <line x1="42" y1="98.2" x2="78" y2="98.2" stroke={mainStroke} strokeWidth="0.9" strokeOpacity={0.35} />
      <circle cx="60" cy="102.6" r="1.45" fill={accentColor} />
    </svg>
  );
};
