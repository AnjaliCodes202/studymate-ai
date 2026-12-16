import { useState, useEffect } from 'react';

/**
 * 3D Floating & Flipping Cards Dojo
 * Inspired by the reference card animation:
 * Cards resting in 3D ground perspective that lift and flip upwards from down to up,
 * surrounded by flickering warm candlelight lanterns and golden runes.
 */
const CARDS_DATA = [
    {
        id: 'c1',
        title: 'AVL Tree Balancing',
        category: 'Computer Science',
        code: 'CS201',
        frontFormula: 'BF(v) = h_L - h_R ∈ {-1, 0, 1}',
        frontSubtitle: 'Self-Balancing Binary Search Tree Invariant',
        backTitle: 'Four Rotation Cases',
        backDetail: 'Single rotations (LL/RR) and double rotations (LR/RL) execute in strict O(1) pointer updates, guaranteeing O(log n) worst-case search height.',
        citation: 'CS201 Lecture 14 • Section 3.2',
        color: 'from-amber-500/20 via-rose-500/10 to-transparent',
        accent: 'text-amber-400',
        border: 'border-amber-500/40',
        glyph: '⚡'
    },
    {
        id: 'c2',
        title: 'Gibbs Free Energy',
        category: 'Biochemistry',
        code: 'BIO110',
        frontFormula: 'ΔG° = -RT ln K_eq',
        frontSubtitle: 'Thermodynamic Equilibrium Coupling',
        backTitle: 'Spontaneous Reaction Threshold',
        backDetail: 'Exergonic ATP hydrolysis (ΔG = -30.5 kJ/mol) directly drives endergonic cellular biosynthesis through common phosphorylated intermediates.',
        citation: 'BIO110 Chapter 8 • Bioenergetics',
        color: 'from-rose-500/20 via-pink-500/10 to-transparent',
        accent: 'text-rose-400',
        border: 'border-rose-500/40',
        glyph: '🧬'
    },
    {
        id: 'c3',
        title: 'Wave Superposition',
        category: 'Quantum Physics',
        code: 'PHY301',
        frontFormula: 'iℏ (∂Ψ/∂t) = ĤΨ',
        frontSubtitle: 'Time-Dependent Schrödinger Dynamics',
        backTitle: 'Unitary Evolution Invariant',
        backDetail: 'State vector Ψ decomposes into linear combinations of Hamiltonian eigenstates with probability conservation verified by Born rule normalization.',
        citation: 'PHY301 Lecture 9 • Operator Formalism',
        color: 'from-cyan-500/20 via-blue-500/10 to-transparent',
        accent: 'text-cyan-400',
        border: 'border-cyan-500/40',
        glyph: '⚛'
    },
    {
        id: 'c4',
        title: 'Neural Gradient Flow',
        category: 'Machine Learning',
        code: 'AI402',
        frontFormula: '∂L/∂W = (∂L/∂y) ⊙ σ\'(z) · x^T',
        frontSubtitle: 'Backpropagation & Chain Rule Contraction',
        backTitle: 'Residual Tensor Shortcut',
        backDetail: 'Skip connections preserve identity gradient pathways F(x) + x, preventing exponential gradient vanishing across 100+ layer architectures.',
        citation: 'AI402 Deep Learning • Lecture 6',
        color: 'from-lime-500/20 via-emerald-500/10 to-transparent',
        accent: 'text-lime-400',
        border: 'border-lime-500/40',
        glyph: '🧠'
    },
    {
        id: 'c5',
        title: 'Least Action Principle',
        category: 'Classical Mechanics',
        code: 'MATH220',
        frontFormula: '(d/dt)(∂L/∂q̇) - ∂L/∂q = 0',
        frontSubtitle: 'Euler-Lagrange Extremal Trajectories',
        backTitle: 'Stationary Action Path',
        backDetail: 'Physical dynamics strictly follow the extremal path minimizing the action functional S[q] = ∫ L dt, generating Newton and Maxwell relations.',
        citation: 'MATH220 Variational Calculus • Topic 4',
        color: 'from-violet-500/20 via-purple-500/10 to-transparent',
        accent: 'text-violet-400',
        border: 'border-violet-500/40',
        glyph: '📐'
    }
];

