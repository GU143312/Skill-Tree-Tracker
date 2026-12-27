**Member 1（Backend core）**
1. Week 1
- 完成用户模型与所有权字段（User、ownerId/createdBy）及数据库迁移。  
- 补齐树/节点/边核心 CRUD，并确保 DAG 校验不被破坏。  
- 关键写接口接入鉴权守卫。  
2. Week 2
- 落地 RBAC 与资源级权限（student/teacher/designer，越权返回 403）。  
- 实现 AI 课程生成结果安全入库（结构校验 + 事务回滚）。  
- 完成评测审批流后端接口（draft -> approve）。

**Member 2（Real-time sync）**
1. Week 1
- 稳定并回归 Y.Doc 持久化闭环（write/restart/read + SQL 证据）。  
- 协作连接增加用户身份透传与日志可观测。  
- 输出离线/重连状态事件给前端使用。  
2. Week 2
- 实现轻量协作感知（在线成员列表，必要时补 cursor）。  
- 完成并发冲突场景测试与记录。  
- 输出同步时延采样数据，支撑性能验收。

**Member 3（AI assessment）**
1. Week 1
- 评测从 mock 切换到 Gemini 实调（保留降级开关）。  
- 实现 AI 失败自动降级 Manual Mode。  
- 完成答错后 scaffold（简化题）策略。  
2. Week 2
- 实现 AI 课程结构生成（Prompt + JSON schema + 解析规则）。  
- AI 接口接入角色限制（teacher/designer）。  
- 完成评测审批发布逻辑并联调。

**Member 4（Frontend）**
1. Week 1
- 完成注册/登录/登出页面与登录态管理（token、路由守卫）。  
- 完成图编辑关键交互与错误反馈。  
- 接入离线/重连提示。  
2. Week 2
- 完成 AI 评测与 AI 课程生成入口及渲染。  
- 完成审批流前端面板（draft/approve）。  
- 完成最终 Demo UI 封板（角色显示、权限提示、流程打磨）。

**团队验收目标**
1. Week 1 结束：注册登录 -> 建树编辑 -> 协作同步 -> 持久化恢复 -> 评测调用可走通。  
2. Week 2 结束：角色权限 -> AI课程生成 -> 评测审批 -> 性能证据 -> 最终演示可走通。