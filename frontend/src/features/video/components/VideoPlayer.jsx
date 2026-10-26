import { forwardRef, useImperativeHandle, useRef } from 'react';
import { resolveUploadUrl } from '../../../services/apiConfig.js';

const VideoPlayer = forwardRef(({ url, onTimeUpdate }, ref) => {
    const videoRef = useRef(null);

    useImperativeHandle(ref, () => ({
        seekTo: (timeInSeconds) => {
            if (videoRef.current) {
                videoRef.current.currentTime = timeInSeconds;
                videoRef.current.play();
            }
        }
    }));

    const handleTimeUpdate = () => {
        if (videoRef.current && onTimeUpdate) {
            onTimeUpdate(videoRef.current.currentTime);
        }
    };

    const isYoutube = Boolean(url && (url.includes('youtube.com') || url.includes('youtu.be')));

    const getYouTubeEmbedUrl = (rawUrl) => {
        try {
            if (rawUrl.includes('youtu.be/')) {
                const id = rawUrl.split('youtu.be/')[1]?.split('?')[0];
                return `https://www.youtube.com/embed/${id}?enablejsapi=1`;
            }
            const parsed = new URL(rawUrl);
            const id = parsed.searchParams.get('v');
            return id ? `https://www.youtube.com/embed/${id}?enablejsapi=1` : rawUrl;
        } catch {
            return rawUrl;
        }
    };

    // FE-4: a stored video path is `/uploads/<filename>`, served by the gateway
    // OUTSIDE the `/api` prefix (SEC-2), so it resolves against the backend
    // origin rather than the API base.
    const fullUrl = isYoutube ? url : resolveUploadUrl(url);

    return (
        <div className="w-full bg-black aspect-video relative flex-shrink-0">
            {isYoutube ? (
                <iframe
                    className="w-full h-full border-0"
                    src={getYouTubeEmbedUrl(url)}
                    title="Video player"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                />
            ) : (
                <video 
                    ref={videoRef}
                    className="w-full h-full object-contain"
                    src={fullUrl}
                    controls
                    onTimeUpdate={handleTimeUpdate}
                />
            )}
        </div>
    );
});

export default VideoPlayer;

