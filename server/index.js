const io = require("socket.io")(3001, {
  cors: { origin: "*" },
});

// Using a Map for faster lookups in large histories
let drawingHistory = [];
const redoStack = new Map();

io.on("connection", (socket) => {
  console.log(`+ User connected: ${socket.id}`);

  // Initial Sync
  socket.emit("load_history", drawingHistory);

  socket.on("draw_stroke", (data) => {
    const userId = data.userId || socket.id;
    const strokeWithUser = { ...data, userId, id: Math.random().toString(36).substr(2, 9) };

    drawingHistory.push(strokeWithUser);

    // Memory Management: Clear redo stack for this user
    redoStack.delete(userId);

    // High-priority broadcast
    socket.broadcast.emit("new_stroke", strokeWithUser);
  });

  socket.on("laser_stroke", (data) => {
    // We do NOT save this to drawingHistory
    // Just broadcast it to everyone else immediately
    socket.broadcast.emit("laser_stroke", data);
  });


  socket.on("live_stroke", (data) => {
    const userId = data.userId || socket.id;
    const points = Array.isArray(data) ? data : data.points;
    const { color, size, tool } = data;

    // Volatile broadcast for minimal latency (doesn't care if a packet is dropped)
    socket.volatile.broadcast.emit("live_stroke", { userId, points, color, size, tool });
  });

  socket.on("cursor_move", (data) => {
    socket.volatile.broadcast.emit("cursor_move", data);
  });

  socket.on("end_live_stroke", (userId) => {
    socket.broadcast.emit("end_live_stroke", userId || socket.id);
  });

  socket.on("undo", (userId) => {
    const finalId = userId || socket.id;
    const lastIndex = drawingHistory.findLastIndex(s => s.userId === finalId);

    if (lastIndex !== -1) {
      const [undoneStroke] = drawingHistory.splice(lastIndex, 1);

      if (!redoStack.has(finalId)) redoStack.set(finalId, []);
      redoStack.get(finalId).push(undoneStroke);

      io.emit("load_history", drawingHistory);
    }
  });

  socket.on("redo", (userId) => {
    const finalId = userId || socket.id;
    const userStack = redoStack.get(finalId);
    if (userStack && userStack.length > 0) {
      const stroke = userStack.pop();
      drawingHistory.push(stroke);
      io.emit("new_stroke", stroke);
    }
  });

  socket.on("board_config", (config) => {
    io.emit("board_config", config);
  });

  socket.on("clear", () => {
    drawingHistory = [];
    io.emit("clear_board");
  });

  socket.on("disconnect", () => {
    console.log(`- User disconnected: ${socket.id}`);
  });
});

console.log("Whiteboard Engine running on port 3001");