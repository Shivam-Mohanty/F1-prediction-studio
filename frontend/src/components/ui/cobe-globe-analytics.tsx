import { useCallback, useEffect, useMemo, useRef } from 'react';
import createGlobe, { type Marker } from 'cobe';

export interface CircuitGlobeMarker {
  id: string;
  label: string;
  country: string;
  location: [number, number]; // [lat, lng]
  winLeaderCode?: string;
  winLeaderCount?: number;
  teamColor?: string;
}

interface CobeGlobeAnalyticsProps {
  markers: CircuitGlobeMarker[];
  selectedCircuitId: string | null;
  onSelectCircuit: (circuitId: string) => void;
  className?: string;
  speed?: number;
}

const DEFAULT_THETA = 0.25;
const ZOOMED_SCALE = 1.38;
const NORMAL_SCALE = 1.0;

function normalizeAngleDelta(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function latLngToGlobeAngles(lat: number, lng: number): { phi: number; theta: number } {
  // cobe centers lng ≈ -90° at phi = 0 and moves west as phi increases
  const phi = 1.5 * Math.PI - (lng * Math.PI) / 180;
  const theta = (lat * Math.PI) / 180;
  return { phi, theta };
}

export function CobeGlobeAnalytics({
  markers,
  selectedCircuitId,
  onSelectCircuit,
  className = '',
  speed = 0.0025,
}: CobeGlobeAnalyticsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerInteracting = useRef<{ x: number; y: number } | null>(null);
  const isDraggingRef = useRef(false);

  // Live animation state refs (so we never recreate WebGL context on selection change)
  const phiRef = useRef(0.6);
  const thetaRef = useRef(DEFAULT_THETA);
  const scaleRef = useRef(NORMAL_SCALE);
  const targetRef = useRef<{ phi: number; theta: number; scale: number } | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const selectedIdRef = useRef<string | null>(selectedCircuitId);

  useEffect(() => {
    selectedIdRef.current = selectedCircuitId;
  }, [selectedCircuitId]);

  const cobeMarkers = useMemo<Marker[]>(
    () =>
      markers.map((m) => {
        const isSelected = m.id === selectedCircuitId;
        return {
          id: m.id,
          location: m.location,
          size: isSelected ? 0.09 : 0.045,
          color: isSelected ? [1.0, 0.2, 0.12] : [0.88, 0.02, 0.0],
        };
      }),
    [markers, selectedCircuitId]
  );

  useEffect(() => {
    markersRef.current = cobeMarkers;
  }, [cobeMarkers]);

  // Fly-to & zoom-in target whenever selectedCircuitId changes
  useEffect(() => {
    if (!selectedCircuitId) {
      targetRef.current = null;
      return;
    }
    const found = markers.find((m) => m.id === selectedCircuitId);
    if (!found) {
      targetRef.current = null;
      return;
    }
    const { phi, theta } = latLngToGlobeAngles(found.location[0], found.location[1]);
    targetRef.current = { phi, theta, scale: ZOOMED_SCALE };
  }, [selectedCircuitId, markers]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    pointerInteracting.current = { x: e.clientX, y: e.clientY };
    isDraggingRef.current = true;
    // Allow user to freely rotate away from locked target while dragging
    targetRef.current = null;
    if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
  }, []);

  const handlePointerUp = useCallback(() => {
    pointerInteracting.current = null;
    isDraggingRef.current = false;
    if (canvasRef.current) canvasRef.current.style.cursor = 'grab';
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (pointerInteracting.current !== null) {
        const dx = e.clientX - pointerInteracting.current.x;
        const dy = e.clientY - pointerInteracting.current.y;
        pointerInteracting.current = { x: e.clientX, y: e.clientY };
        phiRef.current += dx / 220;
        thetaRef.current = Math.max(
          -1.15,
          Math.min(1.15, thetaRef.current + dy / 260)
        );
      }
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [handlePointerUp]);

  // Mount cobe WebGL globe once per canvas size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let globe: ReturnType<typeof createGlobe> | null = null;
    let animationId = 0;

    function init() {
      if (!canvas) return;
      const width = canvas.offsetWidth;
      if (width === 0 || globe) return;

      globe = createGlobe(canvas, {
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        width,
        height: width,
        phi: phiRef.current,
        theta: thetaRef.current,
        scale: scaleRef.current,
        dark: 1,
        diffuse: 1.4,
        mapSamples: 18000,
        mapBrightness: 6,
        mapBaseBrightness: 0.08,
        baseColor: [0.1, 0.11, 0.15],
        markerColor: [0.88, 0.02, 0.0],
        glowColor: [0.12, 0.13, 0.18],
        markerElevation: 0.02,
        markers: markersRef.current,
        arcs: [],
        opacity: 0.95,
      });

      function animate() {
        const target = targetRef.current;
        if (target && !isDraggingRef.current) {
          const dPhi = normalizeAngleDelta(target.phi, phiRef.current);
          const dTheta = target.theta - thetaRef.current;
          const dScale = target.scale - scaleRef.current;
          phiRef.current += dPhi * 0.085;
          thetaRef.current += dTheta * 0.085;
          scaleRef.current += dScale * 0.085;
        } else {
          // Smoothly relax scale back to 1.0 when no target is locked (or user dragged)
          const desiredScale = target ? target.scale : NORMAL_SCALE;
          scaleRef.current += (desiredScale - scaleRef.current) * 0.08;
          if (!isDraggingRef.current && !selectedIdRef.current) {
            phiRef.current += speed;
            thetaRef.current += (DEFAULT_THETA - thetaRef.current) * 0.02;
          }
        }

        globe?.update({
          phi: phiRef.current,
          theta: thetaRef.current,
          scale: scaleRef.current,
          markers: markersRef.current,
        });

        animationId = requestAnimationFrame(animate);
      }

      animate();
      window.setTimeout(() => {
        if (canvas) canvas.style.opacity = '1';
      }, 60);
    }

    if (canvas.offsetWidth > 0) {
      init();
    } else {
      const ro = new ResizeObserver((entries) => {
        if (entries[0]?.contentRect.width > 0) {
          ro.disconnect();
          init();
        }
      });
      ro.observe(canvas);
    }

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
      if (globe) globe.destroy();
    };
  }, [speed]);

  return (
    <div
      className={`relative aspect-square w-full select-none overflow-hidden ${className}`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        style={{
          width: '100%',
          height: '100%',
          cursor: 'grab',
          opacity: 0,
          transition: 'opacity 0.9s ease',
          borderRadius: '50%',
          touchAction: 'none',
        }}
      />

      {/* Clickable CSS Anchor Positioned Floating Circuit Badges */}
      {markers.map((m) => {
        const isSelected = m.id === selectedCircuitId;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelectCircuit(m.id)}
            style={{
              position: 'absolute',
              positionAnchor: `--cobe-${m.id}`,
              bottom: 'anchor(top)',
              left: 'anchor(center)',
              translate: '-50% 0',
              marginBottom: isSelected ? 10 : 6,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: isSelected ? '0.3rem 0.6rem' : '0.2rem 0.45rem',
              background: isSelected
                ? 'rgba(18, 19, 24, 0.96)'
                : 'rgba(10, 11, 15, 0.9)',
              border: isSelected
                ? '1.5px solid var(--accent-primary)'
                : '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: 9999,
              boxShadow: isSelected
                ? '0 0 14px rgba(225, 6, 0, 0.45)'
                : '0 2px 8px rgba(0, 0, 0, 0.45)',
              pointerEvents: 'auto',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              zIndex: isSelected ? 30 : 10,
              opacity: `var(--cobe-visible-${m.id}, 0)`,
              filter: `blur(calc((1 - var(--cobe-visible-${m.id}, 0)) * 6px))`,
              transition: 'opacity 0.25s, filter 0.25s, border-color 0.2s, transform 0.2s',
            }}
            title={`${m.label} (${m.country}) — click for Track Analysis`}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '9999px',
                backgroundColor: m.teamColor || 'var(--accent-primary)',
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontSize: isSelected ? '0.72rem' : '0.65rem',
                fontWeight: 700,
                color: '#F8FAFC',
                letterSpacing: '-0.01em',
              }}
            >
              {m.label}
            </span>
            {m.winLeaderCode && (
              <span
                className="mono-num"
                style={{
                  fontSize: '0.6rem',
                  fontWeight: 700,
                  color: '#94A3B8',
                  paddingLeft: 2,
                }}
              >
                {m.winLeaderCode}
                {m.winLeaderCount ? ` ${m.winLeaderCount}` : ''}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
