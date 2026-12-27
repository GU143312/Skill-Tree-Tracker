import { useEffect, useRef } from 'react';

type Props = {
  text: string;
  hint: string;
  onEnter: () => void;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  size: number;
  color: string;
};

// 5 套艺术风格调色板：莫奈、维米尔、葛饰北斋、克里姆特、吉田博
const palettes = [
  // Monet
  ['#4f7b70', '#6f9a86', '#89aa95', '#6a8ca4', '#9db39f'],
  // Vermeer
  ['#1f3b57', '#2f5878', '#577a95', '#9c8b60', '#c0af8c'],
  // Hokusai
  ['#1d456a', '#2d6386', '#3f7f9a', '#6993a8', '#5f8a78'],
  // Klimt
  ['#5c4a22', '#8a6f2f', '#b38d3b', '#6c7843', '#415a45'],
  // Yoshida Hiroshi
  ['#3f6f79', '#5b8f98', '#74a6ad', '#8a9d78', '#bcae86'],
];

const paletteCount = palettes.length;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function hash2(x: number, y: number): number {
  const seed = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return seed - Math.floor(seed);
}

function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const sx = fade(x - x0);
  const sy = fade(y - y0);

  const n00 = hash2(x0, y0);
  const n10 = hash2(x1, y0);
  const n01 = hash2(x0, y1);
  const n11 = hash2(x1, y1);

  const ix0 = lerp(n00, n10, sx);
  const ix1 = lerp(n01, n11, sx);
  return lerp(ix0, ix1, sy);
}

