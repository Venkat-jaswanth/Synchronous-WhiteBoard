import React, { useLayoutEffect, useRef, useState, useEffect } from "react";
import io from "socket.io-client";
import { getStroke } from "perfect-freehand";
import { useGesture } from "@use-gesture/react";
import { Undo, Redo, Trash2, Maximize, Moon, Sun, Sparkles, Pencil } from "lucide-react";

const SERVER_URL = "http://192.168.29.239:3001"; // Match your IP
const socket = io(SERVER_URL);

function getSvgPathFromStroke(stroke) {
  if (!stroke || stroke.length === 0) return "";
  const d = ["M", ...stroke[0]];
  if (stroke.length > 1) {
    d.push("Q");
    for (let i = 0; i < stroke.length; i++) {
      const [x0, y0] = stroke[i];
      const [x1, y1] = stroke[(i + 1) % stroke.length];
      d.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
  }
  d.push("Z");
  return d.join(" ");
}

export default function App() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null); // Ref for the main container

  const [elements, setElements] = useState([]);
  const [fadingStrokes, setFadingStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState([]);
  const [otherStrokes, setOtherStrokes] = useState({});
  const [otherCursors, setOtherCursors] = useState({}); // { userId: { x, y, color } }
  const [camera, setCamera] = useState({ x: 0, y: 0, z: 1 });

  // Tools & UI State
  const [tool, setTool] = useState("pen");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [penColor, setPenColor] = useState("#2563eb");
  const [brushSize, setBrushSize] = useState(8);
  const [userId, setUserId] = useState(null);
  const [uiScale, setUiScale] = useState(1);

  // --- 1. CRITICAL: Prevent Browser Native Zoom/Scroll ---
  useEffect(() => {
    const preventDefault = (e) => {
      // Allow touch events on buttons, inputs, and the toolbar itself
      const target = e.target;
      if (target.tagName === 'BUTTON' || target.tagName === 'INPUT' || target.closest('button') || target.closest('.toolbar')) {
        return;
      }
      e.preventDefault();
    };

    const container = containerRef.current;

    // This stops the whole page from bouncing or zooming on mobile
    if (container) {
      container.addEventListener('touchstart', preventDefault, { passive: false });
      container.addEventListener('touchmove', preventDefault, { passive: false });
      container.addEventListener('wheel', preventDefault, { passive: false });
    }
    return () => {
      if (container) {
        container.removeEventListener('touchstart', preventDefault);
        container.removeEventListener('touchmove', preventDefault);
        container.removeEventListener('wheel', preventDefault);
      }
    };
  }, []);

  useEffect(() => {
    const id = localStorage.getItem("wb_user_id") || Math.random().toString(36).substr(2, 9);
    localStorage.setItem("wb_user_id", id);
    setUserId(id);
  }, []);

  // Animation Loop for Laser
  useEffect(() => {
    if (fadingStrokes.length === 0) return;
    const timer = setInterval(() => {
      setFadingStrokes(prev => {
        const next = prev.map(stroke => ({
          ...stroke,
          opacity: (stroke.opacity || 1) - 0.05
        })).filter(stroke => stroke.opacity > 0);
        return next;
      });
    }, 30);
    return () => clearInterval(timer);
  }, [fadingStrokes.length]);

  // Socket Events
  useEffect(() => {
    if (!userId) return;
    socket.on("load_history", (history) => setElements(history));
    socket.on("new_stroke", (stroke) => setElements((prev) => [...prev, stroke]));
    socket.on("laser_stroke", (stroke) => {
      setFadingStrokes((prev) => [...prev, { ...stroke, opacity: 1 }]);
    });
    socket.on("live_stroke", ({ userId: id, points, color, size, tool }) => {
      setOtherStrokes((prev) => ({ ...prev, [id]: { points, color, size, tool } }));
    });
    socket.on("end_live_stroke", (id) => {
      setOtherStrokes((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    });
    socket.on("clear_board", () => {
      setElements([]);
      setFadingStrokes([]);
      setOtherStrokes({});
    });
    
    // Live Cursor Update
    socket.on("cursor_move", ({ userId, x, y, color }) => {
       setOtherCursors(prev => ({ ...prev, [userId]: { x, y, color } }));
    });
    
    return () => socket.off();
  }, [userId]);

  const screenToWorld = (clientX, clientY) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    return {
      x: (x - camera.x) / camera.z,
      y: (y - camera.y) / camera.z
    };
  };

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const ratio = window.devicePixelRatio || 1;

    // We use the container size now since canvas fills it
    const rect = containerRef.current.getBoundingClientRect();
    const width = rect.width * ratio;
    const height = rect.height * ratio;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      ctx.scale(ratio, ratio);
    }

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, rect.width, rect.height);

    const gridSize = 40 * camera.z;
    ctx.beginPath();
    ctx.strokeStyle = bgColor === "#000000" ? "#333333" : "#f1f5f9";
    for (let x = camera.x % gridSize; x < rect.width; x += gridSize) {
      ctx.moveTo(x, 0); ctx.lineTo(x, rect.height);
    }
    for (let y = camera.y % gridSize; y < rect.height; y += gridSize) {
      ctx.moveTo(0, y); ctx.lineTo(rect.width, y);
    }
    ctx.stroke();

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.z, camera.z);

    const render = (pts, color, size, isLaser = false, opacity = 1) => {
      if (!Array.isArray(pts) || pts.length === 0) return;
      const validPts = pts.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (validPts.length === 0) return;

      try {
        const outline = getStroke(validPts, { size, thinning: 0.5, smoothing: 0.9, streamline: 0.5 });
        const pathData = getSvgPathFromStroke(outline);
        if (pathData) {
          ctx.save();
          ctx.globalAlpha = opacity;
          ctx.fillStyle = color;
          if (isLaser) {
            ctx.shadowColor = color;
            ctx.shadowBlur = 15;
          }
          ctx.fill(new Path2D(pathData));
          ctx.restore();
        }
      } catch (e) { console.error(e); }
    };

    elements.forEach(el => render(el.points, el.color, el.size));
    fadingStrokes.forEach(el => render(el.points, el.color, el.size, true, el.opacity));
    Object.values(otherStrokes).forEach(s => {
      if (s && s.points) render(s.points, s.tool === 'laser' ? s.color : s.color + "50", s.size || brushSize, s.tool === 'laser', 1);
    });
    
    // Render Live Cursors (Pen-like)
    Object.entries(otherCursors).forEach(([id, cursor]) => {
        if (!cursor) return;
        const { x, y, color } = cursor;
        
        ctx.save();
        ctx.translate(x, y);
        
        // Draw Pen/Cursor Shape
        ctx.fillStyle = color || "#000";
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        
        ctx.beginPath();
        // Simple pointer shape
        ctx.moveTo(0, 0);
        ctx.lineTo(12, 12);
        ctx.lineTo(4, 12);
        ctx.lineTo(4, 18); // handle
        ctx.lineTo(-4, 18);
        ctx.lineTo(-4, 12);
        ctx.lineTo(-12, 12);
        ctx.closePath();
        
        ctx.fill();
        ctx.stroke();
        
        ctx.restore();
    });

    if (currentStroke.length > 0) render(currentStroke, penColor, brushSize, tool === 'laser');

    ctx.restore();
  }, [elements, currentStroke, otherStrokes, fadingStrokes, otherCursors, camera, penColor, brushSize, bgColor, tool]);

  // --- 2. Gestures: Handle Zoom Manually (Pinch) ---
  const bind = useGesture({
    onMove: ({ xy: [cx, cy] }) => {
        // Broadcast cursor position (Throttled by implicit network rate, but volatile)
        const p = screenToWorld(cx, cy);
        socket.emit("cursor_move", { userId, x: p.x, y: p.y, color: penColor });
    },
    onDrag: ({ active, delta: [dx, dy], xy: [x, y], buttons, touches, shiftKey }) => {
      if (touches > 1 || (buttons === 1 && shiftKey)) {
        setCamera(p => ({ ...p, x: p.x + dx, y: p.y + dy }));
        return;
      }
      if (active && buttons === 1) {
        const p = screenToWorld(x, y);
        setCurrentStroke(prev => {
          const next = [...prev, [p.x, p.y, 0.5]];
          socket.emit("live_stroke", { points: next, userId, color: penColor, size: brushSize, tool });
          return next;
        });
      }
    },
    // Adding Pinch for Mobile Zoom
    onPinch: ({ offset: [d], event, delta: [dd] }) => {
      event.preventDefault();
      const zoomFactor = 1 + dd / 100;
      setCamera(p => ({ ...p, z: Math.max(0.1, Math.min(5, p.z * zoomFactor)) }));
    },
    onDragEnd: () => {
      if (currentStroke.length > 0) {
        const strokeData = { points: currentStroke, color: penColor, size: brushSize, userId };
        if (tool === "laser") {
          setFadingStrokes(prev => [...prev, { ...strokeData, opacity: 1 }]);
          socket.emit("laser_stroke", strokeData);
        } else {
          setElements(prev => [...prev, strokeData]);
          socket.emit("draw_stroke", strokeData);
        }
        socket.emit("end_live_stroke", userId);
        setCurrentStroke([]);
      }
    },
    onWheel: ({ delta: [dx, dy], ctrlKey, shiftKey, event }) => {
      if (ctrlKey) {
        event.preventDefault();
        // Reduced sensitivity from 0.01 to 0.001 for smoother zooming
        setCamera(p => ({ ...p, z: Math.max(0.1, Math.min(5, p.z - dy * 0.001)) }));
      } else if (shiftKey) {
        // Horizontal Scroll
        setCamera(p => ({ ...p, x: p.x - dy }));
      } else {
        setCamera(p => ({ ...p, x: p.x - dx, y: p.y - dy }));
      }
    }
  }, {
    drag: { filterTaps: true },
    wheel: { eventOptions: { passive: false } },
    pinch: { eventOptions: { passive: false } }
  });

  return (
    // Fixed Container: Locks the app to the screen
    <div ref={containerRef} style={styles.container}>
      <canvas ref={canvasRef} {...bind()} style={styles.canvas} />

      {/* Fixed Toolbar: Will always stay at bottom, unaffected by canvas zoom */}
      <div className="toolbar" style={{ ...styles.toolbar, transform: `translateX(-50%) scale(${uiScale})`, transformOrigin: "bottom center" }}>

        <div style={styles.group}>
          <button style={{ ...styles.btn, backgroundColor: tool === 'pen' ? '#f1f5f9' : 'transparent' }} onClick={() => setTool("pen")} title="Pencil">
            <Pencil size={18} />
          </button>
          <button style={{ ...styles.btn, backgroundColor: tool === 'laser' ? '#f1f5f9' : 'transparent', color: tool === 'laser' ? '#d946ef' : '#334155' }} onClick={() => setTool("laser")} title="Laser">
            <Sparkles size={18} />
          </button>
        </div>

        <div style={styles.divider} />

        <div style={styles.group}>
          <button style={styles.btn} onClick={() => socket.emit("undo", userId)}><Undo size={18} /></button>
          <button style={styles.btn} onClick={() => socket.emit("redo", userId)}><Redo size={18} /></button>
          <button style={{ ...styles.btn, color: "red" }} onClick={() => socket.emit("clear")}><Trash2 size={18} /></button>
        </div>

        <div style={styles.divider} />

        <div style={styles.group}>
          <div style={styles.colorWrapper}>
            <label htmlFor="colorPicker" style={{ ...styles.color, background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)", display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: 8, height: 8, background: penColor, borderRadius: '50%', border: '1px solid white' }}></div>
            </label>
            <input id="colorPicker" type="color" value={penColor} onChange={(e) => setPenColor(e.target.value)} style={{ position: 'absolute', opacity: 0, width: 0, height: 0 }} />
          </div>

          {["#000000", "#ffffff", "#2563eb", "#ef4444", "#22c55e", "#f59e0b"].map(c => (
            <div key={c} onClick={() => setPenColor(c)} style={{
              ...styles.color, backgroundColor: c, border: penColor === c ? "2px solid #64748b" : "1px solid #e2e8f0"
            }} />
          ))}

          <input type="range" min="2" max="40" value={brushSize} onChange={e => setBrushSize(parseInt(e.target.value))} style={styles.range} />
        </div>

        <div style={styles.divider} />

        <div style={styles.group}>
          <button style={styles.btn} onClick={() => setBgColor(bgColor === "#ffffff" ? "#000000" : "#ffffff")}>
            {bgColor === "#ffffff" ? <Moon size={18} /> : <Sun size={18} />}
          </button>

          <button style={styles.btn} onClick={() => setCamera({ x: 0, y: 0, z: 1 })}><Maximize size={18} /></button>
        </div>
      </div>

      <div style={styles.zoomTag}>{Math.round(camera.z * 100)}%</div>
    </div>
  );
}

