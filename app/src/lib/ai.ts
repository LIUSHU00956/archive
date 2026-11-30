/** AI 补全的客户端入口：只打自己站内的接口，密钥在服务端 */

export interface AiFields {
  title?: string;
  note?: string;
  category?: string;
  tags?: string[];
}

/**
 * 失败一律返回 null，由调用方沿用本地规则的结果。
 * 这条链路不允许把用户卡住：模型挂了照样能存。
 */
export async function aiParse(text: string): Promise<AiFields | null> {
  try {
    const res = await fetch("/api/ai/parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 1500) }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: AiFields | null };
    return body.data ?? null;
  } catch {
    return null;
  }
}
