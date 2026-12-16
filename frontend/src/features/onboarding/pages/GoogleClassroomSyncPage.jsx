import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getClassroomAuthUrl } from '../../../services/classroomApi';

const GoogleClassroomSyncPage = () => {
    const navigate = useNavigate();
    const [isConnecting, setIsConnecting] = useState(false);
    const [error, setError] = useState(null);

    // Google's consent screen must be shown to the user, so this leaves the app
    // entirely rather than fetching in the background.
    const startGoogleConsent = async () => {
        setIsConnecting(true);
        setError(null);
        try {
            window.location.href = await getClassroomAuthUrl();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message
                || 'Could not start the Google connection. Please try again.'
            );
            setIsConnecting(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#0E0C15] text-white flex flex-col items-center pt-14 sm:pt-20 pb-20 px-6 relative overflow-hidden">
            <div className="fixed inset-0 bw-grid-bg pointer-events-none opacity-60 z-0" />
            <div className="absolute -top-40 left-1/4 w-[500px] h-[500px] rounded-full bg-[#8942E5]/15 blur-[160px] pointer-events-none z-0" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-5xl">
                <div className="flex items-center gap-3 mb-6">
                    <button
                        type="button"
                        onClick={() => navigate('/')}
                        className="text-xs font-medium text-[#CAC6DD] hover:text-white px-3.5 py-1.5 rounded-xl border border-[#262335] bg-[#15131D] hover:bg-[#1B1826] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[15px]">home</span>
                        <span>View Landing Page Intro</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/dashboard')}
                        className="text-xs font-medium text-[#CAC6DD] hover:text-white px-3.5 py-1.5 rounded-xl border border-[#262335] bg-[#15131D] hover:bg-[#1B1826] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                        <span>Skip to Dashboard</span>
                        <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                    </button>
                </div>

                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-mono font-semibold uppercase tracking-wider bg-[#15131D] border border-[#262335] text-[#D6B8FF] mb-4">
                    <span className="material-symbols-outlined text-[14px] text-[#AC6AFF]">sync</span>
                    Curriculum Integration
                </div>
                <h1 className="text-3xl sm:text-4xl font-bold text-white text-center tracking-tight">
                    Connect <span className="bg-gradient-to-r from-[#AC6AFF] to-[#7ADB78] bg-clip-text text-transparent">Google Classroom</span>
                </h1>
                <p className="text-[#ADA8C3] mt-2 text-xs sm:text-sm text-center max-w-md">
                    Automatically synchronize your courses, assignments, and lecture materials.
                </p>

                <div className="flex flex-col lg:flex-row gap-6 mt-10 w-full">
                    {/* Left Column: Secure API Connection */}
                    <div className="flex-1 rounded-2xl bg-[#15131D] border border-[#262335] p-8 sm:p-10 flex flex-col items-center justify-center text-center">
                        <div className="flex items-center justify-center gap-4 mb-8">
                            <div className="w-16 h-16 bg-gradient-to-br from-[#8942E5] to-[#AC6AFF] text-white rounded-2xl flex items-center justify-center shadow-lg shadow-[#8942E5]/25 shrink-0 font-bold text-lg">
                                SM
                            </div>
                            
                            <div className="flex flex-col items-center w-20 hidden sm:flex shrink-0">
                                <div className="h-0.5 w-full bg-gradient-to-r from-[#AC6AFF] to-[#7ADB78] rounded-full"></div>
                                <span className="text-[9px] font-mono font-semibold text-[#AC6AFF] tracking-[0.2em] mt-2 uppercase">Syncing</span>
                            </div>

                            <div className="w-16 h-16 bg-[#1B1826] border border-[#262335] rounded-2xl flex items-center justify-center shrink-0">
                                <div className="w-10 h-10 bg-[#1FA463] text-white rounded-xl flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[24px]">school</span>
                                </div>
                            </div>
                        </div>

                        <h3 className="text-lg font-bold text-white">Secure Official API Connection</h3>
                        <p className="text-xs text-[#ADA8C3] mt-3 max-w-xs leading-relaxed">
                            StudyMate AI uses official Google Workspace APIs with read-only access to securely sync courses without storing your login credentials.
                        </p>
                    </div>

                    {/* Right Column: Features List */}
                    <div className="flex-1 flex flex-col gap-3">
                        {[
                            { icon: 'menu_book', title: 'Import Courses', desc: 'Gather all your registered subjects into your semester view.' },
                            { icon: 'assignment', title: 'Import Coursework & Tasks', desc: 'Convert classroom assignments into structured study plans.' },
                            { icon: 'description', title: 'Import Lecture Notes', desc: 'Sync PDFs and documents for instant active recall flashcards.' },
                            { icon: 'sync', title: 'Real-time Deadline Sync', desc: 'Keep upcoming deadlines synced with your dashboard calendar.' }
                        ].map((feature, idx) => (
                            <div key={idx} className="rounded-2xl bg-[#15131D] border border-[#262335] p-4 sm:p-5 flex gap-4 items-center">
                                <div className="p-2.5 bg-[#AC6AFF]/12 text-[#AC6AFF] rounded-xl shrink-0">
                                    <span className="material-symbols-outlined text-[20px]">{feature.icon}</span>
                                </div>
                                <div>
                                    <h4 className="font-semibold text-xs sm:text-sm text-white">{feature.title}</h4>
                                    <p className="text-[11px] sm:text-xs text-[#ADA8C3] mt-0.5 leading-relaxed">{feature.desc}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Actions */}
                <div className="mt-10 flex flex-col items-center gap-4 w-full">
                    <button
                        onClick={startGoogleConsent}
                        disabled={isConnecting}
                        className="w-full max-w-md bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] hover:from-[#9855F0] hover:to-[#B980FF] text-white font-bold py-3.5 rounded-xl shadow-lg shadow-[#8942E5]/25 transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-sm"
                    >
                        <span className="material-symbols-outlined text-[20px]">link</span>
                        <span>{isConnecting ? 'Redirecting to Google…' : 'Connect Google Classroom'}</span>
                    </button>

                    {error && (
                        <div className="w-full max-w-md flex items-start gap-2.5 border border-[#FF776F]/40 bg-[#FF776F]/15 text-[#FFB4AF] rounded-xl px-4 py-3 text-xs">
                            <span className="material-symbols-outlined text-[18px]">error</span>
                            <span>{error}</span>
                        </div>
                    )}

                    <button 
                        onClick={() => navigate('/welcome')} 
                        className="text-xs font-semibold text-[#ADA8C3] hover:text-white transition-colors cursor-pointer py-1"
                    >
                        Skip For Now
                    </button>

                    <div className="mt-2 flex items-center gap-2 border border-[#262335] py-1.5 px-4 rounded-full bg-[#15131D] text-[11px] text-[#ADA8C3]">
                        <span className="material-symbols-outlined text-[15px] text-[#AC6AFF]">info</span>
                        You can connect Google Classroom anytime from Settings.
                    </div>
                </div>
            </div>
        </div>
    );
};

export default GoogleClassroomSyncPage;
