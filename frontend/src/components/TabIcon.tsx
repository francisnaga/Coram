/** Outline when idle, solid when you are on that page. */
export type TabIconName = 'today' | 'matters' | 'assistant' | 'diary' | 'tasks';

const outline: Record<TabIconName, React.ReactNode> = {
  today: <><rect x="3.5" y="3.5" width="7" height="10" rx="2" /><rect x="13.5" y="3.5" width="7" height="6" rx="2" /><rect x="3.5" y="16.5" width="7" height="4" rx="1.6" /><rect x="13.5" y="12.5" width="7" height="8" rx="2" /></>,
  matters: <><rect x="3" y="7.5" width="18" height="12.5" rx="3" /><path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M3.5 12.5c5 2.6 12 2.6 17 0" /></>,
  assistant: <path d="M12 3.8a8.2 8.2 0 0 0-7.2 12.1L3.7 20.3l4.4-1.1A8.2 8.2 0 1 0 12 3.8Z" />,
  diary: <><rect x="3.5" y="5" width="17" height="15.5" rx="3.5" /><path d="M8 3v4M16 3v4M3.5 10.2h17" /></>,
  tasks: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><path d="m8 12.3 2.8 2.8 5.4-5.8" /></>,
};

/* The gap lines are cut in the bar's own colour. */
const cut = { stroke: 'var(--background)', fill: 'none' } as const;
const solid: Record<TabIconName, React.ReactNode> = {
  today: outline.today,
  matters: <><path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5" fill="none" /><rect x="3" y="7.5" width="18" height="12.5" rx="3" /><path d="M3.5 12.5c5 2.6 12 2.6 17 0" style={cut} /></>,
  assistant: outline.assistant,
  diary: <><path d="M8 3v4M16 3v4" /><rect x="3.5" y="5" width="17" height="15.5" rx="3.5" /><path d="M4.5 10.2h15" style={cut} /></>,
  tasks: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><path d="m8 12.3 2.8 2.8 5.4-5.8" style={cut} strokeWidth="2" /></>,
};

export function TabIcon({ name, active }: { name: TabIconName; active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(active ? solid : outline)[name]}
    </svg>
  );
}
