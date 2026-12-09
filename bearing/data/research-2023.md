# 2023 Charged Up: realistic robot performance by tier

Research for the cones-only sample data. Pulled 2026-12-08 from public sources only (Statbotics v3 API, Chief Delphi). TBA wasn't used.
**[E]** = my estimate, not a sourced number. Unmarked numbers are computed from Statbotics data or quoted from a source in the list at the end.

## 0. Tier → percentile mapping

Statbotics ranks 3,290 teams by end-of-season EPA. Here's where the three reference teams actually landed in 2023:

| Tier | Team's 2023 EPA (pct) | Percentile band used below | Real-world level |
|---|---|---|---|
| "254" | 77.2 (99.85th) | top 0.5% | Einstein / division-winner captain |
| "687" | 59.0 (96.1th) | 95-97th (90th shown for context) | DCMP / regional playoff 1st pick; 687 played Einstein in 2023 |
| "702" | 24.0 (47.7th) | 45-55th | regional quals median |

I computed two independent per-robot estimates: Statbotics **EPA** breakdown percentiles, and my own **OPR** least-squares fit over all 13,076 2023 qual alliance-rows. They agree within about 10%.

## 1. Real numbers by tier

### 1a. Grid pieces per match (cubes + cones; auto + teleop)

Statbotics `top/middle/bottom_pieces` include auto pieces. Teleop = total − auto.

| Band | Total (EPA / OPR) | Auto (EPA / OPR) | **Teleop (EPA / OPR)** | Cone share of grid pts |
|---|---|---|---|---|
| Team 254 | 11.0 / 11.9 | 2.10 / 2.06 | **8.9 / 9.8** | 60% |
| top 0.5% | 10.4 / 9.9 | 2.14 / 1.85 | **8.2 / 8.0** | 62-64% |
| top 1% | 9.9 / 9.4 | 2.02 / 1.82 | 7.9 / 7.6 | 62% |
| Team 687 | 7.5 / 6.5 | 1.28 / 0.95 | **6.3 / 5.5** | 67% |
| 95-97th (OPR) | 7.2 | 1.33 | **5.9** | 62% |
| ~90th | 6.7 / 6.1 | 1.24 / 1.06 | 5.4 / 5.0 | 60% |
| ~75th | 4.9 / 4.4 | 0.95 / 0.84 | 3.9 / 3.5 | 51% |
| **~50th** | 3.4 / 2.8 | 0.70 / 0.55 | **2.6 / 2.3** | 42% |
| Team 702 | 3.5 / 3.5 | 0.52 / 0.47 | **3.0 / 3.1** | 33% |
| ~25th | 2.3 / 1.8 | 0.47 / 0.33 | 1.8 / 1.5 | 31-38% |

- **Single-robot ceiling:** the Champs qual record was 17 grid pieces by one robot (7157: 3 auto + 14 counted teleop, then engaged). 2056, 3005 and 1323 each hit 16. Assuming about 120 s of cycling, that's roughly **8-8.5 s per cycle at the absolute peak**.
- **Grid cap:** elite alliances hit the 27-node limit. Einstein playoff alliances averaged 25.7 of 27 pieces, and 44 full grids happened by week 6. That's why 254's per-robot average looks lower than its true cycle rate.
- **Median robots leaned on cubes.** At the 50th percentile only 42% of grid points were cones; at the 25th, about a third. A cones-only median robot would likely score about 10-20% fewer pieces than the table shows **[E]**.

### 1b. Teleop cycle time (grid → substation → grid)

| Tier | Effective sec per scored teleop piece (≈120 s ÷ teleop pieces) | Clean, undefended cycle |
|---|---|---|
| 254 | ~12 s (ceiling ~8-9 s) | 10-12 s **[E]** |
| 687 | ~19-22 s | 14-16 s **[E]** |
| 702 | ~40-50 s | 18-22 s plus a lot of idle time **[E]** |

