// Minimal Socket.IO test client for NestJS WebSocketGateway
const { io } = require('socket.io-client');

const url = process.env.WS_URL || 'http://localhost:3001';
const socket = io(url, {
  transports: ['websocket'],
});

socket.on('connect', () => {
  console.log('[client] connected:', socket.id);
  // send a test message to the gateway handler
  socket.emit('sendMessage', { content: 'hello from client', sender: 'tester' });
});

socket.on('connectSuccess', (msg) => {
  console.log('[client] connectSuccess:', msg);
});

socket.on('receiveMessage', (data) => {
  console.log('[client] receiveMessage:', data);
});

socket.on('broadcastMessage', (data) => {
  console.log('[client] broadcastMessage:', data);
});

socket.on('connect_error', (err) => {
  console.error('[client] connect_error:', err.message || err);
});

socket.on('error', (err) => {
  console.error('[client] error:', err);
});

socket.on('disconnect', (reason) => {
  console.log('[client] disconnect:', reason);
});
