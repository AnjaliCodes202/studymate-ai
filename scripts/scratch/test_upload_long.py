import requests

backend_url = "http://localhost:5000/api/videos/upload"
video_path = "C:/Users/KIIT0001/Desktop/project/Study Budy/long_lecture.mp4"

print(f"Uploading {video_path} to {backend_url}...")
with open(video_path, 'rb') as f:
    files = {'video': ('long_lecture.mp4', f, 'video/mp4')}
    data = {'title': 'Long Lecture', 'lectureId': 'long_lecture_123', 'subjectId': '507f1f77bcf86cd799439011'}
    r = requests.post(backend_url, files=files, data=data)
print(r.status_code, r.json())
