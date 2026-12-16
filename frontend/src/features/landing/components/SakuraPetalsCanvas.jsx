import { useEffect, useRef } from 'react';

/**
 * High-performance 60fps Sakura Petal Canvas Animation
 * Renders crisp, non-blurry translucent cherry blossom petals drifting with realistic wind sway and rotation.
 */
const SakuraPetalsCanvas = ({ className = '', petalCount = 28 }) => {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let animationFrameId;
        let width = (canvas.width = window.innerWidth);
        let height = (canvas.height = window.innerHeight);

        const handleResize = () => {
            if (!canvas) return;
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
        };

        window.addEventListener('resize', handleResize);

        // Precompute petal particles
        const petals = Array.from({ length: petalCount }, () => ({
            x: Math.random() * width,
            y: Math.random() * height - height,
            size: Math.random() * 8 + 6,
            speedX: Math.random() * 1.2 - 0.2,
            speedY: Math.random() * 1.4 + 0.8,
            rotation: Math.random() * Math.PI * 2,
            rotationSpeed: (Math.random() - 0.5) * 0.03,
            swingAngle: Math.random() * Math.PI * 2,
            swingSpeed: Math.random() * 0.02 + 0.01,
            opacity: Math.random() * 0.45 + 0.35,
            color: Math.random() > 0.4 ? 'rgba(255, 140, 180, ' : 'rgba(255, 182, 193, '
        }));

        let isRunning = true;

        const render = () => {
            if (!isRunning) return;
            ctx.clearRect(0, 0, width, height);

            for (let i = 0; i < petals.length; i++) {
                const p = petals[i];

                p.swingAngle += p.swingSpeed;
                p.x += p.speedX + Math.sin(p.swingAngle) * 0.8;
                p.y += p.speedY;
                p.rotation += p.rotationSpeed;

                // Reset when off-screen
                if (p.y > height + 20) {
                    p.y = -20;
                    p.x = Math.random() * width;
                }
                if (p.x > width + 20) {
                    p.x = -20;
                } else if (p.x < -20) {
                    p.x = width + 20;
                }

                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rotation);
                ctx.scale(Math.cos(p.swingAngle * 0.5), 1);

                // Draw high-resolution stylized petal shape
                ctx.beginPath();
                ctx.moveTo(0, -p.size);
                ctx.bezierCurveTo(p.size * 0.8, -p.size * 0.8, p.size * 0.8, p.size * 0.4, 0, p.size);
                ctx.bezierCurveTo(-p.size * 0.8, p.size * 0.4, -p.size * 0.8, -p.size * 0.8, 0, -p.size);
                ctx.fillStyle = `${p.color}${p.opacity})`;
                ctx.fill();

                // Subtle petal vein highlight
                ctx.beginPath();
                ctx.moveTo(0, -p.size * 0.7);
                ctx.lineTo(0, p.size * 0.7);
                ctx.strokeStyle = `rgba(255, 255, 255, ${p.opacity * 0.6})`;
                ctx.lineWidth = 0.75;
                ctx.stroke();

                ctx.restore();
            }

            animationFrameId = requestAnimationFrame(render);
        };

        render();

        return () => {
            isRunning = false;
            cancelAnimationFrame(animationFrameId);
            window.removeEventListener('resize', handleResize);
        };
    }, [petalCount]);

    return (
        <canvas
            ref={canvasRef}
            className={`pointer-events-none fixed inset-0 z-10 ${className}`}
            style={{ width: '100%', height: '100%' }}
        />
    );
};

export default SakuraPetalsCanvas;
