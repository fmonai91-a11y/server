const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors({ origin: "*" })); // Sblocca tutto a livello Express

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // Sblocca tutto a livello Socket.io
    methods: ["GET", "POST"]
  }
});

const rooms = {};

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

io.on('connection', (socket) => {
  // SE IL CLIENT SI CONNETTE, VEDRAI QUESTA SCRITTA NEL TERMINALE DEL SERVER
  console.log(`[SOCKET CONNECTED] Un browser si è connesso! ID: ${socket.id}`);

  socket.on('create_room', (playerName) => {
    console.log(`[EVENT] Ricevuto create_room da: ${playerName}`);
    const roomCode = generateRoomCode();
    rooms[roomCode] = {
      players: [{ id: socket.id, name: playerName || "Host", score: 0, currentNumber: null }],
      status: "LOBBY"
    };
    socket.join(roomCode);
    socket.emit('room_created', { roomCode, players: rooms[roomCode].players });
  });

  socket.on('join_room', ({ roomCode, playerName }) => {
    const code = roomCode.toUpperCase();
    console.log(`[EVENT] Ricevuto join_room per codice: ${code} da: ${playerName}`);
    if (!rooms[code]) return socket.emit('error_message', 'Stanza non trovata.');
    
    rooms[code].players.push({ id: socket.id, name: playerName, score: 0, currentNumber: null });
    socket.join(code);
    io.to(code).emit('room_updated', { roomCode: code, players: rooms[code].players });
  });

  socket.on('disconnect', () => {
    console.log(`[SOCKET DISCONNECTED] ID: ${socket.id}`);
  });
});

// Forziamo il server ad ascoltare ovunque (0.0.0.0) sulla porta 3001
server.listen(3001, '0.0.0.0', () => {
  console.log("=== SERVER DI GIOCO ACCESO SULLA PORTA 3001 ===");
});