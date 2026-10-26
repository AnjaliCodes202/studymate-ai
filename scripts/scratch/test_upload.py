import requests

url = 'http://127.0.0.1:5000/api/videos/upload'
file_path = 'test_real.mp4'

with open(file_path, 'rb') as f:
    files = {'video': ('test_real.mp4', f, 'video/mp4')}
    data = {'title': 'Test Real Video', 'description': 'A test video for e2e validation', 'subjectId': '641111111111111111111111'}
    response = requests.post(url, files=files, data=data)

print("Status Code:", response.status_code)
print("Response:", response.text)
