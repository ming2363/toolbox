type Name = "home" | "user" | "settings" | "plus" | "chev" | "search" | "heart" | "compass";
const PATHS: Record<Name, React.ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V20h-5v-5h-6v5H4z" />,
  user: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c1.4-3.6 4.2-5.5 7.5-5.5s6.1 1.9 7.5 5.5" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  chev: <path d="M9 6l6 6-6 6" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  heart: <path d="M12 20.5s-7.2-4.4-9.2-8.8C1.3 8.4 3.3 4.8 6.9 4.8c2 0 3.4 1 5.1 2.9 1.7-1.9 3.1-2.9 5.1-2.9 3.6 0 5.6 3.6 4.1 6.9-2 4.4-9.2 8.8-9.2 8.8z" />,
  compass: <><circle cx="12" cy="12" r="8.5" /><path d="M15 9l-2 4-4 2 2-4z" /></>,
};
export function Icon({ name, size = 20 }: { name: Name; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
