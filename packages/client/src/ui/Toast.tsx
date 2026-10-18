import { useEffect, useState } from 'react';

const TOAST_MS = 3500;

export function Toast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setVisible(false), TOAST_MS);
    return () => window.clearTimeout(id);
  }, []);
  if (!visible) return null;
  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}
