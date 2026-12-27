const paths = {
  book: 'M12 6C9 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7-1-10 2v15',
  route:
    'M6 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM18 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM9 5h7a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h7',
  review: 'M5 5a9 9 0 1 1-2 10M5 1v5h5m2 2v5m0 3v.1',
  note: 'M5 3h14v18l-7-4-7 4Z',
  refresh: 'M3 12a9 9 0 0 1 15-6l3 3m0-6v6h-6m6 3a9 9 0 0 1-15 6l-3-3m0 6v-6h6',
  plus: 'M5 12h14M12 5v14',
  next: 'M3 12h17m-7-7 7 7-7 7',
  back: 'M21 12H4m7-7-7 7 7 7',
  check: 'M4 13l5 5L20 6',
  people:
    'M9 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8ZM2 21v-2c0-6 14-6 14 0v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 5v1',
  tree: 'M5 9a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 9a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM12 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 9v1q0 3 3 3h8q3 0 3-3V9m-7 4v3',
  chart: 'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  settings: 'M3 8h5m0-3v6m0-3h13M3 16h12m0-3v6m0-3h6',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  logout: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
  search: 'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14Zm5-2 6 6',
  close: 'M6 6l12 12M18 6 6 18',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  goal: 'M15 3a9.5 9.5 0 1 0 6 6M12 7a5 5 0 1 0 5 5m-5 0 9-9m-4 4V3m0 4h4',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20Zm0-16v6l4 2',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
};
export type IconName = keyof typeof paths;
export default function Icon({
  name,
  size = 18,
}: {
  name: IconName;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d={paths[name]} />
    </svg>
  );
}
