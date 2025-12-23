import React, { useLayoutEffect, useRef, useState, useEffect } from "react";
import io from "socket.io-client";
import { getStroke } from "perfect-freehand";
import { useGesture } from "@use-gesture/react";
import { Undo, Redo, Trash2, Maximize, Moon, Sun, Palette } from "lucide-react";

const SERVER_URL = "http://192.168.29.239:3001"; // Ensure this matches your PC IP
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
  const [elements, setElements] = useState([]);
  const [currentStroke, setCurrentStroke] = useState([]);
  const [otherStrokes, setOtherStrokes] = useState({});
  const [camera, setCamera] = useState({ x: 0, y: 0, z: 1 });
  
  // New State for Background
  const [bgColor, setBgColor] = useState("#ffffff"); 
  const [penColor, setPenColor] = useState("#2563eb");
  const [brushSize, setBrushSize] = useState(8);
  const [userId, setUserId] = useState(null);
  const [windowSize, setWindowSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const handleResize = () => setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const id = localStorage.getItem("wb_user_id") || Math.random().toString(36).substr(2, 9);
    localStorage.setItem("wb_user_id", id);
    setUserId(id);
  }, []);

  useEffect(() => {
    if (!userId) return;
    socket.on("load_history", (history) => setElements(history));
    socket.on("new_stroke", (stroke) => setElements((prev) => [...prev, stroke]));
    socket.on("live_stroke", ({ userId: id, points, color, size }) => {
      setOtherStrokes((prev) => ({ ...prev, [id]: { points, color, size } }));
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
      setOtherStrokes({});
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
    const rect = canvas.getBoundingClientRect();
    const width = rect.width * ratio;
    const height = rect.height * ratio;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      ctx.scale(ratio, ratio);
    }

    // 1. Draw Dynamic Background Color
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, rect.width, rect.height);

    // 2. Draw Grid (Color adapts to background)
    const gridSize = 40 * camera.z;
    ctx.beginPath();
    // If background is black, use dark grey grid; else use light grey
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

    const render = (pts, color, size) => {
      if (!Array.isArray(pts) || pts.length === 0) return;
      const validPts = pts.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (validPts.length === 0) return;

      try {
        const outline = getStroke(validPts, { size, thinning: 0.5, smoothing: 0.9, streamline: 0.5 });
        const pathData = getSvgPathFromStroke(outline);
        if (pathData) {
          ctx.fillStyle = color;
          ctx.fill(new Path2D(pathData));
        }
      } catch (e) {
        console.error("Render error:", e);
      }
    };

    elements.forEach(el => render(el.points, el.color, el.size));

    Object.values(otherStrokes).forEach(strokeData => {
      if (!strokeData) return;
      const points = Array.isArray(strokeData) ? strokeData : strokeData.points;
      if (!points || points.length === 0) return;
      const baseColor = strokeData.color || "#94a3b8";
      const ghostColor = (typeof baseColor === 'string' && baseColor.startsWith("#"))
        ? baseColor + "50"
        : baseColor;
      const size = strokeData.size || brushSize;
      render(points, ghostColor, size);
    });

    if (currentStroke.length > 0) render(currentStroke, penColor, brushSize);

    ctx.restore();
  }, [elements, currentStroke, otherStrokes, camera, penColor, brushSize, windowSize, bgColor]); // Added bgColor to dependency

  const bind = useGesture({
    onDrag: ({ active, delta: [dx, dy], xy: [x, y], buttons, touches, shiftKey }) => {
      if (touches > 1 || (buttons === 1 && shiftKey)) {
        setCamera(p => ({ ...p, x: p.x + dx, y: p.y + dy }));
        return;
      }
      if (active && buttons === 1) {
        const p = screenToWorld(x, y);
        setCurrentStroke(prev => {
          const next = [...prev, [p.x, p.y, 0.5]];
          socket.emit("live_stroke", { points: next, userId, color: penColor, size: brushSize });
          return next;
        });
      }
    },
    onDragEnd: () => {
      if (currentStroke.length > 0) {
        const newStroke = { points: currentStroke, color: penColor, size: brushSize, userId };
        setElements(prev => [...prev, newStroke]);
        socket.emit("draw_stroke", newStroke);
        socket.emit("end_live_stroke", userId);
        setCurrentStroke([]);
      }
    },
    onWheel: ({ delta: [dx, dy], ctrlKey }) => {
      if (ctrlKey) {
        setCamera(p => ({ ...p, z: Math.max(0.2, Math.min(4, p.z - dy * 0.01)) }));
      } else {
        setCamera(p => ({ ...p, x: p.x - dx, y: p.y - dy }));
      }
    }
  }, { drag: { filterTaps: true }, wheel: { eventOptions: { passive: false } } });

  return (
    <div style={styles.container}>
      <canvas ref={canvasRef} {...bind()} style={styles.canvas} />

      <div style={styles.toolbar}>
        {/* Undo / Redo / Clear */}
        <div style={styles.group}>
          <button style={styles.btn} onClick={() => socket.emit("undo", userId)}><Undo size={18} /></button>
          <button style={styles.btn} onClick={() => socket.emit("redo", userId)}><Redo size={18} /></button>
          <button style={{ ...styles.btn, color: "red" }} onClick={() => socket.emit("clear")}><Trash2 size={18} /></button>
        </div>
        
        <div style={styles.divider} />
        
        {/* Colors and Picker */}
        <div style={styles.group}>
          {/* Custom Color Picker */}
          <div style={styles.colorWrapper}>
            <label htmlFor="colorPicker" style={{...styles.color, background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)", display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <div style={{width: 8, height: 8, background: penColor, borderRadius: '50%', border: '1px solid white'}}></div>
            </label>
            <input 
                id="colorPicker" 
                type="color" 
                value={penColor} 
                onChange={(e) => setPenColor(e.target.value)} 
                style={{position: 'absolute', opacity: 0, width: 0, height: 0}}
            />
          </div>

          {/* Preset Colors */}
          {["#000000", "#ffffff", "#2563eb", "#ef4444", "#22c55e", "#f59e0b"].map(c => (
            <div key={c} onClick={() => setPenColor(c)} style={{
              ...styles.color, backgroundColor: c, border: penColor === c ? "2px solid #64748b" : "1px solid #e2e8f0"
            }} />
          ))}
          
          <div style={styles.divider} />
          
          <input type="range" min="2" max="40" value={brushSize} onChange={e => setBrushSize(parseInt(e.target.value))} style={styles.range} />
        </div>
        
        <div style={styles.divider} />
        
        {/* Background Toggle & Zoom Reset */}
        <div style={styles.group}>
             {/* Toggle Background Black/White */}
             {bgColor === "#ffffff" ? (
                <button style={styles.btn} onClick={() => setBgColor("#000000")} title="Switch to Dark Mode">
                    <Moon size={18} />
                </button>
             ) : (
                <button style={styles.btn} onClick={() => setBgColor("#ffffff")} title="Switch to Light Mode">
                    <Sun size={18} />
                </button>
             )}

             <button style={styles.btn} onClick={() => setCamera({ x: 0, y: 0, z: 1 })}><Maximize size={18} /></button>
        </div>
      </div>

      <div style={styles.zoomTag}>{Math.round(camera.z * 100)}%</div>
    </div>
  );
}

const styles = {
  container: { width: "100vw", height: "100vh", overflow: "hidden", touchAction: "none", backgroundColor: "#333" },
  canvas: { width: "100%", height: "100%", display: "block" },
  toolbar: {
    position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)",
    display: "flex", alignItems: "center", gap: 10, padding: "8px 16px",
    backgroundColor: "white", borderRadius: 12, boxShadow: "0 4px 15px rgba(0,0,0,0.1)", zIndex: 10
  },
  group: { display: "flex", alignItems: "center", gap: 8 },
  btn: { background: "none", border: "none", cursor: "pointer", padding: 8, borderRadius: 6, display: "flex", color: "#334155" },
  divider: { width: 1, height: 24, backgroundColor: "#eee" },
  color: { width: 24, height: 24, borderRadius: "50%", cursor: "pointer", boxSizing: "border-box" },
  colorWrapper: { position: 'relative', display: 'flex', alignItems: 'center' },
  range: { width: 80 },
  zoomTag: { position: "absolute", bottom: 20, right: 20, fontSize: 12, color: "#94a3b8", fontWeight: "bold" }
};