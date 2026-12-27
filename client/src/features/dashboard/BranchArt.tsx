// Decorative vector map. Status and actions are always available in HTML.
export default function BranchArt() {
  const points = [
    [45, 125],
    [161, 54],
    [161, 196],
    [284, 125],
    [408, 54],
    [408, 196],
  ];
  return (
    <svg
      className="branch-art"
      viewBox="0 0 456 250"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="#8bc2a5" strokeWidth="2.4" strokeLinecap="round">
        <path d="M45 125h28q30 0 30-30V84q0-30 30-30h28M45 125h28q30 0 30 30v11q0 30 30 30h28M161 54h32q30 0 30 30v11q0 30 30 30h31M161 196h32q30 0 30-30v-11q0-30 30-30h31" />
        <path
          strokeDasharray="5 6"
          d="M284 125h32q30 0 30-30V84q0-30 30-30h32M284 125h32q30 0 30 30v11q0 30 30 30h32"
        />
      </g>
      {points.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          {i === 3 && (
            <circle
              r="39"
              fill="#ecbc64"
              fillOpacity=".13"
              stroke="#ddc280"
              strokeDasharray="3 6"
            />
          )}
          <circle
            r={i === 3 ? 26 : 21}
            fill={i < 3 ? '#c4eab9' : i === 3 ? '#f6c975' : '#145644'}
            stroke={i > 3 ? '#80b39b' : 'none'}
            strokeWidth={2}
          />
          {i < 3 ? (
            <path
              d="m-7 0 5 5L8-6"
              stroke="#235441"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : i === 3 ? (
            <path
              d="M-8 0H8M2-6l6 6-6 6"
              stroke="#544224"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          ) : (
            <circle r="5" fill="#9bc3a8" />
          )}
        </g>
      ))}
    </svg>
  );
}
