import type { ReactNode } from 'react';
import { lazy, Suspense, useEffect } from 'react';
import { Route, Switch, Redirect } from 'wouter';
import { Landing } from './pages/Landing';
import { AuthChoice } from './pages/AuthChoice';
import { HowItWorks } from './pages/HowItWorks';
import { AuthPage } from './pages/Auth';
import { ResetPassword } from './pages/ResetPassword';
import { AppLayout } from './layouts/AppLayout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useTracklyStore } from './stores/useTracklyStore';
import type { AppTheme } from './themes/themeConfig';
import { CloudSync } from './contexts/CloudSync';
import { NativeAuth } from './components/shared/NativeAuth';
import { GoogleCalendarReturn } from './components/shared/GoogleCalendarReturn';
import { NativeLifecycle } from './components/shared/NativeLifecycle';
import { WidgetDeepLink } from './components/shared/WidgetDeepLink';
import { WidgetSync } from './components/shared/WidgetSync';
import { NotificationSync } from './components/shared/NotificationSync';
import { ColdStartGate } from './components/shared/ColdStartGate';
import { RouteTransition } from './components/shared/RouteTransition';
import { WebAuthCallback } from './components/shared/WebAuthCallback';
import { StatusBar, Style } from '@capacitor/status-bar';
import { isAndroidPlatform } from './services/platform';
import { LoadingState } from './components/shared/Feedback';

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
  const { user, loading, configured, sessionError } = useAuth();
  // ColdStartGate owns authentication startup UI, including retryable errors.
  if (loading || sessionError) return null;
  if (configured && !user) return <Redirect to="/sign-in" />;
  return <AppLayout>{children}</AppLayout>;
}
function PublicOnly({ children }: { children: ReactNode }) {
  const { user, loading, configured, sessionError } = useAuth();
  if (loading || sessionError) return null;
  if (configured && user) return <Redirect to="/app" />;
  return children;
}

function isLightColor(value: string): boolean {
  const hex = value.trim().replace(/^#/, '');
  if (!/^([\da-f]{3}|[\da-f]{6})$/i.test(hex)) return true;
  const full = hex.length === 3 ? [...hex].map((part) => part + part).join('') : hex;
  const red = parseInt(full.slice(0, 2), 16);
  const green = parseInt(full.slice(2, 4), 16);
  const blue = parseInt(full.slice(4, 6), 16);
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255 > 0.5;
}

function Theme() {
  const theme = useTracklyStore((state) => state.preferences.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme as AppTheme;
    const styles = getComputedStyle(document.documentElement);
    const background = styles.getPropertyValue('--t-bg').trim() || '#101216';
    if (!document.documentElement.classList.contains('trackly-booting')) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
    }
    if (!isAndroidPlatform()) return;
    void StatusBar.setBackgroundColor({ color: background }).catch(() => undefined);
    void StatusBar.setStyle({
      style: isLightColor(background) ? Style.Dark : Style.Light,
    }).catch(() => undefined);
  }, [theme]);
  return null;
}
function Routes() {
  return (
    <>
      <Theme />
      <CloudSync>
        <WidgetSync />
        <NotificationSync />
        <Suspense fallback={<LoadingState />}>
          <Switch>
            <Route path="/">
              {() => (
                <PublicOnly>
                  <Landing />
                </PublicOnly>
              )}
            </Route>
            <Route path="/auth-choice">
              {() => (
                <PublicOnly>
                  <AuthChoice />
                </PublicOnly>
              )}
            </Route>
            <Route path="/how-it-works" component={HowItWorks} />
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
            <Route>
              {() => (
                <PublicOnly>
                  <Landing />
                </PublicOnly>
              )}
            </Route>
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
      <WidgetDeepLink />
      <NativeAuth />
      <GoogleCalendarReturn />
      <ColdStartGate />
      <RouteTransition />
      <WebAuthCallback />
      <Routes />
    </AuthProvider>
  );
}