const PLATFORMS = [
    { name: 'macOS', icon: 'desktop_mac' },
    { name: 'Windows', icon: 'window' },
    { name: 'Linux', icon: 'terminal' },
    { name: 'iPhone', icon: 'smartphone' },
    { name: 'Android', icon: 'phone_android' },
    { name: 'iPad Pro', icon: 'tablet_mac' }
];

const FloatingCardsDojo = () => {
    // Track which cards are flipped upwards
    const [flippedCards, setFlippedCards] = useState({ c2: true, c4: true });
    const [activeCardId, setActiveCardId] = useState('c2');
    const [isAutoPlaying, setIsAutoPlaying] = useState(false);

    // Toggle single card flip
    const toggleCard = (id) => {
        setFlippedCards(prev => ({ ...prev, [id]: !prev[id] }));
        setActiveCardId(id);
    };

    // Flip all cards upwards from down to up
    const flipAllUp = () => {
        const allFlipped = {};
        CARDS_DATA.forEach(c => (allFlipped[c.id] = true));
        setFlippedCards(allFlipped);
    };

    // Reset cards to front
    const resetCards = () => {
        setFlippedCards({});
    };

    // Auto-cycle flipping cards sequence
    useEffect(() => {
        if (!isAutoPlaying) return;
        const interval = setInterval(() => {
            setFlippedCards(prev => {
                const keys = CARDS_DATA.map(c => c.id);
                const randomKey = keys[Math.floor(Math.random() * keys.length)];
                return { ...prev, [randomKey]: !prev[randomKey] };
            });
        }, 2200);
        return () => clearInterval(interval);
    }, [isAutoPlaying]);

    return (
        <section className="relative w-full py-20 px-4 sm:px-6 lg:px-8 overflow-hidden select-none">
            {/* Background Ambient Glows */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-gradient-to-r from-rose-500/10 via-amber-500/10 to-violet-500/10 rounded-full blur-[140px] pointer-events-none" />

            {/* Title & Section Eyebrow */}
            <div className="text-center max-w-3xl mx-auto mb-14 relative z-20">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/10 border border-amber-500/20 text-amber-500 dark:text-amber-400 mb-4">
                    <span className="material-symbols-outlined text-[15px]">style</span>
                    Tactile 3D Active Recall Engine
                </div>
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-on-surface tracking-tight">
                    A Strategic Study Experience. <br />
                    <span className="bg-gradient-to-r from-amber-400 via-rose-500 to-pink-500 bg-clip-text text-transparent">
                        Cards Flip in 3D Perspective.
                    </span>
                </h2>
                <p className="mt-3 text-xs sm:text-sm text-on-surface-variant max-w-xl mx-auto leading-relaxed">
                    Watch lecture slides, formulas, and textbook definitions decompose into tactile 3D active recall cards. Click any card to launch it upwards and reveal grounded citations.
                </p>

                {/* Interactive Action Controls */}
                <div className="flex items-center justify-center gap-2.5 mt-6">
                    <button
                        type="button"
                        onClick={flipAllUp}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 dark:text-amber-400 border border-amber-500/30 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                        <span className="material-symbols-outlined text-[16px]">flip_to_back</span>
                        <span>Flip All Up</span>
                    </button>
                    <button
                        type="button"
                        onClick={resetCards}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-surface-subtle hover:bg-surface-hover text-on-surface border border-border-subtle transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                        <span className="material-symbols-outlined text-[16px]">restart_alt</span>
                        <span>Reset Spread</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsAutoPlaying(!isAutoPlaying)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                            isAutoPlaying 
                                ? 'bg-rose-500 text-white border-rose-600 shadow-rose-500/20' 
                                : 'bg-surface-subtle hover:bg-surface-hover text-on-surface border-border-subtle'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">
                            {isAutoPlaying ? 'pause' : 'play_arrow'}
                        </span>
                        <span>{isAutoPlaying ? 'Pause Sequence' : 'Auto Sequence'}</span>
                    </button>
                </div>
            </div>

            {/* 3D DOJO STAGE WITH CANDLES & GROUND PERSPECTIVE */}
            <div className="relative max-w-6xl mx-auto min-h-[520px] flex items-center justify-center">
                
                {/* Left Warm Japanese Lantern with Flickering Candlelight */}
                <div className="hidden lg:flex flex-col items-center absolute left-0 bottom-12 z-20 pointer-events-none">
                    {/* Glowing Candle Flame */}
                    <div className="relative flex items-center justify-center mb-1">
                        <div className="w-5 h-7 bg-gradient-to-t from-amber-500 via-yellow-300 to-white rounded-full blur-[1px] animate-pulse shadow-[0_0_25px_rgba(245,158,11,0.8)]" />
                        <div className="absolute w-12 h-12 bg-amber-400/25 rounded-full blur-xl" />
                    </div>
                    {/* Lantern Frame */}
                    <div className="w-16 h-28 border border-amber-500/40 rounded-xl bg-amber-950/20 backdrop-blur-xs flex flex-col justify-between p-2 shadow-lg shadow-amber-500/10">
                        <div className="w-full h-1 bg-amber-500/40 rounded-full" />
                        <div className="flex justify-around">
                            <span className="w-0.5 h-12 bg-amber-500/30" />
                            <span className="w-0.5 h-12 bg-amber-500/30" />
                        </div>
                        <div className="w-full h-1 bg-amber-500/40 rounded-full" />
                    </div>
                    {/* Lantern Base & Candle wax */}
                    <div className="w-10 h-3 bg-amber-900/60 rounded-sm mt-1" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-500/70 mt-2 font-mono">LANTERN 01</span>
                </div>

                {/* Right Warm Japanese Lantern with Flickering Candlelight */}
                <div className="hidden lg:flex flex-col items-center absolute right-0 bottom-12 z-20 pointer-events-none">
                    <div className="relative flex items-center justify-center mb-1">
                        <div className="w-5 h-7 bg-gradient-to-t from-amber-500 via-yellow-300 to-white rounded-full blur-[1px] animate-pulse shadow-[0_0_25px_rgba(245,158,11,0.8)]" />
                        <div className="absolute w-12 h-12 bg-amber-400/25 rounded-full blur-xl" />
                    </div>
                    <div className="w-16 h-28 border border-amber-500/40 rounded-xl bg-amber-950/20 backdrop-blur-xs flex flex-col justify-between p-2 shadow-lg shadow-amber-500/10">
                        <div className="w-full h-1 bg-amber-500/40 rounded-full" />
                        <div className="flex justify-around">
                            <span className="w-0.5 h-12 bg-amber-500/30" />
                            <span className="w-0.5 h-12 bg-amber-500/30" />
                        </div>
                        <div className="w-full h-1 bg-amber-500/40 rounded-full" />
                    </div>
                    <div className="w-10 h-3 bg-amber-900/60 rounded-sm mt-1" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-500/70 mt-2 font-mono">LANTERN 02</span>
                </div>

                {/* 3D Perspective Ground Floor Plane */}
                <div 
                    className="w-full max-w-5xl py-8 flex flex-wrap justify-center gap-4 sm:gap-6 relative z-10"
                    style={{
                        perspective: '1400px',
                        transformStyle: 'preserve-3d'
                    }}
                >
                    {CARDS_DATA.map((card, idx) => {
                        const isFlipped = !!flippedCards[card.id];
                        const isActive = activeCardId === card.id;

                        // Slight fanned rotation offset
                        const rotateOffsets = [-6, -3, 0, 3, 6];
                        const currentRot = rotateOffsets[idx] || 0;

                        return (
                            <div
                                key={card.id}
                                onClick={() => toggleCard(card.id)}
                                className="relative cursor-pointer transition-all duration-700 ease-out"
                                style={{
                                    width: '210px',
                                    height: '310px',
                                    perspective: '1200px',
                                    transform: isFlipped 
                                        ? `translateY(-48px) scale(1.06) rotateZ(${currentRot * 0.5}deg)` 
                                        : `translateY(0px) rotateZ(${currentRot}deg)`,
                                    zIndex: isFlipped ? 30 : idx + 10
                                }}
                            >
                                {/* Inner 3D Flipping Card Body (Flipping from Down to Up via rotateX) */}
                                <div
                                    className="w-full h-full relative transition-transform duration-700 ease-out shadow-2xl rounded-2xl"
                                    style={{
                                        transformStyle: 'preserve-3d',
                                        transform: isFlipped ? 'rotateX(180deg)' : 'rotateX(0deg)'
                                    }}
                                >
                                    {/* FRONT FACE (Resting in ground view) */}
                                    <div
                                        className={`absolute inset-0 rounded-2xl p-5 border ${card.border} bg-gradient-to-b ${card.color} bg-surface/95 backdrop-blur-md flex flex-col justify-between overflow-hidden shadow-xl`}
                                        style={{ backfaceVisibility: 'hidden' }}
                                    >
                                        {/* Card Top Pill */}
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-on-surface-variant">
                                                {card.code}
                                            </span>
                                            <span className="text-base select-none">{card.glyph}</span>
                                        </div>

                                        {/* Card Center Formula */}
                                        <div className="text-center my-auto space-y-2">
                                            <span className={`text-[11px] font-bold uppercase tracking-wider block ${card.accent}`}>
                                                {card.category}
                                            </span>
                                            <h4 className="font-extrabold text-sm text-on-surface leading-snug">
                                                {card.title}
                                            </h4>
                                            <div className="p-2.5 rounded-xl bg-surface-subtle/90 border border-border-subtle font-mono text-[11px] font-bold text-on-surface shadow-2xs break-all">
                                                {card.frontFormula}
                                            </div>
                                            <p className="text-[10px] text-on-surface-variant leading-relaxed">
                                                {card.frontSubtitle}
                                            </p>
                                        </div>

                                        {/* Card Bottom Hint */}
                                        <div className="pt-2 border-t border-border-subtle/60 flex items-center justify-between text-[10px] font-bold text-on-surface-variant">
                                            <span>Active Recall</span>
                                            <span className="flex items-center gap-1 text-rose-500">
                                                <span>Flip Up</span>
                                                <span className="material-symbols-outlined text-[12px]">north</span>
                                            </span>
                                        </div>
                                    </div>

                                    {/* BACK FACE (Flipped upwards from down to up with solution & citation) */}
                                    <div
                                        className={`absolute inset-0 rounded-2xl p-5 border border-amber-500/60 bg-gradient-to-b from-amber-500/15 via-surface/95 to-surface/95 backdrop-blur-md flex flex-col justify-between overflow-hidden shadow-2xl`}
                                        style={{
                                            backfaceVisibility: 'hidden',
                                            transform: 'rotateX(180deg)'
                                        }}
                                    >
                                        {/* Top Badge */}
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 dark:text-amber-400 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                                Verified Solution
                                            </span>
                                            <span className="text-[10px] font-mono text-on-surface-variant">{card.code}</span>
                                        </div>

                                        {/* Back Explanation Body */}
                                        <div className="space-y-2 my-auto">
                                            <h4 className="font-extrabold text-xs text-on-surface">
                                                {card.backTitle}
                                            </h4>
                                            <p className="text-[11px] text-on-surface-variant leading-relaxed font-medium">
                                                {card.backDetail}
                                            </p>
                                            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] font-semibold text-amber-500 dark:text-amber-400">
                                                {card.citation}
                                            </div>
                                        </div>

                                        {/* Back Footer */}
                                        <div className="pt-2 border-t border-border-subtle/60 flex items-center justify-between text-[10px] font-bold text-on-surface-variant">
                                            <span className="text-lime-600 dark:text-lime-400">Zero Hallucination</span>
                                            <span className="text-rose-500 flex items-center gap-0.5">
                                                <span>Return</span>
                                                <span className="material-symbols-outlined text-[12px]">south</span>
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Platform Compatibility Bar (Directly from KAMUI reference) */}
            <div className="max-w-3xl mx-auto mt-12 pt-6 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-semibold text-on-surface-variant">
                <span className="uppercase tracking-widest text-[11px] text-on-surface font-bold">
                    Multi-Platform Grounded Synchrony
                </span>
                <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
                    {PLATFORMS.map(p => (
                        <div key={p.name} className="flex items-center gap-1.5 hover:text-rose-500 transition-colors">
                            <span className="material-symbols-outlined text-[16px]">{p.icon}</span>
                            <span className="text-[11px]">{p.name}</span>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
};

export default FloatingCardsDojo;
