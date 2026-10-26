import mongoose from 'mongoose';

// passwordHash is marked `select: false`, so no ordinary query returns it. This
// matters most for `protect`, which loads the full user on every authenticated
// request and would otherwise carry the credential on req.user for the whole
// request. Opting back in takes `.select('+passwordHash')`, which only
// auth.service.js loginUser does. The same rule guards the Google tokens in
// classroomConnection.model.js.
//
// Note that this is a query projection: User.create() still returns the hash on
// the in-memory document it hands back.
const userSchema = new mongoose.Schema({ name: { type: String, required: true }, email: { type: String, required: true, unique: true }, passwordHash: { type: String, required: true, select: false }, avatar: String, streak: { type: Number, default: 0 }, lastActiveDate: { type: Date }, classroomConnected: { type: Boolean, default: false } }, { timestamps: true });

// PROG-1: Increment streak if the user's last activity was yesterday,
// reset to 1 if it was before yesterday, and do nothing if it was today.
userSchema.statics.recordActivity = async function(userId) {
    const user = await this.findById(userId);
    if (!user) return;
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!user.lastActiveDate) {
        user.streak = 1;
        user.lastActiveDate = today;
        await user.save();
        return;
    }

    const lastActive = new Date(user.lastActiveDate);
    lastActive.setHours(0, 0, 0, 0);

    const diffDays = Math.floor((today - lastActive) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1) {
        user.streak += 1;
        user.lastActiveDate = today;
        await user.save();
    } else if (diffDays > 1) {
        user.streak = 1;
        user.lastActiveDate = today;
        await user.save();
    }
};

export const User = mongoose.model('User', userSchema);
