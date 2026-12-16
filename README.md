# Golf Battle Lite

A light mini-golf game: a 3D course with a ramp, a pit and a landing green. Swipe back from the ball to aim and fire, swipe elsewhere to orbit the camera or raise and lower it.

## Run
```
# open game/index.html in a browser (three.js loads from cdnjs)
```

## Test
```
node --test
```
CI runs the same command. The page itself is not yet covered by an end-to-end test.

## Source
- `game/index.html`: markup, the first-open "Built with Haiku 5.5" banner
- `game/game_core.js`: rules, physics, scoring, HUD and results screen
- `game/game_view.js`: three.js scene, camera and swipe input
- `game/style.css`: styles

Holes are plain objects in `HOLES` in `game_core.js`. Hole 1 has the ramp, pit and landing; holes 2–5 are the old layouts.

## Deployed
- Day snapshot: `2026-12-15 - Golf Battle Lite` (frozen; never edited)
- Living version: `live/Golf Battle Lite.html` (not yet created)

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
The page is built from `game/` into one self-contained file. Commit `snapshots/` and merge the PR to `main` the same day, before midnight ET.
