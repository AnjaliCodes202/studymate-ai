import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import VideoPlayer from '../components/VideoPlayer';
import TranscriptViewer from '../components/TranscriptViewer';
import VideoChatSidebar from '../components/VideoChatSidebar';
import { getVideo } from '../../../services/videoApi.js';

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

    if (!videoData) return <div className="p-10 text-center">Loading Video...</div>;

    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-100px)] gap-5">
            {/* Left side: Video + Transcript */}
            <div className="flex-1 flex flex-col min-w-0 bg-surface rounded-2xl overflow-hidden border border-outline-variant shadow-sm">
                <VideoPlayer 
                    ref={playerRef} 
                    url={videoData.url} 
                    onTimeUpdate={setCurrentTime} 
                />
                <div className="px-5 py-3 border-b border-outline-variant/60 flex items-center justify-between bg-surface-container/30">
                    <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px] text-primary">subtitles</span>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface">Interactive Lecture Transcript</h4>
                    </div>
                    {videoData.transcript?.length > 0 && (
                        <span className="text-[11px] font-semibold text-primary px-2.5 py-0.5 rounded-full bg-primary/10">
                            {videoData.transcript.length} Segments
                        </span>
                    )}
                </div>
                <TranscriptViewer 
                    transcript={videoData.transcript} 
                    currentTime={currentTime} 
                    onSeek={handleSeek} 
                />
            </div>
            
            {/* Right side: Chat */}
            <div className="w-full lg:w-[420px] xl:w-[480px] flex-shrink-0 bg-surface rounded-2xl border border-outline-variant shadow-sm flex flex-col overflow-hidden">
                <VideoChatSidebar videoId={id} onSeek={handleSeek} />
            </div>
        </div>
    );
};

export default VideoPlayerRoom;
