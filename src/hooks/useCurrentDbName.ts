import { useEffect, useState } from 'react';

/** Display name of the database the API is connected to, read each time the caller mounts. */
export function useCurrentDbName(): string {
  const [name, setName] = useState('the current database');

  useEffect(() => {
    fetch('/api/db-server')
      .then((res) => res.json())
      .then(({ serverKey }: { serverKey?: string }) => {
        if (serverKey) setName(serverKey.charAt(0).toUpperCase() + serverKey.slice(1));
      })
      .catch(() => {});
  }, []);

  return name;
}
