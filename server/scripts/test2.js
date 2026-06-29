// 测试房间功能
// 客户端2：连接服务端，加入房间，发送房间消息
const io = require('socket.io-client');
const PORT = process.env.PORT || 3001;
const socket = io(`http://localhost:${PORT}`);

socket.on('connect', () => {
  console.log('客户端2连接成功，ID：', socket.id);
  
  const roomId = 'team3_collab_room'; // 和client1加入同一个房间
  socket.emit('joinRoom', roomId);
  console.log('客户端2请求加入房间：', roomId);

  // 5秒后发送房间内消息（晚于client1，测试接收）
  setTimeout(() => {
    socket.emit('sendRoomMessage', {
      roomId: roomId,
      content: '客户端1你好！我是客户端2，收到你的消息啦～',
      sender: '客户端2' // 仅修改这里的标识
    });
    console.log('客户端2发送房间消息：', '客户端1你好！我是客户端2，收到你的消息啦～');
  }, 5000);

  // 10秒后再次发送房间消息（此时客户端1已离房，验证其不接收）
  setTimeout(() => {
    socket.emit('sendRoomMessage', {
      roomId: roomId,
      content: '二次消息：客户端1还在吗？',
      sender: '客户端2'
    });
    console.log('客户端2发送房间消息(二次)：', '二次消息：客户端1还在吗？');
  }, 10000);
});

// 以下监听事件和client1完全一致，直接复制
socket.on('joinRoomSuccess', (msg) => {
  console.log('客户端2收到加入反馈：', msg);
});

socket.on('receiveRoomMessage', (msg) => {
  console.log('\n客户端2收到房间消息：', JSON.stringify(msg, null, 2));
});

socket.on('sendRoomMessageSuccess', (msg) => {
  console.log('客户端2发送成功反馈：', msg);
});

// 房间内的提示事件（他人入房/离房）
socket.on('userJoinRoom', (msg) => {
  console.log('客户端2看到入房提示：', msg);
});
socket.on('userLeaveRoom', (msg) => {
  console.log('客户端2看到离房提示：', msg);
});

socket.on('error', (err) => {
  console.error('客户端2错误：', err);
});

socket.on('disconnect', () => {
  console.log('客户端2断开连接');
});