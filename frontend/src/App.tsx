import { createBrowserRouter, Outlet, RouterProvider } from 'react-router';
import { DemoDataBanner } from './components/DemoDataBanner';
import { HomePage } from './pages/HomePage';
import { TeacherLobbyPage } from './pages/TeacherLobbyPage';
import { StudentRoundPage } from './pages/StudentRoundPage';
import { LiveLeaderboardPage } from './pages/LiveLeaderboardPage';
import { ReplayDebriefPage } from './pages/ReplayDebriefPage';

// Cornice comune: l'avviso sui dati di esempio compare sopra ogni schermata.
function Layout() {
  return (
    <>
      <DemoDataBanner />
      <Outlet />
    </>
  );
}

// Le 4 schermate di docs/ARCHITECTURE.md §4.2.
// TODO: scegliere la schermata in base al ruolo (TEACHER / STUDENT) e alla fase della partita.
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/docente/lobby', element: <TeacherLobbyPage /> },
      { path: '/studente/round', element: <StudentRoundPage /> },
      { path: '/classifica', element: <LiveLeaderboardPage /> },
      { path: '/docente/replay', element: <ReplayDebriefPage /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
