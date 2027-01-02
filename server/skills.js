// Уникальные умения героев. Каждое умение — функция (ctx, p, target, now) → строка ошибки или null.
// ctx: { monsters, players, pushFx, damageMonster, healPlayer, teleport, knockback, isSolidAt, addTotem, addGround,
//        giveShield, takeCorpse, addPet, removePet, syncCooldowns, moveEntity }
const { petDmg, petsNear, createSummon, createDevice } = require('./pets');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const inRadius = (ctx, x, y, r) => [...ctx.monsters.values()].filter((m) => Math.hypot(m.x - x, m.y - y) <= r);
const isMarked = (p, m) => m.markedBy === p.id && m.markUntil > Date.now(); // метка Найри
const isSealed = (p, m, now = Date.now()) => m.sealedBy === p.id && m.sealUntil > now; // печать кары Малакора
const alive = (ctx, p, m) => ctx.players.has(p.id) && (!m || ctx.monsters.has(m.id));

const SKILLS = {
  // Бохай: волна ци — поток энергии вперёд, урон и отбрасывание
  qiWave(ctx, p, t) {
    const len = 150, width = 46;
    // Направление: на цель, если она есть, иначе — куда смотрит герой
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    ctx.pushFx({ t: 'skill', s: 'qiWave', from: p.id, x: p.x, y: p.y, dx, dy, len });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y;
      const along = rx * dx + ry * dy, across = Math.abs(rx * dy - ry * dx);
      if (along < -10 || along > len || across > width) continue;
      ctx.damageMonster(p, m, p.dmg * 1.5);
      ctx.knockback(m, dx, dy, 70);
    }
    return null;
  },

  // Бохай: удар просветления — добивает ослабленных врагов
  enlighten(ctx, p, t) {
    if (!t) return 'Нет цели рядом';
    const execute = t.hp / t.maxHp < 0.35;
    ctx.pushFx({ t: 'skill', s: 'enlighten', from: p.id, x: t.x, y: t.y, execute });
    ctx.damageMonster(p, t, p.dmg * 2.2 * (execute ? 2 : 1), { crit: execute });
    return null;
  },

  // Бохай: дыхание гармонии — лечение и усиление следующей атаки
  harmony(ctx, p, _t, now) {
    ctx.pushFx({ t: 'skill', s: 'harmony', from: p.id, x: p.x, y: p.y });
    ctx.healPlayer(p, p.maxHp * 0.25);
    p.empoweredUntil = now + 10000;
    return null;
  },

  // Вебранд: кровавый вихрь — три удара по всем вокруг
  bloodWhirl(ctx, p) {
    const r = 85;
    ctx.pushFx({ t: 'skill', s: 'bloodWhirl', from: p.id, x: p.x, y: p.y, r });
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        if (!alive(ctx, p) || p.dead) return;
        for (const m of inRadius(ctx, p.x, p.y, r)) ctx.damageMonster(p, m, p.dmg * 0.65);
      }, i * 220);
    }
    return null;
  },

  // Вебранд: рёв ярости — ослабляет врагов вокруг и усиливает себя
  furyRoar(ctx, p, _t, now) {
    const r = 160;
    const targets = inRadius(ctx, p.x, p.y, r);
    ctx.pushFx({ t: 'skill', s: 'furyRoar', from: p.id, x: p.x, y: p.y, r });
    for (const m of targets) { m.weakUntil = now + 6000; m.target = p.id; }
    p.roarUntil = now + 6000;
    return null;
  },

  // Вебранд: бросок камня — урон и оглушение дальней цели
  stoneThrow(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    ctx.pushFx({ t: 'skill', s: 'stoneThrow', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y });
    const flight = Math.min(500, dist(p, t) * 1.6);
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      t.stunUntil = Date.now() + 2000;
      ctx.damageMonster(p, t, p.dmg * 1.3);
    }, flight);
    return null;
  },

  // Вайалд: двойной разрез — четыре быстрых удара по цели
  twinSlash(ctx, p, t) {
    if (!t) return 'Нет цели рядом';
    ctx.pushFx({ t: 'skill', s: 'twinSlash', from: p.id, x: t.x, y: t.y });
    for (let i = 0; i < 4; i++) {
      setTimeout(() => { if (alive(ctx, p, t) && !p.dead) ctx.damageMonster(p, t, p.dmg * 0.7); }, i * 110);
    }
    return null;
  },

  // Вайалд: кровавое безумие — здоровье в обмен на урон и скорость (плата здоровьем — hpCost в конфиге)
  bloodFrenzy(ctx, p, _t, now) {
    p.frenzyUntil = now + 6000;
    ctx.pushFx({ t: 'skill', s: 'bloodFrenzy', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // Вайалд: слепая ярость — рывок сквозь врагов
  blindRage(ctx, p, t) {
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    // Рывок до 170 px, останавливается у стены
    const fromX = p.x, fromY = p.y;
    let len = 0;
    while (len < 170 && !ctx.isSolidAt(fromX + dx * (len + 10), fromY + dy * (len + 10))) len += 10;
    const toX = fromX + dx * len, toY = fromY + dy * len;
    for (const m of ctx.monsters.values()) {
      const rx = m.x - fromX, ry = m.y - fromY;
      const along = rx * dx + ry * dy, across = Math.abs(rx * dy - ry * dx);
      if (along >= -10 && along <= len + 20 && across <= 36) ctx.damageMonster(p, m, p.dmg * 1.6);
    }
    ctx.teleport(p, toX, toY);
    p.dir = dx < 0 ? -1 : 1;
    ctx.pushFx({ t: 'skill', s: 'blindRage', from: p.id, fx: fromX, fy: fromY, x: toX, y: toY });
    return null;
  },

  // Аламариэль: гнев духов — три удара по области + проклятие
  spiritWrath(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, r = 100, x = t.x, y = t.y;
    ctx.pushFx({ t: 'skill', s: 'spiritWrath', from: p.id, x, y, r });
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        if (!alive(ctx, p)) return;
        for (const m of inRadius(ctx, x, y, r)) { m.weakUntil = Math.max(m.weakUntil || 0, now + 4000); ctx.damageMonster(p, m, p.dmg * 0.9 * pw); }
      }, 250 + i * 300);
    }
    return null;
  },

  // Аламариэль: цепь молний — до 5 целей, −15% урона за прыжок
  chainLightning(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1;
    const chain = [t];
    while (chain.length < 5) {
      const last = chain[chain.length - 1];
      let next = null, best = 140;
      for (const m of ctx.monsters.values()) {
        if (chain.includes(m)) continue;
        const dd = dist(m, last);
        if (dd < best) { best = dd; next = m; }
      }
      if (!next) break;
      chain.push(next);
    }
    ctx.pushFx({ t: 'skill', s: 'chainLightning', from: p.id, x: p.x, y: p.y, pts: chain.map((m) => [Math.round(m.x), Math.round(m.y)]) });
    chain.forEach((m, i) => ctx.damageMonster(p, m, p.dmg * 1.8 * pw * Math.pow(0.85, i)));
    return null;
  },

  // Аламариэль: тотем исцеления на 8 с
  healTotem(ctx, p, _t, now) {
    const pw = p.castPower || 1;
    const totem = ctx.addTotem({ owner: p.id, x: p.x, y: p.y + 6, r: 140, heal: 0.06 * pw, until: now + 8000 });
    ctx.pushFx({ t: 'skill', s: 'healTotem', from: p.id, x: totem.x, y: totem.y, r: totem.r });
    return null;
  },

  // Урсус: натравливание — все звери на цель, первый укус с оглушением
  sic(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const active = p.pets.filter((pet) => !pet.down);
    if (!active.length) return 'Все звери отступили';
    for (const pet of active) { pet.sicTarget = t; pet.sicUntil = now + 6000; pet.sicFirst = true; pet.target = t; }
    ctx.pushFx({ t: 'skill', s: 'sic', from: p.id, x: t.x, y: t.y, pets: active.map((pet) => pet.id) });
    return null;
  },

  // Урсус: зов стаи — звери к хозяину, удар по всем вокруг, защита хозяину
  packCall(ctx, p, _t, now) {
    const r = 110;
    p.packUntil = now + 6000;
    const active = p.pets.filter((pet) => !pet.down);
    active.forEach((pet, i) => {
      const a = (i / active.length) * Math.PI * 2;
      pet.x = p.x + Math.cos(a) * 28; pet.y = p.y + Math.sin(a) * 20;
      pet.sicTarget = null; pet.target = null;
    });
    ctx.pushFx({ t: 'skill', s: 'packCall', from: p.id, x: p.x, y: p.y, r });
    for (const m of inRadius(ctx, p.x, p.y, r)) {
      for (const pet of active) ctx.damageMonster(p, m, petDmg(pet, now) * 1.5, { pet: pet.id });
    }
    return null;
  },

  // Урсус: духовная связь — здоровье хозяина самому раненому зверю, усиление обоих
  spiritLink(ctx, p, _t, now) {
    const pet = [...p.pets].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (!pet) return 'Нет зверей';
    const cost = p.hp * 0.15;
    if (p.hp - cost < 1) return 'Слишком мало здоровья';
    p.hp -= cost;
    pet.down = false;
    pet.hp = pet.maxHp;
    pet.boostUntil = now + 8000;
    p.linkUntil = now + 8000;
    ctx.pushFx({ t: 'skill', s: 'spiritLink', from: p.id, x: p.x, y: p.y, pet: pet.id, fx: pet.x, fy: pet.y });
    return null;
  },

  // Найри: метка жертвы — одна цель на 15 с
  markPrey(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    for (const m of ctx.monsters.values()) if (m.markedBy === p.id) m.markedBy = null; // старая метка снимается
    t.markedBy = p.id;
    t.markUntil = now + 15000;
    ctx.pushFx({ t: 'skill', s: 'markPrey', from: p.id, x: t.x, y: t.y });
    return null;
  },

  // Найри: теневой рывок — за спину цели, удар в спину с критом
  shadowDash(ctx, p, t) {
    if (!t) return 'Нет цели';
    const fromX = p.x, fromY = p.y;
    // «За спиной» — с противоположной от Найри стороны цели
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1;
    ctx.teleport(p, t.x + (dx / d) * 24, t.y + (dy / d) * 24);
    p.dir = dx > 0 ? -1 : 1;
    ctx.pushFx({ t: 'skill', s: 'shadowDash', from: p.id, fx: fromX, fy: fromY, x: p.x, y: p.y, tx: t.x, ty: t.y });
    ctx.damageMonster(p, t, p.dmg * 1.6, { crit: true });
    return null;
  },

  // Найри: дымовая завеса — враги теряют её из виду, уклонение 50% на 6 с
  smokeScreen(ctx, p, _t, now) {
    p.dodgeUntil = now + 6000;
    for (const m of ctx.monsters.values()) if (m.target === p.id) { m.target = null; m.ignoreUntil = now + 2500; m.ignoreId = p.id; }
    ctx.pushFx({ t: 'skill', s: 'smokeScreen', from: p.id, x: p.x, y: p.y, dur: 6000 });
    return null;
  },

  // Малакор: печать кары — проклятие на 12 с, удары цели по Карателю отражаются
  punishSeal(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    t.sealedBy = p.id;
    t.sealUntil = now + 12000;
    ctx.pushFx({ t: 'skill', s: 'punishSeal', from: p.id, x: t.x, y: t.y });
    return null;
  },

  // Малакор: клинок тьмы — рывок к цели и удар, вдвое сильнее по проклятым
  darkBlade(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1;
    const fromX = p.x, fromY = p.y;
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1;
    ctx.teleport(p, t.x - (dx / d) * 26, t.y - (dy / d) * 26);
    p.dir = dx < 0 ? -1 : 1;
    const sealed = isSealed(p, t, now);
    ctx.pushFx({ t: 'skill', s: 'darkBlade', from: p.id, fx: fromX, fy: fromY, x: p.x, y: p.y, tx: t.x, ty: t.y, sealed });
    ctx.damageMonster(p, t, p.dmg * 1.8 * (sealed ? 2 : 1) * pw, { crit: sealed });
    return null;
  },

  // Малакор: суд тени — вспышка вокруг, плюс расплата за урон, нанесённый Карателю
  shadowJudgment(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 120;
    ctx.pushFx({ t: 'skill', s: 'shadowJudgment', from: p.id, x: p.x, y: p.y, r });
    for (const m of inRadius(ctx, p.x, p.y, r)) {
      const debt = m.debt && m.debt.by === p.id && now - m.debt.t < 10000 ? m.debt.sum : 0;
      ctx.damageMonster(p, m, p.dmg * 1.4 * pw);
      if (debt > 0 && ctx.monsters.has(m.id)) ctx.damageMonster(p, m, debt * pw, { fixed: true, reflect: true });
      m.debt = null;
    }
    return null;
  },

  // Кельт'о: похищение жизни — урон и лечение на его величину
  lifeSteal(ctx, p, t) {
    if (!t) return 'Нет цели';
    ctx.pushFx({ t: 'skill', s: 'lifeSteal', from: p.id, fx: t.x, fy: t.y, x: p.x, y: p.y });
    const dealt = ctx.damageMonster(p, t, p.dmg * 1.8);
    ctx.healPlayer(p, dealt);
    return null;
  },

  // Кельт'о: осквернённая земля — зона на 6 с: урон, замедление, лечение рыцаря
  desecrate(ctx, p, _t, now) {
    const r = 100, x = p.x, y = p.y;
    ctx.addGround({
      kind: 'desecrate', owner: p.id, x, y: y + 6, r, until: now + 6000,
      tick(tnow) {
        if (!ctx.players.has(p.id) || p.dead) return;
        let dealt = 0;
        for (const m of inRadius(ctx, x, y, r)) {
          m.slowUntil = Math.max(m.slowUntil || 0, tnow + 1200);
          dealt += ctx.damageMonster(p, m, p.dmg * 0.5);
        }
        if (dealt > 0) ctx.healPlayer(p, dealt * 0.5);
      },
    });
    ctx.pushFx({ t: 'skill', s: 'desecrate', from: p.id, x, y, r });
    return null;
  },

  // Кельт'о: восстание мёртвых — скелет-слуга из недавно павшего врага
  raiseDead(ctx, p, _t, now) {
    const corpse = ctx.takeCorpse(p.x, p.y, 220, now);
    if (!corpse) return 'Нет павших врагов рядом';
    // Не больше двух слуг: самый старый рассыпается
    const servants = p.pets.filter((pet) => pet.temp);
    if (servants.length >= 2) ctx.removePet(servants[0]);
    const pet = createSummon(p, 'skeleton', corpse.x, corpse.y, 20000, now);
    ctx.addPet(p, pet);
    ctx.pushFx({ t: 'skill', s: 'raiseDead', from: p.id, x: corpse.x, y: corpse.y });
    return null;
  },

  // Брендан: стена щитов — барьер себе и союзникам рядом
  shieldWall(ctx, p, _t, now) {
    const r = 150, amount = p.maxHp * 0.25;
    ctx.pushFx({ t: 'skill', s: 'shieldWall', from: p.id, x: p.x, y: p.y, r });
    const near = ctx.allies(p).filter((o) => o !== p && !o.dead && dist(o, p) <= r);
    for (const o of near) ctx.giveShield(o, amount, now + 8000, 0.4);
    ctx.giveShield(p, near.length ? amount : amount * 1.5, now + 8000, 0.4); // один — барьер себе ×1,5 (28.12; было ×2); в PvP — не больше 40% здоровья
    return null;
  },

  // Брендан: провокация — враги вокруг атакуют только его
  taunt(ctx, p, _t, now) {
    const r = 180;
    const targets = inRadius(ctx, p.x, p.y, r);
    const pw = p.castPower || 1;
    for (const m of targets) { m.tauntBy = p.id; m.tauntUntil = now + 5000; m.target = p.id; ctx.damageMonster(p, m, p.dmg * 1.5 * pw); } // 27.12: и удар ×1,5
    ctx.giveShield(p, p.maxHp * 0.1, now + 5000); // 27.12: и щит 10% здоровья на 5 с
    ctx.pushFx({ t: 'skill', s: 'taunt', from: p.id, x: p.x, y: p.y, r, ids: targets.map((m) => m.id) });
    return null;
  },

  // Брендан: обет защиты — связь с ближайшим союзником
  vowOfProtection(ctx, p, t, now) {
    let ally = null, best = 250;
    for (const o of ctx.allies(p)) {
      if (o === p || o.dead) continue;
      const d = dist(o, p);
      if (d < best) { best = d; ally = o; }
    }
    if (!ally) { // 27.12: союзника нет — «Удар щитом»: ×2,5 и оглушение 1,5 с
      if (!t) return 'Нет союзника рядом и нет цели';
      t.stunUntil = Math.max(t.stunUntil || 0, now + 1500);
      ctx.damageMonster(p, t, p.dmg * 2.5 * (p.castPower || 1));
      ctx.pushFx({ t: 'skill', s: 'shieldWall', from: p.id, x: t.x, y: t.y, r: 50 });
      return null;
    }
    ally.vowBy = p.id;
    ally.vowUntil = now + 12000;
    ctx.pushFx({ t: 'skill', s: 'vow', from: p.id, x: p.x, y: p.y, ally: ally.id, ax: ally.x, ay: ally.y });
    return null;
  },

  // Кира: удар в уязвимость — гарантированный крит и пробитая защита
  exposeStrike(ctx, p, t, now) {
    if (!t) return 'Нет цели рядом';
    t.brokenUntil = now + 6000;
    ctx.pushFx({ t: 'skill', s: 'exposeStrike', from: p.id, x: t.x, y: t.y });
    ctx.damageMonster(p, t, p.dmg * 1.4, { crit: true });
    return null;
  },

  // Кира: дымовая шашка — уклонение, потеря агрессии, следующая атака критическая
  smokeBomb(ctx, p, _t, now) {
    p.dodgeUntil = now + 5000;
    p.dodgeChance = 0.6;
    p.nextCritUntil = now + 8000;
    for (const m of ctx.monsters.values()) if (m.target === p.id) { m.target = null; m.ignoreUntil = now + 2500; m.ignoreId = p.id; }
    ctx.pushFx({ t: 'skill', s: 'smokeScreen', from: p.id, x: p.x, y: p.y, dur: 5000 });
    return null;
  },

  // Кира: отравленный клинок — урон, яд и замедление
  poisonBlade(ctx, p, t, now) {
    if (!t) return 'Нет цели рядом';
    ctx.pushFx({ t: 'skill', s: 'poisonBlade', from: p.id, x: t.x, y: t.y });
    t.slowUntil = Math.max(t.slowUntil || 0, now + 6000);
    // По герою (двойник в опасном данже, на арене) общее замедление обрезается до 2,5 с — яду Киры даём 4 с
    t.poisonUntil = now + 6000;
    t.dots = (t.dots || []).concat({ until: now + 6000, dps: p.dmg * 0.6, by: p.id });
    ctx.damageMonster(p, t, p.dmg * 1.3);
    // (только если удар прошёл: своих по группе/команде не замедляем)
    const v = t.pvpOf && ctx.players.get(t.pvpOf);
    if (v && v !== p && v.lastPvpBy === p.id && v.lastPvpAt >= now) { v.slowUntil = Math.max(v.slowUntil || 0, now + 4000); v.dirty = true; }
    return null;
  },

  // Кассиан: удар из тени — множитель зависит от невидимости и того, заметил ли его монстр
  shadowStrike(ctx, p, t, now) {
    if (!t) return 'Нет цели рядом';
    const hidden = p.stealthUntil > now;
    // Герой-соперник (арена, PvP) не видит Кассиана в невидимости — удар из тени по нему ×6, как по монстру, который его не заметил.
    // Раньше герой всегда «видел» Кассиана; а «смертельный» удар по двойнику героя бил на здоровье двойника — почти без урона
    const unaware = t.pvpOf ? hidden : t.target !== p.id;
    const reap = 1 + 0.2 * (p.reapStacks || 0);
    p.reapStacks = 0;
    const lethal = hidden && unaware;
    ctx.pushFx({ t: 'skill', s: 'shadowStrike', from: p.id, x: t.x, y: t.y, lethal });
    if (lethal && !t.pvpOf && !isBig(ctx, t)) ctx.damageMonster(p, t, t.hp + 1, { fixed: true, crit: true });
    else ctx.damageMonster(p, t, p.dmg * (lethal ? 6 : hidden || unaware ? 4 : 2) * reap, { crit: hidden || unaware });
    return null;
  },

  // Кассиан: плащ тени — невидимость, монстры теряют его
  shadowCloak(ctx, p, _t, now) {
    p.stealthUntil = now + 6000;
    for (const m of ctx.monsters.values()) if (m.target === p.id) m.target = null;
    ctx.pushFx({ t: 'skill', s: 'shadowCloak', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // Кассиан: казнь — добивает раненого монстра, при успехе без перезарядки
  execution(ctx, p, t) {
    if (!t) return 'Нет цели рядом';
    const big = isBig(ctx, t), threshold = big ? 0.15 : 0.3;
    if (t.hp / t.maxHp < threshold) {
      ctx.pushFx({ t: 'skill', s: 'execution', from: p.id, x: t.x, y: t.y, ok: true });
      ctx.damageMonster(p, t, big ? Math.min(t.hp + 1, p.dmg * BIG_HIT) : t.hp + 1, { fixed: true, crit: true });
      if (!t.pvpOf) p.skillNoCd = true; // успешная казнь — навык сразу готов снова (на арене — нет)
    } else {
      ctx.pushFx({ t: 'skill', s: 'execution', from: p.id, x: t.x, y: t.y, ok: false });
      ctx.damageMonster(p, t, p.dmg * 1.5);
    }
    return null;
  },

  // Зу'кра: тёмное пламя — сгусток по области + поджог
  darkFlame(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, r = 80, x = t.x, y = t.y;
    const flight = Math.min(450, dist(p, t) * 1.5);
    ctx.pushFx({ t: 'skill', s: 'darkFlame', from: p.id, fx: p.x, fy: p.y, x, y, r, flight });
    setTimeout(() => {
      if (!alive(ctx, p)) return;
      for (const m of inRadius(ctx, x, y, r)) {
        m.burnUntil = Date.now() + 4000;
        m.dots = (m.dots || []).concat({ until: Date.now() + 4000, dps: p.dmg * 0.35 * pw, by: p.id });
        ctx.damageMonster(p, m, p.dmg * 1.6 * pw);
      }
    }, flight);
    return null;
  },

  // Зу'кра: пакт с духом — бафф по очереди, плата энергией или здоровьем
  spiritPact(ctx, p, _t, now) {
    const PACTS = ['fury', 'stone', 'wind'];
    if (!p.castFree) {
      if (p.res >= 30) p.res -= 30;
      else if (p.hp > p.maxHp * 0.15 + 1) { const cost = p.maxHp * 0.15; p.hp -= cost; ctx.pushFx({ t: 'hit', kind: 'p', target: p.id, dmg: Math.round(cost), from: null }); }
      else return 'Нечем платить духу';
    }
    const type = PACTS[(p.pactIndex || 0) % PACTS.length];
    p.pactIndex = (p.pactIndex || 0) + 1;
    p.pactType = type;
    p.pactUntil = now + 8000 * (p.castPower || 1);
    ctx.pushFx({ t: 'skill', s: 'spiritPact', from: p.id, x: p.x, y: p.y, pact: type });
    return null;
  },

  // Зу'кра: проклятие крови — урон со временем, половина урона возвращается ей
  bloodCurse(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 150;
    const targets = inRadius(ctx, p.x, p.y, r);
    for (const m of targets) {
      m.bloodCurseUntil = now + 6000;
      m.dots = (m.dots || []).concat({ until: now + 6000, dps: p.dmg * 0.4 * pw, by: p.id, leech: 0.5 });
    }
    ctx.pushFx({ t: 'skill', s: 'bloodCurse', from: p.id, x: p.x, y: p.y, r, ids: targets.map((m) => m.id) });
    return null;
  },

  // Нимуэ: шипы природы — урон по области и обездвиживание
  naturesThorns(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, r = 90;
    ctx.pushFx({ t: 'skill', s: 'naturesThorns', from: p.id, x: t.x, y: t.y, r });
    for (const m of inRadius(ctx, t.x, t.y, r)) {
      m.rootUntil = Math.max(m.rootUntil || 0, now + 2000);
      ctx.damageMonster(p, m, p.dmg * 1.3 * pw);
    }
    return null;
  },

  // Нимуэ: лесное благословение — лечение и регенерация себе и союзникам
  forestBlessing(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 160;
    ctx.pushFx({ t: 'skill', s: 'forestBlessing', from: p.id, x: p.x, y: p.y, r });
    for (const o of ctx.allies(p)) {
      if (o.dead || dist(o, p) > r) continue;
      ctx.healPlayer(o, o.maxHp * 0.2 * pw);
      o.regenUntil = now + 5000;
      o.regenRate = 0.03 * pw;
    }
    return null;
  },

  // Нимуэ: гнев леса — два духа природы отвлекают монстров на себя
  forestWrath(ctx, p, _t, now) {
    const pw = p.castPower || 1;
    for (const old of p.pets.filter((pet) => pet.kind === 'sprite')) ctx.removePet(old);
    const spirits = [-1, 1].map((side) => {
      const pet = createSummon(p, 'sprite', p.x + side * 30, p.y + 10, 12000, now);
      pet.maxHp = Math.round(pet.maxHp * pw); pet.hp = pet.maxHp;
      ctx.addPet(p, pet);
      return pet;
    });
    // Монстры вокруг переключаются на духов
    inRadius(ctx, p.x, p.y, 180).forEach((m, i) => { m.target = spirits[i % 2].id; });
    ctx.pushFx({ t: 'skill', s: 'forestWrath', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // Ле Блан: двойник — иллюзия, которая отвлекает монстров на себя
  decoy(ctx, p, _t, now) {
    for (const old of p.pets.filter((pet) => pet.kind === 'clone')) ctx.removePet(old);
    const pet = createSummon(p, 'clone', p.x + p.dir * 24, p.y, 8000, now);
    ctx.addPet(p, pet);
    for (const m of inRadius(ctx, p.x, p.y, 200)) m.target = pet.id;
    ctx.pushFx({ t: 'skill', s: 'decoy', from: p.id, x: pet.x, y: pet.y });
    return null;
  },

  // Ле Блан: морок — монстры атакуют друг друга
  mirage(ctx, p, _t, now) {
    const r = 170;
    const targets = inRadius(ctx, p.x, p.y, r);
    for (const m of targets) { m.confusedUntil = now + 5000; m.confusedBy = p.id; m.target = null; }
    ctx.pushFx({ t: 'skill', s: 'mirage', from: p.id, x: p.x, y: p.y, r });
    return null;
  },

  // Ле Блан: вспышка обмана — урон вокруг и дезориентация
  deceptionFlash(ctx, p, _t, now) {
    const r = 130;
    ctx.pushFx({ t: 'skill', s: 'deceptionFlash', from: p.id, x: p.x, y: p.y, r });
    for (const m of inRadius(ctx, p.x, p.y, r)) {
      m.target = null;
      m.confusedUntil = Math.max(m.confusedUntil || 0, now + 2500);
      m.confusedBy = p.id;
      ctx.damageMonster(p, m, p.dmg * 1.5);
    }
    return null;
  },

  // Талиесин: перевоплощение — смена облика (бафф даёт пассивка «Двуликая суть»)
  shapeshift(ctx, p, _t, now) {
    p.form = p.form === 'beast' ? 'human' : 'beast';
    const ps = ctx.passiveOf(p);
    if (ps && ps.onShift) ps.onShift(p, now);
    ctx.pushFx({ t: 'skill', s: 'shapeshift', from: p.id, x: p.x, y: p.y, form: p.form });
    return null;
  },

  // Талиесин: зверь — рывок с рёвом и страхом; друид — шипы с обездвиживанием
  feralCharge(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    if (p.form === 'beast') {
      const fromX = p.x, fromY = p.y;
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1;
      ctx.teleport(p, t.x - (dx / d) * 26, t.y - (dy / d) * 26);
      p.dir = dx < 0 ? -1 : 1;
      ctx.pushFx({ t: 'skill', s: 'feralCharge', from: p.id, fx: fromX, fy: fromY, x: p.x, y: p.y, r: 100 });
      ctx.damageMonster(p, t, p.dmg * 1.8);
      for (const m of inRadius(ctx, p.x, p.y, 100)) {
        m.weakUntil = Math.max(m.weakUntil || 0, now + 4000);
        m.fearUntil = now + 1500; m.fearX = p.x; m.fearY = p.y; m.target = null;
      }
    } else {
      const r = 90;
      ctx.pushFx({ t: 'skill', s: 'naturesThorns', from: p.id, x: t.x, y: t.y, r });
      for (const m of inRadius(ctx, t.x, t.y, r)) {
        m.rootUntil = Math.max(m.rootUntil || 0, now + 2000);
        ctx.damageMonster(p, m, p.dmg * 1.2);
      }
    }
    return null;
  },

  // Талиесин: друид — лечение себя и союзников; зверь — вампиризм на 6 с
  forestBreath(ctx, p, _t, now) {
    if (p.form === 'beast') {
      p.feralLeechUntil = now + 6000;
      ctx.pushFx({ t: 'skill', s: 'feralThirst', from: p.id, x: p.x, y: p.y });
    } else {
      const r = 160;
      ctx.pushFx({ t: 'skill', s: 'forestBlessing', from: p.id, x: p.x, y: p.y, r });
      for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= r) ctx.healPlayer(o, o.maxHp * 0.2);
    }
    return null;
  },

  // Аурелиус: смена стихии по кругу
  elementSwap(ctx, p, _t, now) {
    const ORDER = ['fire', 'ice', 'lightning', 'earth'];
    p.form = ORDER[(ORDER.indexOf(p.form) + 1) % ORDER.length];
    const ps = ctx.passiveOf(p);
    if (ps && ps.onShift) ps.onShift(p, now, ctx);
    ctx.pushFx({ t: 'skill', s: 'elementSwap', from: p.id, x: p.x, y: p.y, el: p.form });
    return null;
  },

  // Аурелиус: стихийный снаряд — эффект зависит от стихии
  elementBolt(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, el = p.form;
    const flight = Math.min(400, dist(p, t) * 1.3);
    const chain = [t];
    if (el === 'lightning') {
      while (chain.length < 3) {
        const last = chain[chain.length - 1];
        let next = null, best = 140;
        for (const m of ctx.monsters.values()) { if (chain.includes(m)) continue; const d = dist(m, last); if (d < best) { best = d; next = m; } }
        if (!next) break;
        chain.push(next);
      }
    }
    ctx.pushFx({ t: 'skill', s: 'elementBolt', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, el, flight,
      pts: chain.map((m) => [Math.round(m.x), Math.round(m.y)]) });
    setTimeout(() => {
      if (!alive(ctx, p)) return;
      chain.forEach((m, i) => {
        if (!ctx.monsters.has(m.id)) return;
        const tn = Date.now();
        if (el === 'fire') { m.burnUntil = tn + 4000; m.dots = (m.dots || []).concat({ until: tn + 4000, dps: p.dmg * 0.35 * pw, by: p.id }); }
        if (el === 'ice') m.slowUntil = Math.max(m.slowUntil || 0, tn + 4000);
        if (el === 'earth') m.stunUntil = Math.max(m.stunUntil || 0, tn + 1200);
        ctx.damageMonster(p, m, p.dmg * 1.3 * pw * [1, 0.8, 0.6][i]);
      });
    }, el === 'lightning' ? 0 : flight);
    return null;
  },

  // Аурелиус: стихийный шторм по области
  elementStorm(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, el = p.form, r = 120, x = t.x, y = t.y;
    ctx.pushFx({ t: 'skill', s: 'elementStorm', from: p.id, x, y, r, el });
    const hit = (mult, fn) => { for (const m of inRadius(ctx, x, y, r)) { if (fn) fn(m, Date.now()); ctx.damageMonster(p, m, p.dmg * mult * pw); } };
    if (el === 'fire') setTimeout(() => alive(ctx, p) && hit(1.5, (m, tn) => { m.burnUntil = tn + 5000; m.dots = (m.dots || []).concat({ until: tn + 5000, dps: p.dmg * 0.4 * pw, by: p.id }); }), 300);
    if (el === 'ice') setTimeout(() => alive(ctx, p) && hit(1.1, (m, tn) => { m.stunUntil = Math.max(m.stunUntil || 0, tn + 2000); m.frozenUntil = tn + 2000; }), 300);
    if (el === 'lightning') for (let i = 0; i < 3; i++) setTimeout(() => alive(ctx, p) && hit(0.6), 200 + i * 300);
    if (el === 'earth') setTimeout(() => alive(ctx, p) && hit(1.65, (m, tn) => {
      m.stunUntil = Math.max(m.stunUntil || 0, tn + 1000);
      const dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy) || 1;
      ctx.knockback(m, dx / d, dy / d, 60);
    }), 350);
    return null;
  },

  // Валериан: святой обет по кругу
  holyVow(ctx, p, _t, now) {
    const ORDER = ['protection', 'retribution', 'mercy'];
    p.form = ORDER[(ORDER.indexOf(p.form) + 1) % ORDER.length];
    p.vowSince = now; // верность обету начинается заново
    ctx.pushFx({ t: 'skill', s: 'holyVow', from: p.id, x: p.x, y: p.y, vow: p.form });
    return null;
  },

  // Валериан: небесный удар — эффект зависит от обета
  heavenStrike(ctx, p, t, now) {
    if (!t) return 'Нет цели рядом';
    const pw = p.castPower || 1, vow = p.form;
    ctx.pushFx({ t: 'skill', s: 'heavenStrike', from: p.id, x: t.x, y: t.y, vow });
    if (vow === 'retribution') {
      t.stunUntil = Math.max(t.stunUntil || 0, now + 1000);
      ctx.damageMonster(p, t, p.dmg * 2.7 * pw);
    } else {
      ctx.damageMonster(p, t, p.dmg * 1.8 * pw);
      if (vow === 'protection') ctx.giveShield(p, p.maxHp * 0.15 * pw, now + 8000);
      if (vow === 'mercy') for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= 150) ctx.healPlayer(o, o.maxHp * 0.1 * pw);
    }
    return null;
  },

  // Валериан: святая аура — освящённая земля на 6 с
  holyAura(ctx, p, _t, now) {
    const pw = (p.castPower || 1) * (1 + 0.1 * (p.zeal || 0)), vow = p.form, r = 130, x = p.x, y = p.y;
    ctx.addGround({
      kind: 'holyAura', owner: p.id, x, y: y + 6, r, until: now + 6000,
      tick(tnow) {
        if (!ctx.players.has(p.id)) return;
        for (const m of inRadius(ctx, x, y, r)) ctx.damageMonster(p, m, p.dmg * 0.5 * (vow === 'retribution' ? 1.8 : 1) * pw);
        for (const o of ctx.allies(p)) {
          if (o.dead || Math.hypot(o.x - x, o.y - y) > r) continue;
          ctx.healPlayer(o, o.maxHp * (vow === 'mercy' ? 0.04 : 0.02) * pw);
          o.holyAuraUntil = tnow + 1100;
          o.holyAuraMult = vow === 'protection' ? 0.65 : 0.8;
        }
      },
    });
    ctx.pushFx({ t: 'skill', s: 'holyAuraCast', from: p.id, x, y, r, vow });
    return null;
  },

  // Юстина: молитва исцеления — лечение и снятие ослаблений
  healingPrayer(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 180;
    ctx.pushFx({ t: 'skill', s: 'healingPrayer', from: p.id, x: p.x, y: p.y, r });
    for (const o of ctx.allies(p)) {
      if (o.dead || dist(o, p) > r) continue;
      ctx.healPlayer(o, o.maxHp * 0.25 * pw * (p.healBoost || 1));
      o.debuffs = []; // ослабления на игроках (задел: монстры пока их не накладывают)
    }
    return null;
  },

  // Юстина: изгнание тьмы — урон и отбрасывание, двойной против нежити
  banishDarkness(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, r = 90, x = t.x, y = t.y;
    ctx.pushFx({ t: 'skill', s: 'banishDarkness', from: p.id, x, y, r });
    for (const m of inRadius(ctx, x, y, r)) {
      ctx.damageMonster(p, m, p.dmg * 1.5 * pw * (ctx.isUndead(m) ? 2 : 1));
      const dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy) || 1;
      ctx.knockback(m, dx / d, dy / d, 60);
    }
    return null;
  },

  // Юстина: благословение союзникам
  blessing(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 200;
    const ids = [];
    for (const o of ctx.allies(p)) {
      if (o.dead || dist(o, p) > r) continue;
      o.blessUntil = now + 8000 * pw;
      ids.push(o.id);
    }
    ctx.pushFx({ t: 'skill', s: 'blessing', from: p.id, x: p.x, y: p.y, r, ids });
    return null;
  },

  // Джакомо: смена песни по кругу (вдохновение копится и тратится на усиление новой песни)
  songSwap(ctx, p, _t, now) {
    const ORDER = ['inspire', 'lullaby', 'mock'];
    p.form = ORDER[(ORDER.indexOf(p.form) + 1) % ORDER.length];
    p.songPower = 1 + (p.inspiration || 0) / 100;
    p.songPowerUntil = now + 10000;
    p.inspiration = 0;
    ctx.pushFx({ t: 'skill', s: 'songSwap', from: p.id, x: p.x, y: p.y, song: p.form });
    return null;
  },

  // Джакомо: звучный аккорд — урон и оглушение вокруг, усиливается вдохновением
  resonantChord(ctx, p, _t, now) {
    const pw = 1 + (p.inspiration || 0) / 100, r = 120;
    p.inspiration = 0;
    ctx.pushFx({ t: 'skill', s: 'resonantChord', from: p.id, x: p.x, y: p.y, r, pw });
    for (const m of inRadius(ctx, p.x, p.y, r)) {
      m.stunUntil = Math.max(m.stunUntil || 0, now + 1500);
      ctx.damageMonster(p, m, p.dmg * 1.6 * pw);
    }
    return null;
  },

  // Джакомо: овация — союзникам ускорение перезарядки и усиленная следующая атака
  ovation(ctx, p, _t, now) {
    const r = 200, ids = [];
    for (const o of ctx.allies(p)) {
      if (o.dead || dist(o, p) > r) continue;
      for (const id of Object.keys(o.skillReadyAt || {})) o.skillReadyAt[id] = Math.max(now, o.skillReadyAt[id] - 3000);
      if (o !== p) ctx.syncCooldowns(o, now);
      o.nextAttackBoost = 1.5;
      ids.push(o.id);
    }
    ctx.pushFx({ t: 'skill', s: 'ovation', from: p.id, x: p.x, y: p.y, ids });
    return null;
  },

  // Орион: поднятие мертвеца — павший монстр становится слугой со своей силой
  raiseCorpse(ctx, p, _t, now) {
    const corpse = ctx.takeCorpse(p.x, p.y, 250, now);
    if (!corpse) return 'Нет павших монстров рядом';
    ctx.raiseMinion(p, corpse, now);
    return null;
  },

  // Орион: тёмная стрела — урон и ослабление
  darkArrow(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const flight = Math.min(400, dist(p, t) * 1.3);
    ctx.pushFx({ t: 'skill', s: 'darkArrow', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, flight });
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      t.weakUntil = Math.max(t.weakUntil || 0, Date.now() + 5000);
      ctx.damageMonster(p, t, p.dmg * 1.8);
    }, flight);
    return null;
  },

  // Орион: пожирание душ — урон вокруг, лечение себе и слугам
  soulDevour(ctx, p, _t, now) {
    const r = 150;
    const targets = inRadius(ctx, p.x, p.y, r);
    ctx.pushFx({ t: 'skill', s: 'soulDevour', from: p.id, x: p.x, y: p.y, r, ids: targets.map((m) => m.id) });
    let dealt = 0;
    for (const m of targets) dealt += ctx.damageMonster(p, m, p.dmg);
    if (dealt > 0) ctx.healPlayer(p, dealt / 3);
    for (const pet of p.pets) if (!pet.down) pet.hp = Math.min(pet.maxHp, pet.hp + pet.maxHp * 0.3);
    return null;
  },

  // Фаэлин: звёздный выстрел — урон и звёздная метка
  starShot(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const flight = Math.min(400, dist(p, t) * 1.2);
    ctx.pushFx({ t: 'skill', s: 'starShot', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, flight });
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      t.starBy = p.id; t.starUntil = Date.now() + 12000;
      t.fearUntil = 0; t.confusedUntil = 0; // метка не даёт скрыться
      t.slowUntil = Math.max(t.slowUntil || 0, Date.now() + 3000); // 2.01: свет сковывает — замедление на 3 с (и героя на арене)
      ctx.damageMonster(p, t, p.dmg * 2);
    }, flight);
    return null;
  },

  // Фаэлин: град света — три волны по области
  lightHail(ctx, p, t) {
    if (!t) return 'Нет цели';
    const r = 110, x = t.x, y = t.y;
    ctx.pushFx({ t: 'skill', s: 'lightHail', from: p.id, x, y, r });
    for (let i = 0; i < 3; i++) setTimeout(() => { if (alive(ctx, p)) for (const m of inRadius(ctx, x, y, r)) ctx.damageMonster(p, m, p.dmg * 0.8); }, 300 + i * 350);
    return null;
  },

  // Фаэлин: свет ветра — ускорение себя и союзников
  windLight(ctx, p, _t, now) {
    const ids = [];
    for (const o of ctx.allies(p)) {
      if (o.dead || dist(o, p) > 200) continue;
      o.hasteUntil = now + 7000; ids.push(o.id); o.dirty = true;
    }
    ctx.pushFx({ t: 'skill', s: 'windLight', from: p.id, x: p.x, y: p.y, ids });
    return null;
  },

  // Илирия: арканный залп — 5 снарядов после подготовки
  arcaneVolley(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1;
    ctx.pushFx({ t: 'skill', s: 'casting', from: p.id, x: p.x, y: p.y, ms: 500 });
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        if (!alive(ctx, p, t) || p.dead) return;
        ctx.pushFx({ t: 'skill', s: 'arcaneMissile', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, quiet: true });
        ctx.damageMonster(p, t, p.dmg * 0.6 * pw);
        for (const m of inRadius(ctx, t.x, t.y, 60)) if (m !== t) ctx.damageMonster(p, m, p.dmg * 0.3 * pw);
      }, 500 + i * 130);
    }
    return null;
  },

  // Илирия: ледяная хватка — обездвиживание и урон со временем после подготовки
  iceGrip(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, r = 100, x = t.x, y = t.y;
    ctx.pushFx({ t: 'skill', s: 'casting', from: p.id, x: p.x, y: p.y, ms: 800 });
    setTimeout(() => {
      if (!alive(ctx, p) || p.dead) return;
      const tn = Date.now();
      ctx.pushFx({ t: 'skill', s: 'iceGrip', from: p.id, x, y, r, quiet: true });
      for (const m of inRadius(ctx, x, y, r)) {
        m.rootUntil = Math.max(m.rootUntil || 0, tn + 3000);
        m.frozenUntil = tn + 3000;
        m.dots = (m.dots || []).concat({ until: tn + 4000, dps: p.dmg * 0.5 * pw, by: p.id });
        ctx.damageMonster(p, m, p.dmg * 0.8 * pw);
      }
    }, 800);
    return null;
  },

  // Илирия: магический барьер с отражением
  magicBarrier(ctx, p, _t, now) {
    const pw = p.castPower || 1;
    ctx.giveShield(p, p.maxHp * 0.3 * pw, now + 8000);
    p.reflectShieldUntil = now + 8000;
    ctx.pushFx({ t: 'skill', s: 'magicBarrier', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // Тибор: эликсир по очереди, повышает токсичность
  elixir(ctx, p, _t, now) {
    const ORDER = ['thunder', 'blizzard', 'swallow', 'oriole'];
    const potion = p.potion || 'thunder';
    p.potion = ORDER[(ORDER.indexOf(potion) + 1) % ORDER.length];
    p.potions = p.potions || {};
    p.potions[potion] = now + 15000;
    if (potion === 'blizzard') p.hasteUntil = now + 15000;
    if (potion === 'swallow') { p.regenUntil = now + 15000; p.regenRate = 0.03; }
    p.tox = (p.tox || 0) + 30;
    let poisoned = false;
    if (p.tox > 100) {
      poisoned = true;
      p.tox = 0; // отравление «очищает»: −15% здоровья, токсичность сбрасывается (иначе каждое следующее зелье снова травило)
      const dmg = Math.min(p.hp - 1, p.maxHp * 0.15);
      p.hp -= dmg;
      ctx.pushFx({ t: 'hit', kind: 'p', target: p.id, dmg: Math.round(dmg), from: null });
    }
    ctx.pushFx({ t: 'skill', s: 'elixir', from: p.id, x: p.x, y: p.y, potion, poisoned });
    return null;
  },

  // Тибор: знаки по очереди — Игни, Аард, Квен
  witcherSign(ctx, p, t, now) {
    const ORDER = ['igni', 'aard', 'quen'];
    const sign = p.sign || 'igni';
    if (sign !== 'quen' && !t) return 'Нет цели рядом';
    p.sign = ORDER[(ORDER.indexOf(sign) + 1) % ORDER.length];
    if (sign === 'quen') {
      ctx.giveShield(p, p.maxHp * 0.25, now + 10000);
      ctx.pushFx({ t: 'skill', s: 'witcherSign', from: p.id, x: p.x, y: p.y, sign });
      return null;
    }
    let dx = t.x - p.x, dy = t.y - p.y;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    p.dir = dx < 0 ? -1 : 1;
    ctx.pushFx({ t: 'skill', s: 'witcherSign', from: p.id, x: p.x, y: p.y, dx, dy, sign });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, dist2 = Math.hypot(rx, ry);
      if (dist2 > 150 || (rx * dx + ry * dy) / (dist2 || 1) < 0.5) continue; // конус ~60°
      if (sign === 'igni') {
        m.burnUntil = now + 4000;
        m.dots = (m.dots || []).concat({ until: now + 4000, dps: p.dmg * 0.35, by: p.id });
        ctx.damageMonster(p, m, p.dmg * 1.6);
      } else {
        ctx.knockback(m, rx / (dist2 || 1), ry / (dist2 || 1), 80);
        m.stunUntil = Math.max(m.stunUntil || 0, now + 1000);
        ctx.damageMonster(p, m, p.dmg * 0.8);
      }
    }
    return null;
  },

  // Тибор: вихрь клинков — три удара вокруг
  bladeWhirl(ctx, p) {
    ctx.pushFx({ t: 'skill', s: 'bloodWhirl', from: p.id, x: p.x, y: p.y, r: 90, steel: true });
    for (let i = 0; i < 3; i++) {
      setTimeout(() => { if (alive(ctx, p) && !p.dead) for (const m of inRadius(ctx, p.x, p.y, 90)) ctx.damageMonster(p, m, p.dmg * 0.75); }, i * 200);
    }
    return null;
  },

  // Ингрид: турель (до 3), на максимуме — ремонт самой повреждённой
  buildTurret(ctx, p, _t, now) {
    const turrets = p.pets.filter((pet) => pet.kind === 'turret');
    if (turrets.length >= 3) {
      const worst = turrets.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      worst.down = false; worst.hp = worst.maxHp;
      ctx.pushFx({ t: 'skill', s: 'repair', from: p.id, x: worst.x, y: worst.y });
      return null;
    }
    const pet = createDevice(p, 'turret');
    pet.x = p.x + p.dir * 26; pet.y = p.y + 8;
    ctx.addPet(p, pet);
    ctx.pushFx({ t: 'skill', s: 'buildTurret', from: p.id, x: pet.x, y: pet.y });
    return null;
  },

  // Ингрид: бомба по области с отбрасыванием
  bomb(ctx, p, t) {
    if (!t) return 'Нет цели';
    const r = 90, x = t.x, y = t.y, flight = Math.min(500, dist(p, t) * 1.5);
    ctx.pushFx({ t: 'skill', s: 'bomb', from: p.id, fx: p.x, fy: p.y, x, y, r, flight });
    setTimeout(() => {
      if (!alive(ctx, p)) return;
      for (const m of inRadius(ctx, x, y, r)) {
        ctx.damageMonster(p, m, p.dmg * 2);
        const dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy) || 1;
        ctx.knockback(m, dx / d, dy / d, 70);
      }
    }, flight);
    return null;
  },

  // Ингрид: ремонт и разгон механизмов
  overclock(ctx, p, _t, now) {
    const turrets = p.pets.filter((pet) => pet.kind === 'turret');
    if (!turrets.length) return 'Нет механизмов';
    for (const pet of turrets) { pet.down = false; pet.hp = pet.maxHp; pet.boostUntil = now + 8000; }
    ctx.pushFx({ t: 'skill', s: 'overclock', from: p.id, x: p.x, y: p.y, ids: turrets.map((pet) => pet.id) });
    return null;
  },

  // Талмира: небесное копьё — урон и пригвождение
  heavenSpear(ctx, p, t) {
    if (!t) return 'Нет цели';
    const flight = Math.min(350, dist(p, t) * 1.2);
    ctx.pushFx({ t: 'skill', s: 'heavenSpear', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, flight });
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      t.rootUntil = Math.max(t.rootUntil || 0, Date.now() + 2500);
      ctx.damageMonster(p, t, p.dmg * 1.8);
    }, flight);
    return null;
  },

  // Талмира: взлёт на 5 с, при приземлении — удар сверху
  takeFlight(ctx, p, _t, now) {
    p.flyUntil = now + 5000;
    for (const m of ctx.monsters.values()) if (m.target === p.id) m.target = null;
    ctx.pushFx({ t: 'skill', s: 'takeFlight', from: p.id, x: p.x, y: p.y });
    setTimeout(() => {
      if (!ctx.players.has(p.id) || p.dead) return;
      ctx.pushFx({ t: 'skill', s: 'dive', from: p.id, x: p.x, y: p.y, r: 90 });
      for (const m of inRadius(ctx, p.x, p.y, 90)) ctx.damageMonster(p, m, p.dmg * 1.5);
    }, 5000);
    return null;
  },

  // Талмира: клич валькирии — бафф союзникам и страх монстрам
  valkyrieCry(ctx, p, _t, now) {
    for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= 200) o.cryUntil = now + 8000;
    // 22.12: урон ×0,8 вокруг; в полёте без страха — монстры остаются под ударом приземления
    const fly = p.flyUntil > now;
    for (const m of inRadius(ctx, p.x, p.y, 150)) {
      ctx.damageMonster(p, m, p.dmg * 0.8);
      if (!fly) { m.fearUntil = now + 2000; m.fearX = p.x; m.fearY = p.y; m.target = null; }
    }
    ctx.pushFx({ t: 'skill', s: 'valkyrieCry', from: p.id, x: p.x, y: p.y, r: 200 });
    return null;
  },

  // Сангвейн: кровавый шип — урон и кровотечение (плата здоровьем — hpCost)
  bloodSpike(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const flight = Math.min(350, dist(p, t) * 1.2);
    ctx.pushFx({ t: 'skill', s: 'bloodSpike', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, flight });
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      t.bleedUntil = Date.now() + 5000;
      t.dots = (t.dots || []).concat({ until: Date.now() + 5000, dps: p.dmg * 0.4, by: p.id });
      ctx.damageMonster(p, t, p.dmg * 1.8);
    }, flight);
    return null;
  },

  // Сангвейн: ритуал крови — мощный урон вокруг
  bloodRitual(ctx, p) {
    const r = 130;
    ctx.pushFx({ t: 'skill', s: 'bloodRitual', from: p.id, x: p.x, y: p.y, r });
    setTimeout(() => {
      if (!alive(ctx, p) || p.dead) return;
      let dealt = 0;
      for (const m of inRadius(ctx, p.x, p.y, r)) dealt += ctx.damageMonster(p, m, p.dmg * 3) || 0;
      // 2.01: кровь возвращается — 40% нанесённого урона (не больше 25% здоровья за ритуал)
      if (dealt > 0) ctx.healPlayer(p, Math.min(dealt * 0.4, p.maxHp * 0.25));
    }, 300);
    return null;
  },

  // Сангвейн: кровавая связь — урон делится между связанными
  bloodBond(ctx, p, _t, now) {
    const targets = inRadius(ctx, p.x, p.y, 160);
    if (targets.length < 2) return 'Нужно хотя бы два монстра рядом';
    for (const m of targets) { m.bondBy = p.id; m.bondUntil = now + 8000; }
    ctx.pushFx({ t: 'skill', s: 'bloodBond', from: p.id, x: p.x, y: p.y, pts: targets.map((m) => [Math.round(m.x), Math.round(m.y)]) });
    return null;
  },

  // Зефира: дыхание дракона конусом; после выдоха аспект сменяется
  dragonBreath(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const ORDER = ['fire', 'ice', 'poison', 'lightning'];
    const asp = p.form || 'fire', pw = p.castPower || 1;
    let dx = t.x - p.x, dy = t.y - p.y;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    p.dir = dx < 0 ? -1 : 1;
    const hit = [];
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, dd = Math.hypot(rx, ry);
      if (dd <= 170 && (rx * dx + ry * dy) / (dd || 1) >= 0.55) hit.push(m);
    }
    if (asp === 'lightning') {
      // Молния перескакивает ещё на 2 врагов от цели
      const chain = [t];
      while (chain.length < 3) {
        const last = chain[chain.length - 1];
        let next = null, best = 140;
        for (const m of ctx.monsters.values()) { if (chain.includes(m) || hit.includes(m)) continue; const q = dist(m, last); if (q < best) { best = q; next = m; } }
        if (!next) break;
        chain.push(next);
      }
      for (const m of chain) if (!hit.includes(m)) hit.push(m);
    }
    ctx.pushFx({ t: 'skill', s: 'dragonBreath', from: p.id, x: p.x, y: p.y, dx, dy, asp, pts: hit.map((m) => [Math.round(m.x), Math.round(m.y)]) });
    for (const m of hit) {
      if (asp === 'fire') { m.burnUntil = now + 4000; m.dots = (m.dots || []).concat({ until: now + 4000, dps: p.dmg * 0.4 * pw, by: p.id }); }
      if (asp === 'ice') { m.stunUntil = Math.max(m.stunUntil || 0, now + 1500); m.frozenUntil = now + 1500; }
      if (asp === 'poison') { m.poisonUntil = now + 6000; m.slowUntil = Math.max(m.slowUntil || 0, now + 6000); m.dots = (m.dots || []).concat({ until: now + 6000, dps: p.dmg * 0.55 * pw, by: p.id }); }
      ctx.damageMonster(p, m, p.dmg * 1.5 * pw);
    }
    p.form = ORDER[(ORDER.indexOf(asp) + 1) % ORDER.length];
    return null;
  },

  // Зефира: драконьи крылья — взлёт и падение на цель
  dragonWings(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const asp = p.form || 'fire', pw = p.castPower || 1, tid = t.id, range = 280;
    let x = t.x, y = t.y;
    p.flyUntil = now + 1000;
    for (const m of ctx.monsters.values()) if (m.target === p.id) m.target = null;
    ctx.pushFx({ t: 'skill', s: 'takeFlight', from: p.id, x: p.x, y: p.y, quiet: true });
    setTimeout(() => {
      if (!ctx.players.has(p.id) || p.dead) return;
      // Пикируем туда, где цель сейчас (она могла отойти за секунду полёта), но не дальше дальности умения от героя
      const m0 = ctx.monsters.get(tid);
      if (m0 && m0.hp > 0 && Math.hypot(m0.x - p.x, m0.y - p.y) <= range + 60) { x = m0.x; y = m0.y; }
      const at = ctx.teleport(p, x, y + 4);
      if (!at) return; // некуда приземлиться (стена) — остаёмся на месте, без удара
      x = at[0]; y = at[1] - 4;
      const tn = Date.now();
      ctx.pushFx({ t: 'skill', s: 'dragonDive', from: p.id, x, y, r: 95, asp });
      for (const m of inRadius(ctx, x, y, 95)) {
        if (asp === 'fire') { m.burnUntil = tn + 3000; m.dots = (m.dots || []).concat({ until: tn + 3000, dps: p.dmg * 0.3 * pw, by: p.id }); }
        if (asp === 'ice') m.slowUntil = Math.max(m.slowUntil || 0, tn + 3000);
        if (asp === 'poison') { m.poisonUntil = tn + 4000; m.dots = (m.dots || []).concat({ until: tn + 4000, dps: p.dmg * 0.3 * pw, by: p.id }); }
        if (asp === 'lightning') m.stunUntil = Math.max(m.stunUntil || 0, tn + 800);
        ctx.damageMonster(p, m, p.dmg * 2 * pw);
      }
    }, 1000);
    return null;
  },

  // Зефира: звериная мощь
  beastMight(ctx, p, _t, now) {
    p.mightUntil = now + 8000;
    ctx.pushFx({ t: 'skill', s: 'beastMight', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // Морвен: удар мрака — урон и страх (ослабление)
  gloomStrike(ctx, p, t, now) {
    if (!t) return 'Нет цели рядом';
    ctx.pushFx({ t: 'skill', s: 'gloomStrike', from: p.id, x: t.x, y: t.y });
    for (const m of inRadius(ctx, t.x, t.y, 70)) m.weakUntil = Math.max(m.weakUntil || 0, now + 5000);
    ctx.damageMonster(p, t, p.dmg * 1.8);
    return null;
  },

  // Морвен: тёмная вспышка — тратит весь мрак
  darkBurst(ctx, p) {
    const dark = p.res || 0;
    if (dark < 10) return 'Слишком мало мрака';
    p.res = 0;
    const mult = 1 + 0.04 * dark;
    ctx.pushFx({ t: 'skill', s: 'darkBurst', from: p.id, x: p.x, y: p.y, r: 130, power: mult });
    for (const m of inRadius(ctx, p.x, p.y, 130)) ctx.damageMonster(p, m, p.dmg * mult);
    return null;
  },

  // Морвен: печать тьмы
  darkSeal(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    t.darkSealBy = p.id; t.darkSealUntil = now + 12000;
    ctx.pushFx({ t: 'skill', s: 'darkSeal', from: p.id, x: t.x, y: t.y });
    return null;
  },

  // Эмет: каменный кулак
  stoneFist(ctx, p, t, now) {
    if (!t) return 'Нет цели рядом';
    t.stunUntil = Math.max(t.stunUntil || 0, now + 1500);
    ctx.pushFx({ t: 'skill', s: 'stoneFist', from: p.id, x: t.x, y: t.y });
    ctx.damageMonster(p, t, p.dmg * 2.2);
    return null;
  },

  // Эмет: землетрясение
  golemQuake(ctx, p, _t, now) {
    const r = 120;
    ctx.pushFx({ t: 'skill', s: 'golemQuake', from: p.id, x: p.x, y: p.y, r });
    for (const m of inRadius(ctx, p.x, p.y, r)) {
      m.stunUntil = Math.max(m.stunUntil || 0, now + 1200);
      ctx.damageMonster(p, m, p.dmg * 1.4);
    }
    return null;
  },

  // Эмет: каменная броня — защита ценой скорости
  stoneArmor(ctx, p, _t, now) {
    p.stoneArmorUntil = now + 8000;
    ctx.pushFx({ t: 'skill', s: 'stoneArmor', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // ---------- Селена ----------
  moonBeam(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const ph = p.form || 'waxing', pw = p.castPower || 1;
    ctx.pushFx({ t: 'skill', s: 'moonBeam', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, ph });
    if (ph === 'waxing') ctx.damageMonster(p, t, p.dmg * 2.2 * pw);
    else {
      if (ph === 'waning') t.slowUntil = Math.max(t.slowUntil || 0, now + 4000);
      if (ph === 'newmoon') { t.fearUntil = now + 2500; t.fearX = p.x; t.fearY = p.y; t.target = null; }
      if (ph === 'full') for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= 180) ctx.healPlayer(o, o.maxHp * 0.12 * pw);
      ctx.damageMonster(p, t, p.dmg * 1.4 * pw);
    }
    return null;
  },
  phaseShift(ctx, p, _t, now) {
    const ORDER = ['waxing', 'full', 'waning', 'newmoon'];
    p.form = ORDER[(ORDER.indexOf(p.form) + 1) % ORDER.length];
    ctx.pushFx({ t: 'skill', s: 'phaseShift', from: p.id, x: p.x, y: p.y, ph: p.form });
    return null;
  },
  moonVeil(ctx, p, _t, now) {
    const ph = p.form || 'waxing', ids = [];
    for (const o of ctx.allies(p)) {
      if (o.dead || dist(o, p) > 200) continue;
      ids.push(o.id);
      if (ph === 'waxing') o.cryUntil = Math.max(o.cryUntil || 0, now + 6000);
      if (ph === 'full') { o.regenUntil = now + 6000; o.regenRate = 0.03; }
      if (ph === 'waning') ctx.giveShield(o, o.maxHp * 0.2, now + 8000);
      if (ph === 'newmoon') { o.stealthUntil = now + 4000; for (const m of ctx.monsters.values()) if (m.target === o.id) m.target = null; }
    }
    ctx.pushFx({ t: 'skill', s: 'moonVeil', from: p.id, x: p.x, y: p.y, ph, ids });
    return null;
  },

  // ---------- Сирокко ----------
  sandVortex(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, x = t.x, y = t.y;
    ctx.pushFx({ t: 'skill', s: 'sandVortex', from: p.id, x, y, r: 80 });
    for (const m of inRadius(ctx, x, y, 80)) { m.weakUntil = Math.max(m.weakUntil || 0, now + 4000); m.blindUntil = now + 4000; ctx.damageMonster(p, m, p.dmg * 1.4 * pw); }
    // Песчаная зона: ослепляет монстров внутри каждую секунду
    p.sandZones = (p.sandZones || []).filter((z) => z.until > now);
    if (p.sandZones.length >= 4) { p.sandZones[0].until = now; p.sandZones.shift(); }
    const zone = ctx.addGround({ kind: 'sand', owner: p.id, x, y, r: 90, until: now + 12000,
      tick(tn) { for (const m of inRadius(ctx, x, y, 90)) { m.weakUntil = Math.max(m.weakUntil || 0, tn + 1200); m.blindUntil = tn + 1200; } } });
    p.sandZones.push(zone);
    return null;
  },
  duneWave(ctx, p, t) {
    const pw = p.castPower || 1, len = 190, width = 50;
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    ctx.pushFx({ t: 'skill', s: 'duneWave', from: p.id, x: p.x, y: p.y, dx, dy, len });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, along = rx * dx + ry * dy, across = Math.abs(rx * dy - ry * dx);
      if (along < -10 || along > len || across > width) continue;
      ctx.damageMonster(p, m, p.dmg * 1.6 * pw);
      ctx.knockback(m, dx, dy, 70);
    }
    return null;
  },
  desertBreath(ctx, p, _t, now) {
    const pw = p.castPower || 1;
    const zones = (p.sandZones || []).filter((z) => z.until > now);
    if (!zones.length) return 'Нет песчаных зон';
    const hit = new Set();
    for (const z of zones) for (const m of inRadius(ctx, z.x, z.y, z.r)) hit.add(m);
    for (const m of hit) {
      m.slowUntil = Math.max(m.slowUntil || 0, now + 5000);
      m.dots = (m.dots || []).concat({ until: now + 5000, dps: p.dmg * 0.5 * pw, by: p.id });
    }
    ctx.pushFx({ t: 'skill', s: 'desertBreath', from: p.id, x: p.x, y: p.y, zones: zones.map((z) => [Math.round(z.x), Math.round(z.y)]) });
    return null;
  },

  // ---------- Блейз ----------
  blazeBall(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, flight = Math.min(400, dist(p, t) * 1.3);
    p.heatGain = 15;
    ctx.pushFx({ t: 'skill', s: 'blazeBall', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, flight });
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      const tn = Date.now();
      t.burnUntil = tn + 4000;
      t.dots = (t.dots || []).concat({ until: tn + 4000, dps: p.dmg * 0.4 * pw, by: p.id });
      ctx.damageMonster(p, t, p.dmg * 1.8 * pw);
    }, flight);
    return null;
  },
  flameWave(ctx, p, t) {
    const pw = p.castPower || 1;
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    p.heatGain = 20;
    ctx.pushFx({ t: 'skill', s: 'flameWave', from: p.id, x: p.x, y: p.y, dx, dy });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, dd = Math.hypot(rx, ry);
      if (dd > 160 || (rx * dx + ry * dy) / (dd || 1) < 0.5) continue;
      ctx.damageMonster(p, m, p.dmg * 1.5 * pw);
      ctx.knockback(m, rx / (dd || 1), ry / (dd || 1), 60);
    }
    return null;
  },
  flashover(ctx, p) {
    const heat = p.heat || 0, mult = 1 + 0.04 * heat;
    p.heat = 0; p.heatGain = 0;
    ctx.pushFx({ t: 'skill', s: 'flashover', from: p.id, x: p.x, y: p.y, r: 120, power: mult });
    for (const m of inRadius(ctx, p.x, p.y, 120)) ctx.damageMonster(p, m, p.dmg * mult);
    return null;
  },

  // ---------- Гардин ----------
  carveRune(ctx, p, _t, now) {
    const ORDER = ['fire', 'ward', 'heal'];
    const type = p.rune || 'fire';
    p.rune = ORDER[(ORDER.indexOf(type) + 1) % ORDER.length];
    p.lastRune = type;
    p.runes = (p.runes || []).filter((r) => r.until > now);
    if (p.runes.length >= 4) { p.runes[0].until = now; p.runes.shift(); }
    const x = p.x, y = p.y + 6;
    const rune = ctx.addGround({ kind: 'rune', sub: type, owner: p.id, x, y, r: 45, until: now + 40000, period: 300,
      tick(tn) {
        if (!ctx.players.has(p.id)) return;
        if (inRadius(ctx, x, y, 45).length) { explodeRune(ctx, p, rune, 1); }
      } });
    p.runes.push(rune);
    ctx.pushFx({ t: 'skill', s: 'carveRune', from: p.id, x, y, type });
    return null;
  },
  activateRunes(ctx, p, _t, now) {
    const runes = (p.runes || []).filter((r) => r.until > now);
    if (!runes.length) return 'Нет установленных рун';
    for (const r of runes) explodeRune(ctx, p, r, 1.5);
    p.runeBuffUntil = now + 6000;
    ctx.giveShield(p, p.maxHp * 0.2, now + 8000);
    ctx.pushFx({ t: 'skill', s: 'activateRunes', from: p.id, x: p.x, y: p.y });
    return null;
  },
  weaponRune(ctx, p, _t, now) {
    p.weaponRuneUntil = now + 10000;
    p.weaponRuneType = p.lastRune || 'fire';
    ctx.pushFx({ t: 'skill', s: 'weaponRune', from: p.id, x: p.x, y: p.y, type: p.weaponRuneType });
    return null;
  },

  // ---------- Элнаэрис ----------
  gatherSouls(ctx, p, _t, now) {
    let n = 0, c;
    const pts = [];
    while ((c = ctx.takeCorpse(p.x, p.y, 260, now))) { n++; pts.push([Math.round(c.x), Math.round(c.y)]); }
    // 2.01: павших нет — вырывает душу из живой цели рядом (урон ×1.2, так — до 10 душ): работает и против босса, и против героя
    if (!n && _t && !_t.dead && dist(p, _t) <= 260 && alive(ctx, p, _t)) {
      if ((p.souls || 0) >= 10) return 'Из живой цели — не больше 10 душ';
      n = 1; pts.push([Math.round(_t.x), Math.round(_t.y)]); ctx.damageMonster(p, _t, p.dmg * 1.2);
    }
    if (!n) return 'Рядом нет павших монстров и цели';
    p.souls = Math.min(20, (p.souls || 0) + n);
    ctx.pushFx({ t: 'skill', s: 'gatherSouls', from: p.id, x: p.x, y: p.y, pts });
    return null;
  },
  soulWave(ctx, p, t, now) {
    if ((p.souls || 0) < 3) return 'Нужно хотя бы 3 души';
    const spend = Math.min(10, p.souls);
    p.souls -= spend;
    const len = 200, width = 55, mult = 1 + 0.25 * spend;
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    ctx.pushFx({ t: 'skill', s: 'soulWave', from: p.id, x: p.x, y: p.y, dx, dy, len, spend });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, along = rx * dx + ry * dy, across = Math.abs(rx * dy - ry * dx);
      if (along < -10 || along > len || across > width) continue;
      m.fearUntil = now + 2000; m.fearX = p.x; m.fearY = p.y; m.target = null;
      ctx.damageMonster(p, m, p.dmg * mult);
    }
    return null;
  },
  guideCall(ctx, p, _t, now) {
    if ((p.souls || 0) < 5) return 'Нужно 5 душ';
    p.souls -= 5;
    const wisps = p.pets.filter((pet) => pet.kind === 'wisp');
    if (wisps.length >= 2) ctx.removePet(wisps[0]);
    const pet = createSummon(p, 'wisp', p.x + p.dir * 24, p.y, 25000, now);
    pet.dmgAbs = p.dmg * (0.6 + 0.05 * p.souls);
    ctx.addPet(p, pet);
    ctx.pushFx({ t: 'skill', s: 'guideCall', from: p.id, x: pet.x, y: pet.y });
    return null;
  },

  // ---------- Гидеон ----------
  darkPrayer(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, amp = 0.2 + 0.02 * (p.darkCharges || 0);
    ctx.pushFx({ t: 'skill', s: 'darkPrayer', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y });
    for (const m of inRadius(ctx, t.x, t.y, 70)) {
      m.curseUntil = now + 8000; m.curseAmp = amp;
      ctx.damageMonster(p, m, p.dmg * 1.6 * pw);
    }
    return null;
  },
  sacrifice(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const big = isBig(ctx, t);
    if (t.hp > t.maxHp * (big ? 0.15 : 0.35)) return 'Жертва ещё слишком сильна';
    ctx.pushFx({ t: 'skill', s: 'sacrifice', from: p.id, x: t.x, y: t.y, fx: p.x, fy: p.y });
    ctx.damageMonster(p, t, big ? Math.min(t.hp + 1, p.dmg * BIG_HIT) : t.hp + 1, { fixed: true });
    p.darkCharges = Math.min(15, (p.darkCharges || 0) + 1);
    p.abyssUntil = now + 10000;
    ctx.healPlayer(p, p.maxHp * 0.1);
    p.dirty = true;
    return null;
  },
  abyssWrath(ctx, p, t, now) {
    const pw = p.castPower || 1, x = t ? t.x : p.x, y = t ? t.y : p.y, r = 110;
    ctx.pushFx({ t: 'skill', s: 'abyssWrath', from: p.id, x, y, r });
    for (const m of inRadius(ctx, x, y, r)) {
      m.fearUntil = now + 3000; m.fearX = x; m.fearY = y; m.target = null;
      ctx.damageMonster(p, m, p.dmg * 1.8 * pw);
    }
    return null;
  },

  // ---------- Волдан ----------
  deepWave(ctx, p, t) {
    const pw = p.castPower || 1, len = 200, width = 55;
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    ctx.pushFx({ t: 'skill', s: 'deepWave', from: p.id, x: p.x, y: p.y, dx, dy, len });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, along = rx * dx + ry * dy, across = Math.abs(rx * dy - ry * dx);
      if (along < -10 || along > len || across > width) continue;
      ctx.damageMonster(p, m, p.dmg * 1.6 * pw);
      ctx.knockback(m, dx, dy, 80);
    }
    return null;
  },
  createDeep(ctx, p, t, now) {
    const x = t ? t.x : p.x, y = t ? t.y : p.y;
    p.waterZones = (p.waterZones || []).filter((z) => z.until > now);
    if (p.waterZones.length >= 3) { p.waterZones[0].until = now; p.waterZones.shift(); }
    const zone = ctx.addGround({ kind: 'water', owner: p.id, x, y, r: 100, until: now + 15000, period: 500,
      tick(tn) { for (const m of inRadius(ctx, x, y, 100)) m.slowUntil = Math.max(m.slowUntil || 0, tn + 700); } });
    p.waterZones.push(zone);
    ctx.pushFx({ t: 'skill', s: 'createDeep', from: p.id, x, y, r: 100 });
    return null;
  },
  seaSpirits(ctx, p, _t, now) {
    const n = PASSIVES.deepBreath.inZone(p) ? 3 : 2;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const spirits = p.pets.filter((pet) => pet.kind === 'seaSpirit');
      if (spirits.length >= 4) ctx.removePet(spirits[0]);
      const a = (i / n) * Math.PI * 2;
      const pet = createSummon(p, 'seaSpirit', p.x + Math.cos(a) * 30, p.y + Math.sin(a) * 20, 20000, now);
      pet.dmgAbs = p.dmg * 0.6 * (p.castPower || 1);
      ctx.addPet(p, pet);
      pts.push([Math.round(pet.x), Math.round(pet.y)]);
    }
    ctx.pushFx({ t: 'skill', s: 'seaSpirits', from: p.id, x: p.x, y: p.y, pts });
    return null;
  },

  // ---------- Галатея ----------
  sirenSong(ctx, p, _t, now) {
    const stacks = p.songStacks || 0, dur = 4000 + 1000 * stacks, brawl = stacks >= 3;
    p.songStacks = 0; p.dirty = true;
    const ids = [];
    for (const m of inRadius(ctx, p.x, p.y, 200)) {
      if (m.starUntil > now) continue;
      m.charmUntil = now + dur; m.charmBy = p.id; m.target = null;
      if (brawl) { m.confusedUntil = now + dur; m.confusedBy = p.id; }
      ids.push(m.id);
    }
    ctx.pushFx({ t: 'skill', s: 'sirenSong', from: p.id, x: p.x, y: p.y, r: 200, brawl, ids });
    return null;
  },
  soundWave(ctx, p, _t, now) {
    const pw = p.castPower || 1;
    ctx.pushFx({ t: 'skill', s: 'soundWave', from: p.id, x: p.x, y: p.y, r: 140 });
    for (const m of inRadius(ctx, p.x, p.y, 140)) {
      m.stunUntil = Math.max(m.stunUntil || 0, now + 1500);
      ctx.damageMonster(p, m, p.dmg * 1.5 * pw);
    }
    return null;
  },
  drownedCall(ctx, p, _t, now) {
    let n = 0, c;
    while (n < 3 && (c = ctx.takeCorpse(p.x, p.y, 260, now))) {
      const pet = ctx.raiseMinion(p, c, now, true);
      pet.drowned = true;
      pet.label = 'Утопленник';
      n++;
    }
    if (!n) return 'Рядом нет павших монстров';
    ctx.pushFx({ t: 'skill', s: 'drownedCall', from: p.id, x: p.x, y: p.y, n });
    return null;
  },

  // ---------- Итилиор ----------
  iceArrow(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, flight = Math.min(350, dist(p, t) * 1.1);
    ctx.pushFx({ t: 'skill', s: 'iceArrow', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, flight });
    setTimeout(() => {
      if (!alive(ctx, p, t)) return;
      ctx.damageMonster(p, t, p.dmg * 1.7 * pw);
      addFrost(ctx, p, t, 35);
    }, flight);
    return null;
  },
  iceWall(ctx, p, t, now) {
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const off = t ? Math.min(90, Math.max(50, d / 2)) : 70;
    const x = p.x + dx * off, y = p.y + dy * off;
    // Стена перпендикулярна направлению на цель
    ctx.addGround({ kind: 'iceWall', owner: p.id, x, y, r: 80, wall: { nx: -dy, ny: dx, len: 160, thick: 22 }, ang: Math.atan2(dy, dx), until: now + 7000, tick() {} });
    ctx.pushFx({ t: 'skill', s: 'iceWall', from: p.id, x, y });
    return null;
  },
  frostBlast(ctx, p, _t, now) {
    const pw = p.castPower || 1;
    ctx.pushFx({ t: 'skill', s: 'frostBlast', from: p.id, x: p.x, y: p.y, r: 130 });
    for (const m of inRadius(ctx, p.x, p.y, 130)) {
      m.stunUntil = Math.max(m.stunUntil || 0, now + 2000); m.frozenUntil = now + 2000;
      ctx.damageMonster(p, m, p.dmg * 1.2 * pw);
      addFrost(ctx, p, m, 40);
    }
    return null;
  },

  // ---------- Флэйр ----------
  flameShift(ctx, p, _t, now) {
    const ORDER = ['spark', 'bonfire', 'avalanche'];
    p.form = ORDER[(ORDER.indexOf(p.form || 'bonfire') + 1) % ORDER.length];
    p.shiftBuffUntil = now + 4000;
    ctx.pushFx({ t: 'skill', s: 'flameShift', from: p.id, x: p.x, y: p.y, form: p.form, r: 90 });
    for (const m of inRadius(ctx, p.x, p.y, 90)) ctx.damageMonster(p, m, p.dmg * 0.8);
    return null;
  },
  flameBurst(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const f = p.form || 'bonfire', pw = p.castPower || 1;
    if (f === 'spark') {
      ctx.pushFx({ t: 'skill', s: 'flameBurst', from: p.id, form: f, fx: p.x, fy: p.y, x: t.x, y: t.y });
      t.burnUntil = now + 5000;
      t.dots = (t.dots || []).concat({ until: now + 5000, dps: p.dmg * 0.6 * pw, by: p.id });
      ctx.damageMonster(p, t, p.dmg * 1.4 * pw);
    } else if (f === 'bonfire') {
      ctx.pushFx({ t: 'skill', s: 'flameBurst', from: p.id, form: f, fx: p.x, fy: p.y, x: t.x, y: t.y, r: 75 });
      for (const m of inRadius(ctx, t.x, t.y, 75)) ctx.damageMonster(p, m, p.dmg * 1.6 * pw);
    } else {
      let dx = t.x - p.x, dy = t.y - p.y;
      const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      ctx.pushFx({ t: 'skill', s: 'flameBurst', from: p.id, form: f, x: p.x, y: p.y, dx, dy, len: 220 });
      for (const m of ctx.monsters.values()) {
        const rx = m.x - p.x, ry = m.y - p.y, along = rx * dx + ry * dy, across = Math.abs(rx * dy - ry * dx);
        if (along < -10 || along > 220 || across > 50) continue;
        ctx.damageMonster(p, m, p.dmg * 1.8 * pw);
      }
    }
    return null;
  },
  incinerate(ctx, p, _t, now) {
    const fl = p.flame ?? 100;
    if (fl < 30) return 'Пламя угасло — постойте на месте';
    const r = p.form === 'avalanche' ? 180 : 140, mult = (1 + 2 * fl / 100) * (p.castPower || 1);
    p.flame = 0; p.dirty = true;
    ctx.pushFx({ t: 'skill', s: 'incinerate', from: p.id, x: p.x, y: p.y, r, power: mult });
    for (const m of inRadius(ctx, p.x, p.y, r)) {
      m.burnUntil = now + 4000;
      m.dots = (m.dots || []).concat({ until: now + 4000, dps: p.dmg * 0.3, by: p.id });
      ctx.damageMonster(p, m, p.dmg * mult);
    }
    return null;
  },

  // ---------- Кальдеро ----------
  lavaStrike(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    ctx.pushFx({ t: 'skill', s: 'lavaStrike', from: p.id, x: t.x, y: t.y });
    t.burnUntil = now + 4000;
    t.dots = (t.dots || []).concat({ until: now + 4000, dps: p.dmg * 0.35, by: p.id });
    ctx.damageMonster(p, t, p.dmg * 2 * (p.castPower || 1));
    addLava(ctx, p, t.x, t.y, 50, now + 6000);
    return null;
  },
  eruption(ctx, p, _t, now) {
    ctx.pushFx({ t: 'skill', s: 'eruption', from: p.id, x: p.x, y: p.y, r: 120 });
    for (const m of inRadius(ctx, p.x, p.y, 120)) ctx.damageMonster(p, m, p.dmg * 1.3 * (p.castPower || 1));
    const a0 = Math.random() * Math.PI;
    for (let i = 0; i < 4; i++) {
      const a = a0 + (i / 4) * Math.PI * 2, x = p.x + Math.cos(a) * 70, y = p.y + Math.sin(a) * 45;
      if (!ctx.isSolidAt(x, y)) addLava(ctx, p, x, y, 60, now + 8000);
    }
    return null;
  },
  ashArmor(ctx, p, _t, now) {
    p.ashArmorUntil = now + 8000;
    ctx.pushFx({ t: 'skill', s: 'ashArmor', from: p.id, x: p.x, y: p.y });
    return null;
  },

  // ---------- Торден ----------
  stoneSpike(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    ctx.pushFx({ t: 'skill', s: 'stoneSpike', from: p.id, x: t.x, y: t.y });
    t.stunUntil = Math.max(t.stunUntil || 0, now + 1200);
    ctx.damageMonster(p, t, p.dmg * 1.8 * (p.castPower || 1));
    return null;
  },
  rift(ctx, p, t, now) {
    const pw = p.castPower || 1, len = 220;
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const cx = p.x + dx * (len / 2 + 15), cy = p.y + dy * (len / 2 + 15);
    const inRift = (m) => { const rx = m.x - cx, ry = m.y - cy; return Math.abs(rx * dx + ry * dy) <= len / 2 && Math.abs(rx * dy - ry * dx) <= 28; };
    for (const m of ctx.monsters.values()) if (inRift(m)) { m.stunUntil = Math.max(m.stunUntil || 0, now + 800); ctx.damageMonster(p, m, p.dmg * 1.3 * pw); }
    p.rifts = (p.rifts || []).filter((z) => z.until > now);
    if (p.rifts.length >= 3) { p.rifts[0].until = now; p.rifts.shift(); }
    const z = ctx.addGround({ kind: 'rift', owner: p.id, x: cx, y: cy, r: len / 2, ang: Math.atan2(dy, dx), until: now + 10000,
      tick(tn) {
        const owner = ctx.players.get(p.id);
        for (const m of ctx.monsters.values()) if (inRift(m)) { m.slowUntil = Math.max(m.slowUntil || 0, tn + 1200); if (owner) ctx.damageMonster(p, m, p.dmg * 0.4); }
      } });
    p.rifts.push(z);
    ctx.pushFx({ t: 'skill', s: 'rift', from: p.id, x: p.x, y: p.y, dx, dy, len });
    return null;
  },
  earthGrip(ctx, p, t, now) {
    const x = t ? t.x : p.x, y = t ? t.y : p.y;
    ctx.pushFx({ t: 'skill', s: 'earthGrip', from: p.id, x, y, r: 120 });
    for (const m of inRadius(ctx, x, y, 120)) { m.rootUntil = now + 3500; ctx.damageMonster(p, m, p.dmg * 0.8 * (p.castPower || 1)); }
    return null;
  },

  // ---------- Медея ----------
  gorgonGaze(ctx, p, t, now) {
    let dx = t ? t.x - p.x : p.dir, dy = t ? t.y - p.y : 0;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    ctx.pushFx({ t: 'skill', s: 'gorgonGaze', from: p.id, x: p.x, y: p.y, dx, dy });
    for (const m of ctx.monsters.values()) {
      const rx = m.x - p.x, ry = m.y - p.y, dd = Math.hypot(rx, ry);
      if (dd > 200 || (rx * dx + ry * dy) / (dd || 1) < 0.6) continue;
      m.stunUntil = Math.max(m.stunUntil || 0, now + 1200);
      m.dots = (m.dots || []).concat({ until: now + 4000, dps: p.dmg * 0.35, by: p.id });
      addPetrify(ctx, p, m, 50);
    }
    return null;
  },
  snakeSwarm(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const hit = [t, ...inRadius(ctx, t.x, t.y, 90).filter((m) => m !== t).slice(0, 2)];
    ctx.pushFx({ t: 'skill', s: 'snakeSwarm', from: p.id, fx: p.x, fy: p.y, pts: hit.map((m) => [Math.round(m.x), Math.round(m.y)]) });
    for (const m of hit) {
      m.poisonUntil = now + 5000;
      m.dots = (m.dots || []).concat({ until: now + 5000, dps: p.dmg * 0.35, by: p.id });
      ctx.damageMonster(p, m, p.dmg * 1.5 * (p.castPower || 1));
    }
    return null;
  },
  stoneBurst(ctx, p, _t, now) {
    const stones = inRadius(ctx, p.x, p.y, 260).filter((m) => m.stoneUntil > now);
    if (!stones.length) return 'Нет окаменевших монстров';
    const pts = stones.map((m) => [Math.round(m.x), Math.round(m.y)]);
    ctx.pushFx({ t: 'skill', s: 'stoneBurst', from: p.id, x: p.x, y: p.y, pts });
    for (const m of stones) {
      const x = m.x, y = m.y;
      m.stoneUntil = 0; m.stunUntil = 0;
      ctx.damageMonster(p, m, p.dmg * 2.5 * 1.3);
      for (const o of inRadius(ctx, x, y, 80)) if (o !== m) ctx.damageMonster(p, o, p.dmg * 1.2);
    }
    return null;
  },

  // ---------- Ву'гаж ----------
  rootLash(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    ctx.pushFx({ t: 'skill', s: 'rootLash', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y });
    ctx.damageMonster(p, t, p.dmg * 1.5 * (p.castPower || 1));
    const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) || 1;
    if (d > 45) ctx.knockback(t, dx / d, dy / d, d - 40);
    t.slowUntil = Math.max(t.slowUntil || 0, now + 1500);
    return null;
  },
  rootDown(ctx, p, _t, now) {
    p.rootSelfUntil = now + 4000;
    p.rootTick = now;
    ctx.pushFx({ t: 'skill', s: 'rootDown', from: p.id, x: p.x, y: p.y, r: 110 });
    return null;
  },
  bloom(ctx, p, _t, now) {
    ctx.pushFx({ t: 'skill', s: 'bloom', from: p.id, x: p.x, y: p.y, r: 180 });
    for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= 180) ctx.healPlayer(o, o.maxHp * 0.2);
    for (const m of inRadius(ctx, p.x, p.y, 140)) m.rootUntil = Math.max(m.rootUntil || 0, now + 2500);
    return null;
  },

  // ---------- Брильда ----------
  cutCrystal(ctx, p) {
    const ORDER = ['atk', 'def', 'heal', 'spd'];
    const f = p.facet || 'atk';
    p.facet = ORDER[(ORDER.indexOf(f) + 1) % ORDER.length];
    p.crystals = (p.crystals || []).concat(f).slice(-6);
    p.dirty = true;
    ctx.pushFx({ t: 'skill', s: 'cutCrystal', from: p.id, x: p.x, y: p.y, facet: f, quiet: true });
    return null;
  },
  crystalVolley(ctx, p, t, now) {
    const cr = p.crystals || [];
    if (!cr.length) return 'Нет кристаллов';
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, cnt = facetCounts(cr);
    const targets = [t, ...inRadius(ctx, t.x, t.y, 100).filter((m) => m !== t)];
    ctx.pushFx({ t: 'skill', s: 'crystalVolley', from: p.id, fx: p.x, fy: p.y, x: t.x, y: t.y, cr });
    cr.forEach((f, i) => {
      const m = targets[i % targets.length], k = facetPower(cnt, f);
      ctx.damageMonster(p, m, p.dmg * (0.8 + (f === 'atk' ? 0.6 * k : 0)) * pw);
      if (f === 'def') ctx.giveShield(p, p.maxHp * 0.05 * k, now + 8000);
      if (f === 'heal') ctx.healPlayer(p, p.maxHp * 0.05 * k);
      if (f === 'spd') { p.hasteUntil = Math.max(p.hasteUntil || 0, now + 3000 * k); m.slowUntil = Math.max(m.slowUntil || 0, now + 2000 * k); }
    });
    p.crystals = []; p.dirty = true;
    return null;
  },
  crystalBarrier(ctx, p, _t, now) {
    const cr = p.crystals || [];
    if (!cr.length) return 'Нет кристаллов';
    const cnt = facetCounts(cr);
    let amount = 0;
    for (const f of cr) amount += f === 'def' ? 0.13 * facetPower(cnt, 'def') : 0.08;
    ctx.giveShield(p, p.maxHp * amount, now + 8000);
    p.reflectShieldUntil = now + 8000;
    p.crystals = []; p.dirty = true;
    ctx.pushFx({ t: 'skill', s: 'crystalBarrier', from: p.id, x: p.x, y: p.y, cr });
    return null;
  },

  // ---------- Астрид (31.12) ----------
  starTrap(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, x = t.x, y = t.y;
    p.traps = (p.traps || []).filter((z) => z.until > now);
    if (p.traps.length >= 3) { p.traps[0].until = now; p.traps.shift(); }
    ctx.pushFx({ t: 'skill', s: 'starTrap', from: p.id, fx: p.x, fy: p.y, x, y });
    const z = ctx.addGround({ kind: 'starTrap', owner: p.id, x, y, r: 40, until: now + 15000, period: 250,
      tick() {
        if (!ctx.players.has(p.id) || z.until <= Date.now()) return;
        const near = inRadius(ctx, x, y, 40);
        if (!near.length) return;
        const T = Date.now(); z.until = T; // сработала
        ctx.pushFx({ t: 'skill', s: 'starTrapBoom', from: p.id, x, y, r: 90 });
        for (const m of inRadius(ctx, x, y, 90)) { ctx.damageMonster(p, m, p.dmg * 2 * pw); if (ctx.monsters.has(m.id)) m.rootUntil = Math.max(m.rootUntil || 0, T + 2000); }
      } });
    p.traps.push(z);
    return null;
  },
  starVolley(ctx, p, t, now) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, x = t.x, y = t.y, r = 110;
    let n = 0;
    const z = ctx.addGround({ kind: 'volley', owner: p.id, x, y, r, until: now + 1300, period: 500,
      tick() { if (!ctx.players.has(p.id) || n >= 3) return; n++; ctx.pushFx({ t: 'skill', s: 'starVolley', from: p.id, x, y, r, quiet: n > 1 });
        for (const m of inRadius(ctx, x, y, r)) ctx.damageMonster(p, m, p.dmg * 1.2 * pw); } });
    z.next = now; // первая волна сразу
    return null;
  },
  heavenShot(ctx, p, t) {
    if (!t) return 'Нет цели';
    const pw = p.castPower || 1, L = 420;
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const ex = p.x + ux * L, ey = p.y + uy * L;
    ctx.pushFx({ t: 'skill', s: 'heavenShot', from: p.id, fx: p.x, fy: p.y, x: Math.round(ex), y: Math.round(ey) });
    for (const m of inRadius(ctx, p.x + ux * L / 2, p.y + uy * L / 2, L / 2 + 30)) {
      const k = (m.x - p.x) * ux + (m.y - p.y) * uy, off = Math.abs((m.x - p.x) * uy - (m.y - p.y) * ux);
      if (k < -10 || k > L || off > 34 + (m.size || 0) / 2) continue;
      const boss = m.rank === 'boss' || m.rank === 'world' || m.rank === 'mini';
      ctx.damageMonster(p, m, p.dmg * 4 * pw * (boss ? 1.3 : 1));
    }
    return null;
  },

  // ---------- Торнвуд (31.12) ----------
  thornGrip(ctx, p, _t, now) {
    const pw = p.castPower || 1, x = p.x, y = p.y, r = 130;
    ctx.pushFx({ t: 'skill', s: 'thornGrip', from: p.id, x, y, r });
    for (const m of inRadius(ctx, x, y, r)) { ctx.damageMonster(p, m, p.dmg * 0.8 * pw); if (ctx.monsters.has(m.id)) m.rootUntil = Math.max(m.rootUntil || 0, now + 2000); }
    ctx.addGround({ kind: 'thorns', owner: p.id, x, y, r, until: now + 5000, period: 1000,
      tick() { if (!ctx.players.has(p.id)) return; for (const m of inRadius(ctx, x, y, r)) ctx.damageMonster(p, m, p.dmg * 0.4 * pw); } });
    return null;
  },
  thornBark(ctx, p, _t, now) {
    p.thornBarkUntil = now + 6000; p.dirty = true;
    ctx.pushFx({ t: 'skill', s: 'thornBark', from: p.id, x: p.x, y: p.y });
    return null;
  },
  wildThorns(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 90;
    ctx.pushFx({ t: 'skill', s: 'wildThorns', from: p.id, x: p.x, y: p.y, r: 140 });
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 3, x = p.x + Math.cos(a) * 55, y = p.y + Math.sin(a) * 55;
      ctx.addGround({ kind: 'sprout', owner: p.id, x, y, r, until: now + 8000, period: 1000,
        tick() { if (!ctx.players.has(p.id)) return; for (const m of inRadius(ctx, x, y, r)) ctx.damageMonster(p, m, p.dmg * 0.45 * pw); } });
    }
    return null;
  },

  // ---------- Элиана (31.12) ----------
  dawnRay(ctx, p) {
    const pw = (p.castPower || 1) * 1.15;
    let best = null;
    for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= 260 && (!best || o.hp / o.maxHp < best.hp / best.maxHp)) best = o;
    best = best || p;
    ctx.pushFx({ t: 'skill', s: 'dawnRay', from: p.id, x: best.x, y: best.y });
    ctx.healPlayer(best, best.maxHp * 0.2 * pw);
    ctx.healPlayer(p, p.maxHp * 0.1 * pw);
    return null;
  },
  dawnWard(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 180;
    ctx.pushFx({ t: 'skill', s: 'dawnWard', from: p.id, x: p.x, y: p.y, r });
    for (const o of ctx.allies(p)) if (!o.dead && dist(o, p) <= r) ctx.giveShield(o, o.maxHp * 0.15 * pw, now + 6000);
    return null;
  },
  dawnFlash(ctx, p, _t, now) {
    const pw = p.castPower || 1, r = 140;
    ctx.pushFx({ t: 'skill', s: 'dawnFlash', from: p.id, x: p.x, y: p.y, r });
    for (const m of inRadius(ctx, p.x, p.y, r)) { ctx.damageMonster(p, m, p.dmg * 1.5 * pw); if (ctx.monsters.has(m.id)) m.blindUntil = Math.max(m.blindUntil || 0, now + 2000); }
    return null;
  },
};

