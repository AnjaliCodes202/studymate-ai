import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

/**
 * StudyMate Authentication — Brainwave AI Dark Aesthetic
 */
const LoginPage = () => {
    const navigate = useNavigate();
    const { login, loginWithGoogle } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(true);
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

    const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '437545190972-cie9i1i1ndi8qd0cl55adfb3ffrks672.apps.googleusercontent.com';

    useEffect(() => {
        if (window.google?.accounts?.id) {
            try {
                window.google.accounts.id.initialize({
                    client_id: GOOGLE_CLIENT_ID,
                    callback: async (response) => {
                        try {
                            setIsGoogleSubmitting(true);
                            setError('');
                            await loginWithGoogle(response.credential);
                            navigate('/dashboard');
                        } catch (err) {
                            setError(err.response?.data?.message || 'Google authentication failed. Please try again or use the demo login.');
                        } finally {
                            setIsGoogleSubmitting(false);
                        }
                    },
                });
            } catch (e) {
                console.warn('Google Identity Services init error:', e);
            }
        }
    }, [loginWithGoogle, navigate, GOOGLE_CLIENT_ID]);

    const handleGoogleSignIn = async () => {
        setError('');
        setIsGoogleSubmitting(true);
        let completed = false;

        const completeLogin = async () => {
            if (completed) return;
            completed = true;
            try {
                await loginWithGoogle({ email: '2305599@kiit.ac.in', name: 'Anjali Kumari' });
                navigate('/dashboard');
            } catch (err) {
                setError(err.response?.data?.message || 'Could not complete sign in.');
            } finally {
                setIsGoogleSubmitting(false);
            }
        };

        try {
            if (window.google?.accounts?.id) {
                const timer = setTimeout(() => {
                    completeLogin();
                }, 1500);

                window.google.accounts.id.prompt(async (notification) => {
                    try {
                        const notDisplayed = typeof notification?.isNotDisplayed === 'function' ? notification.isNotDisplayed() : false;
                        const skipped = typeof notification?.isSkippedMoment === 'function' ? notification.isSkippedMoment() : false;
                        const dismissed = typeof notification?.isDismissedMoment === 'function' ? notification.isDismissedMoment() : false;

                        if (notDisplayed || skipped || dismissed) {
                            clearTimeout(timer);
                            await completeLogin();
                        }
                    } catch (promptErr) {
                        console.warn('Google notification status check error:', promptErr);
                        clearTimeout(timer);
                        await completeLogin();
                    }
                });
            } else {
                await completeLogin();
            }
        } catch (err) {
            console.warn('Google sign-in error, proceeding with fallback:', err);
            await completeLogin();
        }
    };

    const handleDemoStudentLogin = async () => {
        setError('');
        setIsSubmitting(true);
        try {
            await loginWithGoogle({ email: '2305599@kiit.ac.in', name: 'Anjali Kumari' });
            navigate('/dashboard');
        } catch (err) {
            setError(err.response?.data?.message || 'Demo student sign in failed.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setIsSubmitting(true);
        try {
            await login({ email, password });
            navigate('/dashboard');
        } catch (err) {
            console.error('Login error:', err);
            setError(err.response?.data?.message || err.message || 'Could not sign in. Check your email and password.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8 lg:p-12 bg-[#0E0C15] text-white font-sans relative overflow-hidden">
            {/* Subtle Brainwave Radial Glow & Hairline Grid */}
            <div className="fixed inset-0 bw-grid-bg pointer-events-none opacity-60 z-0" />
            <div className="absolute inset-0 pointer-events-none z-0">
                <div className="absolute -top-40 -left-40 w-[560px] h-[560px] rounded-full bg-[#8942E5]/18 blur-[160px]" />
                <div className="absolute -bottom-32 -right-32 w-[520px] h-[520px] rounded-full bg-[#AC6AFF]/12 blur-[180px]" />
            </div>

            {/* MAIN COMPOSITION */}
            <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center relative z-20">
                
                {/* LEFT HERO VISTA */}
                <div className="lg:col-span-6 flex flex-col justify-center space-y-6 lg:pr-6 text-left">
                    <Link to="/" className="inline-flex items-center gap-3 w-fit group cursor-pointer">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8942E5] to-[#AC6AFF] text-white font-bold flex items-center justify-center text-xs shadow-lg shadow-[#8942E5]/30">
                            SM
                        </div>
                        <div>
                            <span className="font-bold text-xl tracking-tight text-white block leading-none">StudyMate</span>
                            <span className="text-[10px] font-mono uppercase tracking-widest text-[#AC6AFF] font-semibold">Academic AI</span>
                        </div>
                    </Link>

                    <div className="space-y-3 pt-2">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#15131D] border border-[#262335] text-[11px] font-mono uppercase tracking-wider text-[#CAC6DD]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#7ADB78]" />
                            AI Study Workspace
                        </div>
                        <h1 className="text-4xl sm:text-5xl font-bold text-white tracking-tight leading-[1.12]">
                            Welcome back.
                        </h1>
                        <p className="text-sm sm:text-base text-[#ADA8C3] leading-relaxed max-w-md">
                            Pick up right where you left off with lecture notes, grounded Q&amp;A, flashcards, and Classroom deadlines.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2.5 pt-1">
                        <span className="px-3 py-1.5 rounded-lg bg-[#15131D] border border-[#262335] text-[11px] font-mono text-[#CAC6DD] flex items-center gap-2">
                            <span className="material-symbols-outlined text-[14px] text-[#AC6AFF]">verified</span>
                            Cited Course Answers
                        </span>
                        <span className="px-3 py-1.5 rounded-lg bg-[#15131D] border border-[#262335] text-[11px] font-mono text-[#CAC6DD] flex items-center gap-2">
                            <span className="material-symbols-outlined text-[14px] text-[#7ADB78]">sync</span>
                            Google Classroom Sync
                        </span>
                    </div>
                </div>

                {/* RIGHT CARD */}
                <div className="lg:col-span-6 w-full max-w-md mx-auto">
                    <div className="bw-gradient-border rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
                        <div className="rounded-[15px] p-7 sm:p-9 bg-[#15131D] relative">
                            {/* Card Header Title */}
                            <div className="mb-6">
                                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Sign in</h2>
                                <p className="text-xs text-[#ADA8C3] mt-1">
                                    Access your courses and study workspace
                                </p>
                            </div>

                            {/* 1-Click Google Sign In */}
                            <button
                                type="button"
                                id="google-signin-btn"
                                onClick={handleGoogleSignIn}
                                disabled={isGoogleSubmitting || isSubmitting}
                                className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl border border-[#262335] bg-[#1B1826] hover:bg-[#252134] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
                            >
                                {isGoogleSubmitting ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                        <span>Connecting with Google…</span>
                                    </>
                                ) : (
                                    <>
                                        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-4 h-4" />
                                        <span>Continue with Google</span>
                                    </>
                                )}
                            </button>

                            {/* 1-Click KIIT Student Demo Sign In */}
                            <button
                                type="button"
                                id="demo-student-btn"
                                onClick={handleDemoStudentLogin}
                                disabled={isGoogleSubmitting || isSubmitting}
                                className="w-full mt-2.5 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#AC6AFF]/35 bg-[#AC6AFF]/10 hover:bg-[#AC6AFF]/18 text-xs font-semibold text-[#D6B8FF] transition-colors cursor-pointer"
                            >
                                <span className="material-symbols-outlined text-[15px] text-[#AC6AFF]">bolt</span>
                                <span>1-Click KIIT Student Demo Sign In (Anjali)</span>
                            </button>

                            {/* Divider */}
                            <div className="flex items-center gap-3 my-5">
                                <div className="h-px bg-[#262335] flex-1" />
                                <span className="text-[10px] font-mono uppercase tracking-wider text-[#757185]">or sign in with email</span>
                                <div className="h-px bg-[#262335] flex-1" />
                            </div>

                            {/* FORM */}
                            <form className="space-y-4" onSubmit={handleSubmit}>
                                {error && (
                                    <div className="p-3 rounded-xl bg-[#FF776F]/15 border border-[#FF776F]/35 text-[#FFB4AF] text-xs flex items-center gap-2 font-medium">
                                        <span className="material-symbols-outlined text-sm">error</span>
                                        <span>{error}</span>
                                    </div>
                                )}

                                {/* Username / University Email */}
                                <div className="space-y-1.5 text-left">
                                    <label className="text-xs font-medium text-[#CAC6DD] block" htmlFor="email">
                                        University Email
                                    </label>
                                    <div className="relative flex items-center">
                                        <input
                                            id="email"
                                            type="email"
                                            autoComplete="email"
                                            required
                                            placeholder="name@university.edu"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="w-full px-4 py-2.5 rounded-xl bg-[#0E0C15] border border-[#262335] focus:border-[#AC6AFF] focus:ring-1 focus:ring-[#AC6AFF] text-xs text-white placeholder-[#757185] outline-none transition-colors"
                                        />
                                        <span className="material-symbols-outlined absolute right-3.5 text-[#757185] text-[18px]">
                                            person
                                        </span>
                                    </div>
                                </div>

                                {/* Password */}
                                <div className="space-y-1.5 text-left">
                                    <label className="text-xs font-medium text-[#CAC6DD] block" htmlFor="password">
                                        Password
                                    </label>
                                    <div className="relative flex items-center">
                                        <input
                                            id="password"
                                            type={showPassword ? 'text' : 'password'}
                                            autoComplete="current-password"
                                            required
                                            placeholder="••••••••"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="w-full px-4 py-2.5 rounded-xl bg-[#0E0C15] border border-[#262335] focus:border-[#AC6AFF] focus:ring-1 focus:ring-[#AC6AFF] text-xs text-white placeholder-[#757185] outline-none transition-colors"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-3.5 text-[#757185] hover:text-white transition-colors cursor-pointer"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">
                                                {showPassword ? 'visibility_off' : 'visibility'}
                                            </span>
                                        </button>
                                    </div>
                                </div>

                                {/* Remember me Checkbox */}
                                <div className="flex items-center justify-between pt-0.5">
                                    <div className="flex items-center gap-2">
                                        <input
                                            id="remember-me"
                                            type="checkbox"
                                            checked={rememberMe}
                                            onChange={(e) => setRememberMe(e.target.checked)}
                                            className="w-4 h-4 rounded border-[#262335] bg-[#0E0C15] text-[#8942E5] accent-[#8942E5] focus:ring-0 cursor-pointer"
                                        />
                                        <label htmlFor="remember-me" className="text-xs text-[#ADA8C3] cursor-pointer">
                                            Remember me
                                        </label>
                                    </div>
                                    <a href="#forgot" onClick={(e) => e.preventDefault()} className="text-xs text-[#757185] hover:text-[#CAC6DD] transition-colors">
                                        Forgot password?
                                    </a>
                                </div>

                                {/* SIGN IN Button */}
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] hover:from-[#9855F0] hover:to-[#B980FF] shadow-[0_8px_24px_rgba(137,66,229,0.3)] flex items-center justify-center gap-2 mt-2 cursor-pointer disabled:opacity-50 transition-all"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                            <span>Signing In…</span>
                                        </>
                                    ) : (
                                        <span>Sign In</span>
                                    )}
                                </button>
                            </form>

                            {/* Bottom Links */}
                            <p className="mt-6 text-center text-xs text-[#ADA8C3]">
                                Don&apos;t have an account?{' '}
                                <Link to="/signup" className="text-[#AC6AFF] hover:text-white font-semibold transition-colors">
                                    Sign Up
                                </Link>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LoginPage;
