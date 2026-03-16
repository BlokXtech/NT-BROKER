const socket = io({
  reconnection: true,
  reconnectionAttempts: 10,
  reconnectionDelay: 2000,
  reconnectionDelayMax: 5000,
  timeout: 5000  // Add connection timeout
});

const chartContainer = document.getElementById('chart');

let chart;
let candlestickSeries;

// Authentication state
let currentUser = null;
let authToken = null;

// Trading state
let currentAssetClass = 'forex';
let currentTradingPair = 'EUR/USD';
let currentTimeFrame = '1m';
let currentPartnerMode = 'solo';
let lastPrice = null;
let priceHistory = {};

// Trading pairs data (mirroring server data)
const tradingPairs = {
  forex: {
    'EUR/USD': 'EUR/USD',
    'GBP/USD': 'GBP/USD',
    'USD/JPY': 'USD/JPY',
    'USD/CHF': 'USD/CHF',
    'AUD/USD': 'AUD/USD',
    'USD/CAD': 'USD/CAD',
    'NZD/USD': 'NZD/USD'
  },
  crypto: {
    'BTC/USD': 'BTC/USD',
    'ETH/USD': 'ETH/USD',
    'BNB/USD': 'BNB/USD',
    'ADA/USD': 'ADA/USD',
    'SOL/USD': 'SOL/USD',
    'DOT/USD': 'DOT/USD'
  },
  indices: {
    'SPX': 'SPX',
    'NDX': 'NDX',
    'DJI': 'DJI',
    'FTSE': 'FTSE',
    'DAX': 'DAX',
    'NIKKEI': 'NIKKEI'
  },
  futures: {
    'GC': 'GC',
    'CL': 'CL',
    'NG': 'NG',
    'SI': 'SI',
    'HG': 'HG',
    'ZC': 'ZC'
  },
  commodities: {
    'XAU/USD': 'XAU/USD',
    'XAG/USD': 'XAG/USD',
    'WTI': 'WTI',
    'BRENT': 'BRENT'
  }
};

// Initialize TradingView Lightweight Charts (with performance optimizations)
function initializeChart() {
  if (!chartContainer) return;

  // Show loading indicator
  chartContainer.innerHTML = '<div style="display: flex; justify-content: center; align-items: center; height: 400px; font-size: 16px; color: #666;">Loading chart...</div>';

  chart = LightweightCharts.createChart(chartContainer, {
    width: chartContainer.clientWidth,
    height: 400,
    layout: {
      backgroundColor: '#ffffff',
      textColor: '#333',
    },
    grid: {
      vertLines: {
        color: '#e1e1e1',
      },
      horzLines: {
        color: '#e1e1e1',
      },
    },
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal,
    },
    rightPriceScale: {
      borderColor: '#cccccc',
    },
    timeScale: {
      borderColor: '#cccccc',
      timeVisible: true,
      secondsVisible: false,
    },
    // Performance optimizations
    handleScroll: {
      mouseWheel: true,
      pressedMouseMove: true,
      horzTouchDrag: true,
      vertTouchDrag: true,
    },
    handleScale: {
      axisPressedMouseMove: true,
      mouseWheel: true,
      pinch: true,
    },
  });

  candlestickSeries = chart.addCandlestickSeries({
    upColor: '#26a69a',
    downColor: '#ef5350',
    borderVisible: false,
    wickUpColor: '#26a69a',
    wickDownColor: '#ef5350',
    // Performance: reduce price lines for better performance
    priceLineVisible: false,
    lastValueVisible: false,
  });

  // Initialize with current pair
  updateChartForNewPair();
}

// Initialize chart when DOM is ready and socket is connected
let chartInitialized = false;
socket.on('connect', () => {
  console.log('Socket connected');
  setConnectionStatus('Connected');

  // Initialize chart only once when socket connects
  if (!chartInitialized && chartContainer) {
    initializeChart();
    chartInitialized = true;
  }
});

// Asset class selection
document.getElementById('assetClassSelect').addEventListener('change', (e) => {
  currentAssetClass = e.target.value;
  updateTradingPairOptions();
  // Set first pair as current
  const pairs = Object.keys(tradingPairs[currentAssetClass]);
  if (pairs.length > 0) {
    currentTradingPair = pairs[0];
    document.getElementById('tradingPairSelect').value = currentTradingPair;
    updateChartForNewPair();
  }
});

// Trading pair selection
document.getElementById('tradingPairSelect').addEventListener('change', (e) => {
  currentTradingPair = e.target.value;
  updateChartForNewPair();
});