// Лужа лавы Кальдеро: жжёт монстров каждые полсекунды
function addLava(ctx, p, x, y, r, until) {
  const now = Date.now();
  p.lavas = (p.lavas || []).filter((z) => z.until > now);
  if (p.lavas.length >= 8) { p.lavas[0].until = now; p.lavas.shift(); }
  const z = ctx.addGround({ kind: 'lava', owner: p.id, x, y, r, until, period: 500,
    tick() { if (!ctx.players.has(p.id)) return; const t = Date.now(); for (const m of inRadius(ctx, x, y, r)) { m.burnUntil = t + 700; const k = 'lava' + p.id; if (t - (m[k] || 0) < 450) continue; m[k] = t; ctx.damageMonster(p, m, p.dmg * 0.25); } } }); // лужи одного героя не складываются: монстр горит не чаще раза в 0,5 с
  p.lavas.push(z);
}
// Окаменение Медеи: при 100 монстр каменеет на 5 с
function addPetrify(ctx, p, m, amount) {
  const now = Date.now();
  if (!ctx.monsters.has(m.id) || m.hp <= 0 || m.stoneUntil > now) return;
  m.petrify = Math.min(100, (m.petrify || 0) + amount);
  m.petrifyAt = now;
  if (m.petrify < 100) return;
  m.petrify = 0;
  m.stoneUntil = now + 5000; m.stunUntil = Math.max(m.stunUntil || 0, now + 5000);
  ctx.pushFx({ t: 'skill', s: 'petrified', from: p.id, x: m.x, y: m.y, quiet: true });
}
// Грани Брильды: каждая пара одинаковых граней усиливает эффект на 50%
const facetCounts = (cr) => cr.reduce((o, f) => ((o[f] = (o[f] || 0) + 1), o), {});
const facetPower = (cnt, f) => 1 + 0.5 * Math.floor((cnt[f] || 0) / 2);

