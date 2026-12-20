import { lazy, Suspense } from 'react';
import { AppProvider, useAppDatabase } from './hooks/useAppDatabase';
import { LandingAuthView } from './components/LandingAuthView';
import { PortalSkeleton } from './components/Skeleton';
import { canAccessPortal } from './services/rbacService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirstLoginSetupModal } from './components/FirstLoginSetupModal';

const SystemAdminPortal = lazy(() => import('./portals/SystemAdminPortal'));
const ProvincialPortal = lazy(() => import('./portals/ProvincialPortal'));
const DebsPortal = lazy(() => import('./portals/DebsPortal'));
const SchoolItPortal = lazy(() => import('./portals/SchoolItPortal'));
const TeacherPortal = lazy(() => import('./portals/TeacherPortal'));
const StudentPortal = lazy(() => import('./portals/StudentPortal'));
const ParentsPortal = lazy(() => import('./portals/ParentsPortal'));

function PortalRouter() {
  const { currentUser } = useAppDatabase();

  if (!currentUser) {
    return <LandingAuthView />;
  }

  const requiresFirstLoginSetup =
    currentUser.role === 'system_admin' && currentUser.mustChangePassword === true;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 max-w-7xl mx-auto">
          <PortalSkeleton />
        </div>
      }
    >
      {canAccessPortal(currentUser, 'system_admin') && <SystemAdminPortal />}
      {canAccessPortal(currentUser, 'provincial_officer') && <ProvincialPortal />}
      {canAccessPortal(currentUser, 'debs_officer') && <DebsPortal />}
      {canAccessPortal(currentUser, 'school_it') && <SchoolItPortal />}
      {canAccessPortal(currentUser, 'teacher') && <TeacherPortal />}
      {canAccessPortal(currentUser, 'student') && <StudentPortal />}
      {canAccessPortal(currentUser, 'parent') && <ParentsPortal />}
      {requiresFirstLoginSetup && <FirstLoginSetupModal mode="first_login" />}
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <PortalRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
