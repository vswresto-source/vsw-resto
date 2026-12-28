import React, { createContext, useContext, useEffect, useState } from 'react';
import { DEMO_RESTAURANT_ID } from './demoData';

interface RouterContextType {
  path: string;
  search: string;
  navigate: (to: string) => void;
  params: Record<string, string>;
}

const RouterContext = createContext<RouterContextType>({
  path: '/',
  search: '',
  navigate: () => {},
  params: {},
});

export function parseCurrentLocation(): { path: string; search: string } {
  if (typeof window === 'undefined') {
    return { path: '/', search: '' };
  }

  // 1. Check hash first (e.g. #/menu/rest_demo_annapurna/Table%202?t=...)
  const hash = window.location.hash;
  if (hash && hash.length > 1) {
    let raw = hash.startsWith('#') ? hash.slice(1) : hash;
    if (!raw.startsWith('/')) {
      raw = '/' + raw;
    }
    const [hPath, hSearch = ''] = raw.split('?');
    const searchStr = hSearch
      ? `?${hSearch}`
      : window.location.search || '';

    return {
      path: hPath || '/',
      search: searchStr,
    };
  }

  // 2. Check query params for table or route parameter on root URL
  const searchParams = new URLSearchParams(window.location.search);
  const routeParam = searchParams.get('route');
  if (routeParam) {
    const [rPath, rSearch = ''] = routeParam.split('?');
    return {
      path: rPath.startsWith('/') ? rPath : `/${rPath}`,
      search: rSearch ? `?${rSearch}` : window.location.search,
    };
  }

  const tableParam = searchParams.get('table');
  if (tableParam) {
    const restaurantId = searchParams.get('restaurantId') || DEMO_RESTAURANT_ID;
    const token = searchParams.get('t') || searchParams.get('token') || '';
    return {
      path: `/menu/${restaurantId}/${encodeURIComponent(tableParam)}`,
      search: token ? `?t=${encodeURIComponent(token)}` : '',
    };
  }

  // 3. Fallback to standard window.location.pathname & search
  return {
    path: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

export const RouterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUrl, setCurrentUrl] = useState(() => parseCurrentLocation());

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentUrl(parseCurrentLocation());
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);

    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const navigate = (to: string) => {
    const cleanTo = to.startsWith('/') ? to : `/${to}`;
    const [newPath, newSearch = ''] = cleanTo.split('?');
    const formattedSearch = newSearch ? `?${newSearch}` : '';

    // To prevent 404 NOT_FOUND on edge proxies and mobile browsers when refreshing or sharing,
    // use hash-based navigation for deep paths or when already using hash routes
    const isDeepCustomerRoute =
      newPath.startsWith('/menu') ||
      newPath.startsWith('/order-status') ||
      newPath.startsWith('/waiter') ||
      newPath.startsWith('/kitchen') ||
      newPath.startsWith('/super-admin');
    const isRootOrHash = window.location.hash.length > 0 || window.location.pathname === '/' || window.location.pathname === '/index.html';

    if (isDeepCustomerRoute || isRootOrHash) {
      window.location.hash = `${newPath}${formattedSearch}`;
    } else {
      try {
        window.history.pushState({}, '', `${newPath}${formattedSearch}`);
      } catch {
        window.location.hash = `${newPath}${formattedSearch}`;
      }
    }

    setCurrentUrl({
      path: newPath,
      search: formattedSearch,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <RouterContext.Provider
      value={{
        path: currentUrl.path,
        search: currentUrl.search,
        navigate,
        params: {},
      }}
    >
      {children}
    </RouterContext.Provider>
  );
};

export const useRouter = () => useContext(RouterContext);
