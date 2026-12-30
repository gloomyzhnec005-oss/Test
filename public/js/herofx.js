// Эффекты боя для героев с нарисованными скинами: анимация ударов и умений.
// Вызывается из GameScene: HeroFx.attack(...) на обычный удар, HeroFx.skill(...) на умение.
// Возвращает true, если эффект нарисован здесь (тогда стандартный эффект не рисуется).
window.HeroFx = (() => {
  const TAU = Math.PI * 2;

  // ---------- Общие приёмы ----------
  // Серп удара: дуга «прорисовывается» по ходу взмаха и гаснет с хвоста
  function slash(sc, x, y, ang, o = {}) {
    const r = o.r || 36, w = o.w || 7, sweep = o.sweep || 2.6, dur = o.dur || 220;
    const dir = o.flip ? -1 : 1;
    const a0 = ang - (sweep / 2) * dir;
    const g = sc.add.graphics({ x, y }).setDepth(o.depth || 9060).setScale(1, o.flat ?? 0.62);
    const draw = (t) => {
      g.clear();
      const head = a0 + sweep * dir * Math.min(1, t * 1.5);
      const tail = a0 + sweep * dir * Math.max(0, (t - 0.25) * 1.35);
      if (Math.abs(head - tail) < 0.02) return;
      const [s, e] = dir > 0 ? [tail, head] : [head, tail];
      const fade = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      g.lineStyle(w * 2.6, o.glow ?? o.col, 0.18 * fade); g.beginPath(); g.arc(0, 0, r, s, e); g.strokePath();
      g.lineStyle(w, o.col, 0.9 * fade); g.beginPath(); g.arc(0, 0, r, s, e); g.strokePath();
      g.lineStyle(Math.max(1.5, w * 0.35), o.edge ?? 0xffffff, fade); g.beginPath(); g.arc(0, 0, r + w * 0.35, s, e); g.strokePath();
    };
    sc.tweens.addCounter({ from: 0, to: 1, duration: dur, onUpdate: (tw) => draw(tw.getValue()), onComplete: () => g.destroy() });
    return g;
  }
  // Кольцо на земле (в перспективе)
  function shock(sc, x, y, r, col, o = {}) {
    const c = sc.add.ellipse(x, y, r * 2, r * 2 * (o.flat ?? 0.5)).setStrokeStyle(o.w || 4, col, o.a ?? 0.95).setDepth(o.depth || 830).setScale(o.from ?? 0.15);
    if (o.fill !== undefined) c.setFillStyle(o.fill, o.fillA ?? 0.25);
    sc.tweens.add({ targets: c, scale: 1, alpha: 0, duration: o.dur || 450, ease: 'Cubic.easeOut', delay: o.delay || 0, onComplete: () => c.destroy() });
  }
  // Вспышка
  function flash(sc, x, y, r, col, dur = 260, a = 0.85) {
    const c = sc.add.circle(x, y, r, col, a).setDepth(9870).setScale(0.3).setBlendMode(Phaser.BlendModes.ADD);
    sc.tweens.add({ targets: c, scale: 1, alpha: 0, duration: dur, ease: 'Cubic.easeOut', onComplete: () => c.destroy() });
  }
  // Лучи из точки
  function rays(sc, x, y, n, len, col, o = {}) {
    const g = sc.add.graphics({ x, y }).setDepth(9865).setBlendMode(Phaser.BlendModes.ADD);
    const off = Math.random() * TAU;
    sc.tweens.addCounter({ from: 0, to: 1, duration: o.dur || 380, ease: 'Cubic.easeOut', onUpdate: (tw) => {
      const t = tw.getValue();
      g.clear();
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * TAU, l = len * (i % 2 ? 0.6 : 1);
        g.lineStyle(o.w || 3, col, 1 - t);
        g.lineBetween(Math.cos(a) * l * t * 0.3, Math.sin(a) * l * t * 0.3 * 0.7, Math.cos(a) * l * t, Math.sin(a) * l * t * 0.7);
      }
    }, onComplete: () => g.destroy() });
  }
  // Искры
  function sparks(sc, x, y, col, n = 12, o = {}) {
    const em = sc.add.particles(x, y, 'particle', {
      speed: { min: o.min || 60, max: o.max || 220 }, lifespan: o.life || 500, scale: { start: o.size || 1.4, end: 0 },
      tint: col, quantity: n, emitting: false, gravityY: o.gravity || 0, blendMode: 'ADD', angle: o.angle || { min: 0, max: 360 },
    }).setDepth(9880);
    em.explode(n);
    sc.time.delayedCall((o.life || 500) + 150, () => em.destroy());
  }
  // Рывок спрайта к цели и обратно
  function lunge(sc, e, dx, dy, dist = 9, dur = 75) {
    const l = Math.hypot(dx, dy) || 1;
    sc.tweens.killTweensOf(e.sprite);
    e.sprite.x = 0; e.sprite.y = 0;
    sc.tweens.add({ targets: e.sprite, x: (dx / l) * dist, y: (dy / l) * dist * 0.7, duration: dur, yoyo: true, ease: 'Quad.easeOut' });
  }
  // Остаточный образ героя (призрачная копия текущего кадра)
  function afterimage(sc, e, col, a = 0.55, dur = 300) {
    const s = e.sprite;
    const img = sc.add.image(e.c.x + s.x, e.c.y + s.y, s.texture.key, s.frame.name)
      .setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY).setFlipX(s.flipX).setTintFill(col).setAlpha(a).setDepth(e.c.depth - 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    sc.tweens.add({ targets: img, alpha: 0, scale: s.scaleX * 1.15, duration: dur, onComplete: () => img.destroy() });
  }
  // Повернуть героя со скином лицом к точке
  function face(e, x, y) {
    if (!e.skinOn || !window.Skins) return;
    e.row = Skins.rowFor(x - e.c.x, y - e.c.y);
    if (!e.sprite.anims.isPlaying) e.sprite.setFrame(e.row * Skins.get(e.skin).frames);
  }
  // Знак на земле: вращается в своей плоскости, а сама плоскость сплюснута перспективой
  function groundSign(sc, x, y, depth) {
    const g = sc.add.graphics();
    const plane = sc.add.container(x, y, [g]).setDepth(depth).setScale(1, 0.5);
    return { g, plane };
  }
  // ---------- Нарисованные кадры атаки и эффекты (Skins.LIST[id].attack / .fx) ----------
  const hasFx = (sc, id, name) => sc.anims.exists(`fx_${id}_${name}`);
  const hasAttack = (sc, id) => sc.anims.exists(`atk_${id}_0`);
  // Проиграть кадры удара героя: по направлению к точке или позу умения (cast)
  function heroAnim(sc, e, x, y, cast = false) {
    if (!e || !e.skinOn || !hasAttack(sc, e.skin)) return false;
    const sk = Skins.get(e.skin), A = sk.attack;
    if (x !== undefined) e.row = Skins.rowFor(x - e.c.x, y - e.c.y);
    const [row, flip] = cast ? [A.cast ?? 5, false] : Skins.attackRow(e.row || 0);
    const s = e.sprite;
    sc.tweens.killTweensOf(s); s.x = 0; s.y = 0;
    e.attacking = true;
    s.stop();
    s.setTexture('atk_' + e.skin, row * A.frames).setOrigin(0.5, (A.h - 15) / A.h).setFlipX(flip);
    s.play(`atk_${e.skin}_${row}`);
    s.once('animationcomplete', () => {
      e.attacking = false;
      if (!e.skinOn) return;
      s.setTexture('skin_' + e.skin, (e.row || 0) * sk.frames).setOrigin(0.5, (sk.h - 15) / sk.h).setFlipX(false);
    });
    return true;
  }
  // Нарисованный эффект в точке: проигрывается один раз и исчезает
  function fxPlay(sc, id, name, x, y, o = {}) {
    if (!hasFx(sc, id, name)) return null;
    const sp = sc.add.sprite(x, y, 'fx_' + id).setDepth(o.depth || 9100).setScale(o.scale || 1).setRotation(o.rot || 0)
      .setFlipY(!!o.flipY).setFlipX(!!o.flipX).setBlendMode(o.solid ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD); // solid — камни и тёмные части видны
    if (o.origin) sp.setOrigin(...o.origin);
    sp.play({ key: `fx_${id}_${name}`, repeat: o.repeat || 0 });
    if (o.follow) sc.events.on('update', function follow() { if (!sp.active || !o.follow.c.active) return sc.events.off('update', follow); sp.setPosition(o.follow.c.x, o.follow.c.y + (o.dy || 0)); });
    sp.once('animationcomplete', () => sp.destroy());
    if (o.to) sc.tweens.add({ targets: sp, x: o.to.x, y: o.to.y, duration: o.dur || 380, ease: 'Cubic.easeOut' });
    return sp;
  }
  // Аура усиления под героем (зацикленная)
  function auraSprite(sc, e) {
    const sp = sc.add.sprite(0, -4, 'fx_' + e.skin).setScale(0.75).setAlpha(0.9).setBlendMode(Phaser.BlendModes.ADD);
    sp.play(`fx_${e.skin}_aura`);
    e.c.addAt(sp, 0);
    return sp;
  }

  const shake = (sc, f, ms, k) => { if (f.from === sc.myId) sc.cameras.main.shake(ms, k); };
  const casterOf = (sc, f) => sc.players.get(f.from);

  // ---------- Обычные удары ----------
  const ATTACK = {
    // Бохай: серия ударов посохом — два взмаха в разные стороны и третий тычок с вихрем ци
    bohai(sc, a, x, y, f) {
      a.combo = ((a.combo || 0) + 1) % 3;
      const ang = Math.atan2(y - a.c.y, x - a.c.x), dist = Math.hypot(x - a.c.x, y - a.c.y);
      // Нарисованный удар посохом: кадры атаки + серп удара + вспышка попадания
      if (heroAnim(sc, a, x, y)) {
        const k = Math.min(1, 26 / (dist || 1));
        sc.time.delayedCall(90, () => fxPlay(sc, 'bohai', 'slash', a.c.x + (x - a.c.x) * (1 - k) * 0.6, a.c.y - 10 + (y - a.c.y) * (1 - k) * 0.6,
          { rot: ang, scale: a.combo === 2 ? 1 : 0.8, flipY: a.combo === 1 }));
        sc.time.delayedCall(140, () => {
          fxPlay(sc, 'bohai', 'hit', x, y - 8, { scale: a.combo === 2 ? 1.1 : 0.75 });
          if (a.combo === 2) { shock(sc, x, y + 4, 30, 0xffc850, { w: 3, dur: 380 }); shake(sc, f, 70, 0.003); }
        });
        return true;
      }
      lunge(sc, a, x - a.c.x, y - a.c.y, a.combo === 2 ? 14 : 9);
      if (a.combo < 2) {
        slash(sc, a.c.x, a.c.y - 8, ang, { r: Math.max(32, Math.min(48, dist * 0.9)), w: 8, sweep: 2.7, col: 0xff9a2a, edge: 0xfff2c0, glow: 0xffc850, flip: a.combo === 1, dur: 200 });
        sparks(sc, x, y - 6, [0xffc850, 0xff8a1a], 8, { max: 160, life: 350 });
      } else {
        afterimage(sc, a, 0xffb040, 0.5, 260);
        const g = sc.add.graphics().setDepth(9862).setBlendMode(Phaser.BlendModes.ADD);
        g.lineStyle(10, 0xffc850, 0.35).lineBetween(a.c.x, a.c.y - 8, x, y - 6);
        g.lineStyle(4, 0xfff2c0, 1).lineBetween(a.c.x, a.c.y - 8, x, y - 6);
        sc.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() });
        flash(sc, x, y - 6, 22, 0xffd36a, 240);
        shock(sc, x, y + 4, 30, 0xffc850, { w: 3, dur: 380 });
        sparks(sc, x, y - 6, [0xfff2c0, 0xffc850, 0x46d6c8], 14, { max: 240, life: 420 });
        shake(sc, f, 70, 0.003);
      }
      return true;
    },
  };
  // Удар по нарисованным листам для героев без собственной функции: кадры атаки + серп + вспышка
  function sheetAttack(sc, a, x, y, f) {
    if (!heroAnim(sc, a, x, y)) {
      if (!hasFx(sc, a.skin, 'slash')) return false;
      lunge(sc, a, x - a.c.x, y - a.c.y, 12, 80); // кадров атаки нет — рывок к цели
    }
    a.combo = ((a.combo || 0) + 1) % 2;
    const ang = Math.atan2(y - a.c.y, x - a.c.x);
    sc.time.delayedCall(90, () => fxPlay(sc, a.skin, 'slash', (a.c.x + x) / 2, (a.c.y + y) / 2 - 10, { rot: ang, scale: 0.9, flipY: a.combo === 1 }));
    sc.time.delayedCall(140, () => {
      fxPlay(sc, a.skin, 'hit', x, y - 8, { scale: f.crit ? 1.1 : 0.8 });
      if (f.crit) { shock(sc, x, y + 4, 32, 0xffa040, { w: 3 }); shake(sc, f, 80, 0.004); }
    });
    return true;
  }
  // Выстрел героя дальнего боя нарисованным снарядом (ряд bolt): кадры атаки, полёт, вспышка. onHit — урон по прилёту
  function shoot(sc, a, f, x, y, onHit) {
    // У мага стихий снаряд и вспышка — своей стихии (bolt_fire, hit_fire …)
    const el = a && a.elem && a.skinOn && hasFx(sc, a.skin, 'bolt_' + a.elem) ? a.elem : null;
    const bolt = el ? 'bolt_' + el : 'bolt', hitN = el ? 'hit_' + el : 'hit';
    if (!a || !a.skinOn || !hasFx(sc, a.skin, bolt)) return false;
    face(a, x, y);
    heroAnim(sc, a, x, y);
    const fx = a.c.x, fy = a.c.y - 14, ang = Math.atan2(y - 8 - fy, x - fx);
    const dur = Math.max(160, Math.hypot(x - fx, y - fy) * 1.4);
    sc.time.delayedCall(110, () => {
      const sp = fxPlay(sc, a.skin, bolt, fx, fy, { rot: ang, scale: 0.7, to: { x, y: y - 8 }, dur, flipY: x < fx });
      if (sp) sp.anims.msPerFrame = dur / 6;
      sc.time.delayedCall(dur, () => { fxPlay(sc, a.skin, hitN, x, y - 8, { scale: f.crit ? 1.1 : 0.75 }); if (f.crit) shake(sc, f, 80, 0.004); onHit(); });
    });
    return true;
  }
  function attack(sc, a, f, x, y) {
    const fn = a && a.skin && (ATTACK[a.skin] || ((hasAttack(sc, a.skin) || hasFx(sc, a.skin, 'slash')) && sheetAttack));
    if (!fn) return false;
    face(a, x, y);
    return fn(sc, a, x, y, f);
  }

  // ---------- Умения ----------
  // Серп-волна, летящая вперёд
  function wave(sc, x, y, dx, dy, len, o) {
    const ang = Math.atan2(dy, dx);
    const g = sc.add.graphics({ x, y }).setDepth(9862).setRotation(ang).setBlendMode(Phaser.BlendModes.ADD);
    const R = o.r || 26;
    g.lineStyle(o.w * 2.4, o.glow, 0.25); g.beginPath(); g.arc(-R * 0.6, 0, R, -1.15, 1.15); g.strokePath();
    g.lineStyle(o.w, o.col, 0.95); g.beginPath(); g.arc(-R * 0.6, 0, R, -1.05, 1.05); g.strokePath();
    g.lineStyle(Math.max(2, o.w * 0.35), 0xffffff, 1); g.beginPath(); g.arc(-R * 0.6 + o.w * 0.3, 0, R, -0.9, 0.9); g.strokePath();
    g.setScale(0.5);
    sc.tweens.add({ targets: g, x: x + dx * len, y: y + dy * len, scale: o.grow || 1.6, duration: o.dur || 360, delay: o.delay || 0, ease: 'Cubic.easeOut' });
    sc.tweens.add({ targets: g, alpha: 0, duration: 160, delay: (o.delay || 0) + (o.dur || 360) - 120, onComplete: () => g.destroy() });
  }
  // Гексаграмма печати
  function drawSeal(g, r, col, a = 1) {
    g.lineStyle(2.5, col, a); g.strokeCircle(0, 0, r); g.strokeCircle(0, 0, r * 0.78);
    for (const off of [0, Math.PI / 3]) {
      g.beginPath();
      for (let i = 0; i <= 3; i++) { const t = off + (i / 3) * TAU - Math.PI / 2; const px = Math.cos(t) * r * 0.78, py = Math.sin(t) * r * 0.78; i ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.strokePath();
    }
    for (let i = 0; i < 6; i++) { const t = (i / 6) * TAU; g.fillStyle(col, a).fillCircle(Math.cos(t) * r, Math.sin(t) * r, 2.5); }
  }

  // 31.12: луч по линии (Небесный выстрел Астрид)
  function beam(sc, x1, y1, x2, y2, col, w = 8, dur = 380) {
    const g = sc.add.graphics().setDepth(9866).setBlendMode(Phaser.BlendModes.ADD);
    sc.tweens.addCounter({ from: 0, to: 1, duration: dur, onUpdate: (tw) => { const t = tw.getValue(); g.clear();
      g.lineStyle(w * 2.4, col, 0.25 * (1 - t)).lineBetween(x1, y1, x2, y2); g.lineStyle(w, col, 0.9 * (1 - t)).lineBetween(x1, y1, x2, y2); g.lineStyle(2, 0xffffff, 1 - t).lineBetween(x1, y1, x2, y2); },
      onComplete: () => g.destroy() });
  }
  const SKILL = {
    // ---- 31.12: Астрид, Торнвуд, Элиана (пока без нарисованных листов) ----
    starTrap(sc, f) { const c = casterOf(sc, f); if (c) { face(c, f.x, f.y); heroAnim(sc, c, f.x, f.y, true); } shock(sc, f.x, f.y, 40, 0x7fd8ff, { w: 3, dur: 420 }); fxPlay(sc, 'astrid', 'trap', f.x, f.y - 4, { scale: 0.9 }); sparks(sc, f.x, f.y - 4, [0x7fd8ff, 0xffffff], 10, { max: 90 }); return true; },
    starTrapBoom(sc, f) { fxPlay(sc, 'astrid', 'trap', f.x, f.y - 6, { scale: f.r / 45 }); fxPlay(sc, 'astrid', 'hit', f.x, f.y - 10, { scale: f.r / 50 }); flash(sc, f.x, f.y - 6, f.r * 0.6, 0x9fe8ff, 300); rays(sc, f.x, f.y - 6, 10, f.r, 0xbff0ff, { w: 3 }); shock(sc, f.x, f.y, f.r, 0x7fd8ff, { w: 4, dur: 480 }); return true; },
    starVolley(sc, f) {
      const c = casterOf(sc, f); if (c && !f.quiet) { face(c, f.x, f.y); heroAnim(sc, c, f.x, f.y, true); }
      for (let i = 0; i < 9; i++) sc.time.delayedCall(i * 35, () => { const a = Math.random() * TAU, d = Math.random() * f.r, x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d * 0.6;
        beam(sc, x + 30, y - 120, x, y, 0x9fe8ff, 3, 260); sc.time.delayedCall(200, () => flash(sc, x, y, 12, 0xbff0ff, 220)); });
      fxPlay(sc, 'astrid', 'volley', f.x, f.y - 20, { scale: f.r / 40 }); shock(sc, f.x, f.y, f.r, 0x7fd8ff, { w: 3, dur: 500, delay: 200 }); return true;
    },
    heavenShot(sc, f) { const c = casterOf(sc, f); if (c) { face(c, f.x, f.y); heroAnim(sc, c, f.x, f.y); } beam(sc, f.fx, f.fy - 14, f.x, f.y - 14, 0x7fd8ff, 10, 460); { const sp = fxPlay(sc, 'astrid', 'beam', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.4, to: { x: f.x, y: f.y - 14 }, dur: 380, flipY: f.x < f.fx }); if (sp) sp.anims.msPerFrame = 55; } flash(sc, f.fx, f.fy - 14, 22, 0xffffff, 240); shake(sc, f, 120, 0.006); return true; },
    thornGrip(sc, f) { const c = casterOf(sc, f); if (c) heroAnim(sc, c, f.x, f.y, true); shock(sc, f.x, f.y, f.r, 0x5fbf4a, { w: 5, dur: 520, fill: 0x2a5a1a, fillA: 0.3 }); fxPlay(sc, 'thornwood', 'vines', f.x, f.y - 16, { scale: f.r / 45, solid: true }); sparks(sc, f.x, f.y, [0x7fd36b, 0x3a5a24], 16, { max: 160 }); shake(sc, f, 120, 0.005); return true; },
    thornBark(sc, f) { const c = casterOf(sc, f); if (c) { heroAnim(sc, c, f.x, f.y, true); afterimage(sc, c, 0x8a6a3a, 0.6, 400); fxPlay(sc, 'thornwood', 'bark', c.c.x, c.c.y - 14, { scale: 1.2, follow: c, dy: -14 }); } shock(sc, f.x, f.y, 50, 0x8a6a3a, { w: 5, dur: 420 }); sparks(sc, f.x, f.y - 14, [0x8a6a3a, 0x7fd36b], 12); return true; },
    wildThorns(sc, f) { const c = casterOf(sc, f); if (c) heroAnim(sc, c, f.x, f.y, true); shock(sc, f.x, f.y, f.r, 0x7fd36b, { w: 4, dur: 520 }); fxPlay(sc, 'thornwood', 'ring', f.x, f.y, { scale: f.r / 40 }); for (const a of [0, 2.1, 4.2]) fxPlay(sc, 'thornwood', 'sprout', f.x + Math.cos(a) * f.r * 0.55, f.y + Math.sin(a) * f.r * 0.35 - 14, { scale: 1, solid: true }); sparks(sc, f.x, f.y - 8, [0x7fd36b, 0xcfff9a], 18, { max: 180 }); return true; },
    dawnRay(sc, f) { beam(sc, f.x, f.y - 160, f.x, f.y - 10, 0xffe0a0, 9, 520); fxPlay(sc, 'eliana', 'heal', f.x, f.y - 22, { scale: 1.2 }); flash(sc, f.x, f.y - 12, 26, 0xfff2c8, 360); sparks(sc, f.x, f.y - 12, [0xffe0a0, 0xffffff], 12, { gravity: -80 }); return true; },
    dawnWard(sc, f) { const c = casterOf(sc, f); if (c) heroAnim(sc, c, f.x, f.y, true); shock(sc, f.x, f.y, f.r, 0xffd890, { w: 4, dur: 560, fill: 0xffe8b0, fillA: 0.18 }); fxPlay(sc, 'eliana', 'bubble', f.x, f.y - 14, { scale: 1.3, follow: c, dy: -14 }); return true; },
    dawnFlash(sc, f) { const c = casterOf(sc, f); if (c) heroAnim(sc, c, f.x, f.y, true); flash(sc, f.x, f.y - 10, f.r * 0.8, 0xfff6dc, 360, 0.9); fxPlay(sc, 'eliana', 'flash', f.x, f.y - 6, { scale: f.r / 40 }); rays(sc, f.x, f.y - 10, 12, f.r, 0xffe0a0, { w: 3 }); return true; },
    // ---- Бохай ----
    qiWave(sc, f) {
      const c = casterOf(sc, f);
      if (hasFx(sc, 'bohai', 'qiWave')) {
        if (c) { heroAnim(sc, c, f.x + f.dx * 50, f.y + f.dy * 50); afterimage(sc, c, 0xffc850, 0.5, 300); }
        const ang = Math.atan2(f.dy, f.dx);
        fxPlay(sc, 'bohai', 'qiWave', f.x + f.dx * 24, f.y - 10 + f.dy * 24, { rot: ang, scale: 1.3, flipY: f.dx < 0, to: { x: f.x + f.dx * f.len, y: f.y - 10 + f.dy * f.len }, dur: 380 });
        for (let i = 2; i <= 6; i += 2) sc.time.delayedCall(i * 55, () => shock(sc, f.x + f.dx * f.len * i / 6, f.y + 4 + f.dy * f.len * i / 6, 22, 0xffc850, { w: 2, dur: 320 }));
        shake(sc, f, 120, 0.005);
        return true;
      }
      if (c) { face(c, f.x + f.dx * 50, f.y + f.dy * 50); lunge(sc, c, f.dx, f.dy, 14, 110); afterimage(sc, c, 0x46d6c8, 0.6, 320); }
      flash(sc, f.x + f.dx * 16, f.y - 8 + f.dy * 16, 26, 0x9ffcf0, 220);
      for (let i = 0; i < 3; i++) wave(sc, f.x + f.dx * 10, f.y - 8 + f.dy * 10, f.dx, f.dy, f.len, { col: i === 1 ? 0xffc850 : 0x46d6c8, glow: 0x46d6c8, w: 7 - i, r: 24 + i * 4, delay: i * 70, dur: 360, grow: 1.7 + i * 0.2 });
      for (let i = 1; i <= 6; i++) sc.time.delayedCall(i * 55, () => {
        const px = f.x + f.dx * f.len * i / 6, py = f.y + f.dy * f.len * i / 6;
        sparks(sc, px, py - 6, [0x46d6c8, 0xbffcf5, 0xffc850], 6, { max: 120, life: 380 });
        if (i % 2 === 0) shock(sc, px, py + 4, 22, 0x46d6c8, { w: 2, dur: 320 });
      });
      shock(sc, f.x, f.y + 4, 40, 0x46d6c8, { w: 4, dur: 420 });
      shake(sc, f, 120, 0.005);
      return true;
    },
    enlighten(sc, f) {
      const c = casterOf(sc, f);
      const big = f.execute;
      if (hasFx(sc, 'bohai', 'enlighten')) {
        if (c) { heroAnim(sc, c, f.x, f.y); afterimage(sc, c, 0xffd36a, 0.6, 320); }
        sc.time.delayedCall(80, () => {
          fxPlay(sc, 'bohai', 'enlighten', f.x, f.y - 22, { scale: big ? 1.9 : 1.35 });
          fxPlay(sc, 'bohai', 'hit', f.x, f.y - 8, { scale: big ? 1.6 : 1.1 });
          shock(sc, f.x, f.y + 4, big ? 80 : 50, 0xffd36a, { w: big ? 6 : 4, dur: 480 });
          if (big) { sc.floatText(f.x, f.y - 56, '☀️ Просветление!', '#fff2a0', 17); shake(sc, f, 260, 0.013); } else shake(sc, f, 140, 0.007);
        });
        return true;
      }
      if (c) { face(c, f.x, f.y); lunge(sc, c, f.x - c.c.x, f.y - c.c.y, 16, 100); afterimage(sc, c, 0xffd36a, 0.6, 320); }
      flash(sc, f.x, f.y - 8, big ? 60 : 40, 0xfff2c0, 300);
      rays(sc, f.x, f.y - 8, big ? 16 : 12, big ? 110 : 70, 0xffd36a, { w: big ? 4 : 3, dur: 420 });
      shock(sc, f.x, f.y + 4, big ? 90 : 55, 0xffd36a, { w: big ? 7 : 5, dur: 500 });
      shock(sc, f.x, f.y + 4, big ? 60 : 36, 0xffffff, { w: 3, dur: 380, delay: 60 });
      sparks(sc, f.x, f.y - 8, [0xfff2c0, 0xffd36a, 0xff9a2a], big ? 34 : 20, { max: big ? 320 : 240, life: 520 });
      if (big) {
        // Столп света с неба
        const col = sc.add.rectangle(f.x, f.y - 160, 46, 320, 0xfff2c0, 0.75).setDepth(9866).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2, 1);
        const core = sc.add.rectangle(f.x, f.y - 160, 14, 320, 0xffffff, 1).setDepth(9867).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2, 1);
        sc.tweens.add({ targets: [col, core], scaleX: 1, duration: 120, yoyo: true, hold: 160, onComplete: () => { col.destroy(); core.destroy(); } });
        sc.floatText(f.x, f.y - 46, '☀️ Просветление!', '#fff2a0', 17);
        shake(sc, f, 260, 0.013);
      } else shake(sc, f, 140, 0.007);
      return true;
    },
    harmony(sc, f) {
      const c = casterOf(sc, f);
      if (hasFx(sc, 'bohai', 'harmony')) {
        if (c) heroAnim(sc, c, undefined, undefined, true);
        const sp = fxPlay(sc, 'bohai', 'harmony', f.x, f.y - 14, { scale: 1.3, depth: 9100 });
        if (sp && c) sc.events.on('update', function follow() { if (!sp.active) return sc.events.off('update', follow); sp.setPosition(c.c.x, c.c.y - 14); });
        if (c) afterimage(sc, c, 0x9cf0a0, 0.5, 500);
        return true;
      }
      // Вращающийся знак инь-ян под ногами
      const { g, plane } = groundSign(sc, f.x, f.y + 6, 829);
      g.setScale(0.1);
      const R = 26;
      g.fillStyle(0xfff6e0, 0.85).fillCircle(0, 0, R);
      g.fillStyle(0x1a1a24, 0.85).slice(0, 0, R, Math.PI / 2, -Math.PI / 2, false).fillPath();
      g.fillStyle(0xfff6e0, 0.85).fillCircle(0, -R / 2, R / 2);
      g.fillStyle(0x1a1a24, 0.85).fillCircle(0, R / 2, R / 2);
      g.fillStyle(0x1a1a24, 1).fillCircle(0, -R / 2, R / 7);
      g.fillStyle(0xfff6e0, 1).fillCircle(0, R / 2, R / 7);
      g.lineStyle(3, 0xffd36a, 1).strokeCircle(0, 0, R);
      sc.tweens.add({ targets: g, scale: 1, duration: 260, ease: 'Back.easeOut' });
      sc.tweens.add({ targets: g, rotation: TAU * 1.5, duration: 1100 });
      sc.tweens.add({ targets: plane, alpha: 0, delay: 800, duration: 300, onComplete: () => plane.destroy() });
      // Лепестки лотоса и поднимающаяся энергия
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const p = sc.add.ellipse(f.x, f.y + 6, 14, 26, i % 2 ? 0x9cf0a0 : 0xffd36a, 0.7).setDepth(831).setRotation(a + Math.PI / 2).setScale(0.2).setBlendMode(Phaser.BlendModes.ADD);
        sc.tweens.add({ targets: p, x: f.x + Math.cos(a) * 46, y: f.y + 6 + Math.sin(a) * 23, scale: 1, alpha: 0, duration: 700, ease: 'Cubic.easeOut', onComplete: () => p.destroy() });
      }
      const em = sc.add.particles(0, 0, 'particle', {
        x: { min: -18, max: 18 }, y: { min: -4, max: 10 }, speedY: { min: -90, max: -40 }, speedX: { min: -12, max: 12 },
        lifespan: 700, scale: { start: 1.2, end: 0 }, tint: [0x9cf0a0, 0xffd36a, 0xfff6e0], frequency: 25, blendMode: 'ADD',
      }).setDepth(9880);
      if (c) em.startFollow(c.c); else em.setPosition(f.x, f.y);
      sc.time.delayedCall(900, () => em.stop());
      sc.time.delayedCall(1700, () => em.destroy());
      if (c) afterimage(sc, c, 0x9cf0a0, 0.5, 500);
      return true;
    },
    empHit(sc, f) {
      if (fxPlay(sc, 'bohai', 'hit', f.x, f.y - 8, { scale: 1.7 })) {
        shock(sc, f.x, f.y + 4, 52, 0xffd36a, { w: 6 });
        sc.floatText(f.x, f.y - 40, 'Гармония!', '#ffe08a', 14);
        shake(sc, f, 140, 0.008);
        return true;
      }
      flash(sc, f.x, f.y - 8, 42, 0xffd36a, 280);
      rays(sc, f.x, f.y - 8, 10, 70, 0xffc850, { w: 3 });
      shock(sc, f.x, f.y + 4, 52, 0xffd36a, { w: 6 });
      sparks(sc, f.x, f.y - 8, [0xfff2c0, 0xffc850], 22, { max: 280 });
      sc.floatText(f.x, f.y - 40, 'Гармония!', '#ffe08a', 14);
      shake(sc, f, 140, 0.008);
      return true;
    },

    // ---- Морвен ----
    gloomStrike(sc, f) {
      const c = casterOf(sc, f);
      if (c) { face(c, f.x, f.y); if (!heroAnim(sc, c, f.x, f.y)) lunge(sc, c, f.x - c.c.x, f.y - c.c.y, 16, 110); afterimage(sc, c, 0x9b1a3a, 0.6, 320); }
      // Крест из двух тёмных серпов прямо по цели
      slash(sc, f.x, f.y - 8, -0.6, { r: 40, w: 10, sweep: 2.4, col: 0x1a0612, edge: 0xff3a4a, glow: 0x7a1a4a, dur: 240, flat: 0.8 });
      sc.time.delayedCall(90, () => slash(sc, f.x, f.y - 8, Math.PI + 0.6, { r: 40, w: 10, sweep: 2.4, col: 0x1a0612, edge: 0xb04aff, glow: 0x5a1a8a, dur: 240, flat: 0.8, flip: true }));
      flash(sc, f.x, f.y - 8, 34, 0x9b4dff, 300, 0.6);
      // Щупальца тьмы
      const g = sc.add.graphics({ x: f.x, y: f.y - 4 }).setDepth(9858);
      const arms = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * TAU + Math.random() * 0.4, l: 50 + Math.random() * 40, k: Math.random() * 6 }));
      sc.tweens.addCounter({ from: 0, to: 1, duration: 600, onUpdate: (tw) => {
        const t = tw.getValue();
        g.clear();
        for (const arm of arms) {
          g.lineStyle(4 * (1 - t) + 1, 0x2a0a3a, 0.85 * (1 - t));
          g.beginPath(); g.moveTo(0, 0);
          for (let s = 1; s <= 6; s++) {
            const d = arm.l * Math.min(1, t * 2) * (s / 6), wob = Math.sin(s * 1.3 + arm.k + t * 8) * 6;
            g.lineTo(Math.cos(arm.a) * d - Math.sin(arm.a) * wob, (Math.sin(arm.a) * d + Math.cos(arm.a) * wob) * 0.6);
          }
          g.strokePath();
        }
      }, onComplete: () => g.destroy() });
      shock(sc, f.x, f.y + 4, 80, 0x6a3a9a, { w: 5, dur: 520 });
      sparks(sc, f.x, f.y - 8, [0xff3a4a, 0x9b4dff, 0x2a0a3a], 20, { max: 240, life: 560, gravity: -80 });
      sc.floatText(f.x, f.y - 48, '😱 Страх', '#c890ff', 13);
      shake(sc, f, 170, 0.009);
      return true;
    },
    darkBurst(sc, f) {
      const c = casterOf(sc, f);
      heroAnim(sc, c, undefined, undefined, true); // поза умения, если нарисована
      const R = f.r || 130, k = Math.min(1, ((f.power || 1) - 1) / 4); // 0 — пусто, 1 — полный мрак
      if (c) afterimage(sc, c, 0x9b4dff, 0.7, 400);
      // Сбор тьмы к герою
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU, d = R * 0.8;
        const o = sc.add.circle(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d * 0.55, 5, i % 2 ? 0x9b4dff : 0x1a0a24, 0.9).setDepth(9861);
        sc.tweens.add({ targets: o, x: f.x, y: f.y - 6, scale: 0.3, duration: 200, ease: 'Quad.easeIn', onComplete: () => o.destroy() });
      }
      sc.time.delayedCall(200, () => {
        const fl = sc.add.ellipse(f.x, f.y, R * 2, R * 1.1, 0x12061c, 0.8).setDepth(829).setScale(0.15);
        sc.tweens.add({ targets: fl, scale: 1, alpha: 0, duration: 700, ease: 'Cubic.easeOut', onComplete: () => fl.destroy() });
        flash(sc, f.x, f.y - 8, 50 + 40 * k, 0xb04aff, 320);
        shock(sc, f.x, f.y + 2, R, 0x9b4dff, { w: 8, dur: 560 });
        shock(sc, f.x, f.y + 2, R * 0.7, 0xff3a4a, { w: 4, dur: 480, delay: 60 });
        shock(sc, f.x, f.y + 2, R * 1.15, 0x3a0a4a, { w: 3, dur: 700, delay: 120 });
        // Шипы тьмы и трещины земли
        const g = sc.add.graphics({ x: f.x, y: f.y }).setDepth(9857);
        const n = 10 + Math.round(6 * k);
        const spikes = Array.from({ length: n }, (_, i) => ({ a: (i / n) * TAU + Math.random() * 0.2, l: R * (0.55 + Math.random() * 0.45) }));
        sc.tweens.addCounter({ from: 0, to: 1, duration: 750, onUpdate: (tw) => {
          const t = tw.getValue(), grow = Math.min(1, t * 3), fade = t < 0.5 ? 1 : 1 - (t - 0.5) * 2;
          g.clear();
          for (const s of spikes) {
            const ex = Math.cos(s.a) * s.l * grow, ey = Math.sin(s.a) * s.l * grow * 0.55;
            const nx = -Math.sin(s.a) * 6, ny = Math.cos(s.a) * 6 * 0.55;
            g.fillStyle(0x1a0a24, 0.9 * fade).fillTriangle(nx, ny - 6, -nx, -ny - 6, ex, ey - 6);
            g.lineStyle(1.5, 0xb04aff, fade).lineBetween(0, -6, ex, ey - 6);
          }
        }, onComplete: () => g.destroy() });
        sparks(sc, f.x, f.y - 8, [0x9b4dff, 0xff3a4a, 0x1a0a24], 30 + Math.round(20 * k), { max: 300 + 120 * k, life: 650, gravity: -60 });
        shake(sc, f, 200 + 150 * k, 0.008 + 0.01 * k);
      });
      sc.floatText(f.x, f.y - 60, `💥 ×${(f.power || 1).toFixed(1)}`, '#d8a0ff', 17);
      return true;
    },
    darkSeal(sc, f) {
      heroAnim(sc, casterOf(sc, f), f.x, f.y);
      const { g, plane } = groundSign(sc, f.x, f.y + 4, 831);
      drawSeal(g, 30, 0xb04aff);
      g.setScale(2.4); plane.setAlpha(0);
      sc.tweens.add({ targets: g, scale: 1, rotation: Math.PI, duration: 380, ease: 'Cubic.easeOut' });
      sc.tweens.add({ targets: plane, alpha: 1, duration: 200 });
      sc.tweens.add({ targets: plane, alpha: 0, delay: 500, duration: 300, onComplete: () => plane.destroy() });
      const c = casterOf(sc, f);
      if (c) {
        face(c, f.x, f.y);
        const ln = sc.add.graphics().setDepth(9862).setBlendMode(Phaser.BlendModes.ADD);
        ln.lineStyle(6, 0x9b4dff, 0.35).lineBetween(c.c.x, c.c.y - 14, f.x, f.y - 8);
        ln.lineStyle(2, 0xe0c0ff, 1).lineBetween(c.c.x, c.c.y - 14, f.x, f.y - 8);
        sc.tweens.add({ targets: ln, alpha: 0, duration: 300, onComplete: () => ln.destroy() });
      }
      flash(sc, f.x, f.y - 8, 26, 0xb04aff, 280);
      sparks(sc, f.x, f.y - 8, [0xb04aff, 0xe0c0ff], 14, { max: 160 });
      sc.floatText(f.x, f.y - 44, '🔯 Печать тьмы', '#d8a0ff', 13);
      return true;
    },
    sealHeal(sc, f) {
      const c = casterOf(sc, f);
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * TAU, d = 60 + Math.random() * 30;
        const o = sc.add.circle(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d * 0.6 - 10, 4, i % 2 ? 0x7dff8a : 0xb04aff, 0.95).setDepth(9870).setBlendMode(Phaser.BlendModes.ADD);
        sc.tweens.add({ targets: o, x: c ? c.c.x : f.x, y: (c ? c.c.y : f.y) - 12, scale: 0.4, duration: 380 + i * 40, ease: 'Quad.easeIn', onComplete: () => o.destroy() });
      }
      sc.time.delayedCall(400, () => { shock(sc, c ? c.c.x : f.x, (c ? c.c.y : f.y) + 4, 34, 0x7dff8a, { w: 3 }); flash(sc, c ? c.c.x : f.x, (c ? c.c.y : f.y) - 10, 20, 0x7dff8a, 240, 0.6); });
      sc.floatText(f.x, f.y - 56, '🖤 Душа поглощена', '#c890ff', 13);
      return true;
    },
  };
  // Умения по нарисованным эффектам героя (ключ — id героя, затем id умения)
  const SHEET_SKILL = {
    sanguine: {
      bloodSpike(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(450, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.2);
        const sp = fxPlay(sc, 'sanguine', 'bolt', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.1, to: { x: f.x, y: f.y - 8 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'sanguine', 'bloodSpike', f.x, f.y - 16, { scale: 1.3 }); shake(sc, f, 140, 0.006); });
        return true;
      },
      bloodRitual(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'sanguine', 'bloodRitual', f.x, f.y - 16, { scale: (f.r || 120) / 36 });
        sc.time.delayedCall(300, () => fxPlay(sc, 'sanguine', 'aura', f.x, f.y, { scale: (f.r || 120) / 34 }));
        shake(sc, f, 180, 0.007);
        return true;
      },
      bloodBond(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        for (const [x, y] of f.pts || []) {
          const ang = Math.atan2(y - f.y, x - f.x), d = Math.hypot(x - f.x, y - f.y);
          fxPlay(sc, 'sanguine', 'bloodBond', (f.x + x) / 2, (f.y + y) / 2 - 12, { rot: ang, scale: Math.max(0.8, d / 60) });
          fxPlay(sc, 'sanguine', 'hit', x, y - 10, { scale: 0.8 });
        }
        return true;
      },
    },
    morvenKnight: {
      gloomStrike(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        sc.time.delayedCall(120, () => { fxPlay(sc, 'morvenKnight', 'gloomStrike', f.x, f.y - 22, { scale: 1.3 }); fxPlay(sc, 'morvenKnight', 'hit', f.x, f.y - 10, { scale: 1 }); shake(sc, f, 150, 0.007); });
        return true;
      },
      // Тёмная вспышка: сила — по накопленному мраку
      darkBurst(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        const R = f.r || 130, k = 1 + Math.min(1, ((f.power || 1) - 1) / 4) * 0.4;
        fxPlay(sc, 'morvenKnight', 'darkBurst', f.x, f.y - 16, { scale: (R / 60) * k });
        sc.time.delayedCall(150, () => fxPlay(sc, 'morvenKnight', 'aura', f.x, f.y, { scale: R / 60 }));
        shake(sc, f, 240, 0.011);
        return true;
      },
      darkSeal(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'morvenKnight', 'darkSeal', f.x, f.y - 10, { scale: 1.2 });
        return true;
      },
    },
    gideon: {
      // Тёмная молитва: сгусток летит к цели, на месте — проклятый круг
      darkPrayer(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = Math.min(420, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.2);
        const sp = fxPlay(sc, 'gideon', 'bolt', f.fx, f.fy - 16, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 0.9, to: { x: f.x, y: f.y - 10 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => fxPlay(sc, 'gideon', 'darkPrayer', f.x, f.y - 16, { scale: 1.3 }));
        return true;
      },
      sacrifice(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'gideon', 'sacrifice', f.x, f.y - 20, { scale: 1.3 });
        shake(sc, f, 180, 0.008);
        return true;
      },
      abyssWrath(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'gideon', 'abyssWrath', f.x, f.y - 24, { scale: (f.r || 110) / 50 });
        sc.time.delayedCall(150, () => fxPlay(sc, 'gideon', 'aura', f.x, f.y, { scale: (f.r || 110) / 55 }));
        shake(sc, f, 240, 0.011);
        return true;
      },
    },
    gardin: {
      carveRune(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'gardin', 'carveRune', f.x, f.y - 14, { scale: 1.1 });
        return true;
      },
      activateRunes(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'gardin', 'aura', f.x, f.y, { scale: 1.3, follow: c });
        return true;
      },
      // Взрыв каждой руны (приходит отдельным событием на её месте)
      runeBurst(sc, f) {
        fxPlay(sc, 'gardin', 'activateRunes', f.x, f.y - 18, { scale: (f.r || 90) / 50 });
        shake(sc, f, 160, 0.007);
        return true;
      },
      weaponRune(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'gardin', 'weaponRune', f.x, f.y - 22, { scale: 1.1, follow: c, dy: -22 });
        return true;
      },
    },
    leblanc: {
      // Двойник появляется там, где встал его клон
      decoy(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'leblanc', 'decoy', f.x, f.y - 24, { scale: 1.2 });
        return true;
      },
      mirage(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'leblanc', 'mirage', f.x, f.y - 20, { scale: (f.r || 160) / 70 });
        sc.time.delayedCall(150, () => fxPlay(sc, 'leblanc', 'aura', f.x, f.y, { scale: (f.r || 160) / 80 }));
        return true;
      },
      deceptionFlash(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'leblanc', 'deceptionFlash', f.x, f.y - 22, { scale: (f.r || 140) / 70 });
        shake(sc, f, 160, 0.007);
        return true;
      },
      illusionSwap(sc, f, c) {
        fxPlay(sc, 'leblanc', 'hit', f.x, f.y - 14, { scale: 0.9 });
        return true;
      },
    },
    brilda: {
      cutCrystal(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'brilda', 'cutCrystal', f.x, f.y - 20, { scale: 1.1, follow: c, dy: -20 });
        return true;
      },
      // Кристальный залп: поток осколков от героини к цели
      crystalVolley(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const d = Math.hypot(f.x - f.fx, f.y - f.fy), k = Math.min(1.5, 0.9 + ((f.cr && f.cr.length) || 1) * 0.12);
        const sp = fxPlay(sc, 'brilda', 'crystalVolley', f.fx, f.fy - 16, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), origin: [0, 0.5], flipY: f.x < f.fx });
        if (sp) sp.setScale(Math.max(1, d / 66), k);
        sc.time.delayedCall(220, () => { fxPlay(sc, 'brilda', 'hit', f.x, f.y - 10, { scale: k }); shake(sc, f, 120, 0.005); });
        return true;
      },
      crystalBarrier(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'brilda', 'crystalBarrier', f.x, f.y - 18, { scale: 1.1, follow: c, dy: -18 });
        sc.time.delayedCall(300, () => fxPlay(sc, 'brilda', 'aura', f.x, f.y, { scale: 1.2, follow: c }));
        return true;
      },
    },
    wugazh: {
      // Хлыст корней: лоза тянется от тролля к цели
      rootLash(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const d = Math.hypot(f.x - f.fx, f.y - f.fy);
        const sp = fxPlay(sc, 'wugazh', 'rootLash', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), origin: [0, 0.5], flipY: f.x < f.fx });
        if (sp) sp.setScale(Math.max(1, d / 66), 1.1);
        sc.time.delayedCall(200, () => fxPlay(sc, 'wugazh', 'hit', f.x, f.y - 10, { scale: 1 }));
        return true;
      },
      rootDown(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'wugazh', 'rootDown', f.x, f.y - 14, { scale: (f.r || 110) / 50 });
        sc.time.delayedCall(200, () => fxPlay(sc, 'wugazh', 'aura', f.x, f.y, { scale: (f.r || 110) / 50, follow: c }));
        shake(sc, f, 180, 0.008);
        return true;
      },
      bloom(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'wugazh', 'bloom', f.x, f.y - 18, { scale: 1.6 });
        sc.time.delayedCall(150, () => fxPlay(sc, 'wugazh', 'aura', f.x, f.y, { scale: (f.r || 180) / 70 }));
        return true;
      },
    },
    medea: {
      // Взгляд горгоны: конус окаменения вперёд (остриё у героини)
      gorgonGaze(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const sp = fxPlay(sc, 'medea', 'gorgonGaze', f.x + f.dx * 12, f.y - 16, { rot: Math.atan2(f.dy, f.dx) + Math.PI, origin: [1, 0.5], flipY: f.dx < 0 });
        if (sp) sp.setScale(200 / 70, 1.6);
        shake(sc, f, 140, 0.005);
        return true;
      },
      // Змеиный рой: змеи летят к каждой цели
      snakeSwarm(sc, f, c) {
        const pts = f.pts || [];
        if (pts[0]) heroAnim(sc, c, pts[0][0], pts[0][1]);
        pts.forEach(([x, y], i) => sc.time.delayedCall(i * 80, () => {
          const sp = fxPlay(sc, 'medea', 'snakeSwarm', f.fx, f.fy - 14, { rot: Math.atan2(y - f.fy, x - f.fx), flipY: x < f.fx, scale: 0.9, to: { x, y: y - 10 }, dur: 360 });
          sc.time.delayedCall(360, () => fxPlay(sc, 'medea', 'hit', x, y - 10, { scale: 0.8 }));
        }));
        return true;
      },
      // Каменный взрыв: окаменевшие монстры разлетаются шипами
      stoneBurst(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'medea', 'aura', f.x, f.y, { scale: 2 });
        (f.pts || []).forEach(([x, y], i) => sc.time.delayedCall(100 + i * 70, () => fxPlay(sc, 'medea', 'stoneBurst', x, y - 18, { scale: 1.2 })));
        shake(sc, f, 200, 0.009);
        return true;
      },
    },
    torden: {
      stoneSpike(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        sc.time.delayedCall(140, () => { fxPlay(sc, 'torden', 'stoneSpike', f.x, f.y - 20, { scale: 1.3 }); shake(sc, f, 150, 0.007); });
        return true;
      },
      // Разлом: трещина бежит вперёд по земле
      rift(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const sp = fxPlay(sc, 'torden', 'rift', f.x + f.dx * 16, f.y, { rot: Math.atan2(f.dy, f.dx), origin: [0, 0.5], flipY: f.dx < 0 });
        if (sp) sp.setScale((f.len || 220) / 70, 1.1);
        shake(sc, f, 220, 0.01);
        return true;
      },
      earthGrip(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'torden', 'earthGrip', f.x, f.y - 12, { scale: (f.r || 120) / 55 });
        sc.time.delayedCall(200, () => fxPlay(sc, 'torden', 'aura', f.x, f.y, { scale: (f.r || 120) / 60 }));
        return true;
      },
    },
    caldero: {
      lavaStrike(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        sc.time.delayedCall(140, () => { fxPlay(sc, 'caldero', 'lavaStrike', f.x, f.y - 18, { scale: 1.2 }); fxPlay(sc, 'caldero', 'hit', f.x, f.y - 10, { scale: 1.1 }); shake(sc, f, 160, 0.008); });
        return true;
      },
      eruption(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        sc.time.delayedCall(160, () => { fxPlay(sc, 'caldero', 'eruption', f.x, f.y - 18, { scale: (f.r || 120) / 60 }); fxPlay(sc, 'caldero', 'aura', f.x, f.y, { scale: (f.r || 120) / 60 }); shake(sc, f, 260, 0.012); });
        return true;
      },
      // Пепельная броня: каменная корка смыкается вокруг голема
      ashArmor(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'caldero', 'ashArmor', f.x, f.y - 18, { scale: 1.1, follow: c, dy: -18, solid: true });
        return true;
      },
    },
    flare: {
      // Смена формы: огненный вихрь вокруг; лавина — крупнее
      flameShift(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        const k = f.form === 'avalanche' ? 1.3 : f.form === 'spark' ? 0.85 : 1;
        fxPlay(sc, 'flare', 'flameShift', f.x, f.y - 22, { scale: 1.3 * k, follow: c, dy: -22 });
        return true;
      },
      // Огненный всполох: искра — быстрый шар, костёр — взрыв у цели, лавина — огненный поток вперёд
      flameBurst(sc, f, c) {
        if (f.form === 'avalanche' || f.form === 'lava') {
          heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
          const sp = fxPlay(sc, 'flare', 'flameBurst', f.x + f.dx * 20, f.y - 14, { rot: Math.atan2(f.dy, f.dx), origin: [0, 0.5], flipY: f.dx < 0, scale: 1 });
          if (sp) sp.setScale((f.len || 220) / 70, 1.2);
          shake(sc, f, 160, 0.007);
          return true;
        }
        heroAnim(sc, c, f.x, f.y);
        const dur = Math.min(420, Math.hypot(f.x - f.fx, f.y - f.fy) * (f.form === 'spark' ? 0.8 : 1.2));
        const sp = fxPlay(sc, 'flare', 'bolt', f.fx, f.fy - 16, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: f.form === 'spark' ? 0.8 : 1.1, to: { x: f.x, y: f.y - 10 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => {
          fxPlay(sc, 'flare', 'hit', f.x, f.y - 10, { scale: f.r ? 1.4 : 0.9 });
          if (f.r) { fxPlay(sc, 'flare', 'aura', f.x, f.y, { scale: f.r / 50 }); shake(sc, f, 140, 0.006); }
        });
        return true;
      },
      incinerate(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'flare', 'incinerate', f.x, f.y - 24, { scale: (f.r || 140) / 70 });
        sc.time.delayedCall(150, () => fxPlay(sc, 'flare', 'aura', f.x, f.y, { scale: (f.r || 140) / 80 }));
        shake(sc, f, 240, 0.011);
        return true;
      },
    },
    itilior: {
      // Ледяная стрела: копьё льда летит к цели
      iceArrow(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(450, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.2);
        const sp = fxPlay(sc, 'itilior', 'iceArrow', f.fx, f.fy - 16, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.1, to: { x: f.x, y: f.y - 10 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'itilior', 'hit', f.x, f.y - 10, { scale: 1.1 }); shake(sc, f, 100, 0.004); });
        return true;
      },
      // Ледяная стена: три глыбы вдоль стены
      iceWall(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        // стена встаёт поперёк направления от героя к точке
        const ang = c ? Math.atan2(f.y - c.c.y, f.x - c.c.x) + Math.PI / 2 : Math.PI / 2;
        for (let k = -1; k <= 1; k++) fxPlay(sc, 'itilior', 'iceWall', f.x + Math.cos(ang) * 52 * k, f.y + Math.sin(ang) * 52 * k - 22, { scale: 1.2, solid: true });
        return true;
      },
      frostBlast(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'itilior', 'frostBlast', f.x, f.y - 20, { scale: (f.r || 130) / 80 });
        sc.time.delayedCall(150, () => fxPlay(sc, 'itilior', 'aura', f.x, f.y, { scale: (f.r || 130) / 95 }));
        shake(sc, f, 200, 0.009);
        return true;
      },
    },
    galatea: {
      // Песнь сирены: ноты над героиней и кольцо ракушек; очарованные монстры получают вспышку
      sirenSong(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'galatea', 'sirenSong', f.x, f.y - 34, { scale: 1.3, follow: c, dy: -34 });
        fxPlay(sc, 'galatea', 'aura', f.x, f.y, { scale: (f.r || 200) / 100 });
        for (const id of f.ids || []) { const m = sc.monsters && sc.monsters.get(id); if (m) fxPlay(sc, 'galatea', 'hit', m.c.x, m.c.y - 14, { scale: 0.6 }); }
        return true;
      },
      // Волна звука: круги расходятся вокруг
      soundWave(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'galatea', 'soundWave', f.x, f.y, { scale: (f.r || 140) / 58 });
        shake(sc, f, 160, 0.007);
        return true;
      },
      // Призыв утопленников: водяные фигуры поднимаются вокруг
      drownedCall(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        const n = Math.max(1, Math.min(3, f.n || 1));
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.6; sc.time.delayedCall(i * 140, () => fxPlay(sc, 'galatea', 'drownedCall', f.x + Math.cos(a) * 40, f.y + Math.sin(a) * 24 - 24, { scale: 1.1 })); }
        return true;
      },
    },
    voldan: {
      deepWave(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const len = f.len || 200;
        const sp = fxPlay(sc, 'voldan', 'deepWave', f.x + f.dx * 20, f.y - 14, { scale: 1.4, flipX: f.dx < 0, to: { x: f.x + f.dx * len, y: f.y + f.dy * len - 14 }, dur: 450 });
        if (sp) sp.anims.msPerFrame = 75;
        shake(sc, f, 150, 0.006);
        return true;
      },
      // Создать глубину: фонтан и водоворот там, где разлилась вода
      createDeep(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'voldan', 'createDeep', f.x, f.y - 18, { scale: (f.r || 100) / 64 });
        sc.time.delayedCall(250, () => fxPlay(sc, 'voldan', 'aura', f.x, f.y, { scale: (f.r || 100) / 44 }));
        return true;
      },
      // Зов морских духов: водяные кони поднимаются там, где появились духи
      seaSpirits(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        const pts = f.pts && f.pts.length ? f.pts : [[f.x, f.y]];
        pts.forEach(([x, y], i) => sc.time.delayedCall(i * 120, () => fxPlay(sc, 'voldan', 'seaSpirits', x, y - 22, { scale: 1.2 })));
        return true;
      },
    },
    elnaeris: {
      // Сбор душ: души слетаются к проводнице с мест гибели
      gatherSouls(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'elnaeris', 'gatherSouls', f.x, f.y - 22, { scale: 1.3, follow: c, dy: -22 });
        (f.pts || []).forEach(([x, y], i) => sc.time.delayedCall(i * 60, () => fxPlay(sc, 'elnaeris', 'bolt', x, y - 14, { scale: 0.6, rot: Math.atan2(f.y - y, f.x - x), flipY: f.x < x, to: { x: f.x, y: f.y - 18 }, dur: 380 })));
        return true;
      },
      // Волна душ: поток призраков вперёд
      soulWave(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const len = f.len || 200, k = Math.min(1.5, 1 + (f.spend || 3) / 20);
        const sp = fxPlay(sc, 'elnaeris', 'soulWave', f.x + f.dx * 20, f.y - 14, { scale: 1.3 * k, flipX: f.dx < 0, to: { x: f.x + f.dx * len, y: f.y + f.dy * len - 14 }, dur: 450 });
        if (sp) sp.anims.msPerFrame = 75;
        shake(sc, f, 150, 0.006);
        return true;
      },
      // Зов проводницы: жнец появляется там, где встал дух-помощник
      guideCall(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'elnaeris', 'guideCall', f.x, f.y - 26, { scale: 1.4 });
        fxPlay(sc, 'elnaeris', 'aura', f.x, f.y, { scale: 1.2 });
        return true;
      },
    },
    blaze: {
      // Огненный шар: летит к цели, на месте — вспышка и кольцо огня
      blazeBall(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(500, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.3);
        const sp = fxPlay(sc, 'blaze', 'blazeBall', f.fx, f.fy - 16, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.1, to: { x: f.x, y: f.y - 10 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'blaze', 'hit', f.x, f.y - 10, { scale: 1.3 }); fxPlay(sc, 'blaze', 'aura', f.x, f.y, { scale: 0.9 }); shake(sc, f, 120, 0.005); });
        return true;
      },
      // Волна пламени: катится вперёд
      flameWave(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const sp = fxPlay(sc, 'blaze', 'flameWave', f.x + f.dx * 20, f.y - 14, { scale: 1.3, flipX: f.dx < 0, to: { x: f.x + f.dx * 150, y: f.y + f.dy * 150 - 14 }, dur: 400 });
        if (sp) sp.anims.msPerFrame = 70;
        shake(sc, f, 140, 0.006);
        return true;
      },
      // Вспышка: взрыв жара вокруг, сила — по накопленному жару
      flashover(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        const k = Math.min(1.6, 1 + ((f.power || 1) - 1) / 6);
        fxPlay(sc, 'blaze', 'flashover', f.x, f.y - 24, { scale: ((f.r || 120) / 64) * k });
        sc.time.delayedCall(150, () => fxPlay(sc, 'blaze', 'aura', f.x, f.y, { scale: ((f.r || 120) / 44) * k }));
        shake(sc, f, 220, 0.01);
        return true;
      },
    },
    sirocco: {
      // Песчаный вихрь: смерч у цели и песчаное кольцо зоны
      sandVortex(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'sirocco', 'sandVortex', f.x, f.y - 30, { scale: 1.4, solid: true });
        fxPlay(sc, 'sirocco', 'aura', f.x, f.y, { scale: (f.r || 80) / 30 });
        return true;
      },
      // Волна бархана: стена песка катится вперёд
      duneWave(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const len = f.len || 190;
        const sp = fxPlay(sc, 'sirocco', 'duneWave', f.x + f.dx * 20, f.y - 14, { scale: 1.3, flipX: f.dx < 0, solid: true, to: { x: f.x + f.dx * len, y: f.y + f.dy * len - 14 }, dur: 420 });
        if (sp) sp.anims.msPerFrame = 70;
        shake(sc, f, 160, 0.006);
        return true;
      },
      // Дыхание пустыни: песчаные шипы в каждой своей зоне
      desertBreath(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        (f.zones || []).forEach(([x, y], i) => sc.time.delayedCall(i * 90, () => fxPlay(sc, 'sirocco', 'desertBreath', x, y - 22, { scale: 1.5, solid: true })));
        return true;
      },
    },
    selena: {
      // Лунный луч: от посоха к цели, растянут на всё расстояние
      moonBeam(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const fx0 = f.fx, fy0 = f.fy - 18, d = Math.hypot(f.x - fx0, f.y - 10 - fy0);
        sc.time.delayedCall(120, () => {
          const sp = fxPlay(sc, 'selena', 'moonBeam', fx0, fy0, { rot: Math.atan2(f.y - 10 - fy0, f.x - fx0), origin: [0, 0.5], flipY: f.x < fx0 });
          if (sp) sp.setScale(Math.max(1, d / 66), 1.1);
          sc.time.delayedCall(150, () => fxPlay(sc, 'selena', 'hit', f.x, f.y - 10, { scale: f.ph === 'full' ? 1.3 : 1 }));
        });
        return true;
      },
      phaseShift(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'selena', 'phaseShift', f.x, f.y - 52, { scale: 0.9, follow: c, dy: -52 });
        return true;
      },
      // Лунный покров: купол над героиней и кольца под союзниками
      moonVeil(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'selena', 'moonVeil', f.x, f.y - 20, { scale: 1.8 });
        for (const id of f.ids || []) { const o = sc.players.get(id); if (o && o !== c) fxPlay(sc, 'selena', 'aura', o.c.x, o.c.y, { scale: 0.9, follow: o }); }
        sc.time.delayedCall(300, () => fxPlay(sc, 'selena', 'aura', f.x, f.y, { scale: 1.3, follow: c }));
        return true;
      },
    },
    emet: {
      // Каменный кулак: удар по цели и шипы из земли
      stoneFist(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        sc.time.delayedCall(140, () => { fxPlay(sc, 'emet', 'stoneFist', f.x, f.y - 22, { scale: 1.3, solid: true }); fxPlay(sc, 'emet', 'hit', f.x, f.y - 10, { scale: 1.1 }); shake(sc, f, 160, 0.008); });
        return true;
      },
      // Землетрясение: трещины кольцом вокруг голема
      golemQuake(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        sc.time.delayedCall(180, () => { fxPlay(sc, 'emet', 'golemQuake', f.x, f.y, { scale: (f.r || 120) / 30, solid: true }); shake(sc, f, 260, 0.012); });
        return true;
      },
      // Каменная броня: камни смыкаются в сферу, затем остаётся мерцающее кольцо
      stoneArmor(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'emet', 'stoneArmor', f.x, f.y - 18, { scale: 1.2, follow: c, dy: -18, solid: true });
        sc.time.delayedCall(400, () => fxPlay(sc, 'emet', 'aura', f.x, f.y - 4, { scale: 1.3, follow: c, dy: -4 }));
        return true;
      },
    },
    zefira: {
      // Дыхание дракона: поток активного аспекта конусом вперёд (кадры растут слева направо)
      dragonBreath(sc, f, c) {
        heroAnim(sc, c, f.x + f.dx * 60, f.y + f.dy * 60);
        const ang = Math.atan2(f.dy, f.dx), row = 'breath_' + (f.asp || 'fire');
        sc.time.delayedCall(90, () => {
          const sp = fxPlay(sc, 'zefira', row, f.x + f.dx * 10, f.y - 14 + f.dy * 10, { rot: ang, scale: 1.9, origin: [0, 0.5], flipY: f.dx < 0 });
          if (sp) sp.anims.msPerFrame = 75;
          (f.pts || []).forEach(([x, y], i) => sc.time.delayedCall(120 + i * 40, () => fxPlay(sc, 'zefira', 'hit', x, y - 10, { scale: 0.7 })));
        });
        shake(sc, f, 140, 0.005);
        return true;
      },
      // Взлёт: раскрытые огненные крылья за спиной
      takeFlight(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'zefira', 'takeFlight', f.x, f.y - 26, { scale: 1.7, follow: c, dy: -26 });
        return true;
      },
      // Падение на цель: огненный столб и волна
      dragonDive(sc, f, c) {
        fxPlay(sc, 'zefira', 'dragonDive', f.x, f.y - 30, { scale: (f.r || 95) / 30 });
        fxPlay(sc, 'zefira', 'hit', f.x, f.y - 8, { scale: 1.4 });
        shake(sc, f, 200, 0.01);
        if (f.from === sc.myId && sc.me) { sc.me.x = f.x; sc.me.y = f.y + 4; }
        return true;
      },
      beastMight(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'zefira', 'beastMight', f.x, f.y - 6, { scale: 1.5, follow: c, dy: -6 });
        return true;
      },
    },
    talmira: {
      // Небесное копьё: летит к цели и бьёт столбом света
      heavenSpear(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(450, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.2);
        const sp = sc.add.sprite(f.fx, f.fy - 16, 'fx_talmira', 2 * 6).setDepth(9100).setBlendMode(Phaser.BlendModes.ADD).setScale(0.9).setRotation(Math.atan2(f.y - f.fy, f.x - f.fx) + Math.PI / 2);
        sc.tweens.add({ targets: sp, x: f.x, y: f.y - 10, duration: dur, ease: 'Quad.easeIn', onComplete: () => sp.destroy() });
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'talmira', 'heavenSpear', f.x, f.y - 20, { scale: 1.3 }); fxPlay(sc, 'talmira', 'hit', f.x, f.y - 10, { scale: 1.1 }); shake(sc, f, 150, 0.007); });
        return true;
      },
      takeFlight(sc, f, c) {
        if (f.quiet) { fxPlay(sc, 'talmira', 'aura', f.x, f.y, { scale: 1 }); return true; }
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'talmira', 'takeFlight', f.x, f.y - 22, { scale: 1.5, follow: c, dy: -22 });
        return true;
      },
      valkyrieCry(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'talmira', 'valkyrieCry', f.x, f.y - 16, { scale: 1.8 });
        sc.time.delayedCall(300, () => fxPlay(sc, 'talmira', 'aura', f.x, f.y, { scale: (f.r || 200) / 50 }));
        shock(sc, f.x, f.y + 4, f.r || 200, 0xffd36a, { w: 5, dur: 700 });
        shake(sc, f, 220, 0.009);
        return true;
      },
    },
    ingrid: {
      buildTurret(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'ingrid', 'buildTurret', f.x, f.y - 16, { scale: 1.1 });
        return true;
      },
      bomb(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(600, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.6);
        // летящая бомба — первый кадр ряда, по дуге
        const b = sc.add.sprite(f.fx, f.fy - 16, 'fx_ingrid', 3 * 6).setDepth(9100).setScale(0.6);
        sc.tweens.add({ targets: b, x: f.x, duration: dur });
        sc.tweens.add({ targets: b, y: { from: f.fy - 16, to: f.y - 8 }, duration: dur, ease: (t) => t - Math.sin(t * Math.PI) * 0.9, onComplete: () => b.destroy() });
        sc.tweens.add({ targets: b, rotation: 6, duration: dur });
        sc.time.delayedCall(dur, () => {
          const sp = fxPlay(sc, 'ingrid', 'bomb', f.x, f.y - 16, { scale: (f.r || 80) / 30, solid: true });
          if (sp) sp.setFrame(3 * 6 + 1);
          fxPlay(sc, 'ingrid', 'hit', f.x, f.y - 12, { scale: 1.4 });
          shock(sc, f.x, f.y + 4, f.r || 80, 0xff8a2a, { w: 5 }); shake(sc, f, 220, 0.01);
        });
        return true;
      },
      overclock(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'ingrid', 'aura', f.x, f.y - 14, { scale: 1.3, follow: c, dy: -14 });
        for (const id of f.ids || []) { const t = sc.pets.get(id); if (t) fxPlay(sc, 'ingrid', 'buildTurret', t.c.x, t.c.y - 14, { scale: 0.9 }); }
        return true;
      },
    },
    tibor: {
      elixir(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'tibor', 'elixir_' + (f.poisoned ? 'poison' : f.potion || 'thunder'), c.c.x, c.c.y - 34, { scale: 0.9, follow: c, dy: -34 });
        if (!f.poisoned) sc.time.delayedCall(250, () => fxPlay(sc, 'tibor', 'aura', c.c.x, c.c.y - 4, { scale: 0.9, follow: c, dy: -4 }));
        return false; // подпись эликсира — общий обработчик
      },
      witcherSign(sc, f, c) {
        const sign = f.sign || 'igni';
        if (sign === 'quen') { heroAnim(sc, c, undefined, undefined, true); fxPlay(sc, 'tibor', 'sign_quen', f.x, f.y - 14, { scale: 1.3, follow: c, dy: -14 }); return true; }
        const dx = f.dx || 1, dy = f.dy || 0;
        heroAnim(sc, c, f.x + dx * 40, f.y + dy * 40);
        fxPlay(sc, 'tibor', 'sign_' + sign, f.x + dx * 50, f.y + dy * 50 - 12, { scale: 1.5, rot: sign === 'igni' ? Math.atan2(dy, dx) : 0 });
        shock(sc, f.x + dx * 40, f.y + dy * 40 + 4, 60, sign === 'igni' ? 0xff7a2a : 0x8ad3ff, { w: 4 });
        shake(sc, f, 140, 0.006);
        return true;
      },
      bloodWhirl(sc, f, c) {
        heroAnim(sc, c, c.c.x, c.c.y + 20);
        fxPlay(sc, 'tibor', 'bloodWhirl', c.c.x, c.c.y - 10, { scale: (f.r || 90) / 40, repeat: 1, follow: c, dy: -10 });
        shake(sc, f, 160, 0.006);
        return true;
      },
    },
    ilyria: {
      // Каждый снаряд «Залпа арканы» — нарисованный сгусток
      arcaneMissile(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = Math.min(420, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.2);
        const sp = fxPlay(sc, 'ilyria', 'bolt', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 0.9, to: { x: f.x, y: f.y - 8 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => fxPlay(sc, 'ilyria', 'hit', f.x, f.y - 10, { scale: 0.8 }));
        return true;
      },
      iceGrip(sc, f, c) {
        fxPlay(sc, 'ilyria', 'iceGrip', f.x, f.y - 16, { scale: (f.r || 90) / 32 });
        shake(sc, f, 150, 0.006);
        return true;
      },
      magicBarrier(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'ilyria', 'magicBarrier', f.x, f.y - 14, { scale: 1.3, follow: c, dy: -14 });
        sc.time.delayedCall(300, () => fxPlay(sc, 'ilyria', 'aura', f.x, f.y - 4, { scale: 1, follow: c, dy: -4 }));
        return true;
      },
    },
    faelin: {
      starShot(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(500, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.2);
        const sp = fxPlay(sc, 'faelin', 'bolt', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.3, to: { x: f.x, y: f.y - 8 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'faelin', 'starShot', f.x, f.y - 10, { scale: 1.3 }); shake(sc, f, 130, 0.006); });
        return true;
      },
      lightHail(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'faelin', 'lightHail', f.x, f.y - 16, { scale: (f.r || 100) / 34 });
        for (let i = 0; i < 5; i++) sc.time.delayedCall(120 + i * 110, () => fxPlay(sc, 'faelin', 'hit', f.x + (Math.random() - 0.5) * (f.r || 100), f.y + (Math.random() - 0.5) * (f.r || 100) * 0.6 - 8, { scale: 0.7 }));
        shake(sc, f, 160, 0.006);
        return true;
      },
      windLight(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'faelin', 'windLight', f.x, f.y - 18, { scale: 1.5 });
        for (const id of f.ids || []) { const e = sc.players.get(id); if (e && e !== c) fxPlay(sc, 'faelin', 'aura', e.c.x, e.c.y - 4, { scale: 0.9, follow: e, dy: -4 }); }
        sc.time.delayedCall(250, () => fxPlay(sc, 'faelin', 'aura', f.x, f.y - 4, { scale: 1.1, follow: c, dy: -4 }));
        return true;
      },
    },
    orion: {
      raiseCorpse(sc, f, c) {
        if (!f.auto) heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'orion', 'raiseCorpse', f.x, f.y - 20, { scale: 1.3, solid: true });
        if (!f.auto) fxPlay(sc, 'orion', 'ritual', c.c.x, c.c.y - 14, { scale: 1, follow: c, dy: -14 });
        return true;
      },
      darkArrow(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(500, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.3);
        const sp = fxPlay(sc, 'orion', 'darkArrow', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.2, to: { x: f.x, y: f.y - 8 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'orion', 'hit', f.x, f.y - 10, { scale: 1.2 }); shake(sc, f, 120, 0.005); });
        return true;
      },
      soulDevour(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'orion', 'soulDevour', f.x, f.y - 14, { scale: (f.r || 150) / 40 });
        for (const id of f.ids || []) { const m = sc.monsters.get(id); if (m) fxPlay(sc, 'orion', 'hit', m.c.x, m.c.y - 10, { scale: 0.8 }); }
        sc.time.delayedCall(350, () => fxPlay(sc, 'orion', 'aura', f.x, f.y, { scale: 1.2 }));
        shake(sc, f, 180, 0.007);
        return true;
      },
    },
    giacomo: {
      songSwap(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'giacomo', 'songSwap', f.x, f.y - 14, { scale: 1.3, follow: c, dy: -14 });
        return false; // название песни — общий обработчик
      },
      resonantChord(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'giacomo', 'resonantChord', f.x, f.y - 12, { scale: (f.r || 120) / 36 });
        shock(sc, f.x, f.y + 4, f.r || 120, 0xffc860, { w: 4, dur: 600 });
        shake(sc, f, 150, 0.006);
        return true;
      },
      ovation(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'giacomo', 'ovation', f.x, f.y - 16, { scale: 1.6 });
        for (const id of f.ids || []) { const e = sc.players.get(id); if (e && e !== c) fxPlay(sc, 'giacomo', 'aura', e.c.x, e.c.y - 4, { scale: 0.9, follow: e, dy: -4 }); }
        sc.floatText(f.x, f.y - 56, '👏 Овация!', '#ffd36a', 14);
        return true;
      },
    },
    justina: {
      healingPrayer(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'justina', 'healingPrayer', f.x, f.y - 18, { scale: (f.r || 130) / 40 });
        sc.time.delayedCall(250, () => fxPlay(sc, 'justina', 'aura', f.x, f.y, { scale: (f.r || 130) / 36 }));
        return true;
      },
      banishDarkness(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'justina', 'banishDarkness', f.x, f.y - 16, { scale: (f.r || 90) / 32 });
        shock(sc, f.x, f.y + 4, f.r || 90, 0xffe08a, { w: 5, dur: 600 });
        shake(sc, f, 180, 0.007);
        return true;
      },
      blessing(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'justina', 'blessing', f.x, f.y - 18, { scale: (f.r || 140) / 40 });
        for (const id of f.ids || []) { const e = sc.players.get(id); if (e && e !== c) fxPlay(sc, 'justina', 'faith', e.c.x, e.c.y - 16, { scale: 0.9, follow: e, dy: -16 }); }
        return true;
      },
      faithPower(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'justina', 'faith', f.x, f.y - 18, { scale: 1.4, follow: c, dy: -18 });
        return true;
      },
    },
    valerian: {
      holyVow(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'valerian', 'holyVow', f.x, f.y - 10, { scale: 1.2, follow: c, dy: -10 });
        return false; // подпись обета — общий обработчик
      },
      heavenStrike(sc, f, c) {
        heroAnim(sc, c, f.x, f.y) || lunge(sc, c, f.x - c.c.x, f.y - c.c.y, 12, 90);
        fxPlay(sc, 'valerian', 'heavenStrike', f.x, f.y - 22, { scale: f.vow === 'retribution' ? 1.6 : 1.3 });
        sc.time.delayedCall(150, () => { fxPlay(sc, 'valerian', 'hit', f.x, f.y - 10, { scale: 1.2 }); shake(sc, f, 150, 0.006); });
        return true;
      },
      holyAuraCast(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'valerian', 'holyAuraCast', f.x, f.y - 18, { scale: (f.r || 120) / 38 });
        sc.time.delayedCall(300, () => fxPlay(sc, 'valerian', 'aura', f.x, f.y, { scale: (f.r || 120) / 34 }));
        shake(sc, f, 160, 0.006);
        return true;
      },
    },
    aurelius: {
      elementSwap(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'aurelius', 'aura_' + (f.el || 'fire'), f.x, f.y - 4, { scale: 1.2, follow: c, dy: -4 });
        return false; // подпись стихии и бафф рисует общий обработчик
      },
      elementBolt(sc, f, c) {
        const el = f.el || 'fire';
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(500, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.3);
        const sp = fxPlay(sc, 'aurelius', 'bolt_' + el, f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.3, to: { x: f.x, y: f.y - 8 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => {
          (f.pts && f.pts.length ? f.pts : [[f.x, f.y]]).forEach(([x, y], i) => sc.time.delayedCall(i * 90, () => fxPlay(sc, 'aurelius', 'hit_' + el, x, y - 12, { scale: 1.1 })));
          shake(sc, f, 120, 0.005);
        });
        return true;
      },
      elementStorm(sc, f, c) {
        const el = f.el || 'fire';
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'aurelius', 'storm_' + el, f.x, f.y - 18, { scale: (f.r || 110) / 34 });
        shock(sc, f.x, f.y + 4, f.r || 110, { fire: 0xff7a2a, ice: 0x8ad3ff, lightning: 0xb07aff, earth: 0xc0a060 }[el], { w: 5, dur: 650 });
        shake(sc, f, 220, 0.009);
        return true;
      },
    },
    taliesin: {
      // Перевоплощение: дух друида оборачивается волком (или обратно)
      shapeshift(sc, f, c) {
        fxPlay(sc, 'taliesin', 'shapeshift', f.x, f.y - 16, { scale: 1.3, flipX: f.form !== 'beast' });
        sc.floatText(f.x, f.y - 50, f.form === 'beast' ? '🐺 Облик зверя!' : '🧙 Облик друида', f.form === 'beast' ? '#ffb070' : '#9aff9a', 14);
        shake(sc, f, 120, 0.004);
        return true;
      },
      feralCharge(sc, f, c) {
        const ang = Math.atan2(f.y - f.fy, f.x - f.fx);
        fxPlay(sc, 'taliesin', 'feralCharge', (f.fx + f.x) / 2, (f.fy + f.y) / 2 - 12, { scale: Math.max(1.2, Math.hypot(f.x - f.fx, f.y - f.fy) / 55), flipX: f.x < f.fx, solid: true });
        sc.time.delayedCall(180, () => { fxPlay(sc, 'taliesin', 'hit', f.x, f.y - 10, { scale: 1.3 }); shock(sc, f.x, f.y + 4, f.r || 100, 0xc08040, { w: 4 }); shake(sc, f, 180, 0.008); });
        sc.floatText(f.x, f.y - 50, 'РРРАУ!', '#ffb070', 15);
        if (f.from === sc.myId && sc.me) { sc.me.x = f.x; sc.me.y = f.y; }
        return true;
      },
      forestBlessing(sc, f, c) {
        fxPlay(sc, 'taliesin', 'forestBlessing', f.x, f.y - 18, { scale: 1.5 });
        fxPlay(sc, 'taliesin', 'aura', f.x, f.y - 4, { scale: (f.r || 120) / 50 });
        return true;
      },
      naturesThorns(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'taliesin', 'naturesThorns', f.x, f.y - 14, { scale: (f.r || 70) / 30 });
        return true;
      },
      feralThirst(sc, f, c) {
        fxPlay(sc, 'taliesin', 'aura', f.x, f.y - 4, { scale: 1.1, follow: c, dy: -4 });
        sc.floatText(f.x, f.y - 50, '🩸 Жажда зверя', '#ff7a5a', 13);
        return true;
      },
    },
    nimue: {
      naturesThorns(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'nimue', 'naturesThorns', f.x, f.y - 16, { scale: (f.r || 70) / 30, solid: true });
        shake(sc, f, 130, 0.005);
        return true;
      },
      forestBlessing(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'nimue', 'forestBlessing', f.x, f.y - 12, { scale: (f.r || 120) / 40 });
        fxPlay(sc, 'nimue', 'aura', f.x, f.y - 4, { scale: 1, follow: c, dy: -4 });
        return true;
      },
      forestWrath(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'nimue', 'forestWrath', f.x, f.y - 24, { scale: 1.8, solid: true });
        sc.time.delayedCall(200, () => fxPlay(sc, 'nimue', 'aura', f.x, f.y - 4, { scale: 1.3 }));
        sc.floatText(f.x, f.y - 66, '🧚 Гнев леса!', '#9fff7a', 14);
        shake(sc, f, 200, 0.007);
        return true;
      },
    },
    zukra: {
      darkFlame(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const dur = f.flight || Math.min(500, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.4);
        const sp = fxPlay(sc, 'zukra', 'bolt', f.fx, f.fy - 14, { rot: Math.atan2(f.y - f.fy, f.x - f.fx), scale: 1.1, to: { x: f.x, y: f.y - 8 }, dur, flipY: f.x < f.fx });
        if (sp) sp.anims.msPerFrame = dur / 6;
        sc.time.delayedCall(dur, () => { fxPlay(sc, 'zukra', 'darkFlame', f.x, f.y - 16, { scale: (f.r || 70) / 30 }); shake(sc, f, 150, 0.006); });
        return true;
      },
      spiritPact(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'zukra', 'pact_' + (f.pact || 'fury'), c.c.x, c.c.y - 22, { scale: 1.5, solid: true, follow: c, dy: -22, depth: 9000 });
        fxPlay(sc, 'zukra', 'aura', f.x, f.y - 4, { scale: 1.1, follow: c, dy: -4 });
        sc.floatText(f.x, f.y - 60, { fury: '😈 Демон ярости', stone: '🗿 Дух камня', wind: '🌪 Дух ветра' }[f.pact] || '📜 Пакт', '#d8a0ff', 13);
        return true;
      },
      bloodCurse(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        for (const id of f.ids || []) { const m = sc.monsters.get(id); if (m) fxPlay(sc, 'zukra', 'bloodCurse', m.c.x, m.c.y - 14, { scale: 0.9 }); }
        shock(sc, f.x, f.y + 4, f.r || 140, 0xc0204a, { w: 4, dur: 650 });
        return true;
      },
    },
    kassian: {
      // Удар из тени: тень проносится к цели, по раненой — смертельный
      shadowStrike(sc, f, c) {
        for (let i = 0; i < 3; i++) sc.time.delayedCall(i * 40, () => afterimage(sc, c, 0x5a3a7a, 0.5, 260));
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'kassian', 'shadowStrike', f.x, f.y - 12, { scale: 1.3, flipX: f.x < c.c.x });
        sc.time.delayedCall(180, () => { fxPlay(sc, 'kassian', 'hit', f.x, f.y - 10, { scale: f.lethal ? 1.6 : 1.1 }); shake(sc, f, f.lethal ? 200 : 110, f.lethal ? 0.009 : 0.005); });
        if (f.lethal) sc.floatText(f.x, f.y - 46, 'Смерть из тени!', '#ff4a5a', 14);
        return true;
      },
      shadowCloak(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'kassian', 'shadowCloak', f.x, f.y - 14, { scale: 1.6, solid: true });
        sc.time.delayedCall(250, () => fxPlay(sc, 'kassian', 'aura', f.x, f.y - 4, { scale: 1 }));
        return true;
      },
      execution(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'kassian', 'execution', f.x, f.y - 14, { scale: f.ok ? 1.5 : 1.1, flipX: f.x < c.c.x });
        if (f.ok) { sc.time.delayedCall(200, () => fxPlay(sc, 'kassian', 'hit', f.x, f.y - 10, { scale: 1.6 })); shake(sc, f, 240, 0.01); sc.floatText(f.x, f.y - 50, '⚰️ Казнь!', '#ff3a4a', 16); }
        return true;
      },
    },
    kira: {
      exposeStrike(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'kira', 'exposeStrike', f.x, f.y - 14, { scale: 1.1 });
        sc.time.delayedCall(160, () => { fxPlay(sc, 'kira', 'hit', f.x, f.y - 10, { scale: 1.2 }); shake(sc, f, 110, 0.005); });
        return true;
      },
      // Дымовая шашка (событие — smokeScreen, как у Найри)
      smokeScreen(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'kira', 'smokeScreen', f.x, f.y - 14, { scale: (f.r || 80) / 34, solid: true });
        sc.time.delayedCall(300, () => fxPlay(sc, 'kira', 'vanish', f.x, f.y - 6, { scale: 1.2 }));
        return true;
      },
      poisonBlade(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'kira', 'poisonBlade', f.x, f.y - 12, { scale: 1.2, flipX: f.x < c.c.x });
        fxPlay(sc, 'kira', 'aura', c.c.x, c.c.y - 4, { scale: 0.9, follow: c, dy: -4 });
        return true;
      },
    },
    brendan: {
      shieldWall(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'brendan', 'shieldWall', f.x, f.y - 18, { scale: (f.r || 90) / 36, follow: c, dy: -18 });
        shock(sc, f.x, f.y + 4, f.r || 90, 0x4d8dff, { w: 4, dur: 600 });
        return true;
      },
      taunt(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'brendan', 'taunt', f.x, f.y - 14, { scale: (f.r || 160) / 40 });
        for (const id of f.ids || []) { const m = sc.monsters.get(id); if (m) sc.floatText(m.c.x, m.c.y - 30, '❗', '#ffcc4d', 14); }
        shake(sc, f, 140, 0.005);
        return true;
      },
      vow(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        const ally = sc.players.get(f.ally);
        fxPlay(sc, 'brendan', 'vow', f.ax, f.ay - 16, { scale: 1.2, follow: ally, dy: -16 });
        fxPlay(sc, 'brendan', 'aura', f.x, f.y - 4, { scale: 1, follow: c, dy: -4 });
        return true;
      },
    },
    kelto: {
      // Похищение жизни: поток душ от цели к рыцарю
      lifeSteal(sc, f, c) {
        heroAnim(sc, c, f.fx, f.fy);
        const ang = Math.atan2(f.y - f.fy, f.x - f.fx), d = Math.hypot(f.x - f.fx, f.y - f.fy);
        fxPlay(sc, 'kelto', 'hit', f.fx, f.fy - 10, { scale: 1.1 });
        fxPlay(sc, 'kelto', 'lifeSteal', (f.fx + f.x) / 2, (f.fy + f.y) / 2 - 12, { rot: ang + Math.PI, scale: Math.max(1, d / 60), flipY: f.x > f.fx });
        sc.time.delayedCall(350, () => fxPlay(sc, 'kelto', 'aura', c.c.x, c.c.y - 4, { scale: 0.9, follow: c, dy: -4 }));
        return true;
      },
      desecrate(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'kelto', 'desecrate', f.x, f.y - 14, { scale: (f.r || 100) / 38 });
        shock(sc, f.x, f.y + 4, f.r || 100, 0x3fbf7a, { w: 4, dur: 600 });
        shake(sc, f, 160, 0.006);
        return true;
      },
      raiseDead(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'kelto', 'raiseDead', f.x, f.y - 16, { scale: 1.2 });
        sc.floatText(f.x, f.y - 46, '💀 Восстань!', '#5fffb0', 13);
        return true;
      },
    },
    malakor: {
      punishSeal(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'malakor', 'punishSeal', f.x, f.y - 16, { scale: 1.2 });
        sc.floatText(f.x, f.y - 46, '⛓️ Приговор', '#c890ff', 12);
        return true;
      },
      darkBlade(sc, f, c) {
        for (let i = 0; i < 4; i++) sc.time.delayedCall(i * 40, () => afterimage(sc, c, 0x9b4dff, 0.5, 260));
        fxPlay(sc, 'malakor', 'darkBlade', (f.fx + f.x) / 2, (f.fy + f.y) / 2 - 12, { scale: Math.max(1.1, Math.hypot(f.x - f.fx, f.y - f.fy) / 60), flipX: f.x < f.fx });
        sc.time.delayedCall(180, () => { fxPlay(sc, 'malakor', 'hit', f.tx, f.ty - 10, { scale: f.sealed ? 1.6 : 1.1 }); shake(sc, f, f.sealed ? 200 : 120, f.sealed ? 0.009 : 0.005); });
        if (f.sealed) sc.floatText(f.tx, f.ty - 46, 'Кара!', '#c890ff', 15);
        if (f.from === sc.myId && sc.me) { sc.me.x = f.x; sc.me.y = f.y; }
        return true;
      },
      shadowJudgment(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'malakor', 'shadowJudgment', f.x, f.y - 20, { scale: (f.r || 120) / 40 });
        sc.time.delayedCall(120, () => fxPlay(sc, 'malakor', 'aura', f.x, f.y, { scale: (f.r || 120) / 34 }));
        shock(sc, f.x, f.y + 4, f.r || 120, 0x9b4dff, { w: 5, dur: 650 });
        shake(sc, f, 220, 0.009);
        return true;
      },
    },
    nairi: {
      markPrey(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        fxPlay(sc, 'nairi', 'markPrey', f.x, f.y - 16, { scale: 1.1 });
        sc.floatText(f.x, f.y - 46, '🎯 Контракт', '#ff6a6a', 12);
        return true;
      },
      shadowDash(sc, f, c) {
        // Тень Найри проносится от старта к цели, у цели — удар в спину
        for (let i = 0; i < 4; i++) sc.time.delayedCall(i * 40, () => afterimage(sc, c, 0x4a5a9a, 0.5, 260));
        const ang = Math.atan2(f.y - f.fy, f.x - f.fx);
        fxPlay(sc, 'nairi', 'shadowDash', (f.fx + f.x) / 2, (f.fy + f.y) / 2 - 12, { scale: Math.max(1.1, Math.hypot(f.x - f.fx, f.y - f.fy) / 60), flipX: f.x < f.fx, solid: true });
        sc.time.delayedCall(180, () => { fxPlay(sc, 'nairi', 'hit', f.tx, f.ty - 10, { scale: 1.2 }); shake(sc, f, 140, 0.006); });
        sc.floatText(f.tx, f.ty - 44, 'Удар в спину!', '#d8e0ea', 13);
        if (f.from === sc.myId && sc.me) { sc.me.x = f.x; sc.me.y = f.y; }
        return true;
      },
      smokeScreen(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'nairi', 'smokeScreen', f.x, f.y - 14, { scale: 1.8, solid: true });
        sc.time.delayedCall(250, () => fxPlay(sc, 'nairi', 'aura', f.x, f.y - 4, { scale: 1.1 }));
        return true;
      },
    },
    ursus: {
      // Натравливание: стая с золотым вихрем у цели, от каждого зверя — рывок
      sic(sc, f, c) {
        for (const id of f.pets || []) { const e = sc.pets.get(id); if (e) afterimage(sc, e, 0xffb050, 0.6, 300); }
        fxPlay(sc, 'ursus', 'sic', f.x, f.y - 14, { scale: 1.3 });
        sc.time.delayedCall(250, () => { fxPlay(sc, 'ursus', 'hit', f.x, f.y - 10, { scale: 1.2 }); shake(sc, f, 140, 0.006); });
        sc.floatText(f.x, f.y - 46, '❗', '#ff9040', 18);
        return true;
      },
      packCall(sc, f, c) {
        fxPlay(sc, 'ursus', 'packCall', f.x, f.y - 10, { scale: (f.r || 90) / 36, follow: c, dy: -10 });
        shock(sc, f.x, f.y + 4, f.r || 90, 0xc8a46a, { w: 4, dur: 600 });
        shake(sc, f, 180, 0.007);
        return true;
      },
      spiritLink(sc, f, c) {
        const pet = sc.pets.get(f.pet);
        fxPlay(sc, 'ursus', 'spiritLink', f.fx, f.fy - 12, { scale: 1.2, follow: pet, dy: -12 });
        fxPlay(sc, 'ursus', 'aura', c.c.x, c.c.y - 4, { scale: 1, follow: c, dy: -4 });
        return true;
      },
    },
    alamariel: {
      spiritWrath(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        // Три волны духов предков над целью — в такт ударам сервера
        for (let i = 0; i < 3; i++) sc.time.delayedCall(150 + i * 300, () => {
          fxPlay(sc, 'alamariel', 'spiritWrath', f.x + (Math.random() - 0.5) * f.r * 0.6, f.y - 18 + (Math.random() - 0.5) * f.r * 0.3, { scale: (f.r || 100) / 50 });
          shock(sc, f.x, f.y + 4, f.r || 100, 0x9ff0ff, { w: 3, dur: 400 });
          if (i === 2) shake(sc, f, 140, 0.005);
        });
        return true;
      },
      chainLightning(sc, f, c) {
        const pts = [[c.c.x, c.c.y - 16], ...f.pts.map(([x, y]) => [x, y - 10])];
        heroAnim(sc, c, f.pts[0][0], f.pts[0][1]);
        // Молния-эффект растягивается и поворачивается между соседними целями
        pts.slice(1).forEach(([x2, y2], i) => sc.time.delayedCall(i * 70, () => {
          const [x1, y1] = pts[i], d = Math.hypot(x2 - x1, y2 - y1);
          const sp = fxPlay(sc, 'alamariel', 'chainLightning', (x1 + x2) / 2, (y1 + y2) / 2, { rot: Math.atan2(y2 - y1, x2 - x1) - Math.PI / 4, scale: Math.max(0.8, d / 60) });
          if (sp) sp.anims.msPerFrame = 45;
          fxPlay(sc, 'alamariel', 'hit', x2, y2, { scale: 0.8 });
        }));
        shake(sc, f, 120, 0.005);
        return true;
      },
      healTotem(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'alamariel', 'healTotem', f.x, f.y - 20, { scale: 1.4 });
        shock(sc, f.x, f.y + 4, f.r || 140, 0x7dff8a, { w: 3, dur: 600 });
        return true;
      },
      favorReady(sc, f, c) {
        fxPlay(sc, 'alamariel', 'aura', c.c.x, c.c.y - 4, { scale: 1.2, follow: c, dy: -4 });
        sc.floatText(f.x, f.y - 50, '🌀 Духи благосклонны!', '#9ff0ff', 13);
        return true;
      },
    },
    vayald: {
      twinSlash(sc, f, c) {
        heroAnim(sc, c, f.x, f.y) || lunge(sc, c, f.x - c.c.x, f.y - c.c.y, 14, 90);
        afterimage(sc, c, 0xff2a3a, 0.6, 300);
        fxPlay(sc, 'vayald', 'twinSlash', f.x, f.y - 10, { scale: 1.4, repeat: 1 });
        for (let i = 0; i < 4; i++) sc.time.delayedCall(60 + i * 110, () => fxPlay(sc, 'vayald', 'hit', f.x + (Math.random() - 0.5) * 16, f.y - 10 + (Math.random() - 0.5) * 12, { scale: 0.9 }));
        shake(sc, f, 200, 0.006);
        return true;
      },
      bloodFrenzy(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'vayald', 'bloodFrenzy', c.c.x, c.c.y - 6, { scale: 1.7, follow: c, dy: -6 });
        afterimage(sc, c, 0xff2a3a, 0.7, 500);
        sc.floatText(c.c.x, c.c.y - 56, '🩸 Кровавое безумие!', '#ff5a5a', 14);
        shake(sc, f, 160, 0.006);
        return true;
      },
      blindRage(sc, f, c) {
        const ang = Math.atan2(f.y - f.fy, f.x - f.fx), dist = Math.hypot(f.x - f.fx, f.y - f.fy);
        fxPlay(sc, 'vayald', 'blindRage', (f.fx + f.x) / 2, (f.fy + f.y) / 2 - 10, { rot: ang, scale: Math.max(1.2, dist / 55), flipY: f.x < f.fx });
        for (let i = 0; i < 4; i++) sc.time.delayedCall(i * 50, () => afterimage(sc, c, 0xff2a3a, 0.5, 260));
        shake(sc, f, 180, 0.008);
        return true;
      },
    },
    vebrand: {
      bloodWhirl(sc, f, c) {
        heroAnim(sc, c, c.c.x, c.c.y + 20);
        fxPlay(sc, 'vebrand', 'bloodWhirl', c.c.x, c.c.y - 10, { scale: (f.r || 90) / 40, repeat: 2, follow: c, dy: -10 });
        shake(sc, f, 160, 0.006);
        return true;
      },
      furyRoar(sc, f, c) {
        heroAnim(sc, c, undefined, undefined, true);
        fxPlay(sc, 'vebrand', 'furyRoar', c.c.x, c.c.y - 22, { scale: 1.7, solid: true, follow: c, dy: -22 });
        shock(sc, f.x, f.y + 4, f.r || 120, 0xe0533a, { w: 5, dur: 650 });
        sc.floatText(f.x, f.y - 60, 'РРРААА!', '#ff7a5a', 17);
        shake(sc, f, 260, 0.01);
        return true;
      },
      stoneThrow(sc, f, c) {
        heroAnim(sc, c, f.x, f.y);
        const ang = Math.atan2(f.y - f.fy, f.x - f.fx);
        const dur = Math.min(520, Math.hypot(f.x - f.fx, f.y - f.fy) * 1.6);
        sc.time.delayedCall(120, () => {
          const sp = fxPlay(sc, 'vebrand', 'stoneThrow', f.fx, f.fy - 16, { rot: ang, scale: 1.1, solid: true, flipY: f.x < f.fx, to: { x: f.x, y: f.y - 8 }, dur });
          if (sp) sp.anims.msPerFrame = dur / 4; // полёт длится, пока камень летит
          sc.time.delayedCall(dur, () => { fxPlay(sc, 'vebrand', 'hit', f.x, f.y - 8, { scale: 1.2 }); shock(sc, f.x, f.y + 4, 34, 0xffc850, { w: 4 }); shake(sc, f, 120, 0.007); });
        });
        return true;
      },
    },
  };
  function skill(sc, f) {
    const c = casterOf(sc, f);
    const own = c && (c.skinOn || c.beast) && SHEET_SKILL[c.skin] && SHEET_SKILL[c.skin][f.s];
    // Ряд эффекта обычно назван как умение; событие «духи благосклонны» играет ауру
    if (own && hasFx(sc, c.skin, ({ favorReady: 'aura', spiritPact: 'aura', feralThirst: 'aura', faithPower: 'faith', starShot: 'bolt', elixir: 'aura', witcherSign: 'sign_' + (f.sign || 'igni'), arcaneMissile: 'bolt', elementSwap: 'aura_' + (f.el || 'fire'), elementBolt: 'bolt_' + (f.el || 'fire'), elementStorm: 'storm_' + (f.el || 'fire'), dragonBreath: 'breath_' + (f.asp || 'fire'), runeBurst: 'activateRunes', illusionSwap: 'hit' })[f.s] || f.s)) return own(sc, f, c);
    const fn = SKILL[f.s];
    return fn ? fn(sc, f) : false;
  }

  // Постоянная метка «Печати тьмы» под монстром (пока действует)
  function sealMark(sc, e) {
    const g = sc.add.graphics();
    drawSeal(g, 20 * Math.max(1, e.sprite.scaleX), 0xb04aff, 0.9);
    const plane = sc.add.container(0, 8, [g]).setScale(1, 0.5).setAlpha(0.85);
    e.c.addAt(plane, 0);
    sc.tweens.add({ targets: g, rotation: TAU, duration: 4000, repeat: -1 });
    return plane;
  }

  return { attack, shoot, skill, sealMark, hasFx, auraSprite, fxPlay };
})();
