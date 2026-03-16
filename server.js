const express = require('express');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const cors = require('cors');
const http = require('http');
const socketIo = require('socket.io');
const authController = require('./controllers/authController');
const { authenticateToken } = require('./middleware/auth');

// Use global fetch if available (Node 18+); otherwise fall back to node-fetch
const fetch = global.fetch || require('node-fetch');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// MongoDB connection
// Prefer using 127.0.0.1 to avoid potential IPv6/localhost resolution issues on Windows
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ntbroker';

mongoose.set('strictQuery', false);

async function startServer() {
  try {
    await mongoose.connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    console.log('MongoDB connected');

    // Routes
    app.get('/', (req, res) => {
      res.sendFile(__dirname + '/public/index.html');
    });

    app.get('/login', (req, res) => {
      res.sendFile(__dirname + '/public/login.html');
    });

    app.get('/register', (req, res) => {
      res.sendFile(__dirname + '/public/register.html');
    });

    app.get('/contact', (req, res) => {
      res.sendFile(__dirname + '/public/contact.html');
    });

    const PORT = process.env.PORT || 3000;

    if (!server.listening) {
      server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
      });
    } else {
      console.log(`Server already listening (port ${PORT}), skipping listen call.`);
    }
  } catch (error) {
    console.error('Failed to connect to MongoDB:', error);
    process.exit(1);
  }
}

startServer();

// Authentication routes
app.post('/api/auth/register', authController.register);
app.post('/api/auth/login', authController.login);

// Protected routes
app.post('/api/deposit', authenticateToken, authController.deposit);
app.post('/api/withdraw', authenticateToken, authController.withdraw);
app.get('/api/balance', authenticateToken, authController.getBalance);

// Profile endpoints
app.get('/api/profile', authenticateToken, authController.getProfile);
app.post('/api/profile', authenticateToken, authController.updateProfile);

