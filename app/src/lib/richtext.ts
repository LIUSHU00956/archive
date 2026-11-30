import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";

/**
 * 图片：在原生 Image 上挂一个 width 属性（百分比）。
 * 存成 `width: "50%"` 而不是固定像素，手机和电脑按各自容器宽度算，两边都好看。
 */
export const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-width"),
        renderHTML: (attrs) => (attrs.width ? { "data-width": String(attrs.width) } : {}),
      },
    };
  },
}).configure({ inline: false, allowBase64: false });

/**
 * 编辑器的扩展配置。
 * 注意：这个文件会把 TipTap 内核带进依赖图，所以只有富文本编辑器本身可以引用它；
 * 列表、保存、只读渲染一律走 lib/doc.ts 和 components/RichText.tsx。
 */
export const richExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: {
      /** 编辑时点链接不跳转，避免光标点进去就被带走 */
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    },
  }),
  ResizableImage,
];
