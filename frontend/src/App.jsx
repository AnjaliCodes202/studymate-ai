import { BrowserRouter as Router } from 'react-router-dom';
import AppRoutes from './routes/AppRoutes';
import { AuthProvider } from './features/auth/context/AuthContext';
import { ThemeProvider } from './shared/context/ThemeContext';
import { SidebarProvider } from './shared/context/SidebarContext';

const App = () => {
    return (
        <ThemeProvider>
            <AuthProvider>
                <SidebarProvider>
                    <Router>
                        <AppRoutes />
                    </Router>
                </SidebarProvider>
            </AuthProvider>
        </ThemeProvider>
    );
};

export default App;
