export const SUPABASE_URL = (
  import.meta.env.VITE_SUPABASE_URL || ""
).replace(/\/$/, "");
export const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

type RequestBody = Record<string, any> | any[] | string | ArrayBuffer;

interface SupabaseRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: RequestBody;
  accessToken?: string;
  headers?: Record<string, string>;
}

export class SupabaseError extends Error {
  statusCode: number;
  details: unknown;

  constructor(message: string, statusCode: number, details?: unknown) {
    super(message);
    this.name = "SupabaseError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const cloudConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

function errorMessage(data: unknown) {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    return String(
      record.msg ||
        record.message ||
        record.error_description ||
        record.error ||
        "云端请求失败",
    );
  }
  return String(data || "云端请求失败");
}

export function supabaseRequest<T>(
  path: string,
  options: SupabaseRequestOptions = {},
) {
  if (!cloudConfigured) {
    return Promise.reject(
      new SupabaseError("尚未配置 Supabase 项目", 0),
    ) as Promise<T>;
  }

  const header: Record<string, string> = {
    apikey: SUPABASE_KEY,
    "Content-Type": "application/json",
    ...options.headers,
  };
  if (options.accessToken) {
    header.Authorization = `Bearer ${options.accessToken}`;
  }

  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${SUPABASE_URL}${path}`,
      method: options.method || "GET",
      data: options.body,
      header,
      success(response) {
        const statusCode = response.statusCode;
        if (statusCode >= 200 && statusCode < 300) {
          resolve(response.data as T);
          return;
        }
        reject(
          new SupabaseError(
            errorMessage(response.data),
            statusCode,
            response.data,
          ),
        );
      },
      fail(error) {
        reject(new SupabaseError(error.errMsg || "无法连接云端", 0, error));
      },
    });
  });
}

export function authRequest<T>(
  path: string,
  body?: RequestBody,
  accessToken?: string,
) {
  return supabaseRequest<T>(`/auth/v1${path}`, {
    method: "POST",
    body,
    accessToken,
  });
}

export function restRequest<T>(
  path: string,
  options: SupabaseRequestOptions = {},
) {
  return supabaseRequest<T>(`/rest/v1${path}`, options);
}

export function functionsRequest<T>(
  path: string,
  body?: RequestBody,
  accessToken?: string,
) {
  return supabaseRequest<T>(`/functions/v1${path}`, {
    method: "POST",
    body,
    accessToken,
  });
}
