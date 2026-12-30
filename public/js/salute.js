// 31.12: салют и конфетти в новогоднюю ночь (00:00–01:00 МСК, время — window.NY.at27 с сервера).
// Конфетти — один раз при входе; салют — над городом, пока идёт час праздника. Только рисунок — на игру не влияет
(function () {
  let cv = null, ctx = null, parts = [], raf = 0, until = 0, nextRocket = 0, greeted = false;
  const COLORS = ['#ff5a7a', '#5ac8ff', '#8cff78', '#ffd246', '#c88cff', '#ffffff'];
  const inWin = () => { const a = window.NY && window.NY.at27; const t = Date.now(); return a && t >= a && t < a + 36e5; };
  const inTown = () => { const g = window.gameScene; return !!(g && g.zone && g.zone.kind === 'town'); };
  function ensure() {
    if (cv) return;
    cv = document.createElement('canvas');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:900';
    document.body.appendChild(cv); ctx = cv.getContext('2d');
    const fit = () => { cv.width = innerWidth; cv.height = innerHeight; }; fit(); addEventListener('resize', fit);
  }
  function confetti(n) {
    for (let i = 0; i < n; i++) parts.push({ k: 'c', x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.5, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3,
      r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, w: 6 + Math.random() * 6, h: 3 + Math.random() * 4, c: COLORS[i % COLORS.length], life: 400 });
  }
  function rocket() {
    const x = cv.width * (0.15 + Math.random() * 0.7), y = cv.height * (0.12 + Math.random() * 0.3), c = COLORS[Math.floor(Math.random() * COLORS.length)], n = 48;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283, s = 2 + Math.random() * 2.5; parts.push({ k: 'f', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c, life: 60 + Math.random() * 25 }); }
  }
  function frame() {
    raf = 0;
    const t = Date.now(), town = inTown();
    if (town && t < until && t >= nextRocket) { rocket(); nextRocket = t + 700 + Math.random() * 1300; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter((p) => p.life-- > 0 && p.y < cv.height + 30);
    for (const p of parts) {
      if (p.k === 'c') { p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); }
      else { p.x += p.vx; p.y += p.vy; p.vy += 0.04; p.vx *= 0.985; ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 40)); ctx.fillStyle = p.c; ctx.fillRect(p.x - 3, p.y - 3, 6, 6); ctx.globalAlpha = 1; }
    }
    if (parts.length || (town && t < until)) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, cv.width, cv.height);
  }
  function tick() {
    if (!inWin()) return;
    ensure(); until = window.NY.at27 + 36e5;
    if (!greeted) {
      greeted = true; confetti(160);
      const b = document.createElement('div');
      b.textContent = '🎆 С Новым 2027 годом! 🎆';
      b.style.cssText = 'position:fixed;left:50%;top:28%;transform:translate(-50%,-50%);z-index:901;pointer-events:none;font:700 26px/1.2 serif;color:#ffe08a;text-shadow:0 0 12px #ff9a3a,0 2px 4px #000;white-space:nowrap;transition:opacity 1s';
      document.body.appendChild(b); setTimeout(() => { b.style.opacity = '0'; }, 5000); setTimeout(() => b.remove(), 6200);
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  setInterval(tick, 5000); setTimeout(tick, 2500);
})();
