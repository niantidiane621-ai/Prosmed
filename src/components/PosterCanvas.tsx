import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { CampaignState, PhotoShape } from '../types/campaign';
import {
  FORMAT_DIMENSIONS,
  POETIC_COUPLET_LINE_1,
  POETIC_COUPLET_LINE_2,
  TOP_CAMPAIGN_MOTTO,
  resolveActiveFont,
  resolveActivePalette,
  resolveEffectiveQrUrl,
} from '../data/presets';
import { ProsmedEmblem } from './ProsmedEmblem';

interface PosterCanvasProps {
  state: CampaignState;
  posterRef?: React.RefObject<HTMLDivElement | null>;
  onOpenProgramme?: () => void;
  interactiveQr?: boolean;
  hasVoiceNote?: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return `rgba(17, 37, 69, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function getBorderRadiusForShape(shape: PhotoShape, isDark = false): string {
  if (shape === 'arch') return '9999px 9999px 10px 10px';
  if (shape === 'circle') return '9999px';
  return isDark ? '6px' : '4px';
}

interface CandidatePhotoProps {
  state: CampaignState;
  primaryColor: string;
  accentColor: string;
  radius: string;
  style?: React.CSSProperties;
  exportLayer?: 'underlay' | 'overlay';
}

const CandidatePhoto: React.FC<CandidatePhotoProps> = ({
  state,
  primaryColor,
  accentColor,
  radius,
  style,
  exportLayer = 'overlay',
}) => {
  const [imgError, setImgError] = useState(false);

  // Reset error state whenever photo URL changes
  React.useEffect(() => {
    setImgError(false);
  }, [state.photoUrl]);

  if (!state.photoUrl || imgError) {
    return (
      <div
        style={{
          ...style,
          borderRadius: radius,
          backgroundColor: primaryColor,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FFFFFF',
          overflow: 'hidden',
        }}
      >
        <span
          style={{
            fontSize: '42px',
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: accentColor,
          }}
        >
          {getInitials(state.candidateName || 'PR')}
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        ...style,
        borderRadius: radius,
        overflow: 'hidden',
        backgroundColor: '#D6DAE0',
        position: 'relative',
      }}
    >
      <img
        src={state.photoUrl}
        alt={`Portrait de ${state.candidateName}`}
        data-export-layer={exportLayer}
        data-export-vignette={exportLayer === 'overlay' ? 'true' : undefined}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: `${state.photoOffsetX}% ${state.photoOffsetY}%`,
          transform: `scale(${state.photoScale})`,
          transformOrigin: `${state.photoOffsetX}% ${state.photoOffsetY}%`,
          filter: state.photoGrayscale
            ? 'grayscale(100%) contrast(1.08) brightness(1.03)'
            : 'brightness(1.05) contrast(1.06) saturate(0.92)',
          display: 'block',
        }}
      />
      {exportLayer === 'overlay' && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            borderRadius: radius,
            background:
              'radial-gradient(ellipse 68% 72% at 50% 42%, rgba(255,250,242,0.03) 48%, rgba(42,33,26,0.28) 100%)',
          }}
        />
      )}
    </div>
  );
};

interface QrBlockProps {
  value: string;
  size: number;
  fgColor: string;
  label: string;
  labelFontSize: number;
  padding: number;
  border?: string;
  gap?: number;
  interactive: boolean;
  onClick?: () => void;
}

const QrBlock: React.FC<QrBlockProps> = ({
  value,
  size,
  fgColor,
  label,
  labelFontSize,
  padding,
  border = 'none',
  gap = 4,
  interactive,
  onClick,
}) => {
  const hasLabel = Boolean(label && label.trim().length > 0);
  const sharedStyle: React.CSSProperties = {
    backgroundColor: '#FFFFFF',
    border,
    padding,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: hasLabel ? gap : 0,
    flexShrink: 0,
    cursor: interactive && onClick ? 'pointer' : 'default',
  };

  const inner = (
    <>
      <QRCodeSVG
        value={value}
        size={size}
        fgColor={fgColor}
        bgColor="#FFFFFF"
        level="M"
        marginSize={1}
        style={{ display: 'block', flexShrink: 0 }}
      />
      {hasLabel && (
        <span
          style={{
            fontSize: labelFontSize,
            fontWeight: 700,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: fgColor,
            lineHeight: 1,
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </span>
      )}
    </>
  );

  if (interactive && onClick) {
    return (
      <button
        type="button"
        data-poster-link="true"
        onClick={onClick}
        style={sharedStyle}
        aria-label="Ouvrir le programme détaillé lié au QR code"
      >
        {inner}
      </button>
    );
  }

  return (
    <div data-poster-link="true" style={sharedStyle}>
      {inner}
    </div>
  );
};

interface ProgrammeLinkButtonProps {
  href: string;
  label?: string;
  bgColor: string;
  textColor: string;
  borderColor?: string;
  fontSize?: number;
  padding?: string;
  interactive: boolean;
  onClick?: () => void;
}

const ProgrammeLinkButton: React.FC<ProgrammeLinkButtonProps> = ({
  href,
  label = 'Cliquez ici · Voir le programme',
  bgColor,
  textColor,
  borderColor,
  fontSize = 10,
  padding = '5px 11px',
  interactive,
  onClick,
}) => (
  <a
    href={href}
    data-poster-link="true"
    data-pdf-only="true"
    onClick={
      interactive && onClick
        ? (e) => {
            e.preventDefault();
            onClick();
          }
        : undefined
    }
    style={{
      display: 'none',
      alignItems: 'center',
      gap: 5,
      alignSelf: 'flex-start',
      marginTop: 4,
      padding,
      backgroundColor: bgColor,
      color: textColor,
      border: borderColor ? `1px solid ${borderColor}` : 'none',
      textDecoration: 'none',
      fontSize,
      fontWeight: 700,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      lineHeight: 1.15,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      boxSizing: 'border-box',
      maxWidth: '100%',
    }}
  >
    <span>{label}</span>
    <span aria-hidden="true" style={{ fontSize: fontSize + 1, lineHeight: 1 }}>
      →
    </span>
  </a>
);

interface SecondaryPhotoStripProps {
  src: string;
  caption: string;
  offsetY: number;
  grayscale: boolean;
  accentColor: string;
  textColor: string;
  kickerColor: string;
  borderColor: string;
  bgColor: string;
  thumbWidth: number;
  thumbHeight: number;
}

const SecondaryPhotoStrip: React.FC<SecondaryPhotoStripProps> = ({
  src,
  caption,
  offsetY,
  grayscale,
  accentColor,
  textColor,
  kickerColor,
  borderColor,
  bgColor,
  thumbWidth,
  thumbHeight,
}) => {
  const [imgError, setImgError] = useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [src]);

  if (!src || imgError) return null;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: 7,
        backgroundColor: bgColor,
        border: `1px solid ${borderColor}`,
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: thumbWidth,
          height: thumbHeight,
          flexShrink: 0,
          overflow: 'hidden',
          position: 'relative',
          border: `1px solid ${hexToRgba(accentColor, 0.55)}`,
          backgroundColor: '#1E293B',
        }}
      >
        <img
          src={src}
          alt={caption}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: `50% ${offsetY}%`,
            filter: grayscale ? 'grayscale(100%) contrast(1.06)' : 'contrast(1.04)',
            display: 'block',
          }}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
        <span
          style={{
            fontSize: 9.2,
            fontWeight: 700,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: kickerColor,
            lineHeight: 1.2,
          }}
        >
          Sur le terrain · Réseau & autorités
        </span>
        <span
          style={{
            fontSize: 11.2,
            fontWeight: 500,
            color: textColor,
            lineHeight: 1.35,
          }}
        >
          {caption}
        </span>
      </div>
    </div>
  );
};

interface GalaBackgroundPhotoProps {
  src: string;
  opacity: number;
  blur: number;
  offsetY: number;
  grayscale: boolean;
  darkCanvas: string;
}

const GalaBackgroundPhoto: React.FC<GalaBackgroundPhotoProps> = ({
  src,
  opacity,
  blur,
  offsetY,
  grayscale,
  darkCanvas,
}) => {
  const [imgError, setImgError] = useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [src]);

  if (!src || imgError) return null;

  const filterParts: string[] = [];
  if (grayscale) filterParts.push('grayscale(100%)');
  if (blur > 0) filterParts.push(`blur(${blur}px)`);
  filterParts.push('contrast(1.06)', 'brightness(0.92)');

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    >
      <img
        src={src}
        alt=""
        data-export-layer="underlay"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: `50% ${offsetY}%`,
          opacity,
          transform: blur > 0 ? 'scale(1.06)' : 'none',
          transformOrigin: `50% ${offsetY}%`,
          filter: filterParts.join(' '),
          display: 'block',
        }}
      />
      {/* Soft faded scrim melting the photo seamlessly into the Gala canvas */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `linear-gradient(180deg, ${hexToRgba(darkCanvas, 0.72)} 0%, ${hexToRgba(darkCanvas, 0.24)} 34%, ${hexToRgba(darkCanvas, 0.42)} 68%, ${hexToRgba(darkCanvas, 0.86)} 100%), radial-gradient(ellipse 80% 72% at 50% 42%, rgba(0,0,0,0) 24%, ${hexToRgba(darkCanvas, 0.68)} 100%)`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
};

interface PoeticBandProps {
  fontFamily: string;
  textColor: string;
  accentColor: string;
  bgColor: string;
  fontSize: number;
  paddingY: number;
  borderMode?: 'horizontal' | 'left';
}

const PoeticBand: React.FC<PoeticBandProps> = ({
  fontFamily,
  textColor,
  accentColor,
  bgColor,
  fontSize,
  paddingY,
}) => (
  <div
    style={{
      width: '100%',
      backgroundColor: bgColor,
      borderTop: `1px solid ${hexToRgba(accentColor, 0.5)}`,
      borderBottom: `1px solid ${hexToRgba(accentColor, 0.5)}`,
      padding: `${paddingY}px 12px`,
      textAlign: 'center',
      boxSizing: 'border-box',
      flexShrink: 0,
    }}
  >
    <p
      style={{
        fontFamily,
        fontStyle: 'italic',
        fontWeight: 500,
        fontSize,
        lineHeight: 1.38,
        color: textColor,
        margin: 0,
        textWrap: 'balance',
      }}
    >
      « {POETIC_COUPLET_LINE_1}
      <br />
      {POETIC_COUPLET_LINE_2} »
    </p>
  </div>
);

export const PosterCanvas: React.FC<PosterCanvasProps> = ({
  state,
  posterRef,
  onOpenProgramme,
  interactiveQr = false,
  hasVoiceNote = false,
}) => {
  const palette = resolveActivePalette(state);
  const font = resolveActiveFont(state);
  const dims = FORMAT_DIMENSIONS[state.format];
  const isSquare = state.format === 'square';
  const isStory = state.format === 'story';
  const safeQrValue = resolveEffectiveQrUrl(state.qrUrl);

  const qrSize = isSquare ? 68 : isStory ? 80 : 76;

  // ===========================================================================
  // TEMPLATE 1 — ÉDITORIAL PRESTIGE
  // Archival institutional broadsheet layout with crisp double hairline accents
  // ===========================================================================
  if (state.template === 'editorial') {
    const hasSecondary = Boolean(state.showSecondaryPhoto && state.secondaryPhotoUrl);
    const outerPad = isSquare ? 24 : isStory ? 26 : 28;
    const frameRadius = getBorderRadiusForShape(state.photoShape);
    const photoWidth = isSquare ? (hasSecondary ? 168 : 196) : isStory ? (hasSecondary ? 190 : 254) : hasSecondary ? 196 : 224;
    const photoHeight =
      state.photoShape === 'circle'
        ? photoWidth
        : isSquare
          ? hasSecondary
            ? 176
            : 218
          : isStory
            ? hasSecondary
              ? 206
              : 298
            : hasSecondary
              ? 228
              : 274;

    return (
      <div
        ref={posterRef}
        style={{
          width: dims.width,
          height: dims.height,
          backgroundColor: palette.surface,
          color: palette.ink,
          fontFamily: font.bodyFamily,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          padding: outerPad,
          boxSizing: 'border-box',
        }}
      >
        {/* Subtle ceremonial watermark crest filling background depth */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '48%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            opacity: 0.036,
            pointerEvents: 'none',
          }}
        >
          <ProsmedEmblem
            logoUrl={state.logoUrl}
            primaryColor={palette.primary}
            accentColor={palette.accent}
            size={isSquare ? 340 : 390}
            watermark
          />
        </div>

        {/* Crisp outer museum hairline frame */}
        <div
          style={{
            position: 'absolute',
            inset: 12,
            border: `1px solid ${hexToRgba(palette.primary, 0.2)}`,
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 16,
            border: `1px solid ${hexToRgba(palette.accent, 0.24)}`,
            pointerEvents: 'none',
          }}
        />
        {/* Subtle top accent bar */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 6,
            backgroundColor: palette.primary,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 6,
            left: 0,
            right: 0,
            height: 2,
            backgroundColor: palette.accent,
          }}
        />

        {/* Masthead Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 10,
            borderBottom: `1px solid ${hexToRgba(palette.primary, 0.2)}`,
            marginBottom: isStory ? 14 : isSquare ? 12 : 16,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <ProsmedEmblem
              logoUrl={state.logoUrl}
              primaryColor={palette.primary}
              accentColor={palette.accent}
              size={isSquare ? 54 : 60}
            />
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <span
                style={{
                  fontFamily: font.displayFamily,
                  fontSize: 19,
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  color: palette.primary,
                }}
              >
                {state.associationName}
              </span>
              <span
                style={{
                  fontSize: 10,
                  letterSpacing: '0.11em',
                  textTransform: 'uppercase',
                  color: palette.muted,
                  marginTop: 2,
                }}
              >
                {state.promoLabel}
              </span>
            </div>
          </div>

          <div
            style={{
              textAlign: 'right',
              display: 'flex',
              flexDirection: 'column',
              lineHeight: 1.28,
            }}
          >
            <span
              style={{
                fontFamily: font.displayFamily,
                fontStyle: 'italic',
                fontSize: isSquare ? 11.5 : 12.6,
                fontWeight: 600,
                color: palette.accent,
              }}
            >
              {TOP_CAMPAIGN_MOTTO}
            </span>
            <span
              style={{
                fontSize: 10.6,
                fontWeight: 600,
                color: palette.muted,
                marginTop: 2,
                letterSpacing: '0.06em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {state.electionDate}
            </span>
          </div>
        </div>

        {/* Center Hero Composition */}
        {isStory ? (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ textAlign: 'center', width: '100%' }}>
              <h1
                style={{
                  fontFamily: font.displayFamily,
                  fontSize: 44,
                  fontWeight: 700,
                  lineHeight: 1.0,
                  color: palette.primary,
                  margin: 0,
                  letterSpacing: '-0.02em',
                  textWrap: 'balance',
                }}
              >
                {state.candidateName}
              </h1>
              <div
                style={{
                  display: 'inline-block',
                  marginTop: 7,
                  padding: '4px 14px',
                  backgroundColor: palette.primary,
                  color: '#F5F1E8',
                  fontSize: 11.2,
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  lineHeight: 1.2,
                }}
              >
                {state.roleTitle}
              </div>
            </div>

            <div style={{ position: 'relative', padding: 6, flexShrink: 0 }}>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  border: `1.5px solid ${palette.accent}`,
                  borderRadius: frameRadius,
                  pointerEvents: 'none',
                }}
              />
              <CandidatePhoto
                state={state}
                primaryColor={palette.primary}
                accentColor={palette.accent}
                radius={frameRadius}
                style={{ width: photoWidth, height: photoHeight }}
              />
            </div>

            <div style={{ textAlign: 'center', maxWidth: 430 }}>
              <p
                style={{
                  fontFamily: font.displayFamily,
                  fontStyle: 'italic',
                  fontSize: 18.5,
                  lineHeight: 1.2,
                  color: palette.primary,
                  margin: '0 0 4px 0',
                  textWrap: 'balance',
                }}
              >
                « {state.slogan} »
              </p>
              <p
                style={{
                  fontSize: 10.2,
                  lineHeight: 1.36,
                  color: palette.muted,
                  margin: 0,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {state.tagline}
              </p>
            </div>

            <PoeticBand
              fontFamily={font.displayFamily}
              textColor={palette.primary}
              accentColor={palette.accent}
              bgColor={hexToRgba(palette.accent, 0.08)}
              fontSize={11.4}
              paddingY={8}
            />

            {/* Compact vertical pillars for Story */}
            <div
              style={{
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {state.pillars.slice(0, 3).map((pillar) => (
                <div
                  key={pillar.id}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 10,
                    padding: '6px 10px',
                    backgroundColor: hexToRgba(palette.primary, 0.035),
                    border: `1px solid ${hexToRgba(palette.primary, 0.1)}`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: font.displayFamily,
                      fontSize: 15,
                      fontWeight: 700,
                      color: palette.accent,
                      fontVariantNumeric: 'tabular-nums',
                      flexShrink: 0,
                    }}
                  >
                    {pillar.number}.
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: palette.primary,
                        marginRight: 5,
                      }}
                    >
                      {pillar.title} :
                    </span>
                    <span style={{ fontSize: 10.6, color: palette.muted }}>
                      {pillar.summary}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: isSquare ? 8 : 11,
            }}
          >
            {/* Upper 2-Column Editorial Split */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `1fr ${photoWidth + 14}px`,
                gap: isSquare ? 18 : 22,
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: isSquare ? 8 : 11, minWidth: 0 }}>
                <div>
                  <div
                    style={{
                      fontSize: 9.2,
                      fontWeight: 600,
                      letterSpacing: '0.13em',
                      textTransform: 'uppercase',
                      color: palette.accent,
                      marginBottom: 5,
                      lineHeight: 1.3,
                    }}
                  >
                    {state.candidateSubtitle}
                  </div>
                  <h1
                    style={{
                      fontFamily: font.displayFamily,
                      fontSize: isSquare ? 42 : 50,
                      fontWeight: 700,
                      lineHeight: 0.99,
                      color: palette.primary,
                      margin: 0,
                      letterSpacing: '-0.022em',
                      textWrap: 'balance',
                    }}
                  >
                    {state.candidateName}
                  </h1>
                  <div
                    style={{
                      marginTop: 10,
                      padding: isSquare ? '5px 10px' : '6px 12px',
                      backgroundColor: palette.primary,
                      color: '#F5F1E8',
                      display: 'inline-block',
                      fontSize: isSquare ? 10.6 : 11.6,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      lineHeight: 1.25,
                      borderBottom: `2px solid ${palette.accent}`,
                    }}
                  >
                    {state.roleTitle}
                  </div>
                </div>

                {/* Slogan Pull Quote */}
                <div style={{ paddingTop: 2 }}>
                  <p
                    style={{
                      fontFamily: font.displayFamily,
                      fontStyle: 'italic',
                      fontSize: isSquare ? 16.5 : 18.5,
                      fontWeight: 600,
                      lineHeight: 1.22,
                      color: palette.primary,
                      margin: 0,
                      textWrap: 'balance',
                    }}
                  >
                    « {state.slogan} »
                  </p>
                  <p
                    style={{
                      fontSize: isSquare ? 10 : 10.6,
                      lineHeight: 1.4,
                      color: palette.muted,
                      margin: '6px 0 0 0',
                      display: '-webkit-box',
                      WebkitLineClamp: isSquare ? 2 : 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {state.tagline}
                  </p>
                </div>
              </div>

              {/* Framed Portrait with Architectural Double Border */}
              <div
                style={{
                  position: 'relative',
                  padding: 7,
                  justifySelf: 'end',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    border: `1.5px solid ${palette.accent}`,
                    borderRadius: frameRadius,
                    pointerEvents: 'none',
                  }}
                />
                <CandidatePhoto
                  state={state}
                  primaryColor={palette.primary}
                  accentColor={palette.accent}
                  radius={frameRadius}
                  style={{ width: photoWidth, height: photoHeight }}
                />
              </div>
            </div>

            {/* Poetic Couplet Band filling middle canvas */}
            <PoeticBand
              fontFamily={font.displayFamily}
              textColor={palette.primary}
              accentColor={palette.accent}
              bgColor={hexToRgba(palette.accent, 0.08)}
              fontSize={isSquare ? 11.8 : 12.8}
              paddingY={isSquare ? 7 : 9}
            />

            {/* Concrete Commitments Section */}
            <div style={{ flexShrink: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: isSquare ? 6 : 8,
                }}
              >
                <span
                  style={{
                    fontSize: 9.2,
                    fontWeight: 700,
                    letterSpacing: '0.16em',
                    textTransform: 'uppercase',
                    color: palette.accent,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Engagements concrets
                </span>
                <div style={{ flex: 1, height: 1, backgroundColor: hexToRgba(palette.primary, 0.14) }} />
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.min(state.pillars.length, 3)}, 1fr)`,
                  gap: isSquare ? 10 : 12,
                }}
              >
                {state.pillars.slice(0, 3).map((pillar) => (
                  <div
                    key={pillar.id}
                    style={{
                      padding: isSquare ? '9px 10px' : '11px 12px',
                      backgroundColor: '#FFFFFF',
                      border: `1px solid ${hexToRgba(palette.primary, 0.14)}`,
                      borderTop: `1.5px solid ${palette.accent}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: font.displayFamily,
                        fontSize: isSquare ? 17 : 20,
                        fontWeight: 700,
                        color: palette.accent,
                        lineHeight: 1,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {pillar.number}
                    </span>
                    <h3
                      style={{
                        fontSize: isSquare ? 10.8 : 11.6,
                        fontWeight: 700,
                        color: palette.primary,
                        margin: '2px 0 0 0',
                        lineHeight: 1.24,
                      }}
                    >
                      {pillar.title}
                    </h3>
                    <p
                      style={{
                        fontSize: isSquare ? 9.6 : 10.2,
                        color: palette.muted,
                        margin: 0,
                        lineHeight: 1.38,
                      }}
                    >
                      {pillar.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Diplomatic Field Proof Strip (Authorities photo) */}
        {hasSecondary && (
          <div style={{ marginTop: isStory ? 8 : 10, flexShrink: 0 }}>
            <SecondaryPhotoStrip
              src={state.secondaryPhotoUrl}
              caption={state.secondaryPhotoCaption}
              offsetY={state.secondaryPhotoOffsetY}
              grayscale={state.photoGrayscale}
              accentColor={palette.accent}
              textColor={palette.primary}
              kickerColor={palette.accent}
              borderColor={hexToRgba(palette.primary, 0.16)}
              bgColor={hexToRgba(palette.primary, 0.03)}
              thumbWidth={isSquare ? 124 : isStory ? 122 : 144}
              thumbHeight={isSquare ? 56 : isStory ? 56 : 68}
            />
          </div>
        )}

        {/* Bottom Architectural Footer with Scannable QR Code */}
        <div
          style={{
            marginTop: isStory ? 10 : 12,
            backgroundColor: palette.primary,
            color: '#F8F6F1',
            padding: isSquare ? '11px 16px' : '13px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            borderTop: `3px solid ${palette.accent}`,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1, minWidth: 0 }}>
            <span
              style={{
                fontFamily: font.displayFamily,
                fontSize: isSquare ? 18 : isStory ? 20 : 21,
                fontWeight: 600,
                color: '#FFFFFF',
                lineHeight: 1.18,
              }}
            >
              {state.voteCallout}
            </span>
            <span
              style={{
                fontSize: 11,
                color: 'rgba(248, 246, 241, 0.78)',
                lineHeight: 1.4,
              }}
            >
              {state.contactHandle} · {state.contactEmail}
            </span>
            <span
              style={{
                fontSize: 9.6,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: 'rgba(248, 246, 241, 0.72)',
                marginTop: 1,
                fontWeight: 600,
              }}
            >
              {hasVoiceNote ? `${state.qrCaption} · Note vocale` : state.qrCaption}
            </span>
            <ProgrammeLinkButton
              href={safeQrValue}
              bgColor={palette.accent}
              textColor="#FFFFFF"
              fontSize={isSquare ? 8.8 : 9.4}
              padding={isSquare ? '4px 9px' : '5px 11px'}
              interactive={interactiveQr}
              onClick={onOpenProgramme}
            />
          </div>

          <QrBlock
            value={safeQrValue}
            size={qrSize}
            fgColor={palette.primary}
            label={state.qrLabel}
            labelFontSize={8.5}
            padding={8}
            gap={4}
            interactive={interactiveQr}
            onClick={onOpenProgramme}
          />
        </div>
      </div>
    );
  }

  // ===========================================================================
  // TEMPLATE 2 — IMPACT MODERNE
  // Bold high-contrast contemporary split with full-bleed portrait & crisp geometry
  // ===========================================================================
  if (state.template === 'moderne') {
    const photoColumnWidth = isSquare ? '44%' : '45%';

    return (
      <div
        ref={posterRef}
        style={{
          width: dims.width,
          height: dims.height,
          backgroundColor: palette.surface,
          color: palette.ink,
          fontFamily: font.bodyFamily,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: isStory ? 'column' : 'row',
          boxSizing: 'border-box',
        }}
      >
        {/* Full-bleed Photo Zone with Measured Contrast Scrim */}
        <div
          data-export-transparent-bg="true"
          style={{
            position: 'relative',
            width: isStory ? '100%' : photoColumnWidth,
            height: isStory ? '36%' : '100%',
            flexShrink: 0,
            overflow: 'hidden',
            backgroundColor: palette.primary,
          }}
        >
          <CandidatePhoto
            state={state}
            primaryColor={palette.primary}
            accentColor={palette.accent}
            radius="0px"
            exportLayer="underlay"
            style={{ width: '100%', height: '100%' }}
          />
          {/* Subtle measured gradient scrim for clean typography readability */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(to top, ${hexToRgba(palette.darkCanvas, 0.92)} 0%, ${hexToRgba(palette.darkCanvas, 0.34)} 38%, rgba(0,0,0,0.06) 72%, ${hexToRgba(palette.darkCanvas, 0.42)} 100%)`,
              pointerEvents: 'none',
            }}
          />

          {/* Top left brand anchor on photo */}
          <div
            style={{
              position: 'absolute',
              top: isStory ? 24 : 28,
              left: 26,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <ProsmedEmblem
              logoUrl={state.logoUrl}
              primaryColor={palette.primary}
              accentColor={palette.accent}
              size={54}
              inverted
            />
            <span
              style={{
                fontFamily: font.displayFamily,
                fontSize: 17,
                fontWeight: 700,
                letterSpacing: '0.1em',
                color: '#FFFFFF',
              }}
            >
              {state.associationName}
            </span>
          </div>

          {/* Bottom identity overlay */}
          <div
            style={{
              position: 'absolute',
              bottom: isStory ? 22 : 28,
              left: 26,
              right: 24,
              color: '#FFFFFF',
            }}
          >
            <div
              style={{
                fontFamily: font.displayFamily,
                fontStyle: 'italic',
                fontSize: 12,
                fontWeight: 500,
                color: palette.accent,
                marginBottom: 6,
              }}
            >
              {TOP_CAMPAIGN_MOTTO}
            </div>
            <h1
              style={{
                fontFamily: font.displayFamily,
                fontSize: isSquare ? 40 : isStory ? 46 : 46,
                fontWeight: 700,
                lineHeight: 1.0,
                margin: 0,
                color: '#FFFFFF',
                letterSpacing: '-0.015em',
                textWrap: 'balance',
              }}
            >
              {state.candidateName}
            </h1>
            <div
              style={{
                marginTop: 9,
                paddingTop: 7,
                borderTop: `1px solid ${hexToRgba(palette.accent, 0.65)}`,
                fontSize: 12,
                color: '#F5F1E8',
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              {state.roleTitle}
            </div>
          </div>

          {/* Crisp vertical accent divider seam */}
          <div
            style={{
              position: 'absolute',
              top: isStory ? 'auto' : 0,
              bottom: 0,
              left: isStory ? 0 : 'auto',
              right: 0,
              width: isStory ? '100%' : 5,
              height: isStory ? 5 : '100%',
              backgroundColor: palette.accent,
            }}
          />
        </div>

        {/* Right / Bottom Crisp Editorial Content Zone */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: isStory ? '18px 24px 18px' : isSquare ? '22px 24px 20px' : '26px 28px 24px',
            boxSizing: 'border-box',
          }}
        >
          {/* Role Kicker & Slogan */}
          <div>
            <div
              style={{
                fontSize: 9.6,
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: palette.accent,
                marginBottom: 4,
              }}
            >
              {state.candidateSubtitle}
            </div>
            <div
              style={{
                fontSize: isSquare ? 14.5 : 16.5,
                fontWeight: 700,
                color: palette.primary,
                lineHeight: 1.2,
                paddingBottom: 9,
                borderBottom: `1px solid ${hexToRgba(palette.primary, 0.16)}`,
              }}
            >
              {state.roleTitle}
            </div>

            <p
              style={{
                fontFamily: font.displayFamily,
                fontStyle: 'italic',
                fontSize: isSquare ? 18.5 : isStory ? 20.5 : 21,
                fontWeight: 700,
                lineHeight: 1.18,
                color: palette.primary,
                margin: isSquare ? '10px 0 5px' : '12px 0 6px',
                textWrap: 'balance',
              }}
            >
              « {state.slogan} »
            </p>
            <p
              style={{
                fontSize: isSquare ? 10 : 10.5,
                lineHeight: 1.38,
                color: palette.muted,
                margin: 0,
                display: '-webkit-box',
                WebkitLineClamp: isStory ? 2 : 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {state.tagline}
            </p>
          </div>

          <PoeticBand
            fontFamily={font.displayFamily}
            textColor={palette.primary}
            accentColor={palette.accent}
            bgColor={hexToRgba(palette.accent, 0.08)}
            fontSize={isSquare ? 10.8 : isStory ? 11.4 : 11.4}
            paddingY={isSquare ? 6 : 8}
          />

          {/* Stacked Numbered Commitments inside clean hairline cards */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: isSquare ? 6 : isStory ? 6 : 8,
              minHeight: 0,
            }}
          >
            {state.pillars.slice(0, 3).map((pillar) => (
              <div
                key={pillar.id}
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                  padding: isSquare ? '7px 10px' : isStory ? '7px 10px' : '9px 12px',
                  backgroundColor: '#FFFFFF',
                  border: `1px solid ${hexToRgba(palette.primary, 0.12)}`,
                }}
              >
                <span
                  style={{
                    fontFamily: font.displayFamily,
                    fontSize: 16,
                    fontWeight: 700,
                    color: palette.accent,
                    lineHeight: 1.05,
                    fontVariantNumeric: 'tabular-nums',
                    width: 22,
                    flexShrink: 0,
                  }}
                >
                  {pillar.number}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 11.2,
                      fontWeight: 700,
                      color: palette.primary,
                      lineHeight: 1.2,
                    }}
                  >
                    {pillar.title}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color: palette.muted,
                      lineHeight: 1.32,
                      marginTop: 2,
                    }}
                  >
                    {pillar.summary}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Diplomatic Field Photo inside Modern Split */}
          {state.showSecondaryPhoto && state.secondaryPhotoUrl && (
            <div style={{ flexShrink: 0 }}>
              <SecondaryPhotoStrip
                src={state.secondaryPhotoUrl}
                caption={state.secondaryPhotoCaption}
                offsetY={state.secondaryPhotoOffsetY}
                grayscale={state.photoGrayscale}
                accentColor={palette.accent}
                textColor={palette.primary}
                kickerColor={palette.accent}
                borderColor={hexToRgba(palette.primary, 0.14)}
                bgColor="#FFFFFF"
                thumbWidth={isSquare ? 88 : isStory ? 106 : 92}
                thumbHeight={isSquare ? 50 : isStory ? 52 : 58}
              />
            </div>
          )}

          {/* Bottom Clean QR Block */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              paddingTop: 11,
              borderTop: `2px solid ${palette.primary}`,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: palette.primary,
                  lineHeight: 1.2,
                }}
              >
                {state.voteCallout}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  color: palette.accent,
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {state.electionDate}
              </span>
              <span style={{ fontSize: 10.2, color: palette.muted }}>
                {state.contactHandle}
              </span>
              <ProgrammeLinkButton
                href={safeQrValue}
                label="Cliquez ici · Programme"
                bgColor={palette.primary}
                textColor="#FAF8F3"
                borderColor={palette.accent}
                fontSize={isSquare ? 8.2 : 8.2}
                padding="4px 8px"
                interactive={interactiveQr}
                onClick={onOpenProgramme}
              />
            </div>

            <QrBlock
              value={safeQrValue}
              size={isSquare ? 68 : 78}
              fgColor={palette.primary}
              label={state.qrLabel}
              labelFontSize={7.8}
              padding={7}
              border={`1px solid ${hexToRgba(palette.primary, 0.16)}`}
              gap={4}
              interactive={interactiveQr}
              onClick={onOpenProgramme}
            />
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // TEMPLATE 3 — GALA & DIPLOMATIE
  // Deep sovereign dark canvas with centered sculptural portrait & champagne ink
  // ===========================================================================
  const hasGalaSecondary = Boolean(state.showSecondaryPhoto && state.secondaryPhotoUrl);
  const hasGalaBg = Boolean(state.showGalaBgPhoto && state.galaBgPhotoUrl);
  const galaScale = Math.max(0.85, Math.min(1.65, state.galaPhotoScale ?? 1.15));
  const expandT = Math.max(0, Math.min(1, (galaScale - 1.0) / 0.65));
  const lerp = (a: number, b: number, t: number) => Math.round((a + (b - a) * t) * 10) / 10;

  const galaPad = isSquare
    ? Math.round(lerp(hasGalaSecondary ? 24 : 30, hasGalaSecondary ? 16 : 20, expandT))
    : isStory
      ? Math.round(lerp(hasGalaSecondary ? 26 : 32, hasGalaSecondary ? 18 : 22, expandT))
      : Math.round(lerp(hasGalaSecondary ? 28 : 36, hasGalaSecondary ? 18 : 20, expandT));

  const galaShape = getBorderRadiusForShape(state.photoShape, true);
  const baseGalaW = isSquare
    ? hasGalaSecondary
      ? 122
      : 168
    : isStory
      ? hasGalaSecondary
        ? 188
        : 244
      : hasGalaSecondary
        ? 158
        : 210;
  const baseGalaH = isSquare
    ? hasGalaSecondary
      ? 126
      : 182
    : isStory
      ? hasGalaSecondary
        ? 202
        : 282
      : hasGalaSecondary
        ? 164
        : 238;
  const maxGalaW = isSquare
    ? hasGalaSecondary
      ? 214
      : 272
    : isStory
      ? hasGalaSecondary
        ? 312
        : 376
      : hasGalaSecondary
        ? 286
        : 346;
  const maxGalaH = isSquare
    ? hasGalaSecondary
      ? 200
      : 258
    : isStory
      ? hasGalaSecondary
        ? 326
        : 412
      : hasGalaSecondary
        ? 282
        : 368;

  const scaledGalaW = Math.min(maxGalaW, Math.round(baseGalaW * galaScale));
  const scaledGalaH = Math.min(maxGalaH, Math.round(baseGalaH * galaScale));
  const galaPhotoSize = state.photoShape === 'circle' ? Math.min(scaledGalaW, scaledGalaH) : scaledGalaW;
  const galaPhotoHeight = state.photoShape === 'circle' ? galaPhotoSize : scaledGalaH;

  const galaEmblemSize = Math.round(lerp(isSquare ? 56 : 64, isSquare ? 40 : 46, expandT));
  const galaNameSize = lerp(isSquare ? 38 : isStory ? 44 : 45, isSquare ? 30 : isStory ? 35 : 35, expandT);
  const galaSloganSize = lerp(isSquare ? 15.2 : 17.2, isSquare ? 13.5 : 14.8, expandT);
  const galaPillarPadY = Math.round(lerp(isSquare ? 7 : isStory ? 6 : 9, isSquare ? 5 : 5, expandT));
  const galaSecondaryThumbH = Math.round(lerp(isSquare ? 48 : 54, isSquare ? 38 : 42, expandT));
  const galaQrSize = Math.round(lerp(isSquare ? 62 : 72, isSquare ? 54 : 60, expandT));

  return (
    <div
      ref={posterRef}
      style={{
        width: dims.width,
        height: dims.height,
        backgroundColor: palette.darkCanvas,
        color: palette.darkInk,
        fontFamily: font.bodyFamily,
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: galaPad,
        boxSizing: 'border-box',
      }}
    >
      {/* Optional faded background photo blended into the Gala canvas */}
      {hasGalaBg && (
        <GalaBackgroundPhoto
          src={state.galaBgPhotoUrl}
          opacity={Math.max(0.05, Math.min(0.7, state.galaBgOpacity ?? 0.3))}
          blur={Math.max(0, Math.min(12, state.galaBgBlur ?? 1.5))}
          offsetY={Math.max(0, Math.min(100, state.galaBgOffsetY ?? 35))}
          grayscale={Boolean(state.galaBgGrayscale || state.photoGrayscale)}
          darkCanvas={palette.darkCanvas}
        />
      )}

      {/* Subtle oversized seal watermark for deep ceremonial texture */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: '44%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          opacity: hasGalaBg ? 0.028 : 0.055,
          pointerEvents: 'none',
          zIndex: 1,
        }}
      >
        <ProsmedEmblem
          logoUrl={state.logoUrl}
          primaryColor={palette.primary}
          accentColor={palette.accent}
          size={isSquare ? 360 : 410}
          inverted
          watermark
        />
      </div>

      {/* Subtle architectural concentric hairline framing */}
      <div
        style={{
          position: 'absolute',
          inset: 14,
          border: `1px solid ${hexToRgba(palette.accent, 0.44)}`,
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 20,
          border: `1px solid ${hexToRgba('#FFFFFF', 0.12)}`,
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />

      {/* Top Symmetrical Emblem & Masthead */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: Math.round(lerp(6, 3, expandT)),
          textAlign: 'center',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', justifyContent: 'center' }}>
          <div style={{ flex: 1, height: 1, backgroundColor: hexToRgba(palette.accent, 0.42) }} />
          <ProsmedEmblem
            logoUrl={state.logoUrl}
            primaryColor={palette.primary}
            accentColor={palette.accent}
            size={galaEmblemSize}
            inverted
          />
          <div style={{ flex: 1, height: 1, backgroundColor: hexToRgba(palette.accent, 0.42) }} />
        </div>
        <div
          style={{
            fontFamily: font.displayFamily,
            fontStyle: 'italic',
            fontSize: lerp(isSquare ? 11.8 : 13, isSquare ? 10.6 : 11.4, expandT),
            fontWeight: 500,
            color: palette.accent,
            letterSpacing: '0.03em',
          }}
        >
          {TOP_CAMPAIGN_MOTTO}
        </div>
      </div>

      {/* Sculptural Portrait & Monumental Identity */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: Math.round(lerp(isSquare ? 8 : 10, 5, expandT)),
          textAlign: 'center',
          width: '100%',
          marginTop: Math.round(lerp(isSquare ? 4 : 6, 3, expandT)),
          marginBottom: Math.round(lerp(isSquare ? 4 : 6, 3, expandT)),
        }}
      >
        <div style={{ position: 'relative', padding: Math.round(lerp(7, 5, expandT)), flexShrink: 0 }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              border: `1.5px solid ${palette.accent}`,
              borderRadius: galaShape,
              pointerEvents: 'none',
            }}
          />
          <CandidatePhoto
            state={state}
            primaryColor={palette.primary}
            accentColor={palette.accent}
            radius={galaShape}
            style={{ width: galaPhotoSize, height: galaPhotoHeight }}
          />
        </div>

        <div style={{ maxWidth: 480, minHeight: 0 }}>
          <h1
            style={{
              fontFamily: font.displayFamily,
              fontSize: galaNameSize,
              fontWeight: 700,
              lineHeight: 1.0,
              color: '#FFFFFF',
              margin: 0,
              letterSpacing: '-0.01em',
              textWrap: 'balance',
              textShadow: hasGalaBg ? '0 2px 14px rgba(0, 0, 0, 0.45)' : undefined,
            }}
          >
            {state.candidateName}
          </h1>
          <div
            style={{
              display: 'inline-block',
              marginTop: Math.round(lerp(7, 5, expandT)),
              padding: `${Math.round(lerp(4, 3, expandT))}px 14px`,
              borderTop: `1px solid ${palette.accent}`,
              borderBottom: `1px solid ${palette.accent}`,
              fontSize: lerp(isSquare ? 10.4 : 11.4, isSquare ? 9.4 : 10.2, expandT),
              fontWeight: 700,
              letterSpacing: '0.13em',
              textTransform: 'uppercase',
              color: palette.accent,
            }}
          >
            {state.roleTitle}
          </div>
          <p
            style={{
              fontFamily: font.displayFamily,
              fontStyle: 'italic',
              fontSize: galaSloganSize,
              lineHeight: 1.2,
              color: 'rgba(245, 241, 232, 0.94)',
              margin: `${Math.round(lerp(6, 4, expandT))}px auto 0`,
              maxWidth: 420,
              textWrap: 'balance',
              textShadow: hasGalaBg ? '0 1px 10px rgba(0, 0, 0, 0.45)' : undefined,
            }}
          >
            « {state.slogan} »
          </p>
        </div>

        <PoeticBand
          fontFamily={font.displayFamily}
          textColor="#F5F1E8"
          accentColor={palette.accent}
          bgColor={hasGalaBg ? hexToRgba(palette.darkCanvas, 0.52) : hexToRgba('#FFFFFF', 0.05)}
          fontSize={lerp(isSquare ? 10.8 : isStory ? 11.2 : 11.6, isSquare ? 9.8 : 10.2, expandT)}
          paddingY={Math.round(lerp(isSquare ? 5 : 7, 4, expandT))}
        />
      </div>

      {/* Symmetrical Project Pillars */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          display: 'grid',
          gridTemplateColumns: isStory ? '1fr' : `repeat(${Math.min(state.pillars.length, 3)}, 1fr)`,
          gap: isStory ? Math.round(lerp(6, 4, expandT)) : Math.round(lerp(10, 7, expandT)),
          textAlign: isStory ? 'left' : 'center',
          flexShrink: 0,
        }}
      >
        {state.pillars.slice(0, 3).map((pillar) => (
          <div
            key={pillar.id}
            style={{
              display: 'flex',
              flexDirection: isStory ? 'row' : 'column',
              alignItems: isStory ? 'baseline' : 'center',
              gap: isStory ? 8 : Math.round(lerp(3, 2, expandT)),
              padding: `${galaPillarPadY}px ${isSquare ? 8 : 10}px`,
              backgroundColor: hasGalaBg
                ? hexToRgba(palette.darkCanvas, 0.62)
                : hexToRgba('#FFFFFF', 0.045),
              border: `1px solid ${hexToRgba(palette.accent, hasGalaBg ? 0.34 : 0.24)}`,
            }}
          >
            <span
              style={{
                fontFamily: font.displayFamily,
                fontSize: lerp(isStory ? 15 : 16, 13.5, expandT),
                color: palette.accent,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
                lineHeight: 1.05,
              }}
            >
              {pillar.number}
            </span>
            <div>
              <div
                style={{
                  fontSize: lerp(11.5, 10.5, expandT),
                  fontWeight: 600,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                  lineHeight: 1.22,
                }}
              >
                {pillar.title}
              </div>
              {!isSquare && (
                <div
                  style={{
                    fontSize: lerp(10.2, 9.2, expandT),
                    color: 'rgba(247, 244, 236, 0.78)',
                    lineHeight: 1.32,
                    marginTop: 2,
                  }}
                >
                  {pillar.summary}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Diplomatic Field Proof Strip inside Gala */}
      {hasGalaSecondary && (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            marginTop: Math.round(lerp(isSquare ? 8 : 10, 5, expandT)),
            marginBottom: Math.round(lerp(isSquare ? 8 : 10, 5, expandT)),
            flexShrink: 0,
          }}
        >
          <SecondaryPhotoStrip
            src={state.secondaryPhotoUrl}
            caption={state.secondaryPhotoCaption}
            offsetY={state.secondaryPhotoOffsetY}
            grayscale={state.photoGrayscale}
            accentColor={palette.accent}
            textColor="#F7F4EC"
            kickerColor={palette.accent}
            borderColor={hexToRgba(palette.accent, hasGalaBg ? 0.42 : 0.34)}
            bgColor={hasGalaBg ? hexToRgba(palette.darkCanvas, 0.68) : hexToRgba('#FFFFFF', 0.05)}
            thumbWidth={isSquare ? 114 : isStory ? 124 : 134}
            thumbHeight={galaSecondaryThumbH}
          />
        </div>
      )}

      {/* Elevated Ivory Footer Strip with QR Code */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          backgroundColor: '#FAF8F3',
          color: palette.primary,
          padding: `${Math.round(lerp(isSquare ? 10 : 12, isSquare ? 7 : 8, expandT))}px ${isSquare ? 14 : 16}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span
            style={{
              fontFamily: font.displayFamily,
              fontSize: lerp(isSquare ? 16 : 18, isSquare ? 14.5 : 16, expandT),
              fontWeight: 700,
              color: palette.primary,
              lineHeight: 1.15,
            }}
          >
            {state.voteCallout}
          </span>
          <span
            style={{
              fontSize: 10.5,
              color: '#555E6C',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {state.electionDate} · {state.contactHandle}
          </span>
          <span
            style={{
              fontSize: 9.2,
              fontWeight: 600,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: palette.muted,
              marginTop: 1,
            }}
          >
            {hasVoiceNote ? `${state.qrCaption} · Note vocale` : state.qrCaption}
          </span>
          <ProgrammeLinkButton
            href={safeQrValue}
            bgColor={palette.primary}
            textColor="#FAF8F3"
            borderColor={palette.accent}
            fontSize={isSquare ? 8.6 : 9.2}
            padding={isSquare ? '4px 9px' : '5px 10px'}
            interactive={interactiveQr}
            onClick={onOpenProgramme}
          />
        </div>

        <QrBlock
          value={safeQrValue}
          size={galaQrSize}
          fgColor={palette.primary}
          label={state.qrLabel}
          labelFontSize={7.5}
          padding={6}
          border={`1px solid ${hexToRgba(palette.primary, 0.14)}`}
          gap={3}
          interactive={interactiveQr}
          onClick={onOpenProgramme}
        />
      </div>
    </div>
  );
};
