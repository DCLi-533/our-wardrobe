# 后端维护说明（2026-11-25 建立）

## 防暂停保活

Supabase 免费项目连续约 7 天没有 API 请求会被自动暂停，暂停后所有人无法注册/登录（2026-11-25 发生过一次，靠手动 Resume 恢复）。

已设置的保活措施：

1. **Muse 定时任务（当前主力）**：每 3 天自动请求一次后端的健康检查、数据接口和存储接口，全部返回 200 才算健康；发现异常会主动在「我们的衣柜小程序」聊天里提醒，并附恢复方法。
2. **GitHub Actions 工作流（备用）**：`.github/workflows/supabase-keepalive.yml`，同样每 3 天 ping 一次。等源码推到 GitHub 后自动生效，和上面双保险。

如果哪天又被暂停：打开 https://supabase.com/dashboard → 组织 jinzhao.li533@gmail.com's Org → 项目 our-wardrobe → 点 **Resume project** 即可，数据不会丢。

## 自动备份

状态：已上线。service_role 密钥已通过 Muse 的安全保管通道登记（登记方式必须是 apikey 请求头，放 Bearer 会被 Supabase 网关拒绝）。第一次完整备份于 2026-11-25 完成（10 张表共 39 行、6 个 Auth 用户、图片 3 个文件约 854 KB），存放在 Muse 工作区的 goals/our-wardrobe-app/hidden_files/backups/ 下；Muse 定时任务每周日凌晨自动再备一次，只保留最近 8 份。

备份范围：

- 业务表（public）：profiles、couples、couple_members、private_snapshots、shared_snapshots、media_files、collaboration_spaces、collaboration_members、collaboration_snapshots、collaboration_logs
- Auth 用户列表（邮箱/手机号、创建时间等，不含密码）
- 图片桶 wardrobe-media 里的全部文件

备份需要用 service_role 密钥（绕过 RLS 才能导出全部成员的数据）。这个密钥**不要**写进小程序代码、不要提交到仓库，只通过 Muse 的安全保管通道提供。

恢复方法（真出事时）：新建 Supabase 项目 → 依次运行 `migrations/` 里的 SQL → 按备份 JSON 把数据导回各表 → 把图片重新上传到 wardrobe-media 桶 → 在 Auth 里重建用户（密码无法恢复，需要成员重新设置）。
