const ARMS = [0, 60, 120, 180, 240, 300]

export function SnowflakeIcon() {
  return (
    <svg
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={2}
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden
    >
      {ARMS.map((angle) => (
        <path
          key={angle}
          transform={`rotate(${angle} 12 12)`}
          d='M12 12V4.5M9 1.75l3 2.75 3-2.75'
        />
      ))}
    </svg>
  )
}
