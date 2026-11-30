import type { ReactNode } from "react";

export type IconName =
  | "search"
  | "plus"
  | "back"
  | "link"
  | "copy"
  | "check"
  | "sun"
  | "moon"
  | "trash"
  | "spark"
  | "stack"
  | "user"
  | "close"
  | "external"
  | "image"
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "quote"
  | "list"
  | "listOrdered"
  | "code"
  | "rule"
  | "undo"
  | "redo"
  | "chevron"
  | "expand";

const PATHS: Record<IconName, ReactNode> = {
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4.2-4.2" />,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  link: (
    <path d="M10 13a5 5 0 0 0 7 0l2.5-2.5a5 5 0 0 0-7-7L11 5M14 11a5 5 0 0 0-7 0L4.5 13.5a5 5 0 0 0 7 7L13 19" />
  ),
  copy: (
    <path d="M9 9V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3M6 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z" />
  ),
  check: <path d="M4 12.5l5 5L20 6.5" />,
  sun: (
    <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5Z" />,
  trash: <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  spark: (
    <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5ZM18.5 16l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
  ),
  stack: <path d="M12 3l9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 21a7.5 7.5 0 0 1 15 0" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  image: (
    <path d="M4 5h16v14H4zM8.5 8.5a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8M4 16l5-4 4 3 3-2 4 3" />
  ),
  bold: <path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h6.5a4 4 0 0 1 0 8H7z" />,
  italic: <path d="M13 4h4M7 20h4M14 4l-4 16" />,
  underline: <path d="M6 4v7a6 6 0 0 0 12 0V4M5 20h14" />,
  strike: <path d="M6 12h12M8.5 8.5A3.5 3.5 0 0 1 12 5a3.5 3.5 0 0 1 3.5 3.5M8.5 15.5A3.5 3.5 0 0 0 12 19a3.5 3.5 0 0 0 3.5-3.5" />,
  quote: <path d="M5 5v14M10 8h10M10 12.5h10M10 17h6" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  listOrdered: <path d="M10 6h10M10 12h10M10 18h10M4 5.5h1v4M3.5 13.5h2l-2 3h2" />,
  code: <path d="M8 7l-4 5 4 5M16 7l4 5-4 5M13 5l-2 14" />,
  rule: <path d="M4 12h16" />,
  undo: <path d="M4 9h11a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4" />,
  redo: <path d="M20 9H9a5 5 0 0 0 0 10h3M20 9l-4-4M20 9l-4 4" />,
  chevron: <path d="M6 9.5l6 6 6-6" />,
  expand: <path d="M9 3H3v6M15 3h6v6M15 21h6v-6M9 21H3v-6" />,
};

interface Props {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
