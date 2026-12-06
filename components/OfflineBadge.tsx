"use client";

import { useEffect, useState } from "react";
import { Badge } from "jaml-ui";

export function OfflineBadge() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <Badge tone="orange" size="sm">
      OFFLINE CACHE
    </Badge>
  );
}
