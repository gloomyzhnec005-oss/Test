// 31.12: VIP — растёт сам от покупок у игры (со дня запуска, прошлые покупки не считаются).
// Очки — в ⭐: Stars как есть, TON по курсу; GRAM (оплата кошельком и траты баланса GRAM у игры) — ×1.2, чтобы GRAM было выгоднее.
// Каждый уровень: разовый подарок + значок VIP в чате + 5 мест в сумке
const LV = [500, 2000, 5000, 10000];
const GIFT = [
  { gems: 300, spins: 2, items: 2 },
  { gems: 1000, spins: 5, items: 5 },
  { gems: 2500, spins: 10, items: 10 },
  { gems: 5000, spins: 20, items: 20 },
];
const GRAM_K = 1.2, BAG = 5;
const lvOf = (pts) => LV.filter((x) => pts >= x).length;
const level = (pr) => (pr.vip ? pr.vip.lv || 0 : 0);
const giftTxt = (g) => `${g.gems} 💎, печати призыва героя ×${g.spins}, печати снаряжения ×${g.items}`;
// Начислить очки; вернуть тексты подарков за новые уровни (выданы сразу)
function add(pr, stars, gram) {
  if (!(stars > 0)) return [];
  const V = (pr.vip ??= { pts: 0, lv: 0, since: Date.now() });
  V.pts = Math.round((V.pts + stars * (gram ? GRAM_K : 1)) * 100) / 100;
  const out = [];
  while (V.lv < lvOf(V.pts)) {
    const g = GIFT[V.lv];
    V.lv += 1;
    pr.gems = (pr.gems || 0) + g.gems; pr.paidSpins = (pr.paidSpins || 0) + g.spins; pr.itemSpins = (pr.itemSpins || 0) + g.items;
    out.push(`👑 VIP ${V.lv}! Подарок: ${giftTxt(g)}. Сумка +${BAG} мест`);
  }
  return out;
}
function info(pr) {
  const V = pr.vip || { pts: 0, lv: 0 }, nx = LV[V.lv];
  return { lv: V.lv, pts: Math.floor(V.pts), next: nx || 0, left: nx ? Math.ceil(nx - V.pts) : 0, gift: nx ? giftTxt(GIFT[V.lv]) : '', gramK: GRAM_K, bag: BAG,
    levels: LV.map((x, i) => ({ lv: i + 1, need: x, gift: giftTxt(GIFT[i]) })) };
}
module.exports = { add, info, level, bag: (pr) => level(pr) * BAG, LV, GIFT, GRAM_K };
