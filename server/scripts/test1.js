// 测试房间功能
// 客户端1：连接服务端，加入房间，发送房间消息
const io = require('socket.io-client');

// 1. 连接服务端（端口必须和服务端一致）
const PORT = process.env.PORT || 3001;
const socket = io(`http://localhost:${PORT}`);

// 2. 连接成功后的回调（核心逻辑：加入房间+发房间消息）
socket.on('connect', () => {
  console.log('客户端1连接成功，ID：', socket.id);
  
  // 加入指定房间（房间ID可自定义，和client2保持一致即可）
  const roomId = 'team3_collab_room';
  socket.emit('joinRoom', roomId);
  console.log('客户端1请求加入房间：', roomId);

  // 3秒后发送房间内消息（确保已成功加入房间）
  setTimeout(() => {
    socket.emit('sendRoomMessage', {
      roomId: roomId,       // 必须和加入的房间ID一致
      content: '大家好！我是客户端1，这是房间内的测试消息～',
      sender: '客户端1'      // 客户端标识，方便区分
    });
    console.log('客户端1发送房间消息：', '大家好！我是客户端1，这是房间内的测试消息～');
  }, 3000);

  // 6秒后离开房间
  setTimeout(() => {
    socket.emit('leaveRoom', roomId);
    console.log('客户端1请求离开房间：', roomId);
  }, 6000);

  // 12秒后重新加入房间
  setTimeout(() => {
    socket.emit('joinRoom', roomId);
    console.log('客户端1再次请求加入房间：', roomId);
  }, 12000);

  // 15秒后再次发送房间消息（验证重入后可接收/广播）
  setTimeout(() => {
    socket.emit('sendRoomMessage', {
      roomId: roomId,
      content: '客户端1重入房间后的测试消息～',
      sender: '客户端1'
    });
    console.log('客户端1发送房间消息(重入后)：', '客户端1重入房间后的测试消息～');
  }, 15000);
});

// 3. 监听服务端的回复消息（关键：验证功能是否生效）
// 加入房间成功的反馈
socket.on('joinRoomSuccess', (msg) => {
  console.log('客户端1收到加入反馈：', msg);
});

// 收到房间内其他客户端的消息
socket.on('receiveRoomMessage', (msg) => {
  console.log('\n客户端1收到房间消息：', JSON.stringify(msg, null, 2));
});

// 发送房间消息成功的反馈
socket.on('sendRoomMessageSuccess', (msg) => {
  console.log('客户端1发送成功反馈：', msg);
});

// 离开房间成功的反馈
socket.on('leaveRoomSuccess', (msg) => {
  console.log('客户端1离开房间反馈：', msg);
});

// 房间内的提示事件（有他人入房/离房）
socket.on('userJoinRoom', (msg) => {
  console.log('客户端1看到房间提示：', msg);
});
socket.on('userLeaveRoom', (msg) => {
  console.log('客户端1看到离房提示：', msg);
});

// 错误提示（异常处理验证）
socket.on('error', (err) => {
  console.error('客户端1错误：', err);
});

// 断开连接反馈
socket.on('disconnect', () => {
  console.log('客户端1断开连接');
});