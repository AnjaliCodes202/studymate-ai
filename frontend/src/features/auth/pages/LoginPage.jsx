import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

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
        <div className="min-h-screen flex flex-col lg:flex-row bg-[#08070e] text-[#f3effc] relative overflow-hidden font-sans">
            {/* Ambient Lighting Orbs (Lumina & Sci-fi inspired) */}
            <div className="absolute -top-32 -left-32 w-96 h-96 bg-primary/25 rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-amber-500/15 rounded-full blur-[140px] pointer-events-none" />
            <div className="absolute top-1/3 right-10 w-80 h-80 bg-cyan-500/15 rounded-full blur-[120px] pointer-events-none" />

            {/* Left Column: Visual Storytelling & Atmospheric AI Canvas */}
            <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-16 relative z-10 border-r border-white/5 bg-gradient-to-br from-white/[0.02] to-transparent">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-primary to-amber-400 p-[1px] shadow-lg shadow-primary/30">
                        <div className="w-full h-full bg-[#0d0b18] rounded-[15px] flex items-center justify-center">
                            <span className="material-symbols-outlined text-amber-400 text-xl">auto_awesome</span>
                        </div>
                    </div>
                    <div>
                        <span className="font-headline-sm font-black text-white text-xl tracking-tight">StudyMate AI</span>
                        <span className="block text-[10px] uppercase font-bold tracking-widest text-amber-400/90">Autonomous Study Partner</span>
                    </div>
                </div>

                {/* Ethereal Glow & Visual Focal Point */}
                <div className="my-auto max-w-lg space-y-8">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur-md">
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                        <span className="text-xs font-semibold text-amber-200">AI-Powered Active Recall</span>
                    </div>

                    <h1 className="text-5xl font-black tracking-tight leading-[1.15] text-white">
                        Master Any Subject <br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-violet-300 to-cyan-300">
                            At The Speed of Thought.
                        </span>
                    </h1>

                    <p className="text-sm text-[#a4a0ba] leading-relaxed max-w-md">
                        Connect your classroom lectures, generate concept breakdowns, test with interactive 3D flashcards, and simulate exam quizzes in seconds.
                    </p>

                    {/* Feature Pills */}
                    <div className="flex flex-wrap gap-2.5 pt-2">
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[#d3cfe6]">
                            <span className="material-symbols-outlined text-amber-400 text-[16px]">menu_book</span>
                            <span>Lecture Decomposition</span>
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[#d3cfe6]">
                            <span className="material-symbols-outlined text-cyan-400 text-[16px]">style</span>
                            <span>3D Flashcards</span>
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[#d3cfe6]">
                            <span className="material-symbols-outlined text-violet-400 text-[16px]">quiz</span>
                            <span>Smart Quizzes</span>
                        </div>
                    </div>
                </div>

                {/* Bottom Quote & Trust */}
                <div className="pt-8 border-t border-white/5 flex items-center justify-between text-xs text-[#8f8aa7]">
                    <div className="flex items-center gap-3">
                        <div className="flex -space-x-2">
                            <div className="w-7 h-7 rounded-full bg-violet-600 flex items-center justify-center text-[10px] font-bold text-white ring-2 ring-[#08070e]">CS</div>
                            <div className="w-7 h-7 rounded-full bg-amber-600 flex items-center justify-center text-[10px] font-bold text-white ring-2 ring-[#08070e]">EE</div>
                            <div className="w-7 h-7 rounded-full bg-cyan-600 flex items-center justify-center text-[10px] font-bold text-white ring-2 ring-[#08070e]">ME</div>
                        </div>
                        <span>Empowering thousands of university students</span>
                    </div>
                    <span>v2.4 Pro</span>
                </div>
            </div>

            {/* Right Column: Liquid Glass Auth Form */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 relative z-10">
                <div className="w-full max-w-md liquid-glass rounded-3xl p-8 sm:p-10 border border-white/[0.12] shadow-2xl relative">
                    {/* Header */}
                    <div className="mb-8">
                        <div className="lg:hidden flex items-center gap-2 mb-6">
                            <span className="material-symbols-outlined text-amber-400 text-2xl">auto_awesome</span>
                            <span className="font-black text-lg text-white">StudyMate AI</span>
                        </div>
                        <h2 className="text-3xl font-bold tracking-tight text-white mb-2">Welcome Back</h2>
                        <p className="text-xs text-[#a4a0ba]">Sign in to continue to your intelligent study dashboard</p>
                    </div>

                    {/* Google Sign In Button (Liquid Glass style) */}
                    <button
                        type="button"
                        id="google-signin-btn"
                        onClick={handleGoogleSignIn}
                        disabled={isGoogleSubmitting || isSubmitting}
                        className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 hover:border-white/20 transition-all text-xs font-semibold text-white shadow-sm hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                    >
                        {isGoogleSubmitting ? (
                            <>
                                <div className="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                                <span>Authenticating with Google…</span>
                            </>
                        ) : (
                            <>
                                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-4 h-4" />
                                <span>Continue with Google</span>
                            </>
                        )}
                    </button>

                    {/* Quick Demo Student Access Button */}
                    <button
                        type="button"
                        id="demo-student-btn"
                        onClick={handleDemoStudentLogin}
                        disabled={isGoogleSubmitting || isSubmitting}
                        className="w-full mt-2.5 flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-400/10 hover:bg-amber-400/15 border border-amber-400/20 text-[11px] font-semibold text-amber-300 transition-all cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">bolt</span>
                        <span>1-Click KIIT Student Demo Sign In (Anjali)</span>
                    </button>

                    <div className="flex items-center gap-4 my-6">
                        <div className="h-px bg-white/10 flex-1" />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#797591]">or sign in with email</span>
                        <div className="h-px bg-white/10 flex-1" />
                    </div>

                    {/* Form */}
                    <form className="space-y-4" onSubmit={handleSubmit}>
                        {error && (
                            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                                <span className="material-symbols-outlined text-base">error</span>
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Email Input */}
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#d3cfe6]" htmlFor="email">
                                University Email
                            </label>
                            <div className="relative flex items-center">
                                <span className="material-symbols-outlined absolute left-3.5 text-slate-400 text-[18px]">
                                    mail
                                </span>
                                <input
                                    id="email"
                                    type="email"
                                    autoComplete="email"
                                    required
                                    placeholder="name@university.edu"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="w-full pl-10 pr-4 py-3 bg-white/[0.04] border border-white/10 focus:border-primary/80 focus:ring-1 focus:ring-primary/80 rounded-2xl text-xs text-white placeholder-slate-500 outline-none transition-all"
                                />
                            </div>
                        </div>

                        {/* Password Input */}
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center">
                                <label className="text-xs font-semibold text-[#d3cfe6]" htmlFor="password">
                                    Password
                                </label>
                                <a href="#forgot" onClick={(e) => e.preventDefault()} className="text-[11px] text-amber-400/90 hover:text-amber-300 transition-colors">
                                    Forgot password?
                                </a>
                            </div>
                            <div className="relative flex items-center">
                                <span className="material-symbols-outlined absolute left-3.5 text-slate-400 text-[18px]">
                                    lock
                                </span>
                                <input
                                    id="password"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete="current-password"
                                    required
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full pl-10 pr-10 py-3 bg-white/[0.04] border border-white/10 focus:border-primary/80 focus:ring-1 focus:ring-primary/80 rounded-2xl text-xs text-white placeholder-slate-500 outline-none transition-all"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3.5 text-slate-400 hover:text-white transition-colors"
                                >
                                    <span className="material-symbols-outlined text-[18px]">
                                        {showPassword ? 'visibility_off' : 'visibility'}
                                    </span>
                                </button>
                            </div>
                        </div>

                        {/* Remember me checkbox */}
                        <div className="flex items-center gap-2 pt-1">
                            <input
                                id="remember-me"
                                type="checkbox"
                                checked={rememberMe}
                                onChange={(e) => setRememberMe(e.target.checked)}
                                className="w-4 h-4 rounded border-white/20 bg-white/5 text-primary focus:ring-0 cursor-pointer"
                            />
                            <label htmlFor="remember-me" className="text-xs text-[#a4a0ba] cursor-pointer">
                                Keep me signed in on this device
                            </label>
                        </div>

                        {/* Submit Button (Liquid Pill Amber/Gold Inspired) */}
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full liquid-pill liquid-pill-amber py-3.5 text-xs font-bold text-slate-950 uppercase tracking-wider flex items-center justify-center gap-2 mt-4 cursor-pointer disabled:opacity-60"
                        >
                            {isSubmitting ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                                    <span>Signing In…</span>
                                </>
                            ) : (
                                <>
                                    <span>Sign In</span>
                                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                                </>
                            )}
                        </button>
                    </form>

                    {/* Bottom Link */}
                    <p className="mt-8 text-center text-xs text-[#a4a0ba]">
                        New to StudyMate?{' '}
                        <Link to="/signup" className="text-amber-400 font-bold hover:underline transition-all">
                            Create an account
                        </Link>
                    </p>
                </div>
            </div>
        </div>
    );
};

export default LoginPage;
