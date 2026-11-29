# 账号系统修复与配置清单（2026-11-25）

## 已完成的代码改动

- `src/store/session.ts`：新增邮箱验证码发送/验证登录、微信手机号登录、登录后修改密码。
- `src/services/supabase.ts`：新增 `functionsRequest`（调用 Edge Functions）。
- `src/pages/profile/index.vue`：登录区新增「验证码」页签、忘记密码入口（跳验证码登录）、
  「微信手机号快捷登录」按钮（仅微信小程序端显示）、登录后新增「修改密码」。
- `supabase/functions/wechat-phone-login/index.ts`：新增云函数，用 AppSecret 向微信换手机号，
  找到或创建账号后返回一次性登录凭证。

## 还需要人工完成的配置（按顺序）

### 1. 恢复 Supabase 项目

登录 supabase.com → 项目 `gblohokmuttafdnwhdoe`。免费项目长期不用会被暂停（域名停止解析，
表现为小程序里注册/登录全部失败）。如果显示 Paused，点 Restore 恢复即可，数据保留。
如果项目已被删除：新建项目后，把 `supabase/migrations/` 里的 SQL 依次在 SQL Editor 运行，
并把新项目的 URL 和 publishable key 更新到项目根目录 `.env`。

### 2. 邮箱验证码模板

Supabase 后台 → Authentication → Email Templates → 「Magic Link」模板，
在邮件内容里加上验证码变量 `{{ .Token }}`（例如：您的验证码是 {{ .Token }}），
否则验证码登录收到的邮件只有链接、没有 6 位数字码。

### 3. 部署微信手机号登录云函数

在项目根目录执行（或在 Supabase 后台 Edge Functions 里新建同名函数并粘贴代码）：

```bash
supabase functions deploy wechat-phone-login
```

然后在后台 Edge Functions → Secrets 添加：

- `WECHAT_APPID`：wxe1228dfc38ba4ea7
- `WECHAT_APPSECRET`：在小程序后台「开发管理 → 开发设置」里查看/重置，只填到这里，不要写进代码或聊天。

注意：微信「手机号快速验证组件」要求小程序完成认证，个人主体可能受限；
有 1000 次免费额度，之后约 0.03 元/次。

### 4. 小程序服务器域名白名单

mp.weixin.qq.com → 开发管理 → 开发设置 → 服务器域名：

- request 合法域名：`https://gblohokmuttafdnwhdoe.supabase.co`
- uploadFile / downloadFile 合法域名：同上（图片存储在 Supabase Storage）

不加白名单时，真机预览/正式版的所有云端请求都会被微信拦截（开发者工具里因关闭了域名校验看不出来）。

### 5. 重新构建并预览

```bash
npm run build:mp-weixin
```

然后在微信开发者工具里点「预览」生成新的二维码，真机测试注册、验证码登录、
微信手机号登录和改密码。

## 2026-11-25 晚间调整：登录方式定版

- 邮箱注册改为免确认、注册即用：Supabase 后台 Sign In / Providers 里「Confirm email」已关闭
  （接口验证 mailer_autoconfirm=true，并实测新邮箱注册直接返回登录状态）。
- 登录方式定版（最终）：取消所有验证码登录。登录/注册只有一个账号框，填手机号或邮箱
  加密码即可（客户端自动识别类型，手机号自动补 +86），注册免确认、注册即用。
  session.ts 只保留 signUp / signIn（内部按邮箱或手机号分发）。
- 微信手机号快捷登录按钮已从界面隐藏：真机报错 jsapi has no permission，原因是小程序
  微信认证不在有效期（后台显示「重新认证」，300 元/年）。登录处理函数和云函数保留未删，
  以后办完认证把 profile 页里被移除的按钮加回来即可。
- 手机号登录在后台开启时注意：后台表单强制要求 Twilio 三项凭据才让保存。替代办法是走
  管理接口 PATCH /v1/projects/<ref>/config/auth，设置 external_phone_enabled=true、
  phone_autoconfirm=true（手机号+密码注册免短信确认）。本项目不用短信验证码，
  无需再配 Twilio 等短信服务商。
- 仍在等待 Supabase 支持处理：auth.one_time_tokens 缺 expires_at 列（工单已提交），
  它影响邮箱链接类流程（找回密码链接、旧的邮箱验证码存储）。
