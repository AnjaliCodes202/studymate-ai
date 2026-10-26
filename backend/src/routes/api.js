const express = require('express');
const router = express.Router();

// Placeholder APIs

router.post('/auth/login', (req, res) => {
    res.json({ message: 'Login placeholder', token: 'mock-jwt-token' });
});

router.post('/auth/signup', (req, res) => {
    res.json({ message: 'Signup placeholder', token: 'mock-jwt-token' });
});

router.get('/subjects', (req, res) => {
    res.json({ message: 'Subjects placeholder' });
});

router.get('/lectures', (req, res) => {
    res.json({ message: 'Lectures placeholder' });
});

router.post('/upload', (req, res) => {
    res.json({ message: 'Upload placeholder' });
});

router.get('/assignments', (req, res) => {
    res.json({ message: 'Assignments placeholder' });
});

router.get('/videos', (req, res) => {
    res.json({ message: 'Videos placeholder' });
});

module.exports = router;
