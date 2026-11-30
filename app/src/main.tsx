import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";

const CACHE_KEY = "archive.items.cache.v1";

if (import.meta.env.DEV && new URLSearchParams(location.search).has("seed")) {
  if (!localStorage.getItem(CACHE_KEY)) {
    const now = Date.now();
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify([
        {
          id: "seed-1",
          title: "Next.js App Router 官方示例集合",
          url: "https://github.com/vercel/next.js/tree/canary/examples",
          platform: "github",
          extractCode: null,
          note: "路由组和并行路由的例子都在这里，写后台时可以直接抄结构。",
          category: "技能知识",
          tags: ["nextjs", "路由"],
          images: [],
          sourceText: null,
          createdAt: new Date(now - 3600_000).toISOString(),
          updatedAt: new Date(now - 3600_000).toISOString(),
        },
        {
          id: "seed-2",
          title: "Figma 设计系统模板合集",
          url: "https://pan.quark.cn/s/9f2c1a2b",
          platform: "quark",
          extractCode: "8k2m",
          note: "含变量模式、语义色板、组件库三套，适合改造成自己的。",
          category: "设计灵感",
          tags: ["设计系统", "组件"],
          images: [],
          sourceText: null,
          shareToken: "a1b2c3d4e5f60718293a4b5c",
          createdAt: new Date(now - 86_400_000).toISOString(),
          updatedAt: new Date(now - 86_400_000).toISOString(),
        },
        {
          id: "seed-3",
          title: "iPhone 15 Pro Mockup 素材包",
          url: "https://pan.baidu.com/s/1XyZ",
          platform: "baidu",
          extractCode: "q7wd",
          note: "做作品集封面用，2K 透明底。",
          category: "资源",
          tags: ["素材", "mockup"],
          images: [],
          sourceText: null,
          createdAt: new Date(now - 3 * 86_400_000).toISOString(),
          updatedAt: new Date(now - 3 * 86_400_000).toISOString(),
        },
        {
          id: "seed-4",
          title: "Tailwind 配色速查表",
          url: "https://tailwindcss.com/docs/colors",
          platform: "web",
          extractCode: null,
          note: "已经合并进设计系统文档，单条可以删。",
          category: "技能知识",
          tags: ["css"],
          images: [],
          sourceText: null,
          createdAt: new Date(now - 6 * 86_400_000).toISOString(),
          updatedAt: new Date(now - 2 * 3600_000).toISOString(),
          deletedAt: new Date(now - 2 * 3600_000).toISOString(),
        },
      ]),
    );
  }
}

const el = document.getElementById("root");
if (el) createRoot(el).render(<App />);
