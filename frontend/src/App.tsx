import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { JoinPage } from './pages/JoinPage';
import { LiveLeaderboardPage } from './pages/LiveLeaderboardPage';
import { ReplayDebriefPage } from './pages/ReplayDebriefPage';
import { StudentRoundPage } from './pages/StudentRoundPage';
import { TeacherLobbyPage } from './pages/TeacherLobbyPage';
import { TeacherLoginPage } from './pages/TeacherLoginPage';

// Ingresso, accesso del docente e le 4 schermate di docs/ARCHITECTURE.md §4.2.
const router = createBrowserRouter([
  { path: '/', element: <JoinPage /> },
  { path: '/studente/round', element: <StudentRoundPage /> },
  { path: '/docente/accesso', element: <TeacherLoginPage /> },
  { path: '/docente/lobby', element: <TeacherLobbyPage /> },
  { path: '/classifica', element: <LiveLeaderboardPage /> },
  { path: '/docente/replay', element: <ReplayDebriefPage /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);

export function App() {
  return <RouterProvider router={router} />;
}