// Socket.io for live charts
io.on('connection', (socket) => {
  console.log('User connected');

  // Trading pairs data
  const tradingPairs = {
    forex: {
      'EUR/USD': { basePrice: 1.0850, volatility: 0.0005 },
      'GBP/USD': { basePrice: 1.2750, volatility: 0.0007 },
      'USD/JPY': { basePrice: 147.50, volatility: 0.15 },
      'USD/CHF': { basePrice: 0.9150, volatility: 0.0005 },
      'AUD/USD': { basePrice: 0.6650, volatility: 0.0006 },
      'USD/CAD': { basePrice: 1.3450, volatility: 0.0006 },
      'NZD/USD': { basePrice: 0.6150, volatility: 0.0008 }
    },
    crypto: {
      'BTC/USD': { basePrice: 45000, volatility: 150 },
      'ETH/USD': { basePrice: 2450, volatility: 25 },
      'BNB/USD': { basePrice: 315, volatility: 3 },
      'ADA/USD': { basePrice: 0.45, volatility: 0.008 },
      'SOL/USD': { basePrice: 98, volatility: 1.5 },
      'DOT/USD': { basePrice: 7.85, volatility: 0.12 }
    },
    indices: {
      'SPX': { basePrice: 4250, volatility: 15 },
      'NDX': { basePrice: 14250, volatility: 45 },
      'DJI': { basePrice: 33200, volatility: 85 },
      'FTSE': { basePrice: 7650, volatility: 20 },
      'DAX': { basePrice: 15200, volatility: 35 },
      'NIKKEI': { basePrice: 28500, volatility: 150 }
    },
    futures: {
      'GC': { basePrice: 2020, volatility: 12 }, // Gold futures
      'CL': { basePrice: 78.50, volatility: 1.2 }, // Crude Oil
      'NG': { basePrice: 2.85, volatility: 0.08 }, // Natural Gas
      'SI': { basePrice: 23.50, volatility: 0.25 }, // Silver
      'HG': { basePrice: 3.95, volatility: 0.06 }, // Copper
      'ZC': { basePrice: 475, volatility: 4 } // Corn
    },
    commodities: {
      'XAU/USD': { basePrice: 2020, volatility: 12 }, // Gold
      'XAG/USD': { basePrice: 23.50, volatility: 0.25 }, // Silver
      'WTI': { basePrice: 78.50, volatility: 1.2 }, // Oil
      'BRENT': { basePrice: 82.30, volatility: 1.1 } // Brent Oil
    }
  };

  // Time frames in seconds (sped up for demo purposes)
  const timeFrames = {
    '1m': 6,      // 6 seconds instead of 60
    '5m': 30,     // 30 seconds instead of 300
    '15m': 90,    // 90 seconds instead of 900
    '30m': 180,   // 3 minutes instead of 1800
    '1h': 360,    // 6 minutes instead of 3600
    '4h': 1440,   // 24 minutes instead of 14400
    '1d': 8640,   // ~2.4 hours instead of 86400
    '1w': 60480,  // ~16.8 hours instead of 604800
    '1M': 259200  // ~3 days instead of 2592000
  };

  // Live price adapters (fetch real market data)
  const liveMarketAdapters = {
    crypto: async (pair) => {
      // Binance uses symbols like BTCUSDT for BTC/USD
      const binancePair = pair.replace('/', '') + 'T';
      const url = `https://api.binance.com/api/v3/ticker/price?symbol=${binancePair}`;
      const resp = await fetch(url);
      const json = await resp.json();
      return parseFloat(json.price);
    },
    forex: async (pair) => {
      // Use exchangerate.host for free forex quotes
      const [base, quote] = pair.split('/');
      const url = `https://api.exchangerate.host/latest?base=${base}&symbols=${quote}`;
      const resp = await fetch(url);
      const json = await resp.json();
      return parseFloat(json.rates[quote]);
    },
    indices: async (pair) => {
      // Use Yahoo Finance quote API for index prices
      const yahooSymbols = {
        SPX: '^GSPC',
        NDX: '^NDX',
        DJI: '^DJI',
        FTSE: '^FTSE',
        DAX: '^GDAXI',
        NIKKEI: '^N225'
      };
      const symbol = yahooSymbols[pair] || pair;
      const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbol}`;
      const resp = await fetch(url);
      const json = await resp.json();
      return json.quoteResponse?.result?.[0]?.regularMarketPrice || null;
    },
    futures: async (pair) => {
      // Use Yahoo Finance for major futures
      const yahooSymbols = {
        GC: 'GC=F',
        CL: 'CL=F',
        NG: 'NG=F',
        SI: 'SI=F',
        HG: 'HG=F',
        ZC: 'ZC=F'
      };
      const symbol = yahooSymbols[pair] || pair;
      const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbol}`;
      const resp = await fetch(url);
      const json = await resp.json();
      return json.quoteResponse?.result?.[0]?.regularMarketPrice || null;
    },
    commodities: async (pair) => {
      // Use Yahoo Finance for commodity symbols
      const yahooSymbols = {
        'XAU/USD': 'GC=F',
        'XAG/USD': 'SI=F',
        WTI: 'CL=F',
        BRENT: 'BZ=F'
      };
      const symbol = yahooSymbols[pair] || pair;
      const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbol}`;
      const resp = await fetch(url);
      const json = await resp.json();
      return json.quoteResponse?.result?.[0]?.regularMarketPrice || null;
    }
  };


  // Configuration
  const USE_LIVE_MARKET = true; // Set false to force simulated data only

  // Store current prices for each pair
  let currentPrices = {};

  // Cache for live prices to reduce API calls
  let priceCache = {};
  const CACHE_DURATION = 30000; // 30 seconds cache

  // Track active candle data per pair/timeframe for clean boundaries
  const activeCandles = {};

  Object.keys(tradingPairs).forEach(category => {
    Object.keys(tradingPairs[category]).forEach(pair => {
      currentPrices[pair] = tradingPairs[category][pair].basePrice;
      activeCandles[pair] = {};
      Object.keys(timeFrames).forEach(timeFrame => {
        activeCandles[pair][timeFrame] = null;
      });
    });
  });

  // Generate OHLC data based on time frame (optionally using a live close price)
  function generateOHLCData(pair, timeFrame, liveClose = null) {
    const previousClose = currentPrices[pair];
    const volatility = getVolatilityForPair(pair);
    const timeFrameSeconds = timeFrames[timeFrame];

    // Use live close if available; otherwise simulate movement
    const open = previousClose;
    const close = liveClose !== null ? liveClose : open + (Math.random() - 0.5) * volatility * Math.sqrt(timeFrameSeconds / 60);

    // Determine high/low to envelop open/close
    const maxPrice = Math.max(open, close);
    const minPrice = Math.min(open, close);

    const range = volatility * Math.sqrt(timeFrameSeconds / 60);
    const high = maxPrice + Math.random() * range * 0.5;
    const low = minPrice - Math.random() * range * 0.5;

    const finalHigh = Math.max(high, maxPrice);
    const finalLow = Math.min(low, minPrice);

    currentPrices[pair] = close;

    const currentTime = Math.floor(Date.now() / 1000);

    return {
      time: currentTime,
      open: parseFloat(open.toFixed(getDecimalPlaces(pair))),
      high: parseFloat(finalHigh.toFixed(getDecimalPlaces(pair))),
      low: parseFloat(finalLow.toFixed(getDecimalPlaces(pair))),
      close: parseFloat(close.toFixed(getDecimalPlaces(pair))),
      pair: pair,
      timeFrame: timeFrame
    };
  }

  function getVolatilityForPair(pair) {
    for (const category of Object.values(tradingPairs)) {
      if (category[pair]) {
        return category[pair].volatility;
      }
    }
    return 1; // Default volatility
  }

  function getDecimalPlaces(pair) {
    if (pair.includes('JPY')) return 2;
    if (pair.includes('/')) {
      const parts = pair.split('/');
      if (parts[1] === 'JPY') return 2;
      return 4; // Most forex pairs
    }
    if (pair.startsWith('BTC') || pair.startsWith('ETH')) return 2;
    return 2; // Default
  }

  // Helper: fetch live price if available, fallback to null (with caching)
  async function fetchLivePrice(pair, category) {
    const cacheKey = `${category}:${pair}`;
    const now = Date.now();

    // Check cache first
    if (priceCache[cacheKey] && (now - priceCache[cacheKey].timestamp) < CACHE_DURATION) {
      return priceCache[cacheKey].price;
    }

    const adapter = liveMarketAdapters[category];
    if (!adapter) return null;

    try {
      const price = await adapter(pair);
      if (typeof price === 'number' && !Number.isNaN(price)) {
        // Cache the successful result
        priceCache[cacheKey] = { price, timestamp: now };
        return price;
      }
      return null;
    } catch (err) {
      console.log(`Failed to fetch ${pair}:`, err.message);
      return null;
    }
  }

  // Send data for all pairs and time frames at appropriate intervals
  let lastPriceUpdate = 0;
  const PRICE_UPDATE_INTERVAL = 30000; // Update live prices every 30 seconds

  setInterval(async () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const now = Date.now();

    // Update live prices periodically
    if (USE_LIVE_MARKET && (now - lastPriceUpdate) >= PRICE_UPDATE_INTERVAL) {
      lastPriceUpdate = now;

      // Fetch prices for all pairs in parallel (batched by category)
      const pricePromises = [];
      for (const category of Object.keys(tradingPairs)) {
        for (const pair of Object.keys(tradingPairs[category])) {
          pricePromises.push(fetchLivePrice(pair, category).then(price => ({ pair, category, price })));
        }
      }

      // Wait for all price fetches to complete
      const results = await Promise.allSettled(pricePromises);

      // Update current prices with fetched data
      results.forEach(result => {
        if (result.status === 'fulfilled' && result.value.price !== null) {
          const { pair, price } = result.value;
          currentPrices[pair] = price;
        }
      });
    }

    // Generate candle data for all pairs and timeframes
    for (const category of Object.keys(tradingPairs)) {
      for (const pair of Object.keys(tradingPairs[category])) {
        for (const timeFrame of Object.keys(timeFrames)) {
          const tfSeconds = timeFrames[timeFrame];
          const candleTime = Math.floor(nowSeconds / tfSeconds) * tfSeconds;

          const existingCandle = activeCandles[pair][timeFrame];

          // If we're into a new candle boundary, emit the last finished candle
          if (existingCandle && existingCandle.time !== candleTime) {
            socket.emit('priceUpdate', {
              ...existingCandle,
              category,
              symbol: pair
            });

            // Start a new candle for this timeframe
            activeCandles[pair][timeFrame] = null;
          }

          // Create or update the current candle
          let candle = activeCandles[pair][timeFrame];
          if (!candle) {
            const openPrice = currentPrices[pair];
            candle = {
              time: candleTime,
              open: parseFloat(openPrice.toFixed(getDecimalPlaces(pair))),
              high: parseFloat(openPrice.toFixed(getDecimalPlaces(pair))),
              low: parseFloat(openPrice.toFixed(getDecimalPlaces(pair))),
              close: parseFloat(openPrice.toFixed(getDecimalPlaces(pair)))
            };
            activeCandles[pair][timeFrame] = candle;
          } else {
            // Simulate small price movements within the candle
            const volatility = getVolatilityForPair(pair);
            const movement = (Math.random() - 0.5) * volatility * 0.01; // Small movements
            const newClose = candle.close + movement;

            candle.close = parseFloat(newClose.toFixed(getDecimalPlaces(pair)));
            candle.high = Math.max(candle.high, candle.close);
            candle.low = Math.min(candle.low, candle.close);
          }
        }
      }
    }
  }, 1000); // Check every second for candle updates

  socket.on('disconnect', () => {
    console.log('User disconnected');
  });

  // Heartbeat ping to keep the connection alive and detect issues quickly
  const heartbeatInterval = setInterval(() => {
    if (socket.connected) {
      socket.emit('heartbeat', { timestamp: Math.floor(Date.now() / 1000) });
    }
  }, 10000);

  socket.on('disconnect', () => {
    clearInterval(heartbeatInterval);
  });
});

