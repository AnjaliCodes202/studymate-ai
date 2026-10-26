import { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import MainLayout from '../shared/layouts/MainLayout';
import ProtectedRoute from './ProtectedRoute';

// Lazy load feature pages
const LandingPage = lazy(() => import('../shared/pages/LandingPage'));
const LoginPage = lazy(() => import('../features/auth/pages/LoginPage'));
const SignupPage = lazy(() => import('../features/auth/pages/SignupPage'));
const WelcomePage = lazy(() => import('../features/onboarding/pages/WelcomePage'));
const GoogleClassroomSyncPage = lazy(() => import('../features/onboarding/pages/GoogleClassroomSyncPage'));
const ConnectClassroomPage = lazy(() => import('../features/onboarding/pages/ConnectClassroomPage'));
const DashboardPage = lazy(() => import('../features/dashboard/pages/DashboardPage'));
const SemesterOverviewPage = lazy(() => import('../features/semester/pages/SemesterOverviewPage'));
const SubjectDetailsPage = lazy(() => import('../features/subject/pages/SubjectDetailsPage'));
const LectureSummaryPage = lazy(() => import('../features/lecture/pages/LectureSummaryPage'));
const LectureChatPage = lazy(() => import('../features/lecture/pages/LectureChatPage'));
const FlashcardDeck = lazy(() => import('../features/flashcards/pages/FlashcardDeck'));
const QuizPage = lazy(() => import('../features/quiz/pages/QuizPage'));
const QuizResultsPage = lazy(() => import('../features/quiz/pages/QuizResultsPage'));
const AssignmentWorkspace = lazy(() => import('../features/assignment/pages/AssignmentWorkspace'));
const VideoLibraryPage = lazy(() => import('../features/video/pages/VideoLibraryPage'));
const VideoPlayerRoom = lazy(() => import('../features/video/pages/VideoPlayerRoom'));
const SettingsPage = lazy(() => import('../features/settings/pages/SettingsPage'));

const Loader = () => (
    <div className="flex h-screen items-center justify-center bg-background text-on-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
    </div>
);

const AppRoutes = () => {
    return (
        <Suspense fallback={<Loader />}>
            <Routes>
                {/* Public / Auth Routes */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/welcome" element={<WelcomePage />} />
                <Route path="/" element={<LandingPage />} />

                {/* Google Classroom onboarding. These sit behind ProtectedRoute because
                    the OAuth flow is tied to the signed-in user: the backend signs the
                    state with their id and refuses a callback that does not match. They
                    render full screen, so no MainLayout. */}
                <Route path="/google-classroom-sync" element={<ProtectedRoute><GoogleClassroomSyncPage /></ProtectedRoute>} />
                <Route path="/connect-classroom" element={<ProtectedRoute><ConnectClassroomPage /></ProtectedRoute>} />

                {/* Protected Routes: require a session, then render inside MainLayout */}
                <Route path="/dashboard" element={<ProtectedRoute><MainLayout><DashboardPage /></MainLayout></ProtectedRoute>} />
                <Route path="/semester" element={<ProtectedRoute><MainLayout><SemesterOverviewPage /></MainLayout></ProtectedRoute>} />
                <Route path="/semester/:id" element={<ProtectedRoute><MainLayout><SemesterOverviewPage /></MainLayout></ProtectedRoute>} />
                <Route path="/subject/:id" element={<ProtectedRoute><MainLayout><SubjectDetailsPage /></MainLayout></ProtectedRoute>} />
                <Route path="/lecture/:id" element={<ProtectedRoute><MainLayout><LectureSummaryPage /></MainLayout></ProtectedRoute>} />
                <Route path="/lecture/:id/chat" element={<ProtectedRoute><MainLayout><LectureChatPage /></MainLayout></ProtectedRoute>} />
                <Route path="/flashcards/:id" element={<ProtectedRoute><MainLayout><FlashcardDeck /></MainLayout></ProtectedRoute>} />
                <Route path="/quiz/lecture/:id" element={<ProtectedRoute><MainLayout><QuizPage /></MainLayout></ProtectedRoute>} />
                <Route path="/quiz-results/:quizId" element={<ProtectedRoute><QuizResultsPage /></ProtectedRoute>} />
                <Route path="/assignments" element={<ProtectedRoute><MainLayout><AssignmentWorkspace /></MainLayout></ProtectedRoute>} />
                <Route path="/videos" element={<ProtectedRoute><MainLayout><VideoLibraryPage /></MainLayout></ProtectedRoute>} />
                <Route path="/videos/:id" element={<ProtectedRoute><MainLayout><VideoPlayerRoom /></MainLayout></ProtectedRoute>} />
                <Route path="/settings" element={<ProtectedRoute><MainLayout><SettingsPage /></MainLayout></ProtectedRoute>} />
            </Routes>
        </Suspense>
    );
};

export default AppRoutes;