The gap between the clean cycle and the effective rate is defense, traffic, drops and misses, time spent playing defense, and broken robots. At the median, that gap is bigger than the gap between the drive and align times themselves.

### 1c. High / mid / low mix

Teleop-only mix. I split auto pieces as 80/60/30% high for elite/strong/median **[E]** and removed them.

| Band | All pieces H / M / L | Teleop H / M / L |
|---|---|---|
| 254 (OPR) | 36 / 34 / 30 | 26 / 39 / 36 |
| top 0.5% | 40 / 35 / 25 | 31 / 38 / 31 |
| 95-97th | 49 / 27 / 24 | 47 / 26 / 27 |
| ~90th | 47 / 23 / 30 | 44 / 21 / 35 |
| ~50th | 33 / 16 / 50 | 34 / 15 / 51 |
| Team 702 | 41 / 0 / 59 | (no mid scoring at all) |

The elite mix is mostly a capacity effect. With 9 high nodes per alliance, filled by auto and partners, elite robots spill into mid and low. In a one-robot model, let the mix emerge from greedy high→mid→low filling. For 702-tier robots, force about 1/3 high, 1/6 mid, 1/2 low.

### 1d. Auto routines

| Tier | Auto pieces/robot | Auto CS + mobility pts (EPA) | Typical routine |
|---|---|---|---|
| 254 | 1.9-2.1 | 6.9-7.4 | side: 2-3 pieces (3 over the cable protector at the very top). Center: 1 or 1.5 + engage |
| 687 | 1.0-1.3 | 4.9-6.6 | 1 + engage (center) or 2 pieces (side) |
| 702 | 0.5-0.7 | 3.5-4.2 | preload scored about 55% of the time, plus mobility; dock attempt that often ends docked-not-level |

Alliance-level auto charge station outcomes (one robot usually attempts):

| Context | Alliance engaged | Docked, not level | Mobility per robot |
|---|---|---|---|
| Week 1-2 quals | 44-48% | 12% | 0.45 |
| Week 4-5 quals | 55-58% | 12-13% | 0.56 |
| DCMP week (wk 6) quals / playoffs | 70% / 85% | 12% / 7% | 0.73 / 0.86 |
| Champs quals / division+Einstein playoffs | 71% / 86% | 11% / 7% | 0.81 / 0.95 |
| Einstein playoffs only | 83% (25/30) | 10% | ~1.0 |

### 1e. Endgame

Per-robot rates from alliance endgame points. I decomposed them as engaged=10, park=2, preferring engaged.

| Context | Engaged/robot | Park/robot | Triple engage |
|---|---|---|---|
| Week 1-3 quals | 0.51-0.52 | 0.27-0.29 | 6-7% |
| DCMP week playoffs | 0.79 | 0.11 | 63% |
| Champs division + Einstein playoffs | 0.83 | 0.08 | 70% |
| Einstein only | ~0.89 | | 77% |

Implied by EPA endgame points per team, (EPA − 2)/8: **254 0.91, top 1% 0.89, ~90th 0.73, 687 0.79, ~50th 0.52, 702 0.42**.
Caveat: these understate capability at the top, because elite alliances often sent their third robot to cycle instead of docking.

### 1f. Pickup source (no public counts, so this is mostly qualitative)

| Tier | Double shelf | Single chute | Floor | Basis |
|---|---|---|---|---|
| 254 | ~95% | ~0 | ~5% (staged/upright only) | 254 says it did "cones from feeder station shelf over and over", slamming into the station, and skipped tipped cones |
| 687 | ~75% | ~10% | ~15% | **[E]** |
| 702 | ~70% | ~15% | ~15% | **[E]** |

- Several teams said tipped-floor cones were a trap. Lining up against the single-substation wall caused dropped cones.
- Strong alliances deliberately desynced pickups: one robot on the chute or floor, two on the shelves (51/818/226 at FiM). So in a 3-robot sim, shelf congestion is a real thing.

