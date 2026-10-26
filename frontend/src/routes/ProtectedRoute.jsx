import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/context/useAuth';

/**
 * Blocks a route until the session is known.
 *
 * Waiting on isLoading matters: the session lives in an httpOnly cookie, so on a
 * page refresh the app has not yet heard back from /auth/me. Redirecting during
 * that window would throw a signed-in user out to the login page.
 */
const ProtectedRoute = ({ children }) => {
    const { isAuthenticated, isLoading } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return (
            <div className="flex h-screen items-center justify-center bg-background text-on-background">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
            </div>
        );
    }

    if (!isAuthenticated) {
        // `state` lets the login page send the user back where they were headed.
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }

    return children;
};

export default ProtectedRoute;
