// Нарисованные значки вместо эмодзи во всех окнах (assets/ui/ic_*.webp).
// Следит за окнами (#sheetBody, #itemCard, заголовок, чат) и заменяет символы в тексте на картинки.
// Порядок важен: «🔮 Печати…» и «🎁 печать снаряжения» — печати призыва, остальные 🎁 — подарок (награда).
(() => {
  const VS = '\\uFE0F?';
  const SEAL = '(?=\\s*(?:печат|призыв|seal|summon|sell|selo|invoc|siegel|beschw|sceau|mühür|çağır|×))'; // слово «печать» на всех языках игры
  const TOKENS = [
    // 30.12: нарисованные значки интерфейса (assets/ui/ui_*.webp, place_*.webp). Сначала — с подписью (точнее), потом — по символу
    [`🔥${VS}(?=\\s*Бонус урона)`, 'ui_stDmgB'], [`⚔${VS}(?=\\s*Урон за удар)`, 'ui_stDmg'], [`🎯${VS}(?=\\s*Шанс крита)`, 'ui_stCrit'],
    [`🔴${VS}(?=\\s*Карма)`, 'ui_karma'], [`⭐${VS}(?=\\s*Мастерство)`, 'ui_mastery'], [`🎟${VS}(?=\\s*(?:Лотере|Розыгрыш|Открыть лотере|Кредит))`, 'lotTicket'],
    [`⚔${VS}(?=\\s*Автобой)`, 'ui_autobattle'], [`🎯${VS}(?=\\s*Контракт)`, 'ui_orders'], [`📜${VS}(?=\\s*Квест)`, 'ui_quests'],
    [`✨${VS}(?=\\s*Звёзд)`, 'ui_stars'], [`✨${VS}(?=\\s*Внешний вид)`, 'ui_look'], [`✨${VS}(?=\\s*(?:Призвать|Лавка))`, 'ui_summon'],
    [`🔮${VS}(?=\\s*(?:Руны|Слияние рун))`, 'ui_tabRune'], [`📖${VS}(?=\\s*(?:Зал мастеров|Энциклопед|Помощь))`, 'ui_help'],
    [`🍲${VS}(?=\\s*Кухня)`, 'ui_kitchen'], [`⚗${VS}(?=\\s*Алхими)`, 'ui_alchemy'], [`🔨${VS}`, 'ui_forge'],
    ['✨', 'ui_spark'], ['🎉', 'place_events'], [`🗺${VS}`, 'place_worldmap'], ['🌍', 'ui_wmWorld'], ['🗼', 'place_tower'], [`🎖${VS}`, 'place_pass'],
    [`⚙${VS}`, 'ui_settings'], ['🔊', 'ui_sound'], [`🎮${VS}`, 'ui_controls'], ['🌐', 'ui_lang'], [`🖥${VS}`, 'ui_screen'], ['💡', 'ui_tips'],
    ['👤', 'ui_account'], ['💬', 'ui_chat'], ['👥', 'ui_group'], [`✉${VS}`, 'ui_msg'], ['📰', 'ui_news'], ['☰', 'ui_menu'], ['🌱', 'ui_newbie'],
    ['📅', 'ui_daily'], ['🤝', 'ui_invite'], ['🧙', 'ui_character'], ['🎒', 'ui_inventory'], [`🛡${VS}`, 'ui_tabArmor'], ['💍', 'ui_tabJewel'],
    [`⚗${VS}`, 'ui_tabPotion'], ['🍖', 'ui_tabFood'], ['🍲', 'ui_kitchen'], ['🧪', 'ui_tabMat'], ['🔧', 'ui_repair'], [`🛠${VS}`, 'ui_repair'],
    ['📋', 'ui_orders'], ['🏪', 'ui_market'], [`🏛${VS}`, 'ui_auctionHouse'], ['🎰', 'ui_summon'], ['🔍', 'ui_search'], ['🎅', 'ui_santa'],
    ['🔒', 'lock'], ['📍', 'ui_wmHere'], ['🧭', 'ui_wmRoute'], ['🌀', 'ui_wmPortal'], ['📖', 'ui_wmStory'], [`🏰${VS}`, 'ui_wmCastle'], [`🏟${VS}`, 'ui_wmArena'],
    ['👹', 'ui_wmBoss'], [`☠${VS}`, 'ui_wmPk'], [`❗${VS}`, 'ui_wmQuest'], [`❓${VS}`, 'ui_wmDone'], [`❤${VS}`, 'ui_stHp'], ['💗', 'ui_stHpB'],
    ['💨', 'ui_stAspd'], ['💥', 'ui_stCritDmg'], ['🩸', 'ui_stLs'], ['👟', 'ui_stMove'], ['📏', 'ui_stRange'], ['🍀', 'ui_stLuck'], ['📘', 'ui_stXp'],
    [`⏳${VS}`, 'ui_stCd'], ['👑', 'crown'], ['🔁', 'ui_reset'], ['💀', 'skull'], ['🍺', 'ui_tavern'], ['👊', 'ui_brawl'], [`⚡${VS}`, 'ui_skillsTab'], [`🗳${VS}`, 'ui_poll'], ['📦', 'ui_chest'], ['📤', 'ui_share'], ['📥', 'ui_putIn'], [`🗑${VS}`, 'ui_trash'], ['📝', 'ui_newOrder'], ['🔔', 'ui_remind'], [`⚠${VS}`, 'ui_warn'], ['👂', 'ui_rumors'], ['🤖', 'ui_afkBot'], ['🐉', 'ui_skyBoss'], ['🎄', 'ui_nyTree'], [`👁${VS}`, 'ui_preview'], [`❄${VS}`, 'snowflake'], ['📊', 'economy'], ['🎯', 'ui_stCrit'],
    [`🔮${VS}${SEAL}`, 'sealHero'],
    [`🎁${VS}${SEAL}`, 'sealItem'],
    ['💰', 'coin'], ['⭐', 'star'], ['💎', 'gem'],
    [`🎟${VS}(?=\\s*\\+)`, 'passXp'], // «🎟️ +10» — опыт пропуска
    [`🎟${VS}`, 'pass'], ['🏆', 'cup'], ['🥇', 'medal1'], ['🥈', 'medal2'], ['🥉', 'medal3'],
    ['🎲', 'dice'], [`⚒${VS}`, 'craft'], [`♻${VS}`, 'salvage'], [`⬆${VS}`, 'up'], [`✔${VS}`, 'done'],
    ['📢', 'horn'], ['📜', 'scroll'], ['🎁', 'gift'], ['🔮', 'ui_tabRune'], [`⚔${VS}`, 'ui_tabWeapon'],
  ];
  const re = new RegExp(TOKENS.map(([t]) => `(${t})`).join('|'), 'giu');
  const test = new RegExp(re.source, 'iu');
  const img = (file, alt) => { const i = document.createElement('img'); i.className = 'ui-ic'; i.src = `assets/ui/${/_/.test(file) ? file : 'ic_' + file}.webp`; i.alt = alt; return i; };
  function fix(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (test.test(n.nodeValue) && !n.parentElement.closest('input,textarea,option,select') ? 1 : 2) });
    const nodes = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) nodes.push(n);
    for (const n of nodes) {
      const s = n.nodeValue, frag = document.createDocumentFragment();
      let last = 0;
      re.lastIndex = 0;
      for (let m = re.exec(s); m; m = re.exec(s)) {
        if (m.index > last) frag.append(s.slice(last, m.index));
        const k = m.slice(1).findIndex((g) => g !== undefined);
        frag.append(img(TOKENS[k][1], m[0]));
        last = m.index + m[0].length;
      }
      if (last < s.length) frag.append(s.slice(last));
      n.replaceWith(frag);
    }
  }
  const watch = (el) => { if (!el) return; fix(el); new MutationObserver(() => fix(el)).observe(el, { childList: true, subtree: true, characterData: true }); };
  const start = () => {
    ['sheetBody', 'itemCard', 'sheetTitle', 'chatList', 'chatLog', 'partyInvite', 'hudCol'].forEach((id) => watch(document.getElementById(id)));
    // 30.12: окна, которые добавляются прямо в <body> (подсказки, обучение, всплывающие окна), — тоже
    new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && !/^(SCRIPT|CANVAS|STYLE)$/.test(n.tagName)) watch(n); })
      .observe(document.body, { childList: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
