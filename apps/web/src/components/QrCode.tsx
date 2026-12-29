import { useMemo } from 'react';
import { encode } from 'uqr';

/**
 * A QR code made on the device (no outside service sees the link), drawn as one SVG path in the
 * text colour on its own light square, so it scans in print and on screen. `label` says where
 * it leads, for screen readers.
 */
export function QrCode({
  value,
  label,
  className = '',
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const { path, size } = useMemo(() => {
    // Medium error correction survives a crease or a smudge on a printed poster.
    const qr = encode(value, { ecc: 'M', border: 2 });
    let d = '';
    qr.data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { path: d, size: qr.size };
  }, [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={`bg-surface text-ink ${className}`}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