// Мороз Итилиора: при 100 монстр разбивается и ранит соседей
// Большая цель: босс, полубосс, мировой босс (в т. ч. сделанные из обычных монстров). Им «добивания» наносят сильный удар,
// но не мгновенную смерть: не больше BIG_HIT обычных атак героя (иначе мировой босс терял бы 15–20% здоровья за удар)
const isBig = (ctx, m) => !!(m && (m.boss || m.mini || ['boss', 'mini', 'world'].includes(m.rank) || (ctx.monsterDef(m) || {}).boss));
const BIG_HIT = 12;
function addFrost(ctx, p, m, amount) {
  if (!ctx.monsters.has(m.id) || m.hp <= 0) return;
  m.frost = Math.min(100, (m.frost || 0) + amount);
  m.frostAt = Date.now(); m.frostBy = p.id;
  if (m.frost < 100) return;
  // 30.12: не чаще раза в секунду на одну цель. Кто не умирает от раскола (двойники героев на арене, кристаллы, боссы),
  // передавал холод соседям и обратно без конца — цепочка раскалывала их бесконечно, и сервер зависал
  if (m.frostAt - (m.shatterAt || 0) < 1000) { m.frost = 99; return; }
  m.shatterAt = m.frostAt;
  m.frost = 0;
  const boss = isBig(ctx, m);
  ctx.pushFx({ t: 'skill', s: 'shatter', from: p.id, x: m.x, y: m.y, r: 90, quiet: true });
  const x = m.x, y = m.y;
  ctx.damageMonster(p, m, boss ? Math.min(m.maxHp * 0.05, p.dmg * 5) : m.hp + 1, { fixed: true }); // по большой цели — не больше 5% здоровья и 5 атак героя
  setImmediate(() => {
    if (!ctx.players.has(p.id)) return;
    for (const o of inRadius(ctx, x, y, 90)) { if (o === m) continue; ctx.damageMonster(p, o, p.dmg * 1.5); addFrost(ctx, p, o, 25); }
  });
}