// Time frame selection
document.getElementById('timeFrameSelect').addEventListener('change', (e) => {
  currentTimeFrame = e.target.value;
  updateChartForNewPair();
});

// Partner mode selection
document.getElementById('partnerMode').addEventListener('change', (e) => {
  currentPartnerMode = e.target.value;
  if (currentPartnerMode === 'partner') {
    alert('Partner trading mode activated! You can now trade with connected partners.');
  } else {
    alert('Switched to solo trading mode.');
  }
});

function updateTradingPairOptions() {
  const pairSelect = document.getElementById('tradingPairSelect');
  pairSelect.innerHTML = '';

  Object.keys(tradingPairs[currentAssetClass]).forEach(pair => {
    const option = document.createElement('option');
    option.value = pair;
    option.textContent = pair;
    pairSelect.appendChild(option);
  });
}

function updateChartForNewPair() {
  // Clear existing data
  candlestickSeries.setData([]);

  // Load historical data for the selected pair and timeframe if available
  const key = `${currentTradingPair}_${currentTimeFrame}`;
  if (priceHistory[key] && priceHistory[key].length > 0) {
    candlestickSeries.setData(priceHistory[key]);
  }

  updatePriceDisplay();
}

function updatePriceDisplay() {
  const key = `${currentTradingPair}_${currentTimeFrame}`;
  if (priceHistory[key] && priceHistory[key].length > 0) {
    const latestData = priceHistory[key][priceHistory[key].length - 1];
    const currentPrice = latestData.close;

    document.getElementById('currentPrice').textContent = `${currentTradingPair}: ${currentPrice.toFixed(getDecimalPlaces(currentTradingPair))}`;

    if (lastPrice !== null) {
      const change = currentPrice - lastPrice;
      const changePercent = (change / lastPrice) * 100;
      const changeElement = document.getElementById('priceChange');

      changeElement.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(getDecimalPlaces(currentTradingPair))} (${changePercent >= 0 ? '+' : ''}${changePercent.toFixed(2)}%)`;
      changeElement.className = `price-change ${change >= 0 ? 'positive' : 'negative'}`;
    }

    lastPrice = currentPrice;
  }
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

// Profile page helpers
async function loadProfilePage() {
  const token = localStorage.getItem('token');
  if (!token) {
    // Redirect to home page if not logged in
    window.location.href = 'index.html';
    return;
  }

  try {
    const response = await fetch('/api/profile', {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!response.ok) {
      // If token is invalid, redirect to login
      localStorage.removeItem('token');
      window.location.href = 'index.html';
      return;
    }

    const { user } = await response.json();

    document.getElementById('profileUsername')?.textContent = user.username;
    document.getElementById('profileAccount')?.textContent = user.accountNumber;
    document.getElementById('profileBalance')?.textContent = user.balance.toFixed(2);
    document.getElementById('profilePic')?.setAttribute('src', user.profilePic);

    const usernameInput = document.getElementById('usernameInput');
    const profilePicInput = document.getElementById('profilePicInput');

    if (usernameInput) usernameInput.value = user.username;
    if (profilePicInput) profilePicInput.value = user.profilePic;
  } catch (error) {
    console.error('Error loading profile:', error);
    // On error, redirect to home
    window.location.href = 'index.html';
  }
}

function setupProfileForm() {
  const profileForm = document.getElementById('profileForm');
  if (!profileForm) return;

  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const token = localStorage.getItem('token');
    if (!token) return;

    const username = document.getElementById('usernameInput')?.value;
    const profilePic = document.getElementById('profilePicInput')?.value;

    try {
      const response = await fetch('/api/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ username, profilePic })
      });

      const result = await response.json();
      const messageBox = document.getElementById('profileMessage');

      if (response.ok) {
        messageBox.textContent = 'Profile updated successfully.';
        messageBox.style.color = '#28a745';
        loadUserData();
        loadProfilePage();
      } else {
        messageBox.textContent = result.error || 'Unable to update profile.';
        messageBox.style.color = '#dc3545';
      }
    } catch (err) {
      console.error('Profile update error:', err);
    }
  });
}

// Authentication functions
function updateAuthUI() {
  const authLinks = document.getElementById('auth-links');
  const userInfo = document.getElementById('user-info');
  const userBalance = document.getElementById('user-balance');

  if (currentUser && authToken) {
    authLinks.style.display = 'none';
    userInfo.style.display = 'block';
    userBalance.textContent = `Balance: $${currentUser.balance.toFixed(2)}`;
  } else {
    authLinks.style.display = 'block';
    userInfo.style.display = 'none';
  }
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  currentUser = null;
  authToken = null;
  updateAuthUI();
  // Redirect to home page
  window.location.reload();
}

async function loadUserData() {
  const token = localStorage.getItem('token');
  const userData = localStorage.getItem('user');

  if (token && userData) {
    try {
      authToken = token;
      currentUser = JSON.parse(userData);

      // Verify token and get fresh balance
      const response = await fetch('/api/balance', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        currentUser.balance = data.balance;
        localStorage.setItem('user', JSON.stringify(currentUser));
      } else {
        // Token invalid, logout
        logout();
        return;
      }
    } catch (error) {
      console.error('Error loading user data:', error);
      logout();
      return;
    }
  }

  updateAuthUI();
}

// Initialize authentication on page load
document.addEventListener('DOMContentLoaded', async () => {
  // Check if current page requires authentication (synchronous check first)
  const currentPath = window.location.pathname;
  const protectedPages = ['/deposit.html', '/withdraw.html', '/profile.html'];
  const isProtected = protectedPages.some(page => currentPath.endsWith(page));
  const storedToken = localStorage.getItem('token');

  if (isProtected && !storedToken) {
    window.location.href = 'index.html';
    return;
  }

  // Load user data if we have a token
  if (storedToken) {
    await loadUserData();
  }

  // Show main content after authentication check
  const mainElement = document.querySelector('main');
  if (mainElement) {
    mainElement.style.display = 'block';
  }

  // Continue with page initialization...

  // Initialize trading pair options
  updateTradingPairOptions();

  // Load profile page if present
  loadProfilePage();
  setupProfileForm();

  // Logout button event
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', logout);
  }
});

function setConnectionStatus(status) {
  const badge = document.getElementById('connection-status');
  if (!badge) return;

  badge.textContent = status;
  badge.classList.remove('connected', 'reconnecting', 'offline');

  if (status === 'Connected') {
    badge.classList.add('connected');
  } else if (status === 'Reconnecting') {
    badge.classList.add('reconnecting');
  } else if (status === 'Offline') {
    badge.classList.add('offline');
  }
}

// Socket connection events (heartbeat + reconnection)
socket.on('connect', () => {
  console.log('Socket connected successfully');
  setConnectionStatus('Connected');

  // Initialize chart only once when socket connects
  if (!chartInitialized && chartContainer) {
    initializeChart();
    chartInitialized = true;
  }
});

socket.on('connect_error', (error) => {
  console.error('Socket connection error:', error);
  setConnectionStatus('Connection Error');
});

socket.on('disconnect', (reason) => {
  console.warn('Socket disconnected:', reason);
  setConnectionStatus('Offline');
});

socket.on('reconnect_attempt', (attempt) => {
  console.log('Reconnecting attempt', attempt);
  setConnectionStatus('Reconnecting');
});

socket.on('reconnect_failed', () => {
  console.error('Reconnection failed. Please refresh the page.');
  setConnectionStatus('Offline');
});

socket.on('heartbeat', (data) => {
  // Optionally use this to show connection health
  // console.log('Heartbeat', data);
});

// Listen for price updates
socket.on('priceUpdate', (data) => {
  // Only process data for the currently selected pair and timeframe
  if (data.symbol === currentTradingPair && data.timeFrame === currentTimeFrame) {
    // Format data for TradingView
    const chartData = {
      time: data.time,
      open: data.open,
      high: data.high,
      low: data.low,
      close: data.close
    };

    candlestickSeries.update(chartData);

    // Store in history
    const key = `${data.symbol}_${data.timeFrame}`;
    if (!priceHistory[key]) {
      priceHistory[key] = [];
    }
    priceHistory[key].push(chartData);

    // Keep only last 100 data points per pair/timeframe
    if (priceHistory[key].length > 100) {
      priceHistory[key] = priceHistory[key].slice(-100);
    }

    updatePriceDisplay();
  } else {
    // Store data for other pairs/timeframes for when user switches
    const key = `${data.symbol}_${data.timeFrame}`;
    if (!priceHistory[key]) {
      priceHistory[key] = [];
    }

    const chartData = {
      time: data.time,
      open: data.open,
      high: data.high,
      low: data.low,
      close: data.close
    };

    priceHistory[key].push(chartData);

    if (priceHistory[key].length > 100) {
      priceHistory[key] = priceHistory[key].slice(-100);
    }
  }
});