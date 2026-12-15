# ScoreBoard AI — Local Tape Ball Cricket Platform

## Features Included
- **4-Step Match Setup**: Team names, up to 11 players (Captain & Wicketkeeper tags), overs, toss, and optional Tape Ball rules (Wide/No-Ball re-ball, max overs per bowler).
- **Live Scoring Console**: Dot, 1-6 runs, Wides, No-Balls, Byes, Leg-Byes, Penalties, Wickets, Run Outs, Retire, Undo/Correct, CRR/RRR/Projected Score, and Over Summary.
- **Big Screen Ground Display (`/screen/<matchId>`)**: Real-time Wi-Fi spectator sync via Server-Sent Events (SSE) + QR code & WhatsApp sharing.
- **Local Tournaments**: 4-step tournament wizard with automatic Points Table & Net Run Rate (NRR).
- **Teams, Players & Leaderboards**: Match-derived Top Run Scorers, Top Wicket Takers, and Team Win/Loss standings.
- **Offline PDF Scorecard**: Zero-dependency A4 PDF 1.4 generator + WhatsApp/Bluetooth share.
- **PWA & Backup**: Installable on Android/iOS Home Screen, offline Service Worker, and JSON Export/Import backup in Settings.

---

## 1. Run on PC & Mobile (Same Wi-Fi)
1. Make sure **Node.js** is installed.
2. Open a terminal in this folder and run:
   ```bash
   node server.js
   ```
3. Open `http://localhost:3000` on your PC, OR open the **Wi-Fi URL** printed in the terminal (e.g., `http://192.168.1.15:3000`) in **Chrome on your Android phone**.
4. In Android Chrome, tap **Menu (⋮) → Add to Home screen / Install App** to run ScoreBoard AI full-screen like a native mobile app (works offline too).

---

## 2. Build an Android APK (Using Android Studio on PC)
This project includes `package.json` and `capacitor.config.json` ready for Capacitor:
```bash
npm install
npx cap add android
npx cap sync android
npx cap open android
```
In Android Studio, go to **Build → Build Bundle(s) / APK(s) → Build APK(s)** to generate your installable `.apk` file.

---

## 3. Run Unit Tests
```bash
node tests/scoringEngine.test.js
```