// Подрыв руны Гардина (при контакте или активации)
function explodeRune(ctx, p, rune, power) {
  if (rune.until <= Date.now()) return;
  rune.until = Date.now();
  const r = 90, pw = power * (p.castPower || 1);
  ctx.pushFx({ t: 'skill', s: 'runeBurst', from: p.id, x: rune.x, y: rune.y, r, type: rune.sub, quiet: true });
  if (rune.sub === 'fire') for (const m of inRadius(ctx, rune.x, rune.y, r)) ctx.damageMonster(p, m, p.dmg * 2 * pw);
  if (rune.sub === 'ward') {
    for (const m of inRadius(ctx, rune.x, rune.y, r)) m.stunUntil = Math.max(m.stunUntil || 0, Date.now() + 1500 * pw);
    for (const o of ctx.allies(p)) if (!o.dead && Math.hypot(o.x - rune.x, o.y - rune.y) <= r) ctx.giveShield(o, o.maxHp * 0.15 * pw, Date.now() + 8000);
  }
  if (rune.sub === 'heal') for (const o of ctx.allies(p)) if (!o.dead && Math.hypot(o.x - rune.x, o.y - rune.y) <= r + 20) ctx.healPlayer(o, o.maxHp * 0.15 * pw);
  p.runes = (p.runes || []).filter((x) => x !== rune);
  p.dirty = true;
}

