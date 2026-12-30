// 31.12: Новый 2027 год — время праздника (МСК = UTC+3). NY27_AT (мс) — для проверки на тестовом стенде
const AT = Number(process.env.NY27_AT) || Date.UTC(2026, 11, 31, 21, 0); // 1.01.2027 00:00 МСК
const H = 36e5;
module.exports = {
  AT,
  night: (t = Date.now()) => t >= AT - 3 * H && t < AT + 3 * H, // «Новогодняя ночь» 21:00–03:00 МСК: опыт, добыча и искры ×2
  gift: (t = Date.now()) => t >= AT - 24 * H && t < AT + 48 * H, // подарок «С Новым 2027!» — 31.12–2.01
  salute: (t = Date.now()) => t >= AT && t < AT + H, // салют и конфетти 00:00–01:00
  midnight: (t = Date.now()) => t >= AT && t < AT + 10 * 60e3, // Крампус «Старый год» в полночь
  mdone: (t = Date.now()) => t >= AT && t < AT + 3 * H, // награды Крампуса в полночь — всем, кто бил
  pub: (t = Date.now()) => ({ at: AT, night: module.exports.night(t), salute: module.exports.salute(t) }),
};
