const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

function generateAccountNumber() {
  // Simple unique account number generator (10 digits)
  return Math.floor(1000000000 + Math.random() * 9000000000).toString();
}

const register = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);

    const user = new User({
      username,
      email,
      password: hashedPassword,
      accountNumber: generateAccountNumber(),
      profilePic: `https://www.gravatar.com/avatar/${Buffer.from(email.trim().toLowerCase()).toString('hex')}?d=mp`
    });

    await user.save();
    res.status(201).json({ message: 'User registered successfully' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = jwt.sign({ userId: user._id }, 'your-secret-key', { expiresIn: '1h' });
    res.json({
      token,
      user: {
        id: user._id,
        username: user.username,
        balance: user.balance,
        accountNumber: user.accountNumber,
        profilePic: user.profilePic
      }
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const deposit = async (req, res) => {
  try {
    const { amount } = req.body;
    const userId = req.user.userId;
    const user = await User.findById(userId);
    user.balance += parseFloat(amount);
    await user.save();

    const transaction = new Transaction({ userId, type: 'deposit', amount, status: 'completed' });
    await transaction.save();

    res.json({ message: 'Deposit successful', balance: user.balance });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const withdraw = async (req, res) => {
  try {
    const { amount } = req.body;
    const userId = req.user.userId;
    const user = await User.findById(userId);
    if (user.balance < parseFloat(amount)) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }
    user.balance -= parseFloat(amount);
    await user.save();

    const transaction = new Transaction({ userId, type: 'withdraw', amount, status: 'completed' });
    await transaction.save();

    res.json({ message: 'Withdrawal successful', balance: user.balance });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    res.json({ user });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const updateProfile = async (req, res) => {
  try {
    const { username, profilePic } = req.body;
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (username) user.username = username;
    if (profilePic) user.profilePic = profilePic;

    await user.save();

    res.json({ message: 'Profile updated', user: { id: user._id, username: user.username, balance: user.balance, accountNumber: user.accountNumber, profilePic: user.profilePic } });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const getBalance = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    res.json({ balance: user.balance });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

module.exports = { register, login, deposit, withdraw, getBalance, getProfile, updateProfile };