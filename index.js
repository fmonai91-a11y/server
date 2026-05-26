const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors({ origin: "*" }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

const rooms = {};

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

io.on('connection', (socket) => {
  
  // CREA STANZA
  socket.on('create_room', (playerName) => {
    const roomCode = generateRoomCode();
    rooms[roomCode] = {
      status: 'LOBBY',
      players: [{ id: socket.id, name: playerName || "Host", score: 0, currentNumber: null }],
      loserName: '',
      winnerName: '',
      chainHistory: []
    };
    socket.join(roomCode);
    socket.emit('room_created', { roomCode, players: rooms[roomCode].players });
  });

  // ENTRA NELLA STANZA
  socket.on('join_room', ({ roomCode, playerName }) => {
    const code = roomCode.toUpperCase();
    if (!rooms[code]) return socket.emit('error_message', 'Stanza non trovata.');
    if (rooms[code].status !== 'LOBBY') return socket.emit('error_message', 'Partita già avviata.');

    rooms[code].players.push({ id: socket.id, name: playerName, score: 0, currentNumber: null });
    socket.join(code);
    io.to(code).emit('room_updated', { roomCode: code, players: rooms[code].players, status: rooms[code].status });
  });

  // AVVIA GIOCO (Solo l'Host può farlo)
  socket.on('start_game', (roomCode) => {
    const code = roomCode.toUpperCase();
    if (rooms[code]) {
      rooms[code].status = 'PLAYING';
      rooms[code].players.forEach(p => p.currentNumber = null);
      io.to(code).emit('game_started', rooms[code]);
    }
  });

  // INVIO NUMERO DA PARTE DI UN GIOCATORE
  socket.on('submit_number', ({ roomCode, number }) => {
    const code = roomCode.toUpperCase();
    const room = rooms[code];
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (player) {
      player.currentNumber = parseInt(number);
    }

    // Comunica a tutti che qualcuno ha confermato (senza svelare il numero)
    io.to(code).emit('player_submitted', room.players.map(p => ({ id: p.id, name: p.name, ready: p.currentNumber !== null })));

    // Se TUTTI hanno inviato il numero, calcola il round
    const allSubmitted = room.players.every(p => p.currentNumber !== null);
    if (allSubmitted) {
      // Ordina i giocatori per numero
      const list = [...room.players].sort((a, b) => a.currentNumber - b.currentNumber);
      
      // Regola 1: Minimo perde punto
      const loserNumber = list[0].currentNumber;
      room.players.forEach(p => {
        if (p.currentNumber === loserNumber) p.score -= 1;
      });
      const roundLosers = room.players.filter(p => p.currentNumber === loserNumber).map(p => p.name).join(', ');

      // Calcolo Catena degli intervalli
      let currentMaster = loserNumber;
      let remainingNumbers = list.map(p => p.currentNumber);
      const chain = [currentMaster];

      while (true) {
        const candidates = remainingNumbers.filter(n => n > currentMaster && n <= currentMaster * 2);
        if (candidates.length === 0) break;
        currentMaster = Math.max(...candidates);
        chain.push(currentMaster);
      }

      // Trova il Vincitore
      const roundWinner = room.players.find(p => p.currentNumber === currentMaster);
      if (roundWinner) {
        roundWinner.score += 1;
      }

      room.status = 'REVEAL';
      room.chainHistory = chain;
      room.loserName = roundLosers;
      room.loserNumber = loserNumber;
      room.winnerName = roundWinner ? roundWinner.name : 'Nessuno';
      room.winnerNumber = currentMaster;

      io.to(code).emit('round_ended', room);
    }
  });

  // NUOVO ROUND
  socket.on('next_round', (roomCode) => {
    const code = roomCode.toUpperCase();
    if (rooms[code]) {
      rooms[code].status = 'PLAYING';
      rooms[code].players.forEach(p => p.currentNumber = null);
      rooms[code].chainHistory = [];
      io.to(code).emit('game_started', rooms[code]);
    }
  });

  // DISCONNESSIONE
  socket.on('disconnect', () => {
    for (const code in rooms) {
      const room = rooms[code];
      const index = room.players.findIndex(p => p.id === socket.id);
      if (index !== -1) {
        room.players.splice(index, 1);
        if (room.players.length === 0) {
          delete rooms[code];
        } else {
          io.to(code).emit('room_updated', { roomCode: code, players: room.players, status: room.status });
        }
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`=== SERVER LIVE SULLA PORTA ${PORT} ===`);
});