function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let amplitudeSum = 0;

  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise(x * frequency, y * frequency) * amplitude;
    amplitudeSum += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }

  if (amplitudeSum === 0) return 0.5;
  return sum / amplitudeSum;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.replace('#', '');
  const value = Number.parseInt(normalized, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function blendHexColor(a: string, b: string, t: number): string {
  const colorA = hexToRgb(a);
  const colorB = hexToRgb(b);
  const r = Math.round(lerp(colorA.r, colorB.r, t));
  const g = Math.round(lerp(colorA.g, colorB.g, t));
  const bValue = Math.round(lerp(colorA.b, colorB.b, t));
  return `rgb(${r}, ${g}, ${bValue})`;
}

function samplePaletteColor(x: number, y: number): string {
  const noiseBand = clamp(fbm(x * 0.006, y * 0.006), 0, 0.9999);
  const paletteBlend = noiseBand * (paletteCount - 1);
  const paletteIndex = Math.floor(paletteBlend);
  const nextPaletteIndex = Math.min(paletteCount - 1, paletteIndex + 1);
  const paletteT = paletteBlend - paletteIndex;

  const slotNoise = clamp(fbm(x * 0.018 + 23, y * 0.018 + 71), 0, 0.9999);
  const slot = Math.floor(slotNoise * palettes[paletteIndex].length);

  const nextSlotNoise = clamp(fbm(x * 0.018 + 137, y * 0.018 + 191), 0, 0.9999);
  const nextSlot = Math.floor(
    nextSlotNoise * palettes[nextPaletteIndex].length,
  );

  const colorA = palettes[paletteIndex][slot];
  const colorB = palettes[nextPaletteIndex][nextSlot];
  return blendHexColor(colorA, colorB, paletteT);
}

function ParticleIntroCanvas({ text, hint, onEnter }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    const particles: Particle[] = [];
    let animationFrame = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let pointer = { x: 0, y: 0, active: false };
    const introStartAt = performance.now();
    const introDelayMs = 0;
    const settleDurationMs = 2000;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = window.devicePixelRatio || 1;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      const samplingCanvas = document.createElement('canvas');
      samplingCanvas.width = width;
      samplingCanvas.height = height;
      const samplingContext = samplingCanvas.getContext('2d');
      if (!samplingContext) return;

      let fontSize = clamp(width * 0.12, 42, 170);
      samplingContext.font = `700 ${fontSize}px "Georgia", "Times New Roman", serif`;
      while (
        samplingContext.measureText(text).width > width * 0.88 &&
        fontSize > 34
      ) {
        fontSize -= 2;
        samplingContext.font = `700 ${fontSize}px "Georgia", "Times New Roman", serif`;
      }

      samplingContext.clearRect(0, 0, width, height);
      samplingContext.textAlign = 'center';
      samplingContext.textBaseline = 'middle';
      samplingContext.fillStyle = '#202020';
      samplingContext.fillText(text, width / 2, height * 0.5);

      const imageData = samplingContext.getImageData(0, 0, width, height);
      const targets: Array<{ x: number; y: number; color: string }> = [];
      const step = width < 768 ? 5 : 6;

      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const alpha = imageData.data[(y * width + x) * 4 + 3];
          if (alpha < 58) continue;
          targets.push({
            x,
            y,
            color: samplePaletteColor(x, y),
          });
        }
      }

      if (particles.length > targets.length) {
        particles.length = targets.length;
      }

      while (particles.length < targets.length) {
        particles.push({
          x: width / 2 + (Math.random() - 0.5) * width * 0.5,
          y: height / 2 + (Math.random() - 0.5) * height * 0.5,
          vx: 0,
          vy: 0,
          tx: width / 2,
          ty: height / 2,
          size: Math.random() * 2.2 + 1.8,
          color: '#a8b6c8',
        });
      }

      for (let index = 0; index < targets.length; index += 1) {
        const target = targets[index];
        const particle = particles[index];
        particle.tx = target.x;
        particle.ty = target.y;
        particle.color = target.color;
      }
    };

    const draw = () => {
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = '#f0eee4';
      context.fillRect(0, 0, width, height);

      const elapsed = performance.now() - introStartAt;
      const settleProgress = clamp(
        (elapsed - introDelayMs) / settleDurationMs,
        0,
        1,
      );
      const springStrength = 0.075 * settleProgress;
      const damping = lerp(0.9, 0.84, settleProgress);

      for (const particle of particles) {
        const springX = (particle.tx - particle.x) * springStrength;
        const springY = (particle.ty - particle.y) * springStrength;
        particle.vx = (particle.vx + springX) * damping;
        particle.vy = (particle.vy + springY) * damping;

        if (pointer.active) {
          const dx = particle.x - pointer.x;
          const dy = particle.y - pointer.y;
          const distance = Math.hypot(dx, dy);
          const radius = 120;
          if (distance > 0 && distance < radius) {
            const force = (1 - distance / radius) * 3.5;
            particle.vx += (dx / distance) * force;
            particle.vy += (dy / distance) * force;
          }
        }

        particle.x += particle.vx;
        particle.y += particle.vy;

        context.globalAlpha = 0.18;
        context.fillStyle = particle.color;
        context.beginPath();
        context.arc(
          particle.x,
          particle.y,
          particle.size * 2.1,
          0,
          Math.PI * 2,
        );
        context.fill();

        context.globalAlpha = 0.48;
        context.fillStyle = particle.color;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        context.fill();

        context.globalAlpha = 0.2;
        context.fillStyle = particle.color;
        context.beginPath();
        context.arc(
          particle.x,
          particle.y,
          particle.size * 0.5,
          0,
          Math.PI * 2,
        );
        context.fill();
      }

      context.globalAlpha = 1;

      animationFrame = window.requestAnimationFrame(draw);
    };

    const handlePointerMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY, active: true };
    };
    const handlePointerLeave = () => {
      pointer.active = false;
    };

    resize();
    draw();

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [text]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="进入登录"
      onClick={onEnter}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onEnter();
        }
      }}
      style={{
        minHeight: '100vh',
        position: 'relative',
        overflow: 'hidden',
        cursor: 'pointer',
        background: '#f0eee4',
      }}
    >
      <canvas ref={canvasRef} />

      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingBottom: 'clamp(28px, 8vh, 72px)',
          color: '#4b5563',
        }}
      >
        <div
          style={{
            fontSize: 'clamp(12px, 1.7vw, 17px)',
            letterSpacing: '0.24em',
            textTransform: 'lowercase',
            color: '#6b7280',
            opacity: 0.88,
          }}
        >
          {hint}
        </div>
      </div>
    </div>
  );
}

export default ParticleIntroCanvas;
