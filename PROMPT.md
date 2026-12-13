# Cmovee (formerly Task Compass / Bússola)

Build "Cmovee": a personal, single-user task app that works like a game map. Tasks are missions, and a compass guides me to them, on web, phone and watch. UI in Brazilian Portuguese.

## Screen
- Circular 3D city. A fixed white arrow in the center is me. N/E/S/W and the city rotate with the phone's heading, smoothly.
- Direction = where the mission is. Arc inside the rim = time left (21° at most). Color + icon = place type. Distance shows in the pill and the card.
- Look: follow the reference video as closely as possible (near-black, grayscale city, haze with dust, icons that lag behind the ring). The city model, icons and texts are our own.

## Missions
- Fields: title, notes, place, deadline, conditions, status.
- Places: home, work, gym, market, custom.
- Conditions: hours, weekday, at a place, after another mission. Unmet = locked (dimmed).
- Tap a marker: card with text, time left, conditions, distance, Start, Complete.
- Same place: one marker. No place: only in the list, opened by the pill under the compass.

## Stack
- App: Svelte + TypeScript + Three.js. One codebase: web, and iOS/Android through Capacitor.
- Watch: Bangle.js 2, in JavaScript. Capacitor does not run on watches, so this is a separate small app that receives missions over Bluetooth.
- API: Go + SQLite in one Docker container on my VPS, HTTPS, login.
- Offline-first: missions open and complete without internet, then sync.

## Phases (stop after each so I can test)
1. Compass with sample missions, web + Capacitor projects. DONE.
2. Line from the arrow to the active destination, live distance, trail, arrival alert, simulated walk. DONE.
3. Real walking: GPS moves the position; save real places (home, gym...) on the device. DONE; tested by me on the iPhone (web, HTTPS) in Dec 2026.
4. Real 3D neighborhood from OpenStreetMap, same look as the reference. DONE: vector tiles (PMTiles) from my VPS at mapa.ponto.club since round 6, Overpass as fallback; tested on the iPhone. Map performance reworked in round 7.
5. Rest of the UI: create, edit and delete missions and places, saved on the device (offline-first). DONE; completion time is saved for the profile log.
5a. Places by address (restaurant, etc.): search, pick, save; create a mission straight from a place. DONE.
5b. Profile screen for big, static screens (TV, desktop, laptop): name, active mission, journal of completed missions, plain sentences. No dashboard, no charts. Chosen by pointer type (touch = compass, mouse or none = profile), not screen size. DONE.
6. Watch app in the Bangle.js 2 emulator (no purchase needed): arrow, distance, time left, complete button. The emulator cannot prove the real compass or Bluetooth.
7. Real watch + phone: Capacitor Bluetooth plugin sends bearing, distance and deadline; the watch turns the arrow with its own magnetometer and vibrates on arrival.
8. Go API: create and edit missions, login, sync.

Later, do not build: job openings on the map. Keep the marker type generic. (XP and levels were built in round 2; see README.)

## Watch phase (6) is done when
- The emulator shows the nearest active mission: arrow, distance, time left.
- Changing a simulated heading turns the arrow the short way around.
- Completing a mission moves to the next one; a locked mission never appears.

## How to work
Short answers, with the reason for each choice in one line. Say what was not tested.
Polish rounds after phase 5 (2 to 7) are logged at the end of README.md.

## Next (from my iPhone test, Dec 2026)
- Gestures on the expanded map: rotate, double-tap zoom, tilt.
- More precise and practical place marking.
- Short onboarding: usual places, tasks, how the app works.
- Native app id (issue #1) and watch (issue #2).