// Пассивные навыки: модификаторы урона/скорости атаки и реакция на получение урона
const PASSIVES = {
  // 31.12: Астрид — каждый 5-й выстрел по одной цели критический, дальние цели — до +25%
  constellation: {
    forceCrit: (p, m) => p.cstT === m.id && (p.cstN || 0) >= 4,
    onBasicHit(ctx, p, m) { if (p.cstT === m.id) p.cstN = ((p.cstN || 0) + 1) % 5; else { p.cstT = m.id; p.cstN = 1; } },
    targetMult: (p, m) => 1 + 0.25 * Math.max(0, Math.min(1, (Math.hypot(m.x - p.x, m.y - p.y) - 100) / 200)),
    note: (p) => `созвездие ${p.cstN || 0}/5`,
  },
  // 31.12: Торнвуд — 15% урона назад (с корой — ещё 30% по ближним), ниже половины здоровья — 1,5% в секунду
  thornSkin: {
    dmgTakenMult: (p) => (p.thornBarkUntil > Date.now() ? 0.7 : 1),
    onHurt(ctx, p, dmg, attacker) {
      attacker = attacker || p.pvpBy;
      if (!attacker || !ctx.monsters.has(attacker.id)) return;
      const bark = p.thornBarkUntil > Date.now() && Math.hypot(attacker.x - p.x, attacker.y - p.y) <= 110;
      ctx.damageMonster(p, attacker, dmg * (0.15 + (bark ? 0.3 : 0)), { fixed: true, reflect: true });
    },
    onTick(p, now, ctx) {
      if (p.dead || p.hp >= p.maxHp * 0.5) { p.tsAt = now; return; }
      const dt = Math.min(1, (now - (p.tsAt || now)) / 1000); p.tsAt = now;
      if (dt > 0) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.015 * dt); p.dirty = true; }
    },
  },
  // 31.12: Элиана — союзники рядом и она сама: 1% здоровья в секунду (раз в 2 с по 2%)
  warmLight: {
    onTick(p, now, ctx) {
      if (p.dead || now - (p.wlAt || 0) < 2000) return;
      p.wlAt = now;
      for (const o of ctx.allies(p)) if (!o.dead && o.hp < o.maxHp && Math.hypot(o.x - p.x, o.y - p.y) <= 160) ctx.healPlayer(o, o.maxHp * 0.02);
    },
  },
  // Бохай: внутреннее равновесие — ци от полученного урона усиливает удары; шанс контратаки
  innerBalance: {
    dmgMult: (p) => 1 + 0.3 * (p.res / p.resMax),
    speedMult: (p) => 1 + 0.25 * (p.res / p.resMax),
    onHurt(ctx, p, dmg, attacker) {
      p.res = Math.min(p.resMax, p.res + dmg * 1.2);
      if (attacker && Math.random() < 0.25 && Math.hypot(attacker.x - p.x, attacker.y - p.y) < 70) {
        ctx.pushFx({ t: 'skill', s: 'counter', from: p.id, x: attacker.x, y: attacker.y, quiet: true });
        ctx.damageMonster(p, attacker, p.dmg * 0.8);
      }
    },
  },

  // Вебранд: неукротимая ярость — сила растёт с потерей здоровья; раз в бой переживает смертельный удар
  untamedFury: {
    dmgMult: (p) => 1 + 0.5 * (1 - p.hp / p.maxHp),
    speedMult: (p) => 1 + 0.35 * (1 - p.hp / p.maxHp),
    // «Бой» заканчивается через 15 с без получения урона — тогда выживание снова готово
    onTick(p, now) { if (p.cheatUsed && now - p.lastHurt > 15000) { p.cheatUsed = false; p.dirty = true; } },
    onLethal(ctx, p) {
      if (p.cheatUsed) return false;
      p.cheatUsed = true;
      p.hp = 1;
      ctx.pushFx({ t: 'skill', s: 'undying', from: p.id, x: p.x, y: p.y, quiet: true });
      return true;
    },
    note: (p) => (p.cheatUsed ? 'выживание использовано' : 'выживание готово'),
  },

  // Вайалд: жажда крови — убийства лечат, продлевают безумие и дают заряды урона
  bloodlust: {
    dmgMult: (p) => 1 + 0.04 * (p.bloodStacks || 0),
    onKill(ctx, p, now) {
      ctx.healPlayer(p, p.maxHp * 0.08);
      if (p.frenzyUntil > now) p.frenzyUntil += 2000;
      p.bloodStacks = Math.min(10, (p.bloodStacks || 0) + 1);
      p.lastKill = now;
    },
    onTick(p, now) { if (p.bloodStacks && now - p.lastKill > 10000) { p.bloodStacks = 0; p.dirty = true; } },
    note: (p) => `зарядов крови: ${p.bloodStacks || 0}`,
  },

  // Аламариэль: связь с духами — благосклонность за навыки; на максимуме навык бесплатный и усиленный
  spiritBond: {
    MAX: 4,
    // Вызывается перед применением навыка: возвращает { free, power }
    beforeCast(p) {
      const ready = (p.favor || 0) >= this.MAX;
      return { free: ready, power: ready ? 1.5 : 1 };
    },
    afterCast(ctx, p, boosted) {
      p.favor = boosted ? 0 : Math.min(this.MAX, (p.favor || 0) + 1);
      if (p.favor === this.MAX) ctx.pushFx({ t: 'skill', s: 'favorReady', from: p.id, x: p.x, y: p.y, quiet: true });
    },
    note(p) { return (p.favor || 0) >= this.MAX ? 'духи готовы: следующий навык усилен!' : `благосклонность ${p.favor || 0}/${this.MAX}`; },
  },

  // Урсус: единство со зверем — бонус за каждого зверя рядом
  beastUnity: {
    dmgMult: (p) => 1 + 0.08 * petsNear(p).length,
    speedMult: (p) => 1 + 0.06 * petsNear(p).length,
    note: (p) => `звери рядом: ${petsNear(p).length}/${(p.pets || []).length}`,
  },

  // Найри: охотница за головами — бонус по меткам и раненым, убийства сокращают перезарядку
  headhunter: {
    targetMult: (p, m) => (isMarked(p, m) ? 1.3 : 1) * (m.hp / m.maxHp < 0.35 ? 1.4 : 1),
    // Награда за выполненный «контракт» — убийство помеченной цели
    rewardMult: (p, m) => (isMarked(p, m) ? { xp: 1.5, gold: 2, contract: true } : { xp: 1, gold: 1 }),
    onKill(ctx, p, now, m) {
      for (const id of Object.keys(p.skillReadyAt)) p.skillReadyAt[id] = Math.max(now, p.skillReadyAt[id] - 1500);
      if (m && isMarked(p, m)) p.res = Math.min(p.resMax, p.res + 30);
      ctx.syncCooldowns(p, now);
    },
  },

  // Малакор: возмездие — гнев от ударов усиливает навыки и отражает урон
  retribution: {
    shieldToo: true, // на арене отражает и удары по PvP-щиту
    beforeCast: (p) => ({ free: false, power: 1 + 0.6 * (p.wrath || 0) / 100 }),
    onHurt(ctx, p, dmg, attacker) {
      const now = Date.now();
      attacker = attacker || p.pvpBy; // на арене бьёт герой — отражаем в его двойника (урон уйдёт самому герою)
      p.wrath = Math.min(100, (p.wrath || 0) + 12);
      p.dirty = true;
      if (!attacker || !ctx.monsters.has(attacker.id)) return;
      // Враг копит «долг» — урон, нанесённый Карателю (для «Суда тени»)
      if (!attacker.debt || attacker.debt.by !== p.id || now - attacker.debt.t > 10000) attacker.debt = { by: p.id, sum: 0, t: now };
      attacker.debt.sum += dmg; attacker.debt.t = now;
      // Отражение: пассивка 10–30% + печать кары 50% (удары героев на арене и в PvP — 40%)
      const reflect = dmg * (0.1 + 0.2 * p.wrath / 100) + (isSealed(p, attacker, now) ? dmg * (attacker.pvpOf ? 0.4 : 0.5) : 0);
      ctx.damageMonster(p, attacker, reflect, { fixed: true, reflect: true });
    },
    onTick(p, now) {
      if (p.wrath > 0 && now - p.lastHurt > 6000) { p.wrath = Math.max(0, p.wrath - 1); p.dirty = true; }
    },
    note: (p) => `гнев кары ${Math.round(p.wrath || 0)}%`,
  },

  // Кельт'о: проклятие нежити — вампиризм растёт за удары в бою; убийство лечит и усиливает атаку
  undeadCurse: {
    onDealt(ctx, p, dmg, now) {
      p.devour = Math.min(20, (p.devour || 0) + 1);
      p.lastDevour = now;
      const steal = dmg * (0.1 + 0.01 * p.devour);
      if (steal >= 1 && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + steal); p.dirty = true; }
    },
    onKill(ctx, p, now) {
      ctx.healPlayer(p, p.maxHp * 0.08);
      p.empoweredUntil = now + 8000;
      p.empMult = 1.5;
    },
    onTick(p, now) { if (p.devour && now - p.lastDevour > 5000) { p.devour = 0; p.dirty = true; } },
    note: (p) => `вампиризм ${10 + (p.devour || 0)}%`,
  },

  // Брендан: несокрушимость — защита растёт от ударов, авто-щит при низком здоровье
  unbreakable: {
    dmgTakenMult: (p) => 1 - 0.03 * (p.bulwark || 0),
    onHurt(ctx, p) {
      const now = Date.now();
      p.bulwark = Math.min(10, (p.bulwark || 0) + 1);
      if (p.hp / p.maxHp < 0.3 && now >= (p.autoShieldAt || 0)) {
        p.autoShieldAt = now + 30000;
        ctx.giveShield(p, p.maxHp * 0.3, now + 8000);
        ctx.pushFx({ t: 'skill', s: 'autoShield', from: p.id, x: p.x, y: p.y, quiet: true });
      }
    },
    onTick(p, now) { if (p.bulwark && now - p.lastHurt > 5000) { p.bulwark = 0; p.dirty = true; } },
    note: (p) => `защита +${3 * (p.bulwark || 0)}% · щит ${Date.now() >= (p.autoShieldAt || 0) ? 'готов' : 'через ' + Math.ceil(((p.autoShieldAt || 0) - Date.now()) / 1000) + ' с'}`,
  },

  // Кира: чутьё на слабости — периодически подсвечивает уязвимые точки; убийства ускоряют навыки
  keenEye: {
    targetMult: (p, m) => (m.weakSpotBy === p.id && m.weakSpotUntil > Date.now() ? 1.5 : 1),
    onTick(p, now, ctx) {
      if (now < (p.nextWeakScan || 0)) return;
      p.nextWeakScan = now + 6000;
      const near = [...ctx.monsters.values()]
        .filter((m) => m.pvpOf !== p.id && !m.still) // свой двойник (опасный данж, арена) не занимает место цели
        .map((m) => [m, Math.hypot(m.x - p.x, m.y - p.y)]).filter(([m, d]) => d < 250 && m.zone === p.zone)
        .sort((a, b) => a[1] - b[1]).slice(0, 3);
      for (const [m] of near) { m.weakSpotBy = p.id; m.weakSpotUntil = now + 4000; }
      if (near.length) ctx.pushFx({ t: 'skill', s: 'weakSpots', from: p.id, x: p.x, y: p.y, quiet: true, ids: near.map(([m]) => m.id) });
    },
    onKill(ctx, p, now) {
      for (const id of Object.keys(p.skillReadyAt)) p.skillReadyAt[id] = Math.max(now, p.skillReadyAt[id] - 1000);
      ctx.syncCooldowns(p, now);
    },
  },

  // Кассиан: жнец — удары в спину и по не заметившему монстру сильнее; убийства заряжают «Удар из тени»
  reaper: {
    targetMult: (p, m) => (!m.pvpOf && (m.target !== p.id || (m.face && Math.sign(p.x - m.x) === -m.face)) ? 1.5 : 1),
    onKill(ctx, p) { p.reapStacks = Math.min(5, (p.reapStacks || 0) + 1); p.dirty = true; },
    note: (p) => `жатва ${p.reapStacks || 0}/5${p.stealthUntil > Date.now() ? ' · в тени' : ''}`,
  },

  // Зу'кра: дар духов — убийства копят силу следующего заклинания; при нехватке энергии — бесплатный усиленный навык
  spiritGift: {
    beforeCast(p) {
      const free = p.res < p.resMax * 0.25 && Date.now() >= (p.giftReadyAt || 0);
      return { free, power: (1 + 0.15 * (p.giftStacks || 0)) * (free ? 1.5 : 1) };
    },
    afterCast(ctx, p, boosted) {
      p.giftStacks = 0;
      if (boosted) { p.giftReadyAt = Date.now() + 20000; ctx.pushFx({ t: 'skill', s: 'spiritGiftUsed', from: p.id, x: p.x, y: p.y, quiet: true }); }
    },
    onKill(ctx, p) { p.giftStacks = Math.min(5, (p.giftStacks || 0) + 1); p.dirty = true; },
    note(p) {
      const next = ['Демон ярости', 'Дух камня', 'Дух ветра'][(p.pactIndex || 0) % 3];
      const gift = Date.now() >= (p.giftReadyAt || 0) ? 'дар готов' : 'дар через ' + Math.ceil((p.giftReadyAt - Date.now()) / 1000) + ' с';
      return `сила +${15 * (p.giftStacks || 0)}% · ${gift} · след. пакт: ${next}`;
    },
  },

  // Нимуэ: корни жизни — сила природы копится, пока она стоит на месте
  rootsOfLife: {
    beforeCast: (p) => ({ free: false, power: 1 + 0.5 * (p.nature || 0) / 100 }),
    dmgTakenMult: (p) => ((p.nature || 0) >= 100 ? 0.75 : 1),
    onTick(p, now) {
      const dt = Math.min(0.5, (now - (p.natureTick || now)) / 1000);
      p.natureTick = now;
      const before = p.nature || 0;
      const still = now - (p.movedAt || 0) > 800;
      p.nature = Math.max(0, Math.min(100, before + (still ? 10 : -20) * dt));
      if (p.nature > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.015 * (p.nature / 100) * dt);
      if (Math.floor(before / 5) !== Math.floor(p.nature / 5)) p.dirty = true;
    },
    note: (p) => `сила природы ${Math.round(p.nature || 0)}%${(p.nature || 0) >= 100 ? ' · Облик древа' : ''}`,
  },

  // Ле Блан: маска иллюзий — подмена двойником при ударе; урон растёт от числа отвлечённых монстров
  maskOfIllusions: {
    dmgMult: (p) => 1 + 0.1 * Math.min(5, p.distracted || 0),
    // Вызывается до получения урона: true — удар достался иллюзии
    avoidHit(ctx, p, m, now) {
      if (now < (p.swapReadyAt || 0) || Math.random() >= 0.25) return false;
      p.swapReadyAt = now + 4000;
      const pet = createSummon(p, 'clone', p.x, p.y, 3000, now);
      ctx.addPet(p, pet);
      if (m) m.target = pet.id;
      ctx.pushFx({ t: 'skill', s: 'illusionSwap', from: p.id, x: p.x, y: p.y, quiet: true });
      return true;
    },
    onTick(p, now, ctx) {
      const clones = new Set(p.pets.filter((pet) => pet.kind === 'clone').map((pet) => pet.id));
      let n = 0;
      for (const m of ctx.monsters.values()) {
        if (clones.has(m.target) || (m.confusedBy === p.id && m.confusedUntil > now)) n++;
      }
      if (n !== p.distracted) { p.distracted = n; p.dirty = true; }
    },
    note: (p) => `отвлечено: ${p.distracted || 0}`,
  },

  // Талиесин: двуликая суть — бафф за смену облика, сильнее при частой смене
  dualNature: {
    onShift(p, now) {
      p.shiftStacks = now - (p.lastShift || 0) < 10000 ? Math.min(5, (p.shiftStacks || 0) + 1) : 0;
      p.lastShift = now;
      p.dualUntil = now + 6000;
      p.dirty = true;
    },
    power: (p) => 1 + 0.2 * (p.shiftStacks || 0),
    active: (p, form) => p.dualUntil > Date.now() && p.form === form,
    dmgMult(p) { return this.active(p, 'beast') ? 1 + 0.3 * this.power(p) : 1; },
    speedMult(p) { return this.active(p, 'beast') ? 1 + 0.25 * this.power(p) : 1; },
    dmgTakenMult(p) { return this.active(p, 'human') ? Math.max(0.4, 1 - 0.3 * this.power(p)) : 1; },
    onTick(p, now) {
      if (this.active(p, 'human') && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.02 * this.power(p) * 0.1); p.dirty = true; }
      if (p.shiftStacks && now - p.lastShift > 10000) { p.shiftStacks = 0; p.dirty = true; }
    },
    note(p) {
      const form = p.form === 'beast' ? 'облик зверя' : 'облик друида';
      return `${form}${p.dualUntil > Date.now() ? ' · бафф ×' + this.power(p).toFixed(1) : ''}`;
    },
  },

  // Аурелиус: власть над стихиями — бафф за смену стихии, сила за частую смену и за простой стихии
  elementalMastery: {
    onShift(p, now, ctx) {
      p.swapStacks = now - (p.lastSwap || 0) < 8000 ? Math.min(5, (p.swapStacks || 0) + 1) : 0;
      p.lastSwap = now;
      p.elemBuffUntil = now + 5000;
      if (p.form === 'earth') ctx.giveShield(p, p.maxHp * 0.15, now + 5000);
      p.dirty = true;
    },
    buff: (p, el) => p.elemBuffUntil > Date.now() && p.form === el,
    dmgMult(p) { return (this.buff(p, 'fire') ? 1.25 : 1) * (1 + 0.06 * (p.swapStacks || 0)); },
    speedMult(p) { return (this.buff(p, 'lightning') ? 1.3 : 1) * (1 + 0.05 * (p.swapStacks || 0)); },
    dmgTakenMult(p) { return this.buff(p, 'ice') ? 0.75 : 1; },
    // Перед навыком: сила за простой текущей стихии (смена стихии не считается)
    beforeCast(p, sk) {
      if (sk && sk.id === 'elementSwap') return { free: false, power: 1 };
      p.elemUsed = p.elemUsed || {};
      const idle = (Date.now() - (p.elemUsed[p.form] || p.joinedAt || Date.now())) / 1000;
      return { free: false, power: 1 + Math.min(0.5, 0.02 * idle) };
    },
    afterCast(ctx, p, _boosted, sk) { if (sk && sk.id !== 'elementSwap') { p.elemUsed = p.elemUsed || {}; p.elemUsed[p.form] = Date.now(); } },
    onTick(p, now) { if (p.swapStacks && now - p.lastSwap > 8000) { p.swapStacks = 0; p.dirty = true; } },
    note(p) {
      const names = { fire: 'Огонь', ice: 'Лёд', lightning: 'Молния', earth: 'Земля' };
      const idle = Math.min(50, Math.round(2 * (Date.now() - ((p.elemUsed || {})[p.form] || p.joinedAt || Date.now())) / 1000));
      return `стихия: ${names[p.form]} · чередование ${p.swapStacks || 0}/5 · застой +${idle}%`;
    },
  },

  // Валериан: кара нечестивых — урон по монстрам и нежити, рвение за убийства, верность обету
  smiteUnholy: {
    targetMult: (p, m) => 1.2 * (m.undead ? 1.25 : 1),
    loyalty: (p) => Math.min(5, Math.floor((Date.now() - (p.vowSince || p.joinedAt || Date.now())) / 5000)),
    beforeCast(p, sk) { return { free: false, power: sk && sk.id === 'holyVow' ? 1 : 1 + 0.08 * this.loyalty(p) }; },
    // Следующая обычная атака усилена рвением (заряды тратятся)
    basicMult(p) { const z = p.zeal || 0; if (!z) return 1; p.zeal = 0; p.dirty = true; return 1 + 0.15 * z; },
    onKill(ctx, p) { p.zeal = Math.min(5, (p.zeal || 0) + 1); p.dirty = true; },
    onTick(p) { const l = this.loyalty(p); if (l !== p.lastLoyalty) { p.lastLoyalty = l; p.dirty = true; } },
    note(p) {
      const names = { protection: 'Защита', retribution: 'Кара', mercy: 'Милосердие' };
      return `обет: ${names[p.form]} · верность ${this.loyalty(p)}/5 · рвение ${p.zeal || 0}/5`;
    },
  },

  // Юстина: сила веры — свет копится от заклинаний; на 100 следующее сильнее, лечение вдвое
  faithPower: {
    beforeCast(p) { const full = (p.light || 0) >= 100; p.healBoost = full ? 2 : 1; return { free: false, power: full ? 1.6 : 1 }; },
    afterCast(ctx, p, _b) {
      if ((p.light || 0) >= 100) { p.light = 0; ctx.pushFx({ t: 'skill', s: 'faithRelease', from: p.id, x: p.x, y: p.y, quiet: true }); }
      else p.light = Math.min(100, (p.light || 0) + 25);
      p.healBoost = 1;
      p.dirty = true;
    },
    note: (p) => ((p.light || 0) >= 100 ? 'свет 100 — следующее заклинание усилено!' : `свет ${p.light || 0}/100`),
  },

  // Джакомо: вдохновение — песня действует вокруг, бард копит вдохновение
  inspiration: {
    onTick(p, now, ctx) {
      const dt = Math.min(0.5, (now - (p.songTick || now)) / 1000);
      p.songTick = now;
      if (p.dead) return;
      const r = 180, pw = p.songPowerUntil > now ? p.songPower : 1;
      let affected = 0;
      if (p.form === 'inspire') {
        for (const o of ctx.allies(p)) {
          if (o.dead || Math.hypot(o.x - p.x, o.y - p.y) > r) continue;
          o.songUntil = now + 600; o.songPw = pw; affected++;
        }
      } else {
        for (const m of ctx.monsters.values()) {
          if (Math.hypot(m.x - p.x, m.y - p.y) > r) continue;
          if (p.form === 'lullaby') m.slowUntil = Math.max(m.slowUntil || 0, now + 600);
          else { m.mockUntil = now + 600; m.mockPw = pw; }
          affected++;
        }
      }
      const before = p.inspiration || 0;
      p.inspiration = Math.min(100, before + (4 + 2 * Math.min(5, affected)) * dt);
      if (Math.floor(before / 5) !== Math.floor(p.inspiration / 5)) p.dirty = true;
    },
    note(p) {
      const names = { inspire: 'Вдохновение', lullaby: 'Колыбельная', mock: 'Насмешка' };
      return `песнь: ${names[p.form]}${p.songPowerUntil > Date.now() ? ' ×' + p.songPower.toFixed(1) : ''} · вдохновение ${Math.round(p.inspiration || 0)}%`;
    },
  },

  // Орион: власть над смертью — убитые с шансом восстают, слуги усиливают некроманта
  deathMastery: {
    dmgMult: (p) => 1 + 0.06 * Math.min(5, (p.pets || []).length),
    onKill(ctx, p, now, m) {
      if (!m || Math.random() >= 0.3) return;
      const corpse = ctx.takeCorpse(m.x, m.y, 5, now) || { x: m.x, y: m.y, type: m.type };
      ctx.raiseMinion(p, corpse, now, true);
    },
    note: (p) => `армия ${(p.pets || []).length}/5`,
  },

  // Фаэлин: соколиный глаз — точность копится на месте
  hawkEye: {
    targetMult: (p, m) => (1 + 0.4 * (p.accuracy || 0) / 100) * (m.starBy === p.id && m.starUntil > Date.now() ? 1.3 : 1),
    forceCrit: (p, m) => (p.accuracy || 0) >= 50 && m.starBy === p.id && m.starUntil > Date.now(),
    onTick(p, now) {
      const dt = Math.min(0.5, (now - (p.accTick || now)) / 1000);
      p.accTick = now;
      const before = p.accuracy || 0;
      const still = now - (p.movedAt || 0) > 600;
      p.accuracy = Math.max(0, Math.min(100, before + (still ? 15 : -30) * dt));
      if (Math.floor(before / 5) !== Math.floor(p.accuracy / 5)) p.dirty = true;
    },
    note: (p) => `точность ${Math.round(p.accuracy || 0)}%`,
  },

  // Илирия: арканный резонанс — мана за заклинания, на максимуме бесплатное усиленное
  arcaneResonance: {
    MAX: 4,
    beforeCast(p) { const ready = (p.resonance || 0) >= this.MAX; return { free: ready, power: ready ? 1.6 : 1 }; },
    afterCast(ctx, p, boosted) {
      p.res = Math.min(p.resMax, p.res + 10);
      p.resonance = boosted ? 0 : Math.min(this.MAX, (p.resonance || 0) + 1);
      if (p.resonance === this.MAX) ctx.pushFx({ t: 'skill', s: 'resonanceReady', from: p.id, x: p.x, y: p.y, quiet: true });
      p.dirty = true;
    },
    note(p) { return (p.resonance || 0) >= this.MAX ? 'резонанс: следующее заклинание усилено!' : `резонанс ${p.resonance || 0}/${this.MAX}`; },
  },

  // Тибор: ведьмачье чутьё — слабости монстров, токсичность как риск и награда
  witcherSense: {
    targetMult: (p, m) => (m.undead || m.boss ? 1.4 : 1.15),
    dmgMult: (p) => (p.potions && p.potions.thunder > Date.now() ? 1.3 : 1) * (1 + 0.4 * Math.max(0, (p.tox || 0) - 40) / 60),
    dmgTakenMult: (p) => (p.potions && p.potions.oriole > Date.now() ? 0.7 : 1),
    onTick(p, now) {
      const dt = Math.min(0.5, (now - (p.toxTick || now)) / 1000);
      p.toxTick = now;
      if (!p.tox) return;
      const before = p.tox;
      if (p.tox >= 70 && p.hp > 1) p.hp = Math.max(1, p.hp - p.maxHp * 0.015 * dt);
      p.tox = Math.max(0, p.tox - 4 * dt);
      p.dirty = true;
      if (Math.floor(before / 5) !== Math.floor(p.tox / 5)) p.dirty = true;
    },
    note(p) {
      const n = { thunder: 'Гром', blizzard: 'Пурга', swallow: 'Ласточка', oriole: 'Иволга' };
      const now = Date.now();
      const active = Object.entries(p.potions || {}).filter(([, u]) => u > now).map(([k]) => n[k]);
      const tox = Math.round(p.tox || 0);
      return `токсичность ${tox}%${tox >= 70 ? ' ☠' : ''}${active.length ? ' · ' + active.join(', ') : ''}`;
    },
  },

  // Ингрид: технарь — урон и защита за каждую турель
  tinker: {
    count: (p) => (p.pets || []).filter((pet) => pet.kind === 'turret' && !pet.down).length,
    dmgMult(p) { return 1 + 0.08 * this.count(p); },
    dmgTakenMult(p) { return 1 - 0.06 * this.count(p); },
    note(p) { return `турели ${(p.pets || []).filter((pet) => pet.kind === 'turret').length}/3`; },
  },

  // Талмира: избранница павших — благословения за убийства, ярость при гибели союзника
  chosenOfFallen: {
    dmgMult: (p) => (1 + 0.03 * (p.blessings || 0)) * (p.flyUntil > Date.now() ? 1.3 : 1) /* 28.12: было 1,4 → 1,25; 31.12: 1,3 (в пассивке — усиливается мастерством) */ * (p.avengeUntil > Date.now() ? 1.4 : 1),
    onKill(ctx, p, now) { p.blessings = Math.min(10, (p.blessings || 0) + 1); p.lastBless = now; p.dirty = true; },
    onAllyDeath(ctx, p, now) { p.avengeUntil = now + 8000; ctx.pushFx({ t: 'skill', s: 'avenge', from: p.id, x: p.x, y: p.y, quiet: true }); p.dirty = true; },
    onTick(p, now) { if (p.blessings && now - p.lastBless > 12000) { p.blessings = 0; p.dirty = true; } },
    note: (p) => `благословения ${p.blessings || 0}/10${p.flyUntil > Date.now() ? ' · в полёте' : ''}${p.avengeUntil > Date.now() ? ' · месть' : ''}`,
  },

  // Сангвейн: жажда крови — урон растёт при низком здоровье, убийства лечат
  bloodHunger: {
    dmgMult: (p) => 1 + 0.8 * (1 - p.hp / p.maxHp),
    onKill(ctx, p) { ctx.healPlayer(p, p.maxHp * 0.06); },
  },

  // Зефира: драконье наследие — чешуя и аспекты сильнее при низком здоровье
  dragonLegacy: {
    dmgMult: (p) => (p.mightUntil > Date.now() ? 1.35 : 1),
    dmgTakenMult: (p) => (1 - 0.4 * (1 - p.hp / p.maxHp)) * (p.mightUntil > Date.now() ? 0.75 : 1),
    beforeCast: (p, sk) => ({ free: false, power: sk && sk.id !== 'beastMight' ? 1 + 0.5 * (1 - p.hp / p.maxHp) : 1 }),
    note(p) {
      const n = { fire: 'Пламя', ice: 'Лёд', poison: 'Яд', lightning: 'Молния' };
      const sc = Math.round(40 * (1 - p.hp / p.maxHp));
      return `аспект: ${n[p.form || 'fire']}${sc > 0 ? ` · чешуя −${sc}%` : ''}${p.mightUntil > Date.now() ? ' · звериная мощь' : ''}`;
    },
  },

  // Морвен: тьма внутри — мрак усиливает урон и защиту; печать тьмы лечит при убийстве
  innerDark: {
    dmgMult: (p) => 1 + 0.3 * (p.res || 0) / 100,
    dmgTakenMult: (p) => 1 - 0.25 * (p.res || 0) / 100,
    targetMult: (p, m) => (m.darkSealBy === p.id && m.darkSealUntil > Date.now() ? 1.35 : 1),
    onKill(ctx, p, now, m) {
      if (m && m.darkSealBy === p.id && m.darkSealUntil > now) { ctx.healPlayer(p, p.maxHp * 0.15); ctx.pushFx({ t: 'skill', s: 'sealHeal', from: p.id, x: p.x, y: p.y, quiet: true }); }
    },
    note: (p) => `мрак ${Math.round(p.res || 0)}%`,
  },

  // Эмет: трещины — урон растёт, защита падает; на 20 — двойной удар
  cracks: {
    dmgMult: (p) => 1 + 0.03 * (p.cracks || 0),
    dmgTakenMult: (p) => (1 + 0.02 * (p.cracks || 0)) * (p.stoneArmorUntil > Date.now() ? 0.5 : 1),
    onHurt(ctx, p) {
      p.cracks = Math.min(20, (p.cracks || 0) + 1);
      p.lastCrack = Date.now();
      if (p.cracks >= 20 && !p.crackReady) { p.crackReady = true; ctx.pushFx({ t: 'skill', s: 'cracksFull', from: p.id, x: p.x, y: p.y, quiet: true }); }
      p.dirty = true;
    },
    basicMult(p) { if (!p.crackReady) return 1; p.crackReady = false; p.cracks = 0; p.dirty = true; return 2; },
    onTick(p, now) { if (p.cracks && !p.crackReady && now - (p.lastCrack || 0) > 6000) { p.cracks = Math.max(0, p.cracks - 1); p.lastCrack = now - 5000; p.dirty = true; } },
    note: (p) => `трещины ${p.cracks || 0}/20${p.crackReady ? ' · следующий удар двойной!' : ''}${p.stoneArmorUntil > Date.now() ? ' · каменная броня' : ''}`,
  },

  // Селена: благословение луны — бонус фазы; в тени сильнее
  moonBlessing: {
    dmgMult: (p) => (p.form === 'waxing' ? 1.2 : 1) * (p.stealthUntil > Date.now() ? 1.3 : 1),
    dmgTakenMult: (p) => (p.form === 'waning' ? 0.8 : 1),
    speedMult: (p) => (p.form === 'newmoon' ? 1.2 : 1),
    onTick(p, now) { if (p.form === 'full' && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.001); } },
    note(p) { return `фаза: ${{ waxing: 'Растущая 🌒', full: 'Полная 🌕', waning: 'Убывающая 🌘', newmoon: 'Новолуние 🌑' }[p.form || 'waxing']}`; },
  },

  // Сирокко: сила барханов — сильнее в своей зоне; зоны усиливают следующее заклинание
  duneStrength: {
    inZone(p) { const now = Date.now(); return (p.sandZones || []).some((z) => z.until > now && Math.hypot(p.x - z.x, p.y - z.y) <= z.r); },
    zones(p) { const now = Date.now(); return (p.sandZones || []).filter((z) => z.until > now).length; },
    dmgMult(p) { return this.inZone(p) ? 1.3 : 1; },
    speedMult(p) { return this.inZone(p) ? 1.2 : 1; },
    beforeCast(p) { return { free: false, power: 1 + 0.15 * this.zones(p) }; },
    onTick(p) { const z = this.zones(p) * 10 + (this.inZone(p) ? 1 : 0); if (z !== p.lastZoneState) { p.lastZoneState = z; p.dirty = true; } },
    note(p) { return `песчаных зон ${this.zones(p)}/4${this.inZone(p) ? ' · в песке' : ''}`; },
  },

  // Блейз: жар — растёт от заклинаний, усиливает огонь и сжигает самого пироманта
  heat: {
    dmgMult: (p) => 1 + 0.5 * (p.heat || 0) / 100,
    basicMult(p) { if (!p.heatReady) return 1; p.heatReady = false; p.dirty = true; return 2; },
    afterCast(ctx, p) {
      if (!p.heatGain) return;
      p.heat = Math.min(100, (p.heat || 0) + p.heatGain);
      p.heatGain = 0;
      if (p.heat >= 100) {
        // Вспыхивает: урон вокруг, жар сбрасывается до 50, следующая атака двойная
        ctx.pushFx({ t: 'skill', s: 'selfIgnite', from: p.id, x: p.x, y: p.y, r: 100 });
        for (const m of inRadius(ctx, p.x, p.y, 100)) ctx.damageMonster(p, m, p.dmg * 1.5);
        p.heat = 50;
        p.heatReady = true;
      }
      p.dirty = true;
    },
    onTick(p, now) {
      const dt = Math.min(0.5, (now - (p.heatTick || now)) / 1000);
      p.heatTick = now;
      if (!p.heat) return;
      p.hp = Math.max(1, p.hp - p.maxHp * 0.015 * (p.heat / 100) * dt);
      p.heat = Math.max(0, p.heat - 3 * dt);
      p.dirty = true;
    },
    note: (p) => `жар ${Math.round(p.heat || 0)}%${p.heatReady ? ' · следующая атака двойная!' : ''}`,
  },

  // Гардин: слово творения — защита за руны, усиление при активации, руна на оружии
  wordOfCreation: {
    dmgMult: (p) => (p.runeBuffUntil > Date.now() ? 1.25 : 1) * (p.weaponRuneUntil > Date.now() ? 1.5 : 1),
    dmgTakenMult: (p) => (1 - 0.05 * Math.min(4, (p.runes || []).filter((r) => r.until > Date.now()).length))
      * (p.weaponRuneUntil > Date.now() && p.weaponRuneType === 'ward' ? 0.8 : 1),
    onDealt(ctx, p, dmg, now) {
      if (p.weaponRuneUntil > now && p.weaponRuneType === 'heal' && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + dmg * 0.25); p.dirty = true; }
    },
    onTick(p, now) { const n = (p.runes || []).filter((r) => r.until > now).length; if (n !== p.lastRuneCount) { p.lastRuneCount = n; p.dirty = true; } },
    note(p) {
      const n = { fire: 'огня', ward: 'защиты', heal: 'лечения' };
      return `рун ${(p.runes || []).filter((r) => r.until > Date.now()).length}/4${p.weaponRuneUntil > Date.now() ? ' · оружие: руна ' + n[p.weaponRuneType] : ''}`;
    },
  },

  // Гидеон: шёпот бездны — заряды тьмы за жертвы
  abyssWhisper: {
    dmgMult: (p) => (p.abyssUntil > Date.now() ? 1.3 + 0.02 * (p.darkCharges || 0) : 1),
    dmgTakenMult: (p) => (p.abyssUntil > Date.now() ? 0.75 - 0.01 * (p.darkCharges || 0) : 1),
    onTick(p, now) { const b = p.abyssUntil > now; if (b !== p.abyssShown) { p.abyssShown = b; p.dirty = true; } },
    note: (p) => `заряды тьмы ${p.darkCharges || 0}/15${p.abyssUntil > Date.now() ? ' · благословение бездны' : ''}`,
  },

  // Волдан: дыхание глубин — сильнее в своей воде; зоны усиливают заклинания
  deepBreath: {
    inZone(p) { const now = Date.now(); return (p.waterZones || []).some((z) => z.until > now && Math.hypot(p.x - z.x, p.y - z.y) <= z.r); },
    zones(p) { const now = Date.now(); return (p.waterZones || []).filter((z) => z.until > now).length; },
    dmgMult(p) { return this.inZone(p) ? 1.25 : 1; },
    dmgTakenMult(p) { return this.inZone(p) ? 0.8 : 1; },
    beforeCast(p) { return { free: false, power: 1 + 0.15 * this.zones(p) }; },
    onTick(p) { const z = this.zones(p) * 10 + (this.inZone(p) ? 1 : 0); if (z !== p.lastZoneState) { p.lastZoneState = z; p.dirty = true; } },
    note(p) { return `зон воды ${this.zones(p)}/3${this.inZone(p) ? ' · в воде' : ''}`; },
  },

  // Галатея: голос глубин — очарованные уязвимы, убийства копят заряды песни
  deepVoice: {
    onKill(ctx, p) { p.songStacks = Math.min(5, (p.songStacks || 0) + 1); p.dirty = true; },
    note: (p) => `заряды песни ${p.songStacks || 0}/5`,
  },

  // Итилиор: вечная мерзлота — мороз от атак, замороженные уязвимы
  permafrost: {
    targetMult: (p, m) => (m.frozenUntil > Date.now() ? 1.4 : 1),
    onBasicHit(ctx, p, m) { addFrost(ctx, p, m, 10); },
    onTick(p, now, ctx) {
      // Мороз тает через 3 с без подпитки
      if (!ctx || now - (p.frostTick || 0) < 500) return;
      p.frostTick = now;
      for (const m of ctx.monsters.values()) if (m.frost > 0 && m.frostBy === p.id && now - m.frostAt > 3000) m.frost = Math.max(0, m.frost - 5);
    },
    note: () => 'мороз копится на врагах · 100 — разбить',
  },

  // Флэйр: вечное горение — пламя формы копится на месте, смена формы даёт бафф
  eternalBurn: {
    dmgMult: (p) => ({ spark: 1, bonfire: 1.1, avalanche: 1.25 }[p.form] || 1) * (p.shiftBuffUntil > Date.now() ? 1.25 : 1),
    dmgTakenMult: (p) => (p.form === 'bonfire' ? 0.85 : 1),
    speedMult: (p) => (p.form === 'spark' ? 1.3 : 1),
    onTick(p, now) {
      const dt = Math.min(0.5, (now - (p.flameTick || now)) / 1000);
      p.flameTick = now;
      const fl = p.flame ?? 100;
      if (fl >= 100) return;
      p.flame = Math.min(100, fl + (now - (p.lastMove || 0) > 400 ? 20 : 3) * dt);
      if (Math.floor(p.flame / 5) !== Math.floor(fl / 5)) p.dirty = true;
    },
    note: (p) => `форма: ${{ spark: 'Искра ✨', bonfire: 'Костёр 🔥', avalanche: 'Лавина 🌋' }[p.form || 'bonfire']} · пламя ${Math.round(p.flame ?? 100)}%`,
  },

  // Кальдеро: вулканическая кровь — лава лечит и усиливает
  volcanicBlood: {
    inLava(p) { const now = Date.now(); return (p.lavas || []).some((z) => z.until > now && Math.hypot(p.x - z.x, p.y - z.y) <= z.r); },
    dmgMult(p) { return this.inLava(p) ? 1.3 : 1; },
    dmgTakenMult: (p) => (p.ashArmorUntil > Date.now() ? 0.6 : 1),
    onTick(p, now, ctx) {
      const dt = Math.min(0.5, (now - (p.lavaTick || now)) / 1000);
      p.lavaTick = now;
      const inL = this.inLava(p);
      if (inL !== p.wasInLava) { p.wasInLava = inL; p.dirty = true; }
      if (inL && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.02 * dt); p.dirty = true; }
      // Пепельная броня жжёт монстров рядом раз в секунду
      if (ctx && p.ashArmorUntil > now && now - (p.ashTick || 0) >= 1000) {
        p.ashTick = now;
        for (const m of inRadius(ctx, p.x, p.y, 70)) ctx.damageMonster(p, m, p.dmg * 0.5);
      }
    },
    note(p) { return `лужи лавы ${(p.lavas || []).filter((z) => z.until > Date.now()).length}/8${this.inLava(p) ? ' · в лаве' : ''}${p.ashArmorUntil > Date.now() ? ' · пепельная броня' : ''}`; },
  },

  // Торден: сила глубин — стойкость и разломы, усиливающие заклинания
  depthStrength: {
    rifts(p) { const now = Date.now(); return (p.rifts || []).filter((z) => z.until > now).length; },
    dmgTakenMult: (p) => (Date.now() - (p.lastMove || 0) > 600 ? 0.7 : 0.85),
    beforeCast(p) { return { free: false, power: 1 + 0.15 * this.rifts(p) }; },
    onTick(p, now) { const st = (now - (p.lastMove || 0) > 600 ? 1 : 0) + this.rifts(p) * 10; if (st !== p.lastRiftState) { p.lastRiftState = st; p.dirty = true; } },
    note(p) { return `разломов ${this.rifts(p)}/3${Date.now() - (p.lastMove || 0) > 600 ? ' · врос в землю' : ''}`; },
  },

  // Медея: проклятый взгляд — обидчики каменеют
  cursedGaze: {
    targetMult: (p, m) => (m.stoneUntil > Date.now() ? 1.3 : 1),
    onHurt(ctx, p, dmg, m) { if (m && ctx.monsters.has(m.id)) addPetrify(ctx, p, m, 15); },
    onBasicHit(ctx, p, m) { addPetrify(ctx, p, m, 8); },
    onTick(p, now, ctx) {
      if (!ctx || now - (p.petTick || 0) < 500) return;
      p.petTick = now;
      for (const m of ctx.monsters.values()) if (m.petrify > 0 && now - m.petrifyAt > 4000) m.petrify = Math.max(0, m.petrify - 5);
    },
    note: () => 'окаменение копится · 100 — камень',
  },

  // Ву'гаж: живая кора — твердеет от ударов, регенерация на месте; укоренение
  livingBark: {
    dmgTakenMult: (p) => 1 - 0.03 * (p.bark || 0),
    avoidHit(ctx, p) { if (p.rootSelfUntil > Date.now()) { ctx.pushFx({ t: 'dodge', target: p.id, text: 'Неуязвим' }); return true; } return false; },
    onHurt(ctx, p) { p.bark = Math.min(10, (p.bark || 0) + 1); p.barkAt = Date.now(); p.dirty = true; },
    onTick(p, now, ctx) {
      const dt = Math.min(0.5, (now - (p.barkTick || now)) / 1000);
      p.barkTick = now;
      if (p.bark && now - (p.barkAt || 0) > 4000) { p.bark--; p.barkAt = now - 3000; p.dirty = true; }
      if (now - (p.lastMove || 0) > 1500 && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.015 * dt); p.dirty = true; }
      if (ctx && p.rootSelfUntil > now && now - p.rootTick >= 1000) {
        p.rootTick = now;
        ctx.pushFx({ t: 'skill', s: 'rootPulse', from: p.id, x: p.x, y: p.y, r: 110, quiet: true });
        for (const m of inRadius(ctx, p.x, p.y, 110)) ctx.damageMonster(p, m, p.dmg * 0.8);
      }
    },
    note: (p) => `кора ${p.bark || 0}/10${p.rootSelfUntil > Date.now() ? ' · укоренён' : ''}`,
  },

  // Брильда: созвучие граней — бонус при трёх и более кристаллах
  facetHarmony: {
    dmgMult: (p) => ((p.crystals || []).length >= 3 ? 1.2 : 1),
    dmgTakenMult: (p) => ((p.crystals || []).length >= 3 ? 0.85 : 1),
    note(p) {
      const cr = p.crystals || [], ic = { atk: '🔴', def: '🔵', heal: '🟢', spd: '🟡' };
      return `кристаллы ${cr.length}/6 ${cr.map((f) => ic[f]).join('')}`;
    },
  },

  // Элнаэрис: грань жизни — души за убийства усиливают урон и защиту
  edgeOfLife: {
    dmgMult: (p) => 1 + 0.03 * (p.souls || 0),
    dmgTakenMult: (p) => 1 - 0.015 * (p.souls || 0),
    onKill(ctx, p) { p.souls = Math.min(20, (p.souls || 0) + 1); p.dirty = true; },
    note: (p) => `души ${p.souls || 0}/20`,
  },
};

