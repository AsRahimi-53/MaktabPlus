import React, { useCallback, useState } from 'react';
import { I18nProvider, useI18n } from './context/I18nContext';
import { DatabaseProvider, useDatabase } from './context/DatabaseContext';
import { PwaUpdateProvider } from './context/PwaUpdateContext';
import { canAccessModule } from './logic/permissions';
import { Layout } from './components/Layout';
import { LockScreen } from './components/LockScreen';
import { SchoolOnboardingView } from './components/SchoolOnboardingView';
import { LicenseGateView } from './components/LicenseGateView';
import { SuperAdminView } from './components/SuperAdminView';
import { PWAUpdateBanner } from './components/PWAUpdateBanner';
import { DashboardView } from './views/DashboardView';
import { ReportsView } from './views/ReportsView';
import { SchoolSystemView } from './views/SchoolSystemView';
import { PersonnelView } from './views/PersonnelView';
import { StudentsView } from './views/StudentsView';
import { IdCardsView } from './views/IdCardsView';
import { ClassesSubjectsView } from './views/ClassesSubjectsView';
import { TimetableView } from './views/TimetableView';
import { AttendanceView } from './views/AttendanceView';
import { ExamsGradesView } from './views/ExamsGradesView';
import { FinanceView } from './views/FinanceView';
import { InventoryView } from './views/InventoryView';
import { LibraryView } from './views/LibraryView';
import { TextbooksStationeryView } from './views/TextbooksStationeryView';
import { PlansTasksView } from './views/PlansTasksView';
import { CorrespondenceView } from './views/CorrespondenceView';
import { LessonAssistantView } from './views/LessonAssistantView';
import { UsersSecurityView } from './views/UsersSecurityView';
import { BackupAttachmentsView } from './views/BackupAttachmentsView';
import { AboutSystemView } from './views/AboutSystemView';

const WorkspaceApp: React.FC = () => {
  const {
    db,
    isLoading,
    isLocked,
    userAccess,
    activeModule,
    navigateTo,
    canGoBack,
    goBack,
    isDeviceActivated,
    renewalMode,
    superAdminPortalOpen,
    bypassOnboardingToLogin,
  } = useDatabase();
  const { t, tri } = useI18n();
  const [idCardStudentId, setIdCardStudentId] = useState<string | null>(null);

  const openStudentIdCard = useCallback(
    (studentId: string) => {
      if (!canAccessModule(userAccess, 'idcards')) return;
      setIdCardStudentId(studentId);
      navigateTo('idcards');
    },
    [userAccess, navigateTo],
  );

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F7F6] text-sm text-slate-600">
        {t.loading}
      </div>
    );
  }

  if (superAdminPortalOpen) {
    return <SuperAdminView />;
  }

  if (!isDeviceActivated || renewalMode) {
    return <LicenseGateView />;
  }

  if (db && db.schools.length === 0 && !bypassOnboardingToLogin) {
    return <SchoolOnboardingView />;
  }

  if (isLocked) {
    return <LockScreen />;
  }

  const renderModule = () => {
    if (!canAccessModule(userAccess, activeModule)) {
      return (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-sm font-medium text-amber-900">
          {tri(
            'تاسو دې برخې ته د لاسرسي اجازه نلرئ.',
            'شما اجازه دسترسی به این بخش را ندارید.',
            'You do not have permission to access this module.',
          )}
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <DashboardView onNavigate={navigateTo} />;
      case 'reports':
        return <ReportsView />;
      case 'school':
        return <SchoolSystemView />;
      case 'personnel':
        return <PersonnelView />;
      case 'students':
        return <StudentsView onOpenIdCard={openStudentIdCard} />;
      case 'idcards':
        return (
          <IdCardsView
            initialStudentId={idCardStudentId}
            onConsumeInitialStudent={() => setIdCardStudentId(null)}
            onNavigate={navigateTo}
          />
        );
      case 'classes':
        return <ClassesSubjectsView />;
      case 'timetable':
        return <TimetableView />;
      case 'attendance':
        return <AttendanceView />;
      case 'exams':
        return <ExamsGradesView />;
      case 'finance':
        return <FinanceView />;
      case 'inventory':
        return <InventoryView />;
      case 'library':
        return <LibraryView />;
      case 'textbooks':
        return <TextbooksStationeryView />;
      case 'plans':
        return <PlansTasksView />;
      case 'correspondence':
        return <CorrespondenceView />;
      case 'lessons':
        return <LessonAssistantView />;
      case 'security':
        return <UsersSecurityView />;
      case 'backup':
        return <BackupAttachmentsView />;
      case 'about':
        return <AboutSystemView />;
      default:
        return <DashboardView onNavigate={navigateTo} />;
    }
  };

  return (
    <Layout
      activeModule={activeModule}
      onSelectModule={navigateTo}
      canGoBack={canGoBack}
      onBack={goBack}
    >
      {renderModule()}
    </Layout>
  );
};

export default function App() {
  return (
    <I18nProvider>
      <PwaUpdateProvider>
        <DatabaseProvider>
          <WorkspaceApp />
          <PWAUpdateBanner />
        </DatabaseProvider>
      </PwaUpdateProvider>
    </I18nProvider>
  );
}
