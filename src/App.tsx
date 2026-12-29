import type { ReactNode } from 'react';
import { lazy, Suspense, useEffect } from 'react';
import { Route, Switch, Redirect } from 'wouter';
import { Landing } from './pages/Landing';
import { AuthPage } from './pages/Auth';
import { ResetPassword } from './pages/ResetPassword';
import { AppLayout } from './layouts/AppLayout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useTracklyStore } from './stores/useTracklyStore';
import type { AppTheme } from './themes/themeConfig';
import { CloudSync } from './contexts/CloudSync';
import { NativeAuth } from './components/shared/NativeAuth';
import { NativeLifecycle } from './components/shared/NativeLifecycle';
import { StartupScreen, SkeletonBlock } from './components/shared/Feedback';

const Dashboard = lazy(() =>
  import('./pages/Dashboard').then((module) => ({ default: module.Dashboard })),
);
const Tasks = lazy(() => import('./pages/Tasks').then((module) => ({ default: module.Tasks })));
const Habits = lazy(() => import('./pages/Habits').then((module) => ({ default: module.Habits })));
const Timetable = lazy(() =>
  import('./pages/Timetable').then((module) => ({ default: module.Timetable })),
);
const Analytics = lazy(() =>
  import('./pages/Analytics').then((module) => ({ default: module.Analytics })),
);
const Settings = lazy(() =>
  import('./pages/Settings').then((module) => ({ default: module.Settings })),
);
const Assistant = lazy(() =>
  import('./pages/Assistant').then((module) => ({ default: module.Assistant })),
);
const Notes = lazy(() => import('./pages/Notes').then((module) => ({ default: module.Notes })));
const Journal = lazy(() =>
  import('./pages/Journal').then((module) => ({ default: module.Journal })),
);
const StudyFiles = lazy(() =>
  import('./pages/StudyFiles').then((module) => ({ default: module.StudyFiles })),
);

function Workspace({ children }: { children: ReactNode }) {
  const { user, loading, configured, sessionError, retrySession } = useAuth();
  if (loading) return <StartupScreen stage="Restoring your session securely…" />;
  if (sessionError) {
    return (
      <StartupScreen
        stage="Session restoration failed"
        error={sessionError}
        onRetry={retrySession}
      />
    );
  }
  if (configured && !user) return <Redirect to="/sign-in" />;
  return <AppLayout>{children}</AppLayout>;
}
function Theme() {
  const theme = useTracklyStore((state) => state.preferences.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme as AppTheme;
  }, [theme]);
  return null;
}
function Routes() {
  return (
    <>
      <Theme />
      <CloudSync>
        <Suspense
          fallback={
            <div className="app-loading" role="status">
              <SkeletonBlock className="skeleton-title" />
              <span>Loading this section…</span>
            </div>
          }
        >
          <Switch>
            <Route path="/" component={Landing} />
            <Route path="/sign-in">{() => <AuthPage mode="sign-in" />}</Route>
            <Route path="/sign-up">{() => <AuthPage mode="sign-up" />}</Route>
            <Route path="/reset-password" component={ResetPassword} />
            <Route path="/app">
              {() => (
                <Workspace>
                  <Dashboard />
                </Workspace>
              )}
            </Route>
            <Route path="/tasks">
              {() => (
                <Workspace>
                  <Tasks />
                </Workspace>
              )}
            </Route>
            <Route path="/habits">
              {() => (
                <Workspace>
                  <Habits />
                </Workspace>
              )}
            </Route>
            <Route path="/timetable">
              {() => (
                <Workspace>
                  <Timetable />
                </Workspace>
              )}
            </Route>
            <Route path="/analytics">
              {() => (
                <Workspace>
                  <Analytics />
                </Workspace>
              )}
            </Route>
            <Route path="/assistant">
              {() => (
                <Workspace>
                  <Assistant />
                </Workspace>
              )}
            </Route>
            <Route path="/notes">
              {() => (
                <Workspace>
                  <Notes />
                </Workspace>
              )}
            </Route>
            <Route path="/journal">
              {() => (
                <Workspace>
                  <Journal />
                </Workspace>
              )}
            </Route>
            <Route path="/study-files">
              {() => (
                <Workspace>
                  <StudyFiles />
                </Workspace>
              )}
            </Route>
            <Route path="/settings">
              {() => (
                <Workspace>
                  <Settings />
                </Workspace>
              )}
            </Route>
            <Route>{() => <Landing />}</Route>
          </Switch>
        </Suspense>
      </CloudSync>
    </>
  );
}
export default function App() {
  return (
    <AuthProvider>
      <NativeLifecycle />
      <NativeAuth />
      <Routes />
    </AuthProvider>
  );
}
