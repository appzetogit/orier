import { Link } from 'react-router';

export function Logo({ size = 28, to = '/', color }: { size?: number; to?: string; color?: string }) {
  return (
    <Link to={to} className="orier-logo" style={{ fontSize: size, color }} aria-label="Orier home">
      or<span className="i">ı</span>er
    </Link>
  );
}
