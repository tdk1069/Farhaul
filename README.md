# Farhaul

A 3D space trading and combat game for phones, played in the browser. Buy low, sell high, take contracts, fight pirates and explore a galaxy with no edge. Inspired by the open-universe space games of the 1980s, with original ships, worlds and names.

## Play

Open `index.html` from any web server. There is nothing to build or install:

```
python3 -m http.server
```

To host it on GitHub Pages: **Settings → Pages → Deploy from a branch → main, / (root)**.

An internet connection is needed for the first load, because three.js and the Saira font come from public CDNs. The game saves itself in the browser. Settings has a save code for moving to another device.

## Keyboard

| Key | Action |
| --- | --- |
| Arrows | Steer |
| W / S | Speed up / slow down |
| Space | Fire |
| M | Missile |
| E | Jam missiles |
| T | Next target |
| C | Cruise |
| J | Jump |
| D | Dock |
| G | Star chart |
| P or Esc | Pause |

## Files

| File | What it holds |
| --- | --- |
| `index.html` | Page layout and styles |
| `stats.html`, `stats.js` | The public statistics page |
| `world.js` | Galaxy, prices, ships, equipment and contracts |
| `models.js` | 3D shapes, sky, planets and stations |
| `sound.js` | Synthesised sound and music |
| `flight.js` | Flying, combat, docking and the cockpit display |
| `station.js` | Station screens and the star chart |
| `net.js` | Pilot names, the leaderboard, shared prices and messages |
| `main.js` | Saves, controls and the main loop |
| `icons/`, `manifest.webmanifest` | Home-screen icon and web app settings |
| `server/` | The leaderboard server. The game does not need it |

## Online

On the live site the game asks for a pilot name before the first flight, and each pilot appears on a shared leaderboard and the public statistics page. If the server is out of reach you can still play, and the name is registered later. Leaving, under Settings, removes a pilot. Copies of the game run from anywhere else play solo.
