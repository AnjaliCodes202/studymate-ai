import { useState, useEffect } from 'react';
import * as authApi from '../../../services/authApi';
import { AuthContext } from './useAuth';

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    // Starts true so protected routes wait instead of bouncing an already
    // signed-in user to /login while the first request is still in flight.
    const [isLoading, setIsLoading] = useState(true);

    // The session lives in an httpOnly cookie that JS cannot read, so the only
    // way to know whether we are signed in is to ask the server once on startup.
    useEffect(() => {
        const loadCurrentUser = async () => {
            try {
                setUser(await authApi.getMe());
            } catch {
                setUser(null); // Not signed in, or the session expired.
            } finally {
                setIsLoading(false);
            }
        };
        loadCurrentUser();
    }, []);

    const login = async (credentials) => {
        const loggedInUser = await authApi.login(credentials);
        setUser(loggedInUser);
        return loggedInUser;
    };

    const signup = async (details) => {
        const newUser = await authApi.signup(details);
        setUser(newUser);
        return newUser;
    };

    const loginWithGoogle = async (data) => {
        const loggedInUser = await authApi.loginWithGoogle(data);
        setUser(loggedInUser);
        return loggedInUser;
    };

    const logout = async () => {
        try {
            await authApi.logout();
        } finally {
            // Clear locally even if the request failed, so the UI never claims
            // the user is still signed in.
            setUser(null);
        }
    };

    return (
        <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, signup, loginWithGoogle, logout }}>
            {children}
        </AuthContext.Provider>
    );
};
