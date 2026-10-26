const http = require('http');

// 1. Authenticate to get cookies
const loginData = JSON.stringify({
    email: 'student@example.com', // wait, I don't know the exact user, but I can register one
    password: 'password123',
    name: 'Student',
    role: 'student'
});

const req = http.request({
    hostname: 'localhost',
    port: 5000,
    path: '/api/v1/auth/signup',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(loginData)
    }
}, (res) => {
    const cookies = res.headers['set-cookie'];
    if (res.statusCode !== 201 && res.statusCode !== 200) {
        let body = '';
        res.on('data', d => body += d);
        res.on('end', () => {
            console.log("Register failed:", res.statusCode, body);
            // Try login instead
            const loginReq = http.request({
                hostname: 'localhost',
                port: 5000,
                path: '/api/v1/auth/login',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(loginData)
                }
            }, (res2) => {
                let body2 = '';
                res2.on('data', d => body2 += d);
                res2.on('end', () => {
                    if (res2.statusCode !== 200) {
                        console.log("Login failed:", res2.statusCode, body2);
                    }
                    testChat(res2.headers['set-cookie']);
                });
            });
            loginReq.write(loginData);
            loginReq.end();
        });
    } else {
        testChat(cookies);
    }
});
req.write(loginData);
req.end();

function testChat(cookies) {
    if (!cookies) {
        console.error("No cookies returned!");
        return;
    }
    const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');
    console.log("Got cookies:", cookieHeader);

    // Hardcode an assignment ID that actually exists in the DB or use a lecture ID
    // 6ac781c0e3c5f93cb1253715 is an Assignment ID from the logs.
    const chatReq = http.request({
        hostname: 'localhost',
        port: 5000,
        path: '/api/v1/chat/6ac781c0e3c5f93cb1253715/stream',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Cookie': cookieHeader
        }
    }, (res) => {
        console.log(`STATUS: ${res.statusCode}`);
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
            console.log(`CHUNK: ${chunk}`);
        });
    });
    chatReq.write(JSON.stringify({ message: "Hello" }));
    chatReq.end();
}
