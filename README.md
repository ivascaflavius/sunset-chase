# 🌅 Sunset Chase

A synthwave arcade drive built with plain HTML, CSS and JavaScript: no
frameworks, no build step, no image or sound files to load. Every car, palm
tree and drum hit is generated in code.

**Your speed holds the sun up.** Cruise and it sinks slowly, boost and you
catch up with it, slow down and it drops. Skilful driving fills the boost.
Reach the ocean, 10 km away, before dark.

## 🕹 Play it live

**[ivascaflavius.github.io/sunset-chase](https://ivascaflavius.github.io/sunset-chase/)**

## ▶ Running the game

No build tools or servers are strictly required for most browsers, but
because the game uses `fetch`-free WebAudio/Canvas only, you can simply run
a static file server from the project root and open it, e.g.:

```
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:8080` (or `PORT`) in a modern desktop or mobile
browser, in **landscape orientation**.

## 🎮 Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | ← → or A D | Left stick | Slide left thumb |
| Gas | ↑ or W | Right trigger | Automatic |
| Brake / drift | Space or ↓ | Left trigger | DRIFT button |
| Boost | Shift or X | X | BOOST button |
| Pause | Esc or P | Start | Pause button |
| Restart | R | Back | |
| Mute | M | | |

Automatic acceleration can be switched on for any device in Settings.

## 🌇 How a run works

- **The sun:** it rises while you boost, sinks slowly at cruising speed (a
  little faster each stage) and drops when you crash, leave the road or crawl.
  The speed readout turns gold while the sun is rising.
- **Boost:** filled by near misses, clean corners, drifts, overtaking and
  checkpoints.
- **Last light:** when the sun touches the horizon you have 8 seconds to boost
  it back up. Each rescue in a run gives you less time.
- **The ocean:** five stages from the start. Finish there, or drive on into an
  endless night and keep the moon up instead.
- **Traffic:** cars indicate for two seconds, with arrows on the road, before
  changing lane. They never start a change you could run into, and never close
  all three lanes. Taxis are restless; trucks stay put.
- **Weather:** storms make the road slippery and drifts longer, dust brings
  gusts, and near misses in fog pay double. When a storm breaks, the sun lifts.
- **Combo:** near misses, clean corners and drifts multiply your score up to
  ×8. A crash or five quiet seconds resets it.
- **Forks:** each 2 km stage ends at a split. The side of the road you are on
  picks the next zone: palm beach, desert, meadows, coast road or neon city.
- **Missions:** three at a time. Completing them unlocks cars, which handle
  differently.
- **Daily road:** everyone gets the same road and weather each day, and you race the
  ghost of your own best attempt.

## 📁 Project structure

| File | Responsibility |
|---|---|
| `util.js` | Maths, colour and seeded-random helpers |
| `controls.js` | Keyboard, gamepad and touch, merged into one state |
| `audio.js` | Synthesised music and car sounds |
| `car.js` | 3D car models, projected and cached as images |
| `sprites.js` | Roadside scenery, painted once and cached |
| `world.js` | Road generation, forks, zones, weather and rendering |
| `ui.js` | Menus, garage, in-game display and saved progress |
| `game.js` | Driving, traffic, sun, scoring and the main loop |

## 🛠 Technical notes

- The simulation runs at a fixed 60 Hz with interpolated rendering. If
  frames are slow it tries a lower resolution, and goes back to full quality
  if that doesn't help or once the device keeps up.
- Difficulty is tuned by the `SUN` and `EARN` tables at the top of `game.js`.
- Progress is kept in `localStorage`.
- When you publish a change, raise the `?v=` number on the script and style
  links in `index.html` so returning players don't get a mix of old and new
  files.
- Adding `?debug` to the address exposes `window.SC` for stepping the game
  from the console.