## 2. Corrected parameters (same structure as yours)

| Param | 254 | 687 | 702 | Change & reason |
|---|---|---|---|---|
| Top speed ft/s | 13.5 | 11.5 | 9.5 | **No change** **[E]**. Clean-cycle math already fits 254's ~12 s. Speed isn't the bottleneck for lower tiers. |
| Accel ft/s² | 14 | 11 | 8 | **No change** **[E]** |
| Floor intake (upright) | 1.0 | | | **0.8 → 1.0** **[E]**. Upright cones only. Make tipped ×2.0 (was ×1.5) and cap tipped success at ~0.75×, because teams called tipped cones a trap. |
| Shelf intake | 1.0 | | | No change. 254 built its whole robot around a fast shelf slam. |
| Chute intake | 1.8 | | | **1.4 → 1.8** **[E]**. Chute cones land in random orientations and wall alignment was hard. Also apply success ×0.95. |
| Place high | 1.7 | | | **1.5 → 1.7** **[E]**. 254 says elevator stiffness limited how fast it could align and score. Cone-on-pole is the slowest action. |
| Place mid | 1.0 | | | No change |
| Place low | 0.6 | | | **0.45 → 0.6** **[E]**. Still have to square up and release inside the community. |
| Dock + engage | 3.5 | | | **3.2 → 3.5** **[E]**. Includes settle time. Lower tiers also start earlier (see the end-start row). |
| Park | 0.3 | | | No change |
| **Tier multiplier** | 1.0 | **1.8** | **3.3** | **1.45 → 1.8 and 2.1 → 3.3.** With the old values, 687 scored about 7.7 and 702 about 4.6 teleop cones, versus real 5.5-6.3 and 2.3-3.1. |
| Intake success (shelf) | .98 | .92 | .82 | .97 → .98 and .85 → .82 **[E]**. A failed intake is a retry (costs time), not a lost cycle. |
| High success | .95 | .85 | .60 | .84 → .85 and .66 → .60 **[E]**. 702 itself scored almost no mid and inconsistent high. |
| Mid success | .97 | .90 | .78 | .98 → .97, .92 → .90, .83 → .78 **[E]** |
| Low success | .995 | .98 | .95 | No change **[E]** |
| Endgame engage success | .92 | .78 | .52 | .74 → .78 and .48 → .52. Fits the EPA-implied rates (0.91 / 0.73-0.79 / 0.52). |

**Additions**

| New param | 254 | 687 | 702 | Reason |
|---|---|---|---|---|
| Auto engage success / attempt | .92 | .80 | .55 | Alliance auto engage runs from 48% (wk 1 quals) to 86% (Champs playoffs). |
| Auto "docked not level" fallback | .05 | .10 | .15 | About 7-12% of alliances end auto docked, 8 pts. |
| Auto preload score success | .99 | .95 | .60 | Median auto pieces is about 0.55. **[E]** split |
| Traffic / lane overhead per cycle (s) | +0.6 | +1.2 | +2.0 | Cable-protector or charge-station crossing, shelf congestion **[E]** |
| Non-cycling time fraction | 0 | 0.08 | 0.20 | Defense duty, waiting, brownouts. This is the main reason the median scores so little. **[E]** |
| Endgame start (s left) | 10 | 15 | 22 | **[E]** from typical video behavior. Drives teleop time available. |
| Dead / no-show match rate | 1% | 3% | 7% | **[E]** |
| Defended-cycle penalty | ×1.3 cycle time | ×1.3 | ×1.4 | Applies when defense is present **[E]** |
| Per-match form noise (lognormal σ on all times) | 0.15 | 0.20 | 0.30 | Real spread is wider than my sim's 10-90% range. **[E]** |
| Auto pieces (counts) | 2 (side: 3 at 10%) | 1 | 0-1 | From §1d |

