# Where the 2023 action times come from

Rules version **cones-5**. The runs are still made up. What is real: the field and points (the manual), two stopwatch times (one 2025 team), and the match totals they are fitted to (match13, 2023). Everything else is our estimate, and the lists below say so.

Checked on 2026-12-22 against match13's 2023 season data (cones plus cubes per robot per match, auto included, median of 14 teams at each tier):

| Tier | Percentile | Pieces per match |
|---|---|---|
| +2.7σ | 99.7 | 10.2 (1323, 2056, 1678, 1690, 2910, 254, 4414) |
| +2σ | 97.7 | 8.2 |
| +1σ | 84 | 5.8 |
| Mean | 50 | 3.4 |
| −1σ | 16 | 2.8 |

match13 has no action times, so how a match splits between driving, pickup, placing and waiting is still our estimate. Time it from video before relying on one row.

## Driving: real routes

`shared/path.js` finds the shortest line that keeps a 34 in robot (our guess at a size, bumpers included) clear of everything in `field.obstacles` of the game file: both grids, charge stations and barriers, our double substation, and the other alliance's loading zone and community (G207: contact in there is our foul). Time along the line: speed up, cruise, slow for each corner, stop.

- A robot can drive over a charge station, but it tilts, so planned trips go around. Trips that end on it use a ramp.
- A drive to the grid is the average of its 9 columns. The Cycles page shows them one by one. From the shelf the best and worst differ by under a second at every level.
- Top speed and acceleration per level, traffic and the corner rule are estimates.

## Action times: two from a stopwatch

`tools/history_times.mjs` writes `data/times-2023.json`, and `tools/fake_runs.mjs` reads it. Seconds are for the best robots; each level multiplies them (0.95 / 1.4 / 2.2 / 3.3 / 5 from +2.7σ down, our estimates).

| Job | Was | Now | From |
|---|---|---|---|
| Shelf pickup | 1.0 | 0.82 | stopwatch: 18 tries, team 6045, 2025 coral station |
| Place high | 1.7 | 1.54 | stopwatch: 8 tries, team 6045, 2025 reef branch at 47.6 in, minus 1.09 s of braking |
| Place middle, place low | 1.0, 0.6 | 0.91, 0.54 | moves with place high |
| Standing cone | 1.0 | 0.82 | moves with the shelf pickup |
| Tipped cone | 2.0 | 1.64 | twice a standing one |
| Chute pickup | 3.0 | 3.0 | guess |
| Balance | 3.5 | 3.5 | guess |

Team 6045 was about the 90th percentile of 2025 in match13, so its times are compared with our robots at that level, not with the best. The new time is a mix on a log scale, 61% stopwatch. 18 tries by one robot still count as one robot.

## Fit to real teams

The other hidden settings in `tools/fake_runs.mjs` (success rates, idle time, breakdowns, failed autos) were refitted until the one-cone robots, playing their best plan for 200 sampled matches, averaged what match13 measured for real 2023 robots at the same level.

| Level | Points here / real | Pieces | Auto points | Endgame points |
|---|---|---|---|---|
| +2.7σ | 72.1 / 72.1 | 9.6 / 10.2 | 18.6 / 18.5 | 8.6 / 7.9 |
| +2σ | 60.0 / 60.2 | 7.8 / 8.2 to 8.5 | 16.3 / 15.5 | 8.1 / 8.1 |
| +1σ | 44.7 / 45.0 | 5.9 / 5.8 | 12.2 / 12.3 | 7.7 / 8.3 |
| Mean | 25.1 / 25.4 | 3.3 / 3.2 to 3.4 | 7.2 / 7.3 | 6.5 / 6.8 |
| −1σ | 14.5 / 14.7 | 2.4 / 1.8 to 2.8 | 4.0 / 4.1 | 5.7 / 4.5 |

The settings were fitted to the average of 8 random draws of the runs, not to one. Between draws the points move by 1 to 3 (72.2, 60.2, 45.0, 25.6 and 15.0 on average). The site shows the draw closest to that average (seed 17). Treat robots within about 3 points as the same.

`data/reality-2023.json` is the live copy that the pages read. The tests fail if any level drifts more than 10% on points.

- Robots waste time (`idle`: 12% / 24% / 24% / 47% / 53% from +2.7σ down), break down (1% to 15% of matches) and their autos fail to run (1% to 51%). All were set by the fit or by judgement, not measured.
- Balancing in auto and at the end have separate success rates. The end rates (80% / 79% / 78% / 70% / 55%) fall with level by our choice; match13 only fixes the endgame points. Each level logs only about 40, so the generator deals them out evenly instead of rolling dice.
- A missed balance counts as docked 1 time in 4 (`dockedShare` in the game file, an estimate). At the end the rest earn the 2 park points; in auto they earn nothing.
- A job nobody has timed at a level is left out of plans. It is never read as instant.
- Defense makes a drive 1.3 times as long, on about 1 long drive in 8. Both are guesses.

## A check nothing was tuned to

Average speed over a whole match, stops included. In our runs: 5.21 / 3.88 / 2.64 / 1.24 / 0.61 ft/s from +2.7σ down. Position tags at a 2019 event of strong teams (280 robot-matches): 1.83 to 3.66 between teams, typical 2.78. Strong sits inside. Our top two levels sit above, so our best robots may drive too fast or wait too little, with scores that are right for the wrong reason. Against that, it was another game, and team 6328 logged about 828 ft a match in 2023 (5.5 ft/s). The low levels sit below, but weaker teams were not at that event. We count only drives between spots.

## Known gaps

- Whole alliances score about 12% below match13's 2023 forecasts in the middle (83 against 95), and more at the top.
- Two-cone robots can't be checked at all: the real rules allowed one piece at a time.
- Real pieces include cubes. Ours are all cones.
- Matching totals does not prove any single time.

`tools/worlds.mjs` asks how often the robot pick survives if the times are wrong (`data/worlds-2023.json`). How wrong they could be (30% per action, 15% for driving) is our judgement.

## Rerun it

In this order, from `bearing/`:

1. `node tools/history_times.mjs` (action times, from `research/timings.jsonl`)
2. `node tools/fake_runs.mjs` (the runs and the hidden truth)
3. `node tools/reality.mjs --write` (fit to real teams, average speed)
4. `node tools/worlds.mjs` (how sure the pick is)
5. `node tools/preflight.mjs` (all tests, and that every file is from the same rules version)

The 2023 rows on the Past seasons page (`data/history.json`) are typed from steps 1 and 2. Update them by hand if a time or an idle share changes.
