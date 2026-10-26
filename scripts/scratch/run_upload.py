import requests
import time
import json
import os

backend_url = "http://localhost:5000/api/videos/upload"
video_path_a = "C:/Users/KIIT0001/Desktop/project/Study Budy/lecture_a.mp4"

print(f"Uploading {video_path_a} to {backend_url}...")
with open(video_path_a, 'rb') as f:
    files = {'video': ('lecture_a.mp4', f, 'video/mp4')}
    data = {'title': 'Lecture A', 'lectureId': '507f1f77bcf86cd799439012', 'subjectId': '507f1f77bcf86cd799439011'}
    r_a = requests.post(backend_url, files=files, data=data)
print(r_a.status_code, r_a.json())

video_path_b = "C:/Users/KIIT0001/Desktop/project/Study Budy/lecture_b.mp4"
print(f"Uploading {video_path_b} to {backend_url}...")
with open(video_path_b, 'rb') as f:
    files = {'video': ('lecture_b.mp4', f, 'video/mp4')}
    data = {'title': 'Lecture B', 'lectureId': '507f1f77bcf86cd799439013', 'subjectId': '507f1f77bcf86cd799439011'}
    r_b = requests.post(backend_url, files=files, data=data)
print(r_b.status_code, r_b.json())
