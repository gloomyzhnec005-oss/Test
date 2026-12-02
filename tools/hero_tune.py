import json, sys, math
d = json.load(open(sys.argv[1]))
RK = {'common': 1.0, 'rare': 1.1, 'epic': 1.2, 'legendary': 1.35, 'mythic': 1.5}  # целевая сила относительно обычных
rows = {k: v for k, v in d.items() if 'single' in v}
avg_hp = sum(v['maxHp'] for v in rows.values()) / len(rows)
def dmgscore(v): return 0.6 * v['single'] + 0.4 * v['dps'] / 2.2   # урон по одной цели важнее; урон по группе (5 целей) приводим
def score(v): return dmgscore(v) ** 0.7 * (v['maxHp'] / avg_hp * 300) ** 0.3
com = sorted(score(v) for v in rows.values() if v['rar'] == 'common')
base = com[len(com) // 2]  # медиана обычных
out = {}
for r in RK:
  print('==', r, 'цель', round(base * RK[r]))
  for k, v in sorted(rows.items(), key=lambda x: -score(x[1])):
    if v['rar'] != r: continue
    s = score(v); want = base * RK[r]
    # поправка урона: сила ~ dmg^0.7 → множитель = (want/s)^(1/0.7), в пределах 0.6–1.6, мелкие отклонения (±12%) не трогаем
    k_ = (want / s) ** (1 / 0.7)
    tune = 1 if abs(s / want - 1) < 0.12 else round(min(1.6, max(0.6, k_)), 2)
    if tune != 1: out[k] = tune
    print(f"  {k:13} single {v['single']:4} group {v['dps']:5} hp {v['maxHp']:5} сила {round(s):4} ({round(s / want * 100)}%) → {tune}")
print(json.dumps(out))