const styles = {
  // 1. Locks the app to the viewport. No scrollbars.
  container: {
    position: "fixed",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    overflow: "hidden",
    touchAction: "none",
    backgroundColor: "#333"
  },

  canvas: { width: "100%", height: "100%", display: "block" },

  // 2. Fixed positioning relative to window, with Safe Area support
  toolbar: {
    position: "fixed",
    // Uses max() to handle iPhone swipe bar (safe-area)
    bottom: "max(20px, env(safe-area-inset-bottom))",
    left: "50%",
    transform: "translateX(-50%)",
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 16px",
    backgroundColor: "white",
    borderRadius: 12,
    boxShadow: "0 4px 15px rgba(0,0,0,0.1)",
    zIndex: 1000 // Ensure it sits on top
  },

  group: { display: "flex", alignItems: "center", gap: 8 },
  btn: { background: "none", border: "none", cursor: "pointer", padding: 8, borderRadius: 6, display: "flex", color: "#334155" },
  divider: { width: 1, height: 24, backgroundColor: "#eee" },
  color: { width: 24, height: 24, borderRadius: "50%", cursor: "pointer", boxSizing: "border-box" },
  colorWrapper: { position: 'relative', display: 'flex', alignItems: 'center' },
  range: { width: 80 },

  // 3. Zoom Tag also fixed
  zoomTag: {
    position: "fixed",
    bottom: "max(20px, env(safe-area-inset-bottom))",
    right: 20,
    fontSize: 12,
    color: "#94a3b8",
    fontWeight: "bold",
    zIndex: 1000
  }
};