import { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { clearNext, peekNext } from './redirect';

/** After signing in, go back to the page that asked for it (read once, cleared after render). */
export function GoNext() {
  const [to] = useState(() => peekNext(localStorage));
  useEffect(() => clearNext(localStorage), []);
  return <Navigate to={to} replace />;
}
