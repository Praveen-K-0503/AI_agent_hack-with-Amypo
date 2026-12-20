import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Syncs a portal tab state with the browser URL path so refresh and Back/Forward
 * navigation work naturally across all roles.
 */
export function useUrlTab<T extends string>(
  prefix: string,
  validTabs: readonly T[],
  defaultTab: T
): [T, (next: T) => void] {
  const location = useLocation();
  const navigate = useNavigate();

  const parseFromPath = useCallback(
    (pathname: string): T | null => {
      const cleanPrefix = prefix.replace(/\/+$/, "");
      const rel = cleanPrefix
        ? pathname.startsWith(cleanPrefix)
          ? pathname.slice(cleanPrefix.length)
          : ""
        : pathname;
      const seg = rel.replace(/^\/+/, "").split("/")[0] as T;
      return validTabs.includes(seg) ? seg : null;
    },
    [prefix, validTabs]
  );

  const [tab, setTabState] = useState<T>(() => parseFromPath(location.pathname) ?? defaultTab);

  useEffect(() => {
    const fromUrl = parseFromPath(location.pathname);
    if (fromUrl && fromUrl !== tab) {
      setTabState(fromUrl);
    }
  }, [location.pathname, parseFromPath, tab]);

  const setTab = useCallback(
    (next: T) => {
      setTabState(next);
      const cleanPrefix = prefix.replace(/\/+$/, "");
      const targetPath = next === defaultTab && !cleanPrefix ? "/" : `${cleanPrefix}/${next}`;
      if (location.pathname !== targetPath) {
        navigate(targetPath);
      }
    },
    [prefix, defaultTab, location.pathname, navigate]
  );

  return [tab, setTab];
}
