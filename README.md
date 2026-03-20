# Miles Bane: Fight for Food

[![Play Now](https://img.shields.io/badge/PLAY-NOW-3ddc97?style=for-the-badge&logo=github)](https://82v4ngk5xm-alt.github.io/Miles-Bane-Fight-for-Food/)

**Play here:** https://82v4ngk5xm-alt.github.io/Miles-Bane-Fight-for-Food/

A tiny browser 3D wrestling game prototype.

## Story
Miles Bane is down bad and fights wrestling matches to earn food.

## Run
Just open `index.html` in a modern browser. No internet needed.

If your browser blocks local scripts, use a local server:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

## Controls
- `W A S D`: Move
- `Space`: Strike
- `R`: Restart round

## Gameplay loop
- Hit or slam the opponent to stun them and make food pop out
- Collect dropped food to restore stamina (`Food Collected +1`)
- Stamina drains over time
- If stamina reaches 0 or health reaches 0, you lose the run
