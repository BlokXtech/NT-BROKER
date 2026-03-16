const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  balance: { type: Number, default: 0 },
  accountNumber: { type: String, required: true, unique: true },
  profilePic: { type: String, default: 'https://www.gravatar.com/avatar/?d=mp' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);