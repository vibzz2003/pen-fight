# Pen Fight

Pull-back-and-flick pen fighting on real tables. No dependencies.

```
node penfight/serve.mjs      # http://localhost:3100  (or just open index.html)
```

- **Modes:** 2 Player (or vs CPU), 2 vs 2, 8-player Tournament
- **Categories:** Heavyweight (Parker, Cross, Lamy, Waterman, Montblanc), Lightweight gel (Pilot, Uni-ball, Pentel, Linc, Reynolds), Ball pens (Reynolds, Cello, Linc)
- **Tables:** classroom desk, sunmica study table, steel canteen table, teak dining table, glass centre table
- **Moves:** Normal, Spin, End Spin, Middle, Long (keys 1–5)
- **Physics:** `js/engine.js` — capsule bodies, distributed friction, rolling barrels, COM-based fall-off
- Pen specs in `js/data.js` are approximate. Tilt (gyro) works on phones via the 📱 button.

- **View:** first-person WebGL2 camera (`js/render3d.js`) seated at the current player's end of the table; orbit with drag / arrows, `C` seat, `T` top view.


## Online rooms

1 vs 1 and 2 vs 2 are played online in private rooms (1 vs 1 can also be played against the CPU; the tournament is offline).
Create a room, send the 4-letter code or the invite link, everyone picks a pen in the same weight class, and the host starts.

Every browser runs the same deterministic physics. The server (`server/index.js`, WebSocket on `/ws`) keeps rooms and
relays each shot plus the shooter's end-of-turn positions, so the game stays in sync.

    npm install
    npm start        # http://localhost:3100  (serves the game and the rooms)