// Умения, которым нужна цель в пределах дальности (для остальных цель не обязательна)
const NEEDS_TARGET = new Set(['starTrap', 'starVolley', 'heavenShot', 'flameBurst', 'lavaStrike', 'stoneSpike', 'snakeSwarm', 'rootLash', 'crystalVolley', 'darkPrayer', 'sacrifice', 'iceArrow', 'moonBeam', 'sandVortex', 'blazeBall', 'dragonBreath', 'dragonWings', 'gloomStrike', 'darkSeal', 'stoneFist', 'bomb', 'heavenSpear', 'bloodSpike', 'starShot', 'lightHail', 'arcaneVolley', 'iceGrip', 'darkArrow', 'heavenStrike', 'banishDarkness', 'elementBolt', 'elementStorm', 'feralCharge', 'darkFlame', 'naturesThorns', 'exposeStrike', 'poisonBlade', 'shadowStrike', 'execution', 'lifeSteal', 'punishSeal', 'darkBlade', 'markPrey', 'shadowDash', 'sic', 'enlighten', 'stoneThrow', 'twinSlash', 'spiritWrath', 'chainLightning']);
// Дальность умения (по умолчанию — дальность атаки героя, но не меньше 120)
const SKILL_RANGE = { starTrap: 320, starVolley: 320, heavenShot: 340, flameBurst: 260, lavaStrike: 80, stoneSpike: 280, rift: 240, earthGrip: 260, gorgonGaze: 200, snakeSwarm: 250, rootLash: 210, crystalVolley: 280, darkPrayer: 280, sacrifice: 220, abyssWrath: 280, deepWave: 200, createDeep: 260, iceArrow: 330, iceWall: 260, moonBeam: 280, sandVortex: 280, blazeBall: 260, flameWave: 170, duneWave: 200, soulWave: 210, dragonBreath: 170, dragonWings: 280, gloomStrike: 80, darkSeal: 260, stoneFist: 80, bomb: 280, heavenSpear: 300, bloodSpike: 260, witcherSign: 150, starShot: 360, lightHail: 360, arcaneVolley: 300, iceGrip: 300, darkArrow: 300, heavenStrike: 80, banishDarkness: 300, elementBolt: 300, elementStorm: 300, feralCharge: 230, exposeStrike: 75, poisonBlade: 75, shadowStrike: 85, execution: 80, lifeSteal: 200, punishSeal: 300, darkBlade: 260, markPrey: 320, shadowDash: 260, sic: 320, enlighten: 80, qiWave: 170, stoneThrow: 320, twinSlash: 80, blindRage: 200 };
const skillRange = (id, hero) => SKILL_RANGE[id] ?? Math.max(hero.range, 120) + 20;

module.exports = { SKILLS, PASSIVES, NEEDS_TARGET, skillRange };
