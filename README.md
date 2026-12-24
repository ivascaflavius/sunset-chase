![Sunset Chase](art/cover.png)

# 🌅 Sunset Chase

A synthwave arcade drive in your browser: outrun the sunset and reach the ocean before dark.

### [▶ Play it now](https://ivascaflavius.github.io/sunset-chase/)

Nothing to download and no account. It works on phones, tablets and computers, and you can install it to play offline.

**Your speed holds the sun up.** Cruise and it sinks slowly, boost and you
catch up with it, slow down and it drops. Skilful driving fills the boost.
Reach the ocean, 10 km away, before dark.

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

Escape, or Back on a phone, always takes one step back. Driving needs the device
held sideways; the menus work both ways. Automatic acceleration can be switched on for any device in Settings.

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
- **Traffic:** cars blink for two seconds, with arrows on the road, before
  changing lane. If you're beside them or about to be, they wait or give up, and
  they never close all three lanes. Taxis are restless; trucks stay put.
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

## Good to know

- Your records and settings stay on your device. Nothing is collected.
- If it stutters, look at **Settings > Graphics**. Auto lowers the quality by
  itself, and Show frame rate tells you how it's doing.

## Run it yourself

There's no build step and nothing to install. Serve the folder and open
<http://localhost:8080>:

```bash
python3 -m http.server 8080
```

Local copies skip the offline copy, so you always see your latest edit. Add
`?sw` to the address to try it, or `?debug` to reach the game from the console
as `window.SC`.

The tests need Node 22 or newer: `npm test`.

## Publishing

Every push to `main` runs the tests and then publishes to GitHub Pages. This
needs **Settings > Pages > Source** set to **GitHub Actions** once. Players get
an Update button on the main menu. For a release worth a number, raise the
version in `version.js` and `package.json`.

## 📁 Project structure

| File | Responsibility |
|---|---|
| `errors.js` | Says so when something breaks, and offers Reload |
| `util.js` | Maths, colour and seeded-random helpers |
| `controls.js` | Keyboard, gamepad and touch, merged into one state |
| `audio.js` | Synthesised music and car sounds |
| `car.js` | 3D car models, projected and cached as images |
| `sprites.js` | Roadside scenery, painted once and cached |
| `world.js` | Road generation, forks, zones, weather and rendering |
| `handling.js` | The rules for steering and for traffic changing lanes |
| `quality.js` | Picks how sharp and detailed the picture is |
| `navigation.js` | Back button and edge swipe |
| `updates.js`, `sw.js` | Installing, offline play, new versions |
| `ui.js` | Menus, garage, in-game display and saved progress |
| `game.js` | Driving, traffic, sun, scoring and the main loop |
| `art/cover.html` | Draws the cover picture |

- The simulation runs at a fixed 60 steps a second with interpolated rendering,
  so it plays the same at any frame rate and quality.
- Difficulty is tuned by the `SUN` and `EARN` tables at the top of `game.js`,
  and traffic by the numbers in `handling.js`.

## Credits

An idea by [Flavius Ivașca](https://github.com/ivascaflavius), expanded and built using AI. Every car, tree and sound is made by the code.

## License

[MIT](LICENSE). Use it, change it and share it.
