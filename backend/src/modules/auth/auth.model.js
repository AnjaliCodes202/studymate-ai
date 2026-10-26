import mongoose from 'mongoose';

// usedAt is set when a refresh token is rotated out. A record that is *retired*
// is kept so a later replay of it can be recognised; a record that is *deleted*
// was logged out. Keeping the two distinguishable is what lets refresh token
// reuse be treated as a compromise signal rather than an ordinary 401.
const tokenSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, token: { type: String, index: true }, expiresAt: { type: Date, expires: 0 }, usedAt: Date });
export const Token = mongoose.model('Token', tokenSchema);
