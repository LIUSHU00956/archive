/** 网页元信息（og:title / description / image）。失败返回 null，不影响主流程 */

export interface Meta {
  title?: string;
  description?: string;
  image?: string;
  site?: string;
}

export async function fetchMeta(url: string): Promise<Meta | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch("/api/meta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: Meta | null };
    return body.data ?? null;
  } catch {
    return null;
  }
}
