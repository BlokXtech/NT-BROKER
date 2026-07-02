require('dotenv').config();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';

function generateAccountNumber() {
  // Simple unique account number generator (10 digits)
  return Math.floor(1000000000 + Math.random() * 9000000000).toString();
}

const register = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) return res.status(400).json({ error: 'username, email and password are required' });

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
    console.error('Register error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password are required' });

    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: '1h' });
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
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const deposit = async (req, res) => {
  try {
    const { amount } = req.body;
    const userId = req.user.userId;
    if (!amount || isNaN(amount) || parseFloat(amount) <= 0) return res.status(400).json({ error: 'Invalid amount' });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    user.balance = (user.balance || 0) + parseFloat(amount);
    await user.save();

    const transaction = new Transaction({ userId, type: 'deposit', amount: parseFloat(amount), status: 'completed' });
    await transaction.save();

    res.json({ message: 'Deposit successful', balance: user.balance });
  } catch (error) {
    console.error('Deposit error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const withdraw = async (req, res) => {
  try {
    const { amount } = req.body;
    const userId = req.user.userId;
    if (!amount || isNaN(amount) || parseFloat(amount) <= 0) return res.status(400).json({ error: 'Invalid amount' });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if ((user.balance || 0) < parseFloat(amount)) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }
    user.balance = (user.balance || 0) - parseFloat(amount);
    await user.save();

    const transaction = new Transaction({ userId, type: 'withdraw', amount: parseFloat(amount), status: 'completed' });
    await transaction.save();

    res.json({ message: 'Withdrawal successful', balance: user.balance });
  } catch (error) {
    console.error('Withdraw error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (error) {
    console.error('GetProfile error:', error);
    res.status(500).json({ error: 'Internal server error' });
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
    console.error('UpdateProfile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const getBalance = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ balance: user.balance });
  } catch (error) {
    console.error('GetBalance error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = { register, login, deposit, withdraw, getBalance, getProfile, updateProfile };