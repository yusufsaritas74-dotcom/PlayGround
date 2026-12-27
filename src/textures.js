import * as THREE from 'three';

function canvasTexture(width, height, draw, { srgb = true, repeat = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createSoftCircleTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function createCheckerTexture() {
  return canvasTexture(
    128,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#fff2d6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#191238';
      ctx.fillRect(0, 0, w / 2, h / 2);
      ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    },
    { repeat: [7, 1] },
  );
}

export function createCheckerStripTexture() {
  return canvasTexture(
    64,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#fff2d6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#191238';
      ctx.fillRect(0, 0, w / 2, h / 2);
      ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    },
    { repeat: [12, 2] },
  );
}

export function createBannerTexture() {
  return canvasTexture(1024, 256, (ctx, w, h) => {
    // Deep indigo panel with warm sunset side glow.
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#17103b');
    bg.addColorStop(0.55, '#23124a');
    bg.addColorStop(1, '#4a1b55');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Diagonal racing stripes behind the lettering.
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = '#ffd45c';
    ctx.lineWidth = 22;
    for (let x = -w; x < w * 2; x += 92) {
      ctx.beginPath();
      ctx.moveTo(x, h + 20);
      ctx.lineTo(x + 150, -20);
      ctx.stroke();
    }
    ctx.restore();

    // Frames.
    ctx.strokeStyle = '#ffd45c';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(101,244,255,0.75)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    // Corner chevrons.
    ctx.fillStyle = '#ffd45c';
    for (const sx of [0, 1]) {
      ctx.save();
      ctx.translate(sx ? w - 64 : 64, h / 2);
      ctx.scale(sx ? -1 : 1, 1);
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 18, -34);
        ctx.lineTo(i * 18 + 16, -34);
        ctx.lineTo(i * 18 + 42, 0);
        ctx.lineTo(i * 18 + 16, 34);
        ctx.lineTo(i * 18, 34);
        ctx.lineTo(i * 18 + 26, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Main title.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(255, 93, 71, 0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 6;
    ctx.font = '400 146px "Bebas Neue", "Barlow Condensed", sans-serif';
    ctx.fillStyle = '#ffd45c';
    ctx.fillText('VADİ YARIŞI', w / 2, 156);
    ctx.shadowColor = 'transparent';

    // Sub line.
    ctx.font = '700 25px "Space Mono", monospace';
    ctx.fillStyle = '#fff4dc';
    ctx.fillText('BAŞLANGIÇ  /  BİTİŞ', w / 2, 201);

    // Small side stars.
    ctx.fillStyle = '#65f4ff';
    ctx.font = '400 28px "Space Mono", monospace';
    ctx.fillText('★', 165, 205);
    ctx.fillText('★', w - 165, 205);
  });
}

export function createNumberTexture(number, trim = '#fff4dc', accent = '#ffd45c') {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 104, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 12, 46, 0.86)';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = trim;
    ctx.stroke();
    ctx.fillStyle = trim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 128px "Bebas Neue", "Barlow Condensed", sans-serif';
    ctx.fillText(number, w / 2, h / 2 + 8);
  });
}

export function createRadialGlowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}
