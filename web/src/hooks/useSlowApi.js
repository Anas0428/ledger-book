import { useEffect, useState } from 'react';

/** True while one or more API requests have been pending long enough to
 *  suggest the database is waking up. Used to show a friendly status strip
 *  instead of an error. */
export function useSlowApi() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const onSlow = (event) => setSlow(Boolean(event.detail?.slow));
    window.addEventListener('lb:api-slow', onSlow);
    return () => window.removeEventListener('lb:api-slow', onSlow);
  }, []);
  return slow;
}
