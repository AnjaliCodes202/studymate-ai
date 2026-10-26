import yt_dlp
import sys

def download_video(video_id):
    ydl_opts = {
        'format': 'worstvideo[ext=mp4]+worstaudio[ext=m4a]/worst[ext=mp4]/worst',
        'outtmpl': 'long_lecture.mp4',
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        ydl.download([f'https://www.youtube.com/watch?v={video_id}'])

if __name__ == '__main__':
    # UF8uR6Z6KLc is 15 minutes long
    download_video('UF8uR6Z6KLc')
