// 微信手机号快捷登录：小程序端 getPhoneNumber 拿到 code 后调用本函数。
// 函数用 AppSecret 向微信换取手机号，再在 Supabase 里找到或创建对应账号，
// 最后返回一个 magiclink 的 token_hash，小程序端用它换取正式会话。
//
// 需要在 Supabase 后台为本函数配置的环境变量（Edge Functions → Secrets）：
//   WECHAT_APPID      小程序 AppID
//   WECHAT_APPSECRET  小程序 AppSecret（只保存在这里，不要写进小程序代码）
// SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY 由平台自动注入，无需手动配置。

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ message: "只支持 POST 请求" }, 405);
  }

  const appId = Deno.env.get("WECHAT_APPID") || "";
  const appSecret = Deno.env.get("WECHAT_APPSECRET") || "";
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!appId || !appSecret) {
    return json({ message: "服务端尚未配置微信 AppID 或 AppSecret" }, 500);
  }
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ message: "服务端缺少 Supabase 配置" }, 500);
  }

  let code = "";
  try {
    const body = await req.json();
    code = String(body?.code || "");
  } catch {
    return json({ message: "请求内容不是有效 JSON" }, 400);
  }
  if (!code) {
    return json({ message: "缺少微信手机号 code" }, 400);
  }

  // 1. 用 AppID + AppSecret 换微信 access_token
  const tokenResponse = await fetch(
    `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`,
  );
  const tokenData = await tokenResponse.json();
  if (!tokenData?.access_token) {
    return json({ message: `微信 access_token 获取失败：${tokenData?.errmsg || "未知错误"}` }, 502);
  }

  // 2. 用 code 换手机号
  const phoneResponse = await fetch(
    `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${tokenData.access_token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    },
  );
  const phoneData = await phoneResponse.json();
  const phone = String(phoneData?.phone_info?.purePhoneNumber || "");
  if (!phone) {
    return json({ message: `微信手机号获取失败：${phoneData?.errmsg || "未知错误"}` }, 502);
  }

  // 3. 找到或创建对应的 Supabase 账号（用手机号生成内部邮箱作为账号标识）
  const email = `wx_${phone}@phone.ourwardrobe.local`;
  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const createResponse = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      email,
      password: crypto.randomUUID(),
      email_confirm: true,
      user_metadata: { display_name: "衣柜成员", phone, provider: "wechat_phone" },
    }),
  });
  if (!createResponse.ok) {
    const createData = await createResponse.json().catch(() => ({}));
    const message = String(createData?.msg || createData?.message || "");
    // 账号已存在时继续走登录流程；其他错误直接返回
    if (!/already|exists|registered/i.test(message)) {
      return json({ message: `账号创建失败：${message || createResponse.status}` }, 502);
    }
  }

  // 4. 生成一次性登录凭证，交给小程序端换取正式会话
  const linkResponse = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ type: "magiclink", email }),
  });
  const linkData = await linkResponse.json().catch(() => ({}));
  const tokenHash = linkData?.properties?.hashed_token;
  if (!linkResponse.ok || !tokenHash) {
    return json({ message: "登录凭证生成失败，请稍后再试" }, 502);
  }

  return json({ token_hash: tokenHash });
});
