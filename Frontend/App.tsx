import { useEffect, useState } from 'react';
import Dashboard from './Dashboard';
import LoginPage from './LoginPage';
import SignupPage from './SignupPage';
import ProfilePage from './ProfilePage.tsx';

const STORAGE_KEY = 'rag_auth_token';
const STORAGE_EMAIL = 'rag_auth_email';

export default function App() {
    const [token, setToken] = useState<string | null>(null);
    const [userEmail, setUserEmail] = useState<string>('');
    const [guestId, setGuestId] = useState<string>('');
    const [isGuest, setIsGuest] = useState(false);
    const [page, setPage] = useState<'login' | 'signup' | 'dashboard' | 'profile'>('login');
    const [darkMode, setDarkMode] = useState<boolean>(() => {
        const saved = localStorage.getItem('rag_dark_mode');
        return saved === 'true';
    });

    useEffect(() => {
        const savedToken = localStorage.getItem(STORAGE_KEY);
        const savedEmail = localStorage.getItem(STORAGE_EMAIL);
        if (savedToken && savedEmail) {
            setToken(savedToken);
            setUserEmail(savedEmail);
            setPage('dashboard');
        }

        let savedGuestId = localStorage.getItem('rag_guest_id');
        if (!savedGuestId) {
            savedGuestId = crypto.randomUUID?.() || `guest-${Math.random().toString(36).slice(2)}`;
            localStorage.setItem('rag_guest_id', savedGuestId);
        }
        setGuestId(savedGuestId);
    }, []);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', darkMode);
        localStorage.setItem('rag_dark_mode', String(darkMode));
    }, [darkMode]);

    const handleLoginSuccess = (authToken: string, email: string) => {
        localStorage.setItem(STORAGE_KEY, authToken);
        localStorage.setItem(STORAGE_EMAIL, email);
        setToken(authToken);
        setUserEmail(email);
        setIsGuest(false);
        setPage('dashboard');
    };

    const handleLogout = () => {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_EMAIL);
        setToken(null);
        setUserEmail('');
        setIsGuest(false);
        setPage('login');
    };

    const showLogin = () => setPage('login');
    const showSignup = () => setPage('signup');
    const showProfile = () => setPage('profile');
    const showDashboard = () => setPage('dashboard');
    const continueAsGuest = () => {
        const guestKey = localStorage.getItem('rag_guest_id') || crypto.randomUUID?.() || `guest-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem('rag_guest_id', guestKey);
        setGuestId(guestKey);
        setIsGuest(true);
        setUserEmail('Guest');
        setToken(null);
        setPage('dashboard');
    };

    return (
        <div>
            {token || isGuest ? (
                page === 'dashboard' ? (
                    <Dashboard
                        token={token ?? undefined}
                        guestId={guestId}
                        isGuest={isGuest}
                        userEmail={userEmail}
                        darkMode={darkMode}
                        toggleDarkMode={() => setDarkMode((value) => !value)}
                        onLogout={handleLogout}
                        onShowProfile={showProfile}
                    />
                ) : (
                    <ProfilePage
                        token={token}
                        onBack={showDashboard}
                        onLogout={handleLogout}
                    />
                )
            ) : page === 'signup' ? (
                <SignupPage onSignupSuccess={handleLoginSuccess} onSwitchToLogin={showLogin} />
            ) : (
                <LoginPage
                    onLoginSuccess={handleLoginSuccess}
                    onSwitchToSignup={showSignup}
                    onContinueAsGuest={continueAsGuest}
                />
            )}
        </div>
    );
}
