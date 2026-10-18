import { lazy, Suspense } from 'react';
import { Home } from './pages/Home';
import { RoomPage } from './pages/RoomPage';
import { parseRoute, usePath } from './router';

const DevScreen = import.meta.env.DEV ? lazy(() => import('./dev/DevScreen')) : null;

export function App() {
  const route = parseRoute(usePath());
  switch (route.kind) {
    case 'home':
      return <Home />;
    case 'room':
      return <RoomPage key={route.id} roomId={route.id} />;
    case 'dev':
      return DevScreen ? (
        <Suspense fallback={null}>
          <DevScreen screen={route.screen} />
        </Suspense>
      ) : (
        <Home />
      );
    case 'notFound':
      return <Home />;
    default: {
      const _exhaustive: never = route;
      return _exhaustive;
    }
  }
}
