Here’s a **clean, polished, GitHub-ready README format** for your project. I kept your vibe, just tightened structure, consistency, and readability.

---

# ⚡ SyncBoard

**A buttery-smooth, infinite whiteboard for real-time collaboration.**
Built for speed, chaos, and explaining things *without saying a word*.

> It’s like **MS Paint met Google Docs**, but lighter, faster — and with **lasers** 🛸

---

## ✨ Features

* **Infinite Canvas**
  Pan and zoom endlessly. Get lost. That’s the point.

* **Real-time Sync**
  Strokes and cursors update instantly across devices.

* **Laser Mode ⚡**
  Draw glowing lines that fade away after a few seconds — perfect for pointing without clutter.

* **Mobile-Proof Gestures**
  Custom gesture handling disables native browser zooming. Feels like a native app on mobile.

* **Dark Mode**
  Because light mode attracts bugs.

* **Pressure Sensitivity**
  Powered by `perfect-freehand` to make mouse/touch strokes look like real ink.

---

## 🛠️ Tech Stack

**Frontend**

* React
* perfect-freehand
* @use-gesture/react

**Backend**

* Node.js
* Socket.io

**Vibe**

* 100% Pure JavaScript™

---

## 🚀 Getting Started

Clone it, install it, break it.

### 1️⃣ Start the Backend

```bash
cd server
npm install
node index.js
```

📡 Server runs on **port 3001**

---

### 2️⃣ Launch the Frontend

```bash
cd client
npm install
npm start
```

🎨 App runs on **[http://localhost:3000](http://localhost:3000)**

---

### 📱 Pro Tip (Mobile Testing)

If you’re testing on your phone over LAN, update `SERVER_URL` in `App.js`:

```js
http://192.168.1.X:3001
```

---

## 🎮 Controls

The gestures are tuned for intuition.

| Action | Mouse / Trackpad            | Touch / Mobile  |
| ------ | --------------------------- | --------------- |
| Draw   | Left Click + Drag           | One-Finger Drag |
| Pan    | Middle Click / Space + Drag | Two-Finger Drag |
| Zoom   | Ctrl + Scroll               | Pinch           |
| Laser  | Select Tool ⚡               | Select Tool ⚡   |

---

## 📸 Snapshots

* **Pen Tool**
  Standard ink. Permanent.

* **Laser Tool**
  Glowing neon ink. Ephemeral.

* **Grid**
  Auto-adjusts visibility based on zoom level and background color.

---

## 🧠 Roadmap

* [ ] Image Export (save your masterpiece)
* [ ] Text Tool (for when drawing sucks)
* [ ] Private Rooms (no more sharing with the entire internet)

---

## 📄 License

**MIT** — do whatever you want with it.
Just build something cool.

---