## 3. Sanity check: 135 s teleop, cones only, one robot

Monte Carlo (4,000 matches): 45 ft each way, accel-limited drive, lognormal(σ=0.25) align times, failed intakes retried, failed places lose the cone, greedy high→mid→low into the 6/6/9 cone nodes. 254 starts teleop with 2 high nodes filled by auto and 687 with 1. 702 uses the forced 34/15/51 mix.

| Tier | Old params: teleop cones (10-90%) | **New params** | Real teleop pieces/match (OPR / EPA) | Real peak |
|---|---|---|---|---|
| 254 | 10.7 (10-11) | **10.5 (10-11)**, mix H38/M56/L6 | 9.8 / 8.9 (team 254); 8.0-8.2 (top 0.5%) | 14-15 |
| 687 | 7.7 (6-9) | **5.9 (4-7)** | 5.5 / 6.3 (team 687); 5.9 (95-97th) | ~9-10 **[E]** |
| 702 | 4.6 (3-6) | **3.2 (2-4)** | 3.1 / 3.0 (team 702); 2.3-2.6 (50th) | ~5 **[E]** |

- New params land within about 10% of the real per-robot averages. 254 runs slightly high, which is fine: the real 254 number is suppressed by alliance grid caps.
- For cones-only realism at the median, shave about 10% more (median robots preferred cubes), or use 702 multiplier ×3.6.
- Implied clean cycle: 254 ≈ 11.9 s, 687 ≈ 16 s, 702 ≈ 20 s. With idle time, 702's effective rate is about 25 s per attempt and about 35 s per scored cone.

## Sources (every URL opened)

Statbotics API (public, no key):
- https://api.statbotics.io/v3/team_years?year=2023&limit=1000&offset=0 (also offset=1000, 2000, 3000)
- https://api.statbotics.io/v3/year/2023
- https://api.statbotics.io/v3/team_events?team=254&year=2023
- https://api.statbotics.io/v3/team_events?team=687&year=2023
- https://api.statbotics.io/v3/team_events?team=702&year=2023
- https://api.statbotics.io/v3/matches?team=254&year=2023&limit=3
- https://api.statbotics.io/v3/matches?event=2023cmptx&limit=500 (also event=2023arc, 2023cada, 2023casj)
- https://api.statbotics.io/v3/matches?year=2023&limit=1000&offset=0 through offset=17000 (all 2023 matches, used for the week tables and OPR)
- https://api.statbotics.io/v3/team_matches?team=254&year=2023&limit=2 (returned Not Found)

Chief Delphi:
- https://www.chiefdelphi.com/search.json?q=… (several keyword searches)
- https://www.chiefdelphi.com/t/443167 (Team 254 2023 BREAKDOWN tech binder / Q&A: shelf-only cones, no tipped cones, stiffness limits align)
- https://www.chiefdelphi.com/posts/by_number/440834/39 (7157 18-piece match; Champs single-robot records)
- https://www.chiefdelphi.com/t/434074 (Full Grids: 44 full grids, alliance pickup splits, 10/10/7 piece split)
- https://www.chiefdelphi.com/t/432622 (Max's obscure 2023 stats: supercharged nodes, almost-full grids)
- https://www.chiefdelphi.com/t/440349 (Mistakes you made in 2023: floor cones a trap, single-substation wall)
- https://www.chiefdelphi.com/posts/by_number/420691/240 (6328 log stats: 827.8 ft driven per match)
- https://www.chiefdelphi.com/t/435872 (2023 scouting advanced metrics: loading-zone timing; no numbers published)
- https://www.chiefdelphi.com/t/441905 (4573 year in review: qualitative only)
- https://www.chiefdelphi.com/t/424904 (pre-season "what will you score in teleop" poll)
- https://www.chiefdelphi.com/t/423157 (687 2023 build thread: no performance numbers)

Not opened: 254's tech binder PDF (a file download) and TBA (needs a key).
