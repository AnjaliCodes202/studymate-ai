import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import VideoPlayer from '../components/VideoPlayer';
import TranscriptViewer from '../components/TranscriptViewer';
import VideoChatSidebar from '../components/VideoChatSidebar';
import { getVideo, updateVideoTranscript } from '../../../services/videoApi.js';

const VideoPlayerRoom = () => {
    const { id } = useParams();
    const [videoData, setVideoData] = useState(null);
    const [currentTime, setCurrentTime] = useState(0);
    const playerRef = useRef(null);

    useEffect(() => {
        const fetchVideo = async () => {
            try {
                const data = await getVideo(id);
                setVideoData(data);
            } catch (err) {
                console.error("Failed to fetch video", err);
            }
        };
        fetchVideo();
    }, [id]);

    const handleSeek = (time) => {
        if (playerRef.current) {
            playerRef.current.seekTo(time);
        }
    };

    const handleSaveTranscript = async (segments) => {
        const updated = await updateVideoTranscript(id, segments);
        setVideoData(updated);
    };

    if (!videoData) return (
        <div className="p-16 text-center text-xs text-on-surface-variant flex items-center justify-center gap-2">
            <div className="w-5 h-5 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
            <span className="font-medium">Loading Lecture Recording…</span>
        </div>
    );

    return (
        <div className="space-y-4">
            {/* Header Breadcrumbs */}
            <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                <div className="flex items-center gap-2 text-xs font-medium text-on-surface-variant">
                    <Link to="/videos" className="hover:text-rose-500 transition-colors flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">arrow_back</span>
                        <span>Video Library</span>
                    </Link>
                    <span>/</span>
                    <span className="text-on-surface font-semibold truncate max-w-sm">{videoData.title || 'Lecture Stream'}</span>
                </div>
                {videoData.duration && (
                    <span className="text-xs font-semibold text-on-surface-variant px-2.5 py-0.5 rounded-full bg-surface-subtle border border-border-subtle">
                        {videoData.duration}
                    </span>
                )}
            </div>

            <div className="flex flex-col lg:flex-row h-[calc(100vh-140px)] gap-5">
                {/* Left side: Video + Transcript */}
                <div className="flex-1 flex flex-col min-w-0 anime-hud-card p-0 overflow-hidden">
                    <VideoPlayer 
                        ref={playerRef} 
                        url={videoData.url} 
                        onTimeUpdate={setCurrentTime} 
                    />
                    <div className="px-5 py-3 border-y border-border-subtle flex items-center justify-between bg-surface-subtle">
                        <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[17px] text-rose-500">subtitles</span>
                            <h4 className="text-xs uppercase tracking-wider text-on-surface font-bold">Interactive Lecture Transcript</h4>
                        </div>
                        {videoData.transcript?.length > 0 && (
                            <span className="text-[10px] font-bold text-rose-500 dark:text-rose-400 px-2.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20">
                                {videoData.transcript.length} Segments
                            </span>
                        )}
                    </div>
                    <TranscriptViewer 
                        transcript={videoData.transcript} 
                        currentTime={currentTime} 
                        onSeek={handleSeek}
                        onSaveTranscript={handleSaveTranscript}
                    />
                </div>
                
                {/* Right side: Chat */}
                <div className="w-full lg:w-[400px] xl:w-[440px] flex-shrink-0 anime-hud-card p-0 flex flex-col overflow-hidden">
                    <VideoChatSidebar videoId={id} onSeek={handleSeek} />
                </div>
            </div>
        </div>
    );
};

export default VideoPlayerRoom;
