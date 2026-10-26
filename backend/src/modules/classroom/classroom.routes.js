import { Router } from 'express';
import { protect } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as classroomController from './classroom.controller.js';
import { oauthCallbackSchema, startSyncSchema, syncHistorySchema } from './classroom.validator.js';

const router = Router();

// Every route in this module requires an authenticated user. The callback is no
// exception: Google redirects the browser here as a top-level navigation, which
// carries the session cookie, and the controller checks it against the state.
router.use(protect);

router.get('/auth-url', classroomController.getAuthUrl);
router.get('/callback', validate(oauthCallbackSchema), classroomController.handleCallback);
router.get('/status', classroomController.getStatus);
router.delete('/disconnect', classroomController.disconnect);

router.get('/courses', classroomController.getCourses);
router.post('/sync', validate(startSyncSchema), classroomController.startSync);
router.get('/sync/status', classroomController.getSyncStatus);
router.get('/sync/history', validate(syncHistorySchema), classroomController.getSyncHistory);

export default router;
