# Supabase 初始化

1. 打开项目的 **SQL Editor**。
2. 新建查询。
3. 全新安装时先完整运行 `migrations/001_our_wardrobe.sql`。
4. 再完整运行 `migrations/002_collaborative_wardrobes.sql`。
5. 两次都看到 `Success. No rows returned` 即完成。

脚本会建立：

- 邮箱账号资料
- 六位邀请码与可绑定多位成员的协作关系
- 每位用户自己的私有衣柜快照
- 每位绑定成员对应的独立、双方可编辑共享快照
- 共享空间操作日志与用户名修改
- 私有图片桶和按图片共享权限
- 所有数据库 RLS 权限规则

客户端只使用 Publishable key。不要把 Secret key 或
`service_role` key 写进 App。
