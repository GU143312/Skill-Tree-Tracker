// NestJS WebSocket的核心依赖，提供网关装饰器和工具类
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
// socket.io的服务端和客户端实例类
import { Server, Socket } from 'socket.io';

// true 允许前端跨域连接
@WebSocketGateway({ cors: true, path: '/socket.io' })
export class WebsocketGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  // WSS,注入WebSocket服务端实例
  @WebSocketServer()
  server!: Server;

  // server成功连接新客户端，触发
  handleConnection(client: Socket) {
    console.log(`Client connection successful: Client ID is ${client.id}`);
    client.emit(
      'connectSuccess',
      `已成功连接到实时协作网关，你的客户端ID：${client.id}`,
    );
  }

  // 客户端断开连接,触发
  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: Client ID is ${client.id}`);
  }

  // 监听客户端发送的名为“sendMessage”的事件
  @SubscribeMessage('sendMessage')
  // 处理客户端消息的方法：
  // - @MessageBody()：获取客户端发送的消息内容
  // - @ConnectedSocket()：获取当前发送消息的客户端实例
  handleMessage(
    @MessageBody() data: { content: string; sender: string },
    @ConnectedSocket() client: Socket,
  ) {
    console.log(`Received message from client ${client.id}:`, data);

    // 给发送消息的客户端单独回复一条“已收到”的消息
    client.emit('receiveMessage', {
      type: 'Reply',
      content: `Server has received your message: ${data.content}`,
      time: new Date().toLocaleString(),
    });

    // 广播给其他所有客户端
    // except(client.id) 是为了避免把消息广播给发送者自己
    this.server.except(client.id).emit('broadcastMessage', {
      sender: data.sender,
      content: data.content,
      time: new Date().toLocaleString(),
    });
  }

  //加入房间
  @SubscribeMessage('joinRoom')
  async handleJoinRoom(
    @MessageBody() roomId: string,
    @ConnectedSocket() client: Socket,
  ) {
    await client.join(roomId); // Socket.IO核心方法：将客户端加入指定房间
    console.log(`客户端${client.id}加入房间：${roomId}`);
    // 给当前客户端回复“加入成功”
    client.emit('joinRoomSuccess', `已成功加入房间：${roomId}`);
    // 给房间内其他客户端通知“新用户加入”
    client.to(roomId).emit('userJoinRoom', `客户端${client.id}加入了房间`);
  }

  // 离开房间
  @SubscribeMessage('leaveRoom')
  async handleLeaveRoom(
    @MessageBody() roomId: string,
    @ConnectedSocket() client: Socket,
  ) {
    await client.leave(roomId); // 将客户端移出指定房间
    console.log(`客户端${client.id}离开房间：${roomId}`);
    client.emit('leaveRoomSuccess', `已成功离开房间：${roomId}`);
    client.to(roomId).emit('userLeaveRoom', `客户端${client.id}离开了房间`);
  }

  // 房间内发送消息（仅房间内客户端能收到）
  @SubscribeMessage('sendRoomMessage')
  handleRoomMessage(
    @MessageBody() data: { roomId: string; content: string; sender: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { roomId, content, sender } = data;
    console.log(`房间${roomId} - 客户端${client.id}收到消息：`, data);
    client.to(roomId).emit('receiveRoomMessage', {
      //仅向指定房间内的客户端广播（排除发送者自己）
      sender,
      content,
      time: new Date().toLocaleString(),
      roomId,
    });
    // 给发送者自己回复“消息发送成功”
    client.emit('sendRoomMessageSuccess', `房间${roomId}消息发送成功`);
  }
}
