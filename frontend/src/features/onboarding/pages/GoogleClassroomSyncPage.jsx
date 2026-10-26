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
        <div className="min-h-screen bg-surface-bright flex flex-col items-center pt-24 pb-20 px-6 relative overflow-hidden">
            {/* Top Gradient Fade */}
            <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-primary/10 to-transparent pointer-events-none"></div>

            <div className="relative z-10 flex flex-col items-center w-full">
                <h1 className="text-4xl font-bold text-on-surface text-center">Connect Google Classroom</h1>
                <p className="text-on-surface-variant mt-4 text-center">Automatically import your academic resources.</p>

                <div className="flex flex-col lg:flex-row gap-6 max-w-[1000px] mt-12 w-full">
                    {/* Left Column: Secure API Connection */}
                    <div className="flex-1 bg-white border border-outline-variant p-10 rounded-3xl shadow-sm flex flex-col items-center justify-center text-center">
                        <div className="flex items-center justify-center gap-4 mb-10">
                            {/* StudyMate Icon */}
                            <div className="w-20 h-20 bg-primary text-white rounded-2xl flex items-center justify-center shadow-lg shrink-0">
                                <span className="material-symbols-outlined text-4xl">school</span>
                            </div>
                            
                            {/* Sync Line */}
                            <div className="flex flex-col items-center w-24 hidden sm:flex shrink-0">
                                <div className="h-0.5 w-full bg-gradient-to-r from-primary to-[#1FA463] rounded-full"></div>
                                <span className="text-[9px] font-bold text-on-surface-variant tracking-[0.2em] mt-2 uppercase">Syncing</span>
                            </div>

                            {/* Google Classroom Icon */}
                            <div className="w-20 h-20 bg-white border border-outline-variant rounded-2xl flex items-center justify-center shadow-sm shrink-0">
                                <div className="w-12 h-12 bg-[#1FA463] text-white rounded-lg flex items-center justify-center border-2 border-white shadow-sm ring-1 ring-black/5">
                                    <span className="material-symbols-outlined text-[28px]">person</span>
                                </div>
                            </div>
                        </div>

                        <h3 className="text-xl font-bold">Secure API Connection</h3>
                        <p className="text-sm text-on-surface-variant mt-4 max-w-xs leading-relaxed">
                            StudyMate AI uses official Google Workspace APIs to securely access your classroom data without storing your credentials.
                        </p>
                    </div>

                    {/* Right Column: Features List */}
                    <div className="flex-1 flex flex-col gap-4">
                        {[
                            { icon: 'menu_book', title: 'Import Courses', desc: 'Gather all your subjects in one workspace.' },
                            { icon: 'assignment', title: 'Import Assignments', desc: 'Turn classroom tasks into AI-powered study sessions.' },
                            { icon: 'description', title: 'Import Lecture Materials', desc: 'Sync PDFs and docs for instant summarization.' },
                            { icon: 'sync', title: 'Sync Classroom Updates', desc: 'Keep deadlines updated automatically.' }
                        ].map((feature, idx) => (
                            <div key={idx} className="bg-white border border-outline-variant p-5 rounded-2xl flex gap-5 items-center shadow-sm">
                                <div className="p-3 bg-primary/10 text-primary rounded-xl shrink-0">
                                    <span className="material-symbols-outlined">{feature.icon}</span>
                                </div>
                                <div>
                                    <h4 className="font-bold text-sm text-on-surface">{feature.title}</h4>
                                    <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">{feature.desc}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Actions */}
                <div className="mt-14 flex flex-col items-center gap-6 w-full">
                    <button
                        onClick={startGoogleConsent}
                        disabled={isConnecting}
                        className="w-full max-w-md bg-primary text-white font-bold py-4 rounded-xl shadow-lg hover:shadow-xl hover:bg-primary/90 transition-all flex items-center justify-center gap-3 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        <span className="material-symbols-outlined">link</span>
                        {isConnecting ? 'Redirecting to Google…' : 'Connect Classroom'}
                    </button>

                    {error && (
                        <div className="w-full max-w-md flex items-start gap-3 border border-error/40 bg-error-container/10 text-error rounded-xl px-5 py-4 text-sm">
                            <span className="material-symbols-outlined text-[18px]">error</span>
                            <span>{error}</span>
                        </div>
                    )}

                    <button 
                        onClick={() => navigate('/welcome')} 
                        className="font-bold text-sm text-on-surface-variant hover:text-on-surface transition-colors"
                    >
                        Skip For Now
                    </button>

                    <div className="mt-4 flex items-center gap-2 border border-outline-variant py-2 px-5 rounded-full bg-white shadow-sm text-xs text-on-surface-variant">
                        <span className="material-symbols-outlined text-[16px]">info</span>
                        You can connect Google Classroom later from Settings.
                    </div>
                </div>
            </div>
        </div>
    );
};

export default GoogleClassroomSyncPage;
