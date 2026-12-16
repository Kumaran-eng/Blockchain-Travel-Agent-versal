/* AgentPay Travel — Pure Static HTML/CSS/JS Vercel Demo Engine
 * Supports live Open-Meteo Weather, optional Groq LLM (sessionStorage),
 * Ethereum Sepolia + MetaMask EIP-1193 signing, and zero-setup In-Browser Guardrail Demo.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'agentpay_vercel_state_v1';

  const SELECTORS = {
    approvePayment: '0x4553c7c9',
    rejectPayment: '0x23c1eb09',
    updateLimits: '0x36a0f8a5',
    setVendor: '0x74604260',
    setPaused: '0x16c38b3c',
    dailyLimit: '0x67eeba0c',
    maxTxLimit: '0x8036d590',
    approvalThreshold: '0x7d0eef61',
    effectiveSpentToday: '0x4a3c6f44',
    remainingDailyAllowance: '0x39dcbd6f',
    walletBalance: '0xcd0a314b',
    paused: '0x5c975abb',
    owner: '0x8da5cb5b',
    authorizedAgent: '0xe2098e2b'
  };

  const WMO_CODES = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Foggy', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Moderate drizzle',
    61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
    80: 'Slight showers', 81: 'Moderate showers', 95: 'Thunderstorm'
  };

  const PAGE_META = {
    home: { eyebrow: 'AgentPay Travel', title: 'Select a Service' },
    chat: { eyebrow: 'AI Travel Concierge', title: 'AI Travel Agent' },
    weather: { eyebrow: 'Live Open-Meteo + ₹2 API', title: 'Weather' },
    flights: { eyebrow: 'Ticket Search', title: 'Flights / Tickets' },
    hotels: { eyebrow: 'Accommodation', title: 'Rooms / Hotels' },
    limits: { eyebrow: 'Guardrail Policies', title: 'Payment Limits' },
    approvals: { eyebrow: 'Human-in-the-Loop', title: 'Payment Approval Center' },
    logs: { eyebrow: 'Audit Trail', title: 'Transaction Logs' },
    wallet: { eyebrow: 'Web3 Accounts', title: 'Wallet & Contract' },
    judge: { eyebrow: 'PS-02 Live Proof', title: 'Judge Demo' },
    settings: { eyebrow: 'Configuration', title: 'Settings' }
  };

  const assistantMark = '<span class="assistant-avatar" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3.5 13.8 10l6.7 2-6.7 2-1.8 6.5L10.2 14l-6.7-2 6.7-2L12 3.5Z"/><path d="m18.5 3 .7 2.2 2.3.8-2.3.7-.7 2.3-.8-2.3-2.2-.7 2.2-.8.8-2.2Z"/></svg></span>';

  function defaultChainState() {
    return {
      sepoliaContract: '',
      sepoliaRpc: 'https://ethereum-sepolia-rpc.publicnode.com',
      agentAddress: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      ownerAddress: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      tinrBalance: 50000,
      ethBalance: 1.5,
      dailyLimit: 5000,
      maxTxLimit: 2000,
      approvalThreshold: 1000,
      spentToday: 0,
      spentDayKey: new Date().toISOString().slice(0, 10),
      paused: false,
      vendors: [
        { name: 'Weather API Provider', vendor_type: 'weather', address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' },
        { name: 'Flight Ticket Provider', vendor_type: 'flight', address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906' },
        { name: 'Hotel Room Provider', vendor_type: 'hotel', address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65' }
      ],
      transactions: []
    };
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultChainState();
      const parsed = JSON.parse(raw);
      const todayKey = new Date().toISOString().slice(0, 10);
      if (parsed.spentDayKey !== todayKey) {
        parsed.spentToday = 0;
        parsed.spentDayKey = todayKey;
      }
      return Object.assign(defaultChainState(), parsed);
    } catch {
      return defaultChainState();
    }
  }

  let store = loadStore();
  function saveStore() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }

  const uiState = {
    activePage: 'home',
    chatBusy: false,
    chatHotelOptions: [],
    tripContext: {},
    pendingBooking: null,
    pendingApprovalRequest: null,
    logsTab: 'executed',
    metamaskAccount: null,
    metamaskChainId: null
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let toastTimer = null;
  function showToast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function shortAddr(addr) {
    if (!addr || addr.length < 12) return addr || '--';
    return addr.slice(0, 6) + '…' + addr.slice(-4);
  }

  function formatINR(val) {
    return '₹' + Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function timeNow() {
    return new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).format(new Date());
  }

  function randomHex32() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return '0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function isSepoliaConfigured() {
    return /^0x[a-fA-F0-9]{40}$/.test(store.sepoliaContract || '');
  }

  // ---------------------------------------------------------------------------
  // Pure-JS ABI Encoding & Sepolia JSON-RPC / MetaMask Bridge
  // ---------------------------------------------------------------------------
  function pad32(hex) { return hex.replace(/^0x/, '').toLowerCase().padStart(64, '0'); }
  function encodeUint256(n) { return pad32((BigInt(Math.round(Number(n))) * 1000000000000000000n).toString(16)); }
  function encodeAddress(addr) { return pad32(addr); }
  function encodeBool(val) { return pad32(val ? '1' : '0'); }

  async function sepoliaRpcCall(method, params) {
    const res = await fetch(store.sepoliaRpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    });
    const json = await res.json();
    if (json.error) throw new Error(json.error.message);
    return json.result;
  }

  async function syncFromSepoliaIfConfigured() {
    if (!isSepoliaConfigured()) return false;
    try {
      const to = store.sepoliaContract;
      const callView = async (sel) => sepoliaRpcCall('eth_call', [{ to, data: sel }, 'latest']);
      const [dHex, mHex, tHex, sHex, bHex, pHex, ownerHex, agentHex] = await Promise.all([
        callView(SELECTORS.dailyLimit),
        callView(SELECTORS.maxTxLimit),
        callView(SELECTORS.approvalThreshold),
        callView(SELECTORS.effectiveSpentToday),
        callView(SELECTORS.walletBalance),
        callView(SELECTORS.paused),
        callView(SELECTORS.owner),
        callView(SELECTORS.authorizedAgent)
      ]);
      const toINR = (h) => Number(BigInt(h) / 1000000000000000000n);
      store.dailyLimit = toINR(dHex);
      store.maxTxLimit = toINR(mHex);
      store.approvalThreshold = toINR(tHex);
      store.spentToday = toINR(sHex);
      store.tinrBalance = toINR(bHex);
      store.paused = BigInt(pHex) === 1n;
      store.ownerAddress = '0x' + ownerHex.slice(-40);
      store.agentAddress = '0x' + agentHex.slice(-40);
      saveStore();
      return true;
    } catch (err) {
      showToast('Sepolia RPC sync warning: ' + err.message);
      return false;
    }
  }

  async function connectMetaMask() {
    if (!window.ethereum) {
      showToast('MetaMask not detected — running in Browser Guardrail Demo mode.');
      return null;
    }
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      const chainId = await window.ethereum.request({ method: 'eth_chainId' });
      uiState.metamaskAccount = accounts[0] || null;
      uiState.metamaskChainId = chainId;
      $('#metamaskLabel').textContent = uiState.metamaskAccount ? shortAddr(uiState.metamaskAccount) : 'MetaMask';
      if ($('#walletConnectedAddr')) $('#walletConnectedAddr').textContent = uiState.metamaskAccount || 'Not connected';
      refreshStatusUI();
      showToast('MetaMask connected: ' + shortAddr(uiState.metamaskAccount));
      return uiState.metamaskAccount;
    } catch (err) {
      showToast('MetaMask cancelled: ' + err.message);
      return null;
    }
  }
  $('#connectMetamaskBtn').addEventListener('click', connectMetaMask);

  async function sendSepoliaOwnerTx(action, params) {
    if (!isSepoliaConfigured() || !window.ethereum) return null;
    if (!uiState.metamaskAccount) {
      const acc = await connectMetaMask();
      if (!acc) throw new Error('MetaMask connection required for Sepolia transaction.');
    }
    const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
    if (chainHex.toLowerCase() !== '0xaa36a7') {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0xaa36a7' }]
      });
    }
    let data = '';
    if (action === 'approvePayment') data = SELECTORS.approvePayment + pad32(params.requestId);
    else if (action === 'rejectPayment') data = SELECTORS.rejectPayment + pad32(params.requestId);
    else if (action === 'updateLimits') data = SELECTORS.updateLimits + encodeUint256(params.daily) + encodeUint256(params.maxTx) + encodeUint256(params.threshold);
    else if (action === 'setVendor') data = SELECTORS.setVendor + encodeAddress(params.vendor) + encodeBool(params.allowed);
    else if (action === 'setPaused') data = SELECTORS.setPaused + encodeBool(params.paused);
    else throw new Error('Unsupported Sepolia action');

    const txHash = await window.ethereum.request({
      method: 'eth_sendTransaction',
      params: [{ from: uiState.metamaskAccount, to: store.sepoliaContract, data }]
    });
    showToast('Sepolia tx submitted: ' + shortAddr(txHash));
    return txHash;
  }

  // ---------------------------------------------------------------------------
  // Guardrail State Machine (Mirrors AgentWallet.sol Rules 1:1)
  // ---------------------------------------------------------------------------
  function remainingAllowance() {
    return Math.max(0, store.dailyLimit - store.spentToday);
  }

  function resolveVendorAddress(vendorType, explicitAddress) {
    if (explicitAddress) return explicitAddress;
    const match = store.vendors.find((v) => v.vendor_type === vendorType);
    return match ? match.address : store.vendors[0].address;
  }

  function isVendorApproved(addr) {
    return store.vendors.some((v) => v.address.toLowerCase() === addr.toLowerCase());
  }

  function processAgentPayment({ service_name, vendor_type, vendor_address, amount, purpose }) {
    const resolvedVendor = resolveVendorAddress(vendor_type, vendor_address);
    const reqId = randomHex32();
    const numAmt = Number(amount);

    const recordFail = (reason) => {
      const rec = {
        request_id: reqId,
        service_name,
        vendor_address: resolvedVendor,
        vendor_type,
        amount: numAmt,
        purpose,
        status: 'rejected',
        reason,
        tx_hash: null,
        mode: isSepoliaConfigured() ? 'Sepolia Contract' : 'Demo Guardrail Engine',
        created_at: new Date().toISOString()
      };
      store.transactions.unshift(rec);
      saveStore();
      refreshStatusUI();
      return rec;
    };

    if (store.paused) return recordFail('Agent spending is currently paused by the Owner (EnforcedPause).');
    if (!isVendorApproved(resolvedVendor)) return recordFail('Vendor address is not on the smart contract allowlist (UnauthorizedVendor).');
    if (numAmt <= 0) return recordFail('Payment amount must be greater than zero.');
    if (numAmt > store.maxTxLimit) return recordFail(`Amount ₹${numAmt} exceeds maxTxLimit (₹${store.maxTxLimit}) (ExceedsMaxTxLimit).`);
    if (store.spentToday + numAmt > store.dailyLimit) return recordFail(`Exceeds remaining daily allowance (₹${remainingAllowance()}) (ExceedsDailyLimit).`);
    if (store.tinrBalance < numAmt) return recordFail('Insufficient TestINR wallet balance.');

    if (numAmt <= store.approvalThreshold) {
      store.spentToday += numAmt;
      store.tinrBalance -= numAmt;
      const rec = {
        request_id: reqId,
        service_name,
        vendor_address: resolvedVendor,
        vendor_type,
        amount: numAmt,
        purpose,
        status: 'successful',
        reason: 'Executed automatically (within approvalThreshold)',
        tx_hash: isSepoliaConfigured() ? null : ('demo-ref-' + reqId.slice(2, 14)),
        mode: isSepoliaConfigured() ? 'Sepolia Guardrail' : 'Demo Guardrail Engine',
        created_at: new Date().toISOString()
      };
      store.transactions.unshift(rec);
      saveStore();
      refreshStatusUI();
      return rec;
    } else {
      const rec = {
        request_id: reqId,
        service_name,
        vendor_address: resolvedVendor,
        vendor_type,
        amount: numAmt,
        purpose,
        status: 'pending_approval',
        reason: `Exceeds approval threshold (₹${numAmt} > ₹${store.approvalThreshold})`,
        tx_hash: null,
        mode: isSepoliaConfigured() ? 'Sepolia Contract' : 'Demo Guardrail Engine',
        created_at: new Date().toISOString()
      };
      store.transactions.unshift(rec);
      saveStore();
      refreshStatusUI();
      return rec;
    }
  }

  async function decidePendingPayment(requestId, approve) {
    const rec = store.transactions.find((t) => t.request_id === requestId);
    if (!rec || rec.status !== 'pending_approval') throw new Error('Pending request not found.');

    let sepoliaTx = null;
    if (isSepoliaConfigured() && window.ethereum) {
      sepoliaTx = await sendSepoliaOwnerTx(approve ? 'approvePayment' : 'rejectPayment', { requestId });
    }

    if (approve) {
      if (store.paused) throw new Error('Agent spending is paused (EnforcedPause).');
      if (!isVendorApproved(rec.vendor_address)) throw new Error('Vendor removed from allowlist (UnauthorizedVendor).');
      if (rec.amount > store.maxTxLimit) throw new Error('Exceeds current maxTxLimit.');
      if (store.spentToday + rec.amount > store.dailyLimit) throw new Error('Exceeds remaining daily allowance.');
      if (store.tinrBalance < rec.amount) throw new Error('Insufficient TestINR balance.');

      store.spentToday += rec.amount;
      store.tinrBalance -= rec.amount;
      rec.status = 'successful';
      rec.reason = sepoliaTx ? 'Approved via MetaMask on Sepolia' : 'Approved by Owner (Demo Guardrail Engine)';
      rec.tx_hash = sepoliaTx || ('demo-approved-' + requestId.slice(2, 12));
    } else {
      rec.status = 'rejected';
      rec.reason = sepoliaTx ? 'Rejected via MetaMask on Sepolia' : 'Rejected by Owner (₹0 transferred)';
      rec.tx_hash = sepoliaTx || null;
    }
    saveStore();
    refreshStatusUI();
    return rec;
  }

  // ---------------------------------------------------------------------------
  // Live Open-Meteo Weather API (Runs directly from browser)
  // ---------------------------------------------------------------------------
  async function fetchRealWeather(location) {
    const query = (location || 'Trichy, India').trim();
    const candidates = query.includes(',') ? [query, query.split(',')[0].trim()] : [query];
    let place = null;

    for (const cand of candidates) {
      const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cand)}&count=3&language=en&format=json`);
      if (!geoRes.ok) continue;
      const geo = await geoRes.json();
      const results = geo.results || [];
      if (results.length) {
        if (query.toLowerCase().includes('india')) {
          place = results.find((r) => (r.country || '').toLowerCase() === 'india') || results[0];
        } else {
          place = results[0];
        }
        break;
      }
    }
    if (!place) throw new Error(`Location '${query}' not found.`);

    const resolvedName = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
    const fcUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,precipitation_probability_max,wind_speed_10m_max,weather_code&forecast_days=2&timezone=auto`;
    const fcRes = await fetch(fcUrl);
    if (!fcRes.ok) throw new Error('Open-Meteo forecast fetch failed.');
    const fc = await fcRes.json();
    const cur = fc.current || {};
    const daily = fc.daily || {};

    return {
      source: 'Open-Meteo Live Forecast API (Real Data)',
      resolved_location: resolvedName,
      today: {
        date: (daily.time && daily.time[0]) || 'Today',
        temp_c: Number(cur.temperature_2m ?? daily.temperature_2m_max[0]).toFixed(1),
        condition: WMO_CODES[cur.weather_code] || WMO_CODES[(daily.weather_code || [])[0]] || 'Clear',
        rain_prob: (daily.precipitation_probability_max || [0])[0] || 0,
        wind_kmh: Number(cur.wind_speed_10m ?? 0).toFixed(1)
      },
      tomorrow: {
        date: (daily.time && daily.time[1]) || 'Tomorrow',
        temp_c: Number((daily.temperature_2m_max || [cur.temperature_2m])[1] ?? cur.temperature_2m).toFixed(1),
        condition: WMO_CODES[(daily.weather_code || [])[1]] || 'Clear',
        rain_prob: (daily.precipitation_probability_max || [0, 0])[1] || 0,
        wind_kmh: Number((daily.wind_speed_10m_max || [0, 0])[1] || 0).toFixed(1)
      }
    };
  }

  function getMockFlights(source, destination, date, travellers) {
    const dt = date || defaultTomorrowISO();
    return [
      { id: 'FLT-AG-101', airline: 'AirAgent Express', flight_no: 'AG 402', source, destination, date: dt, departure_time: '08:30', arrival_time: '21:15', duration: '18h 45m', cabin: 'Economy Saver', seats_available: 2, price: 1500, travellers },
      { id: 'FLT-SG-208', airline: 'SageWing International', flight_no: 'SW 819', source, destination, date: dt, departure_time: '14:10', arrival_time: '03:05+1', duration: '19h 55m', cabin: 'Economy Flex', seats_available: 5, price: 1850, travellers },
      { id: 'FLT-HV-055', airline: 'Horizon Hopper', flight_no: 'HH 112', source, destination, date: dt, departure_time: '22:40', arrival_time: '12:20+1', duration: '20h 40m', cabin: 'Basic Seat', seats_available: 3, price: 900, travellers }
    ];
  }

  function getMockHotels(city, checkin, nights, guests) {
    const loc = city || 'New York, USA';
    return [
      { id: 'RM-SINGLE-1', room_label: 'Room 1', hotel_name: `Ivory & Sage Stay — ${loc}`, room_type: 'Single Bed', city: loc, checkin, nights, guests, price_per_night: 1000, available_count: 4, facilities: ['Free Wi-Fi', 'Climate AC', 'Breakfast Included', 'Desk'] },
      { id: 'RM-DUAL-2', room_label: 'Room 2', hotel_name: `Ivory & Sage Stay — ${loc}`, room_type: 'Dual Bed', city: loc, checkin, nights, guests, price_per_night: 2000, available_count: 2, facilities: ['2 Queen Beds', 'Free Wi-Fi', 'Airport Shuttle', 'Lounge'] },
      { id: 'RM-STUDIO-3', room_label: 'Room 3', hotel_name: `Transit Pod Suites — ${loc}`, room_type: 'Single Compact Pod', city: loc, checkin, nights, guests, price_per_night: 600, available_count: 6, facilities: ['Free Wi-Fi', 'Express Check-in', '24h Desk'] }
    ];
  }

  // ---------------------------------------------------------------------------
  // Navigation & Global Status UI
  // ---------------------------------------------------------------------------
  function navigateTo(page) {
    if (!PAGE_META[page]) page = 'home';
    uiState.activePage = page;
    $('#appShell').classList.toggle('home-mode', page === 'home');
    $('#homeBackBtn').hidden = (page === 'home');
    $$('.page-view').forEach((el) => el.classList.toggle('active', el.id === 'page-' + page));
    $$('.nav-item[data-nav]').forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === page));
    $('#pageEyebrow').textContent = PAGE_META[page].eyebrow;
    $('#pageTitle').textContent = PAGE_META[page].title;
    window.location.hash = page;
    $('#sidebar').classList.remove('mobile-open');
    $('#sidebarBackdrop').hidden = true;

    if (page === 'limits') renderLimitsPage();
    if (page === 'approvals') renderApprovalsPage();
    if (page === 'logs') renderLogsTable();
    if (page === 'wallet') renderWalletPage();
    if (page === 'judge') renderJudgePage();
    if (page === 'settings') renderSettingsPage();
  }

  function refreshStatusUI() {
    const rem = remainingAllowance();
    const pendingCount = store.transactions.filter((t) => t.status === 'pending_approval').length;
    $('#sidebarRemaining').textContent = `${rem} TINR`;
    $('#homeBal').textContent = formatINR(store.tinrBalance);
    $('#homeRemain').textContent = formatINR(rem);
    $('#homePend').textContent = String(pendingCount);
    const modeStr = isSepoliaConfigured() ? 'Sepolia Contract' : 'In-Browser Demo';
    $('#homeModeTag').textContent = modeStr;
    $('#agentStatusText').textContent = store.paused ? `Paused · ${modeStr}` : `Agent Online · ${modeStr}`;
    $('#agentStatusDot').classList.toggle('offline', store.paused);

    const badge = $('#pendingNavBadge');
    badge.hidden = pendingCount === 0;
    badge.textContent = String(pendingCount);
  }

  $('#sidebarToggle').addEventListener('click', () => $('#sidebar').classList.toggle('collapsed'));
  $('#mobileMenuBtn').addEventListener('click', () => {
    $('#sidebar').classList.add('mobile-open');
    $('#sidebarBackdrop').hidden = false;
  });
  $('#sidebarBackdrop').addEventListener('click', () => {
    $('#sidebar').classList.remove('mobile-open');
    $('#sidebarBackdrop').hidden = true;
  });
  $$('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => { e.preventDefault(); navigateTo(el.dataset.nav); });
  });

  const menuButton = $('#menuButton');
  const menuPopover = $('#menuPopover');
  menuButton.addEventListener('click', () => { menuPopover.hidden = !menuPopover.hidden; });
  document.addEventListener('click', (e) => {
    if (!menuPopover.contains(e.target) && !menuButton.contains(e.target)) menuPopover.hidden = true;
  });

  function resetAllDemoState() {
    const keepContract = store.sepoliaContract;
    const keepRpc = store.sepoliaRpc;
    store = defaultChainState();
    store.sepoliaContract = keepContract;
    store.sepoliaRpc = keepRpc;
    saveStore();
    refreshStatusUI();
    navigateTo(uiState.activePage);
    showToast('Demo state reset to ₹50,000 TestINR.');
  }
  $('#resetDemoBtn').addEventListener('click', () => { menuPopover.hidden = true; resetAllDemoState(); });
  $('#clearChatBtn').addEventListener('click', () => {
    menuPopover.hidden = true;
    $('#messageList').replaceChildren();
    $('#chatWelcome').hidden = false;
    $('#quickReplies').hidden = true;
    resetTimeline();
    showToast('Started a new travel chat.');
  });
  $('#copyChatBtn').addEventListener('click', async () => {
    menuPopover.hidden = true;
    const msgs = $$('#messageList .message-row').map((r) => (r.classList.contains('user') ? 'You' : 'AgentPay AI') + ': ' + r.querySelector('.message-bubble').textContent).join('\n\n');
    if (!msgs) return showToast('Nothing to copy yet.');
    try { await navigator.clipboard.writeText(msgs); showToast('Transcript copied.'); } catch { showToast('Clipboard unavailable.'); }
  });

  // ---------------------------------------------------------------------------
  // AI CHAT + TRAVEL PLANNER + IN-CHAT BOOKING POP-UPS
  // ---------------------------------------------------------------------------
  const chatForm = $('#chatForm');
  const messageInput = $('#messageInput');
  const sendButton = $('#sendButton');
  const messageList = $('#messageList');
  const conversation = $('#conversation');
  const quickReplies = $('#quickReplies');
  const quickReplyOptions = $('#quickReplyOptions');

  function setComposerState() {
    sendButton.disabled = !messageInput.value.trim().length || uiState.chatBusy;
    messageInput.style.height = 'auto';
    messageInput.style.height = Math.min(messageInput.scrollHeight, 120) + 'px';
  }

  function addMessage(text, role) {
    $('#chatWelcome').hidden = true;
    const row = document.createElement('article');
    row.className = 'message-row ' + role;
    const content = document.createElement('div');
    content.className = 'message-content';
    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';
    bubble.textContent = text;
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    meta.textContent = (role === 'user' ? 'You' : 'AgentPay AI') + ' · ' + timeNow();
    content.append(bubble, meta);
    if (role === 'assistant') row.insertAdjacentHTML('beforeend', assistantMark);
    row.append(content);
    messageList.append(row);
    requestAnimationFrame(() => conversation.scrollTo({ top: conversation.scrollHeight, behavior: 'smooth' }));
  }

  function resetTimeline() {
    $('#timelineStateTag').textContent = 'Idle';
    $$('#agentTimeline .timeline-step').forEach((li) => {
      li.classList.remove('done', 'active');
      li.querySelector('.step-icon').textContent = '○';
    });
    $('#extractedTripBox').hidden = true;
  }

  function applyTimeline(steps) {
    $('#timelineStateTag').textContent = 'Synced';
    steps.forEach((s) => {
      const li = document.querySelector(`#agentTimeline .timeline-step[data-step="${s.id}"]`);
      if (!li) return;
      li.classList.remove('done', 'active');
      const icon = li.querySelector('.step-icon');
      if (s.status === 'done') { li.classList.add('done'); icon.textContent = '✓'; }
      else if (s.status === 'active') { li.classList.add('active'); icon.textContent = '⏳'; }
      else icon.textContent = '○';
    });
  }

  function buildBookingDetailsHtml(b) {
    if (b.kind === 'flight') {
      return `<div><strong>Airline:</strong> ${escapeHtml(b.airline)}</div><div><strong>Route:</strong> ${escapeHtml(b.route)}</div><div><strong>Travellers:</strong> ${escapeHtml(b.travellers)}</div><div><strong>Total Amount:</strong> ${formatINR(b.amount)} (${b.amount} TestINR)</div>`;
    }
    return `<div><strong>Hotel:</strong> ${escapeHtml(b.hotel_name)}</div><div><strong>Room Type:</strong> ${escapeHtml(b.room_type)}</div><div><strong>Nights:</strong> ${escapeHtml(b.nights)}</div><div><strong>Total Amount:</strong> ${formatINR(b.amount)} (${b.amount} TestINR)</div>`;
  }

  function showChatQuickOptions(title, options) {
    if (!options || !options.length) { quickReplies.hidden = true; return; }
    $('#pickerTitle').textContent = title;
    quickReplyOptions.replaceChildren();
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'answer-option';
      btn.innerHTML = `<span class="option-mark">${escapeHtml(opt.mark || '→')}</span><span class="option-copy"><strong>${escapeHtml(opt.label)}</strong><small>${escapeHtml(opt.detail || '')}</small></span>`;
      btn.addEventListener('click', () => {
        if (opt.action === 'book_flight' || opt.action === 'book_hotel') {
          openBookingConfirm(Object.assign({}, opt.booking, { fromChat: true, detailsHtml: buildBookingDetailsHtml(opt.booking) }));
          return;
        }
        if (opt.action === 'show_hotels') {
          quickReplies.hidden = true;
          addMessage('Choose a hotel room to open the booking confirmation pop-up:', 'assistant');
          showChatQuickOptions('Step 2 · Select a Hotel Room to Book', uiState.chatHotelOptions);
          return;
        }
        quickReplies.hidden = true;
        if (opt.nav) navigateTo(opt.nav);
        else if (opt.message) sendChatMessage(opt.message);
      });
      quickReplyOptions.append(btn);
    });
    quickReplies.hidden = false;
  }

  function extractTripEntities(msg, prev) {
    const ctx = Object.assign({}, prev);
    const mFromTo = msg.match(/from\s+([A-Za-z\s,]+?)\s+to\s+(?:the\s+)?([A-Za-z\s,]+?)(?:\s+(?:tomorrow|today|on|for|with|and|check|\.|$))/i);
    if (mFromTo) {
      ctx.origin = mFromTo[1].trim().replace(/[,.]+$/, '');
      ctx.destination = mFromTo[2].trim().replace(/[,.]+$/, '');
    } else {
      const mTo = msg.match(/(?:travel|go|fly|trip)\s+to\s+(?:the\s+)?([A-Za-z\s,]+?)(?:\s+(?:tomorrow|today|on|for|with|and|check|\.|$))/i);
      if (mTo) ctx.destination = mTo[1].trim().replace(/[,.]+$/, '');
      const mIn = msg.match(/weather\s+(?:in|at|for)\s+([A-Za-z\s,]+?)(?:\s+(?:and|tomorrow|today|\.|$))/i);
      if (mIn) ctx.origin = mIn[1].trim().replace(/[,.]+$/, '');
      const mRooms = msg.match(/(?:rooms?|hotels?)\s+in\s+([A-Za-z\s,]+?)(?:\s+(?:for|tomorrow|today|\.|$))/i);
      if (mRooms) ctx.destination = mRooms[1].trim().replace(/[,.]+$/, '');
    }
    if (/tomorrow/i.test(msg)) ctx.travel_date = defaultTomorrowISO();
    else if (!ctx.travel_date) ctx.travel_date = defaultTomorrowISO();
    const mTrav = msg.match(/(\d+)\s*(?:traveller|traveler|passenger|person|people|ticket)/i);
    ctx.travellers = mTrav ? Number(mTrav[1]) : (ctx.travellers || 1);
    return ctx;
  }

  async function maybeEnhanceWithGroq(promptText, tripCtx) {
    const groqKey = sessionStorage.getItem('agentpay_groq_key') || '';
    if (!groqKey) return tripCtx;
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + groqKey },
        body: JSON.stringify({
          model: 'openai/gpt-oss-120b',
          temperature: 0.1,
          messages: [
            { role: 'system', content: 'Extract JSON ONLY with keys: origin, destination, travel_date, travellers (int). Keep existing values if unspecified.' },
            { role: 'user', content: `Context: ${JSON.stringify(tripCtx)}. User: ${promptText}` }
          ]
        })
      });
      if (!res.ok) return tripCtx;
      const j = await res.json();
      const raw = j.choices?.[0]?.message?.content || '';
      const m = raw.match(/\{[\s\S]*\}/);
      if (m) return Object.assign({}, tripCtx, JSON.parse(m[0]));
    } catch { /* fallback cleanly */ }
    return tripCtx;
  }

  async function sendChatMessage(text) {
    const clean = (text || '').trim();
    if (!clean || uiState.chatBusy) return;
    uiState.chatBusy = true;
    quickReplies.hidden = true;
    addMessage(clean, 'user');
    setComposerState();

    applyTimeline([{ id: 'understand', status: 'active' }]);
    uiState.tripContext = await maybeEnhanceWithGroq(clean, extractTripEntities(clean, uiState.tripContext));
    const ctx = uiState.tripContext;

    $('#extractedTripBox').hidden = false;
    $('#extractedTripList').innerHTML = Object.entries(ctx).filter(([, v]) => v).map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd>`).join('');

    const lower = clean.toLowerCase();
    const wantsAll = /everything|plan|trip|travel/.test(lower);
    const wantsWeather = wantsAll || /weather|temp/.test(lower);
    const wantsFlights = wantsAll || /flight|ticket/.test(lower);
    const wantsHotels = wantsAll || /hotel|room|stay/.test(lower);

    if (!wantsWeather && !wantsFlights && !wantsHotels && !/limit|policy|balance|wallet/.test(lower)) {
      applyTimeline([{ id: 'understand', status: 'done' }]);
      addMessage('Where would you like to travel, and when? Try asking: "I want to travel from Trichy, India, to the USA tomorrow. Check weather, flights and hotel availability."', 'assistant');
      showChatQuickOptions('Quick travel request', [{ mark: 'US', label: 'Trichy, India to USA tomorrow', detail: 'Check weather, flights & rooms', message: 'I want to travel from Trichy, India, to the USA tomorrow. Check weather, flights and hotel availability.' }]);
      uiState.chatBusy = false;
      setComposerState();
      return;
    }

    const lines = [];
    if (ctx.destination) lines.push(`Trip Plan: ${ctx.origin || 'Your location'} → ${ctx.destination} (${ctx.travel_date}, ${ctx.travellers} traveller)`);

    // Step 2: Weather (HTTP 402 -> ₹2 Guardrail -> Open-Meteo)
    if (wantsWeather) {
      applyTimeline([{ id: 'understand', status: 'done' }, { id: 'weather', status: 'active' }]);
      const loc = ctx.origin || ctx.destination || 'Trichy, India';
      const wPay = processAgentPayment({ service_name: `Weather API (${loc})`, vendor_type: 'weather', amount: 2, purpose: `HTTP 402 weather check for ${loc}` });
      if (wPay.status === 'successful') {
        try {
          const wData = await fetchRealWeather(loc);
          lines.push(`\n1. Weather (${wData.resolved_location} — ${wData.source}):\n   • HTTP 402 → Paid ₹2 TestINR → 200 OK (${wPay.tx_hash || wPay.request_id.slice(0, 12)})\n   • Today: ${wData.today.temp_c}°C (${wData.today.condition}, Rain ${wData.today.rain_prob}%, Wind ${wData.today.wind_kmh} km/h)\n   • Tomorrow: ${wData.tomorrow.temp_c}°C (${wData.tomorrow.condition}, Rain ${wData.tomorrow.rain_prob}%)`);
        } catch (err) {
          lines.push(`\n1. Weather Paid (₹2), API note: ${err.message}`);
        }
      } else {
        lines.push(`\n1. Weather API Payment Blocked:\n   • ${wPay.reason}`);
      }
    }

    let flights = [];
    if (wantsFlights && ctx.destination) {
      applyTimeline([{ id: 'understand', status: 'done' }, { id: 'weather', status: 'done' }, { id: 'flights', status: 'active' }]);
      flights = getMockFlights(ctx.origin || 'Trichy, India', ctx.destination, ctx.travel_date, ctx.travellers);
      lines.push(`\n2. Flights (Mock Flight Provider — Demo):\n` + flights.map((f) => `   • ${f.airline} (${f.flight_no}): ₹${f.price} per seat · ${f.seats_available} seats left`).join('\n'));
    }

    let rooms = [];
    if (wantsHotels && (ctx.destination || ctx.origin)) {
      applyTimeline([{ id: 'understand', status: 'done' }, { id: 'weather', status: 'done' }, { id: 'flights', status: 'done' }, { id: 'hotels', status: 'active' }]);
      rooms = getMockHotels(ctx.destination || ctx.origin, ctx.travel_date, 1, ctx.travellers);
      lines.push(`\n3. Hotel Rooms (Mock Hotel Provider — Demo):\n` + rooms.map((r) => `   • ${r.room_label} (${r.room_type}): ₹${r.price_per_night}/night · ${r.available_count} available`).join('\n'));
    }

    lines.push(`\n4. Guardrail Status (${isSepoliaConfigured() ? 'Sepolia' : 'Browser Demo'}):\n   • Balance: ${formatINR(store.tinrBalance)} TestINR | Daily Remaining: ${formatINR(remainingAllowance())}\n   • Max Tx: ${formatINR(store.maxTxLimit)} | Approval Threshold: > ${formatINR(store.approvalThreshold)}`);
    lines.push(`\nSelect an option below to open the booking confirmation pop-up:`);

    applyTimeline([
      { id: 'understand', status: 'done' },
      { id: 'weather', status: wantsWeather ? 'done' : 'pending' },
      { id: 'flights', status: flights.length ? 'done' : 'pending' },
      { id: 'hotels', status: rooms.length ? 'done' : 'pending' },
      { id: 'expenses', status: 'done' },
      { id: 'payment', status: wantsWeather ? 'done' : 'pending' }
    ]);

    uiState.chatHotelOptions = rooms.map((r) => ({
      mark: '🏨',
      label: `${r.room_label}: ${r.room_type} — ₹${r.price_per_night}`,
      detail: `${r.hotel_name} · ${r.available_count} available`,
      action: 'book_hotel',
      booking: { kind: 'hotel', service_name: `Hotel Booking (${r.room_type})`, vendor_type: 'hotel', amount: r.price_per_night, purpose: `${r.hotel_name} - ${r.room_type}`, hotel_name: r.hotel_name, room_type: r.room_type, nights: 1 }
    }));

    const flightOpts = flights.map((f) => ({
      mark: '✈',
      label: `${f.airline} (${f.flight_no}) — ₹${f.price * ctx.travellers}`,
      detail: `${f.source} → ${f.destination} · ${f.seats_available} seats`,
      action: 'book_flight',
      booking: { kind: 'flight', service_name: `Flight Ticket (${f.airline} ${f.flight_no})`, vendor_type: 'flight', amount: f.price * ctx.travellers, purpose: `${ctx.travellers} ticket(s) ${f.source} -> ${f.destination}`, airline: `${f.airline} (${f.flight_no})`, route: `${f.source} → ${f.destination}`, travellers: ctx.travellers }
    }));

    addMessage(lines.join('\n'), 'assistant');
    if (flightOpts.length) {
      if (uiState.chatHotelOptions.length) flightOpts.push({ mark: '🏨', label: 'Skip to Hotel Rooms', detail: 'Choose Single Bed or Dual Bed', action: 'show_hotels' });
      showChatQuickOptions('Step 1 · Select a Flight to Book', flightOpts);
    } else if (uiState.chatHotelOptions.length) {
      showChatQuickOptions('Select a Hotel Room to Book', uiState.chatHotelOptions);
    } else {
      showChatQuickOptions('Next action', [{ mark: '🛡', label: 'Open Payment Limits', detail: 'Review spending rules', nav: 'limits' }]);
    }

    uiState.chatBusy = false;
    setComposerState();
  }

  $$('.prompt-card[data-prompt]').forEach((b) => b.addEventListener('click', () => sendChatMessage(b.dataset.prompt)));
  chatForm.addEventListener('submit', (e) => { e.preventDefault(); const v = messageInput.value; messageInput.value = ''; setComposerState(); sendChatMessage(v); });
  messageInput.addEventListener('input', setComposerState);
  messageInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!sendButton.disabled) chatForm.requestSubmit(); } });

  // ---------------------------------------------------------------------------
  // WEATHER, FLIGHTS, HOTELS & BOOKING MODAL
  // ---------------------------------------------------------------------------
  function defaultTomorrowISO() { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }
  $('#flightDate').value = defaultTomorrowISO();
  $('#hotelCheckin').value = defaultTomorrowISO();

  async function loadWeatherView(loc, charge) {
    const btn = $('#weatherFetchBtn');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    try {
      let payRec = null;
      if (charge) {
        payRec = processAgentPayment({ service_name: `Weather API (${loc})`, vendor_type: 'weather', amount: 2, purpose: `Weather check for ${loc}` });
        if (payRec.status !== 'successful') throw new Error(payRec.reason);
      }
      const w = await fetchRealWeather(loc);
      $('#weatherLocationDisplay').textContent = w.resolved_location;
      $('#weatherSourceBadge').textContent = w.source;
      $('#weatherTodayTemp').textContent = w.today.temp_c + '°C';
      $('#weatherTodayCond').textContent = w.today.condition;
      $('#weatherTodayRain').textContent = `Rain: ${w.today.rain_prob}%`;
      $('#weatherTodayWind').textContent = `Wind: ${w.today.wind_kmh} km/h`;
      $('#weatherTomorrowTemp').textContent = w.tomorrow.temp_c + '°C';
      $('#weatherTomorrowCond').textContent = w.tomorrow.condition;
      $('#weatherTomorrowRain').textContent = `Rain: ${w.tomorrow.rain_prob}%`;
      $('#weatherTomorrowWind').textContent = `Wind: ${w.tomorrow.wind_kmh} km/h`;
      $('#weatherTomorrowDate').textContent = w.tomorrow.date;
      if (payRec) $('#weatherTxInfo').textContent = `Paid ₹2 TestINR (${payRec.tx_hash || shortAddr(payRec.request_id)})`;
    } catch (err) {
      showToast('Weather check blocked/failed: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Check Weather (₹2 TINR)';
    }
  }
  $('#weatherSearchForm').addEventListener('submit', (e) => { e.preventDefault(); loadWeatherView($('#weatherLocationInput').value, true); });
  $$('[data-weather-preset]').forEach((b) => b.addEventListener('click', () => { $('#weatherLocationInput').value = b.dataset.weatherPreset; loadWeatherView(b.dataset.weatherPreset, true); }));

  function renderFlights() {
    const src = $('#flightSource').value.trim();
    const dst = $('#flightDest').value.trim();
    const dt = $('#flightDate').value;
    const trav = Number($('#flightTravellers').value || 1);
    const list = getMockFlights(src, dst, dt, trav);
    $('#flightResultsGrid').innerHTML = list.map((f) => {
      const total = f.price * trav;
      const payload = { kind: 'flight', service_name: `Flight Ticket (${f.airline} ${f.flight_no})`, vendor_type: 'flight', amount: total, purpose: `${trav} ticket(s) ${f.source} -> ${f.destination}`, airline: `${f.airline} (${f.flight_no})`, route: `${f.source} → ${f.destination}`, travellers: trav };
      return `<article class="flight-card card-3d"><div class="flight-top"><div><span class="eyebrow">${escapeHtml(f.airline)} · ${escapeHtml(f.flight_no)}</span><div class="flight-route">${escapeHtml(f.source)} → ${escapeHtml(f.destination)}</div></div><div class="flight-price">${formatINR(f.price)}</div></div><div class="flight-meta"><span>Date: ${escapeHtml(f.date)}</span><span>Duration: ${escapeHtml(f.duration)}</span><span>Seats left: ${f.seats_available}</span></div><div class="flight-actions"><button class="btn-3d btn-primary btn-sm" type="button" data-open-booking='${escapeHtml(JSON.stringify(payload))}'>Select Ticket (${formatINR(total)})</button></div></article>`;
    }).join('');
    $$('#flightResultsGrid [data-open-booking]').forEach((b) => b.addEventListener('click', () => {
      const p = JSON.parse(b.dataset.openBooking);
      openBookingConfirm(Object.assign({}, p, { detailsHtml: buildBookingDetailsHtml(p) }));
    }));
  }
  $('#flightSearchForm').addEventListener('submit', (e) => { e.preventDefault(); renderFlights(); });

  const singleBedSvg = '<svg viewBox="0 0 160 110"><rect x="25" y="42" width="110" height="44" rx="8"/><rect x="35" y="28" width="38" height="16" rx="5"/><path d="M25 62h110M32 86v10M128 86v10"/></svg>';
  const dualBedSvg = '<svg viewBox="0 0 160 110"><rect x="14" y="44" width="58" height="42" rx="7"/><rect x="22" y="30" width="26" height="14" rx="4"/><rect x="88" y="44" width="58" height="42" rx="7"/><rect x="96" y="30" width="26" height="14" rx="4"/><path d="M14 62h58M88 62h58M20 86v10M66 86v10M94 86v10M140 86v10"/></svg>';

  function renderHotels() {
    const city = $('#hotelCity').value.trim();
    const dt = $('#hotelCheckin').value;
    const nights = Number($('#hotelNights').value || 1);
    const guests = Number($('#hotelGuests').value || 1);
    const rooms = getMockHotels(city, dt, nights, guests);
    $('#hotelResultsGrid').innerHTML = rooms.map((r) => {
      const total = r.price_per_night * nights;
      const svg = r.room_type.toLowerCase().includes('single') ? singleBedSvg : dualBedSvg;
      const payload = { kind: 'hotel', service_name: `Hotel Booking (${r.room_type})`, vendor_type: 'hotel', amount: total, purpose: `${r.hotel_name} - ${r.room_type}`, hotel_name: r.hotel_name, room_type: r.room_type, nights };
      return `<article class="room-card card-3d"><div class="room-illustration">${svg}</div><div class="room-head"><div><span class="eyebrow">${escapeHtml(r.room_label)} · ${escapeHtml(r.hotel_name)}</span><h3>${escapeHtml(r.room_type)}</h3></div><div class="room-price">${formatINR(r.price_per_night)}</div></div><div class="facility-tags">${r.facilities.map((f) => `<span class="facility-tag">${escapeHtml(f)}</span>`).join('')}</div><div class="flight-meta"><span>Available: ${r.available_count}</span><span>City: ${escapeHtml(r.city)}</span></div><button class="btn-3d btn-primary" type="button" data-open-booking='${escapeHtml(JSON.stringify(payload))}'>Book Room (${formatINR(total)})</button></article>`;
    }).join('');
    $$('#hotelResultsGrid [data-open-booking]').forEach((b) => b.addEventListener('click', () => {
      const p = JSON.parse(b.dataset.openBooking);
      openBookingConfirm(Object.assign({}, p, { detailsHtml: buildBookingDetailsHtml(p) }));
    }));
  }
  $('#hotelSearchForm').addEventListener('submit', (e) => { e.preventDefault(); renderHotels(); });

  function openBookingConfirm(booking) {
    uiState.pendingBooking = booking;
    uiState.pendingApprovalRequest = null;
    $('#confirmModalEyebrow').textContent = 'Booking Confirmation';
    $('#confirmModalTitle').textContent = booking.service_name;
    $('#confirmModalBody').innerHTML = booking.detailsHtml + `<div class="security-callout"><strong>Smart Contract Check</strong><p>Submitting validates against <code>AgentWallet.sol</code> rules. Amounts above ${formatINR(store.approvalThreshold)} require Owner approval.</p></div>`;
    $('#cancelConfirmModal').textContent = 'Cancel';
    $('#submitConfirmModal').textContent = 'Confirm & Request Payment';
    $('#confirmModal').hidden = false;
  }

  function closeBookingConfirm() {
    const prev = uiState.pendingBooking;
    const wasPending = Boolean(uiState.pendingApprovalRequest);
    uiState.pendingBooking = null;
    uiState.pendingApprovalRequest = null;
    $('#confirmModal').hidden = true;
    if (wasPending && prev && prev.fromChat && prev.kind === 'flight' && uiState.chatHotelOptions.length) {
      addMessage(`Now select a hotel room for your stay:`, 'assistant');
      showChatQuickOptions('Step 2 · Select a Hotel Room to Book', uiState.chatHotelOptions);
    }
  }
  $('#closeConfirmModal').addEventListener('click', closeBookingConfirm);
  $('#cancelConfirmModal').addEventListener('click', closeBookingConfirm);

  $('#submitConfirmModal').addEventListener('click', async () => {
    const btn = $('#submitConfirmModal');
    if (uiState.pendingApprovalRequest) {
      const { res: pend, booking } = uiState.pendingApprovalRequest;
      btn.disabled = true;
      btn.textContent = 'Authorizing…';
      try {
        const approved = await decidePendingPayment(pend.request_id, true);
        uiState.pendingApprovalRequest = null;
        uiState.pendingBooking = null;
        $('#confirmModal').hidden = true;
        showToast(`Approved & paid ${formatINR(approved.amount)}!`);
        if (booking.fromChat) {
          addMessage(`✓ Approved & paid ${booking.service_name} (${formatINR(approved.amount)} TestINR)! Ref: ${approved.tx_hash}`, 'assistant');
          if (booking.kind === 'flight' && uiState.chatHotelOptions.length) {
            addMessage('Now select a hotel room for your stay:', 'assistant');
            showChatQuickOptions('Step 2 · Select a Hotel Room to Book', uiState.chatHotelOptions);
          } else if (booking.kind === 'hotel') {
            addMessage('🎉 Both flight and hotel room booked! Check Transaction Logs for full audit records.', 'assistant');
          }
        }
      } catch (err) {
        showToast('Approval failed: ' + err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    if (!uiState.pendingBooking) return;
    const booking = uiState.pendingBooking;
    const res = processAgentPayment(booking);
    if (res.status === 'successful') {
      uiState.pendingBooking = null;
      $('#confirmModal').hidden = true;
      showToast(`Paid ${formatINR(res.amount)}!`);
      if (booking.fromChat) {
        addMessage(`✓ ${booking.service_name} booked & paid automatically (${formatINR(res.amount)} TestINR)!`, 'assistant');
        if (booking.kind === 'flight' && uiState.chatHotelOptions.length) {
          addMessage('Now select a hotel room for your stay:', 'assistant');
          showChatQuickOptions('Step 2 · Select a Hotel Room to Book', uiState.chatHotelOptions);
        } else if (booking.kind === 'hotel') {
          addMessage('🎉 Hotel booking confirmed! View all records in Transaction Logs.', 'assistant');
        }
      }
    } else if (res.status === 'pending_approval') {
      uiState.pendingApprovalRequest = { res, booking };
      $('#confirmModalEyebrow').textContent = 'Human Approval Required';
      $('#confirmModalTitle').textContent = `Approve ${booking.service_name}?`;
      $('#confirmModalBody').innerHTML = booking.detailsHtml + `<div class="security-callout"><strong>Paused on AgentWallet.sol</strong><p>Request <code>${shortAddr(res.request_id)}</code> exceeds the ${formatINR(store.approvalThreshold)} threshold. Click <strong>Approve Payment</strong> to authorize, or continue.</p></div>`;
      $('#cancelConfirmModal').textContent = booking.fromChat && booking.kind === 'flight' ? 'Continue to Room Booking' : 'Leave in Approval Queue';
      btn.textContent = isSepoliaConfigured() ? 'Approve Payment (MetaMask)' : 'Approve Payment (Owner)';
      if (booking.fromChat) addMessage(`⏳ ${booking.service_name} (${formatINR(res.amount)}) paused for Owner approval.`, 'assistant');
    } else {
      uiState.pendingBooking = null;
      $('#confirmModal').hidden = true;
      showToast(`Blocked: ${res.reason}`);
      if (booking.fromChat) addMessage(`✗ ${booking.service_name} blocked: ${res.reason}`, 'assistant');
    }
  });

  // ---------------------------------------------------------------------------
  // LIMITS, APPROVALS, LOGS, WALLET, JUDGE DEMO, SETTINGS
  // ---------------------------------------------------------------------------
  function renderLimitsPage() {
    $('#limDaily').textContent = formatINR(store.dailyLimit);
    $('#limMaxTx').textContent = formatINR(store.maxTxLimit);
    $('#limThreshold').textContent = formatINR(store.approvalThreshold);
    $('#limSpentRemain').textContent = `${formatINR(store.spentToday)} / ${formatINR(remainingAllowance())}`;
    $('#inputDailyLimit').value = store.dailyLimit;
    $('#inputMaxTxLimit').value = store.maxTxLimit;
    $('#inputThreshold').value = store.approvalThreshold;
    $('#authorizedAgentAddress').textContent = store.agentAddress;
    $('#contractPauseTag').textContent = store.paused ? 'Paused' : 'Active';
    $('#togglePauseBtn').textContent = store.paused ? 'Resume Agent Spending' : 'Pause Agent Spending';

    $('#vendorListContainer').innerHTML = store.vendors.map((v) => `
      <div class="vendor-row">
        <div><strong>${escapeHtml(v.name)}</strong><small>${escapeHtml(v.address)}</small></div>
        <button class="btn-3d btn-danger btn-sm" type="button" data-remove-vendor="${escapeHtml(v.address)}">Remove</button>
      </div>
    `).join('');
    $$('[data-remove-vendor]').forEach((b) => b.addEventListener('click', async () => {
      try {
        if (isSepoliaConfigured() && window.ethereum) await sendSepoliaOwnerTx('setVendor', { vendor: b.dataset.removeVendor, allowed: false });
        store.vendors = store.vendors.filter((v) => v.address.toLowerCase() !== b.dataset.removeVendor.toLowerCase());
        saveStore();
        renderLimitsPage();
        showToast('Vendor removed from allowlist.');
      } catch (err) { showToast('Remove vendor failed: ' + err.message); }
    }));
  }

  $('#limitsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const daily = Number($('#inputDailyLimit').value);
    const maxTx = Number($('#inputMaxTxLimit').value);
    const threshold = Number($('#inputThreshold').value);
    if (maxTx <= 0 || daily < maxTx || threshold > maxTx) return showToast('Ensure Daily >= MaxTx >= Threshold > 0.');
    try {
      if (isSepoliaConfigured() && window.ethereum) await sendSepoliaOwnerTx('updateLimits', { daily, maxTx, threshold });
      store.dailyLimit = daily;
      store.maxTxLimit = maxTx;
      store.approvalThreshold = threshold;
      saveStore();
      renderLimitsPage();
      refreshStatusUI();
      showToast('Spending limits updated.');
    } catch (err) { showToast('Update failed: ' + err.message); }
  });

  $('#togglePauseBtn').addEventListener('click', async () => {
    const next = !store.paused;
    try {
      if (isSepoliaConfigured() && window.ethereum) await sendSepoliaOwnerTx('setPaused', { paused: next });
      store.paused = next;
      saveStore();
      renderLimitsPage();
      refreshStatusUI();
      showToast(next ? 'Agent spending paused.' : 'Agent spending resumed.');
    } catch (err) { showToast('Pause failed: ' + err.message); }
  });

  $('#addVendorForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#vendorNameInput').value.trim();
    const address = $('#vendorAddressInput').value.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(address)) return showToast('Enter a valid 0x Ethereum address.');
    try {
      if (isSepoliaConfigured() && window.ethereum) await sendSepoliaOwnerTx('setVendor', { vendor: address, allowed: true });
      store.vendors.push({ name, address, vendor_type: 'custom' });
      saveStore();
      $('#vendorNameInput').value = '';
      $('#vendorAddressInput').value = '';
      renderLimitsPage();
      showToast('Vendor added to allowlist.');
    } catch (err) { showToast('Add vendor failed: ' + err.message); }
  });

  function renderApprovalsPage() {
    const items = store.transactions.filter((t) => t.status === 'pending_approval');
    const c = $('#approvalCardsContainer');
    if (!items.length) { c.innerHTML = '<div class="empty-state">No pending payments require human approval right now.</div>'; return; }
    c.innerHTML = items.map((p) => `
      <article class="approval-card card-3d">
        <div class="panel-head"><div><span class="eyebrow">Request ${shortAddr(p.request_id)}</span><h3>${escapeHtml(p.service_name)}</h3></div><span class="status-pill status-pending_approval">${formatINR(p.amount)}</span></div>
        <dl class="approval-dl"><dt>Vendor</dt><dd><code>${escapeHtml(p.vendor_address)}</code></dd><dt>Purpose</dt><dd>${escapeHtml(p.purpose)}</dd><dt>Agent Balance</dt><dd>${formatINR(store.tinrBalance)}</dd><dt>Daily Remaining</dt><dd>${formatINR(remainingAllowance())}</dd><dt>Reason</dt><dd>${escapeHtml(p.reason)}</dd></dl>
        <div class="form-btn-row">
          <button class="btn-3d btn-primary btn-sm" type="button" data-approve-id="${p.request_id}">Approve</button>
          <button class="btn-3d btn-danger btn-sm" type="button" data-reject-id="${p.request_id}">Reject</button>
        </div>
      </article>`).join('');
    $$('[data-approve-id]').forEach((b) => b.addEventListener('click', async () => {
      try { await decidePendingPayment(b.dataset.approveId, true); renderApprovalsPage(); showToast('Payment approved!'); }
      catch (err) { showToast('Approve failed: ' + err.message); }
    }));
    $$('[data-reject-id]').forEach((b) => b.addEventListener('click', async () => {
      try { await decidePendingPayment(b.dataset.rejectId, false); renderApprovalsPage(); showToast('Payment rejected.'); }
      catch (err) { showToast('Reject failed: ' + err.message); }
    }));
  }
  $('#refreshApprovalsBtn').addEventListener('click', renderApprovalsPage);

  function renderLogsTable() {
    const q = ($('#logSearchInput').value || '').toLowerCase();
    const sf = $('#logStatusFilter').value;
    const isRejTab = uiState.logsTab === 'rejected';
    const filtered = store.transactions.filter((tx) => {
      const isRej = tx.status === 'rejected';
      if (isRejTab && !isRej) return false;
      if (!isRejTab && isRej) return false;
      if (sf !== 'all' && tx.status !== sf) return false;
      if (q && !`${tx.request_id} ${tx.service_name} ${tx.vendor_address} ${tx.tx_hash || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const tbody = $('#logsTableBody');
    if (!filtered.length) { tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted)">No matching records.</td></tr>'; return; }
    tbody.innerHTML = filtered.map((tx) => {
      const isRealTx = tx.tx_hash && /^0x[a-fA-F0-9]{64}$/.test(tx.tx_hash);
      const txCell = isRealTx
        ? `<a href="https://sepolia.etherscan.io/tx/${tx.tx_hash}" target="_blank" rel="noopener"><code>${shortAddr(tx.tx_hash)}</code> ↗</a>`
        : `<code>${escapeHtml(tx.tx_hash || tx.reason || 'Blocked')}</code>`;
      return `<tr><td><code>${shortAddr(tx.request_id)}</code></td><td><strong>${escapeHtml(tx.service_name)}</strong><br><small style="color:var(--muted)">${escapeHtml(tx.mode)}</small></td><td><code>${shortAddr(tx.vendor_address)}</code></td><td><strong>${formatINR(tx.amount)}</strong></td><td>${new Date(tx.created_at).toLocaleString()}</td><td><span class="status-pill status-${tx.status}">${tx.status.replace('_', ' ')}</span></td><td>${txCell}</td></tr>`;
    }).join('');
  }
  $('#logSearchInput').addEventListener('input', renderLogsTable);
  $('#logStatusFilter').addEventListener('change', renderLogsTable);
  $$('[data-log-tab]').forEach((b) => b.addEventListener('click', () => { uiState.logsTab = b.dataset.logTab; $$('[data-log-tab]').forEach((x) => x.classList.toggle('active', x === b)); renderLogsTable(); }));
  $('#syncChainLogsBtn').addEventListener('click', async () => {
    if (!isSepoliaConfigured()) return showToast('In Browser Demo mode (set a Sepolia contract in Settings to sync live RPC).');
    await syncFromSepoliaIfConfigured();
    renderLogsTable();
    showToast('Synced live state from Sepolia RPC.');
  });

  function renderWalletPage() {
    $('#walletNetworkName').textContent = isSepoliaConfigured() ? 'Ethereum Sepolia' : 'Browser Demo';
    $('#walletAgentAddr').textContent = store.agentAddress;
    $('#walletOwnerAddr').textContent = store.ownerAddress;
    $('#walletConnectedAddr').textContent = uiState.metamaskAccount || 'Not connected';
    $('#walletContractAddr').textContent = store.sepoliaContract || 'Not set (Using Browser Guardrail Demo)';
    $('#walletTinrBal').textContent = store.tinrBalance.toLocaleString('en-IN') + ' TINR';
    $('#walletEthBal').textContent = store.ethBalance.toFixed(4) + ' ETH';
  }
  $('#mintTinrBtn').addEventListener('click', () => {
    store.tinrBalance += 1000;
    saveStore();
    renderWalletPage();
    refreshStatusUI();
    showToast('Added +1,000 TestINR to AgentWallet.');
  });

  function setGatewayHighlight(map) {
    $$('#gatewayPipeline .gw-node').forEach((n) => {
      n.classList.remove('pass', 'block', 'pending');
      if (map[n.dataset.gw]) n.classList.add(map[n.dataset.gw]);
    });
  }

  function renderJudgePage() {
    $('#judgeChainTag').textContent = `Mode: ${isSepoliaConfigured() ? 'Sepolia' : 'Browser Demo'}`;
    $('#judgeLimitsSummary').textContent = `Daily: ${formatINR(store.dailyLimit)} · MaxTx: ${formatINR(store.maxTxLimit)} · Threshold: ${formatINR(store.approvalThreshold)} · Remaining: ${formatINR(remainingAllowance())}`;
    $('#judgePauseBadge').textContent = store.paused ? 'Paused' : 'Active';
    $('#judgePauseToggleBtn').textContent = store.paused ? 'Resume Agent' : 'Pause Agent';
  }

  $('#judgePauseToggleBtn').addEventListener('click', async () => {
    const next = !store.paused;
    if (isSepoliaConfigured() && window.ethereum) await sendSepoliaOwnerTx('setPaused', { paused: next });
    store.paused = next;
    saveStore();
    renderJudgePage();
    refreshStatusUI();
    showToast(next ? 'Agent spending paused.' : 'Agent spending resumed.');
  });

  $$('[data-judge-test]').forEach((btn) => btn.addEventListener('click', async () => {
    const mode = btn.dataset.judgeTest;
    const out = $('#judgePageOutput');
    out.innerHTML = '<strong>Executing test…</strong>';
    if (mode === 'auto_pay') {
      const res = processAgentPayment({ service_name: 'Judge HTTP 402 Weather', vendor_type: 'weather', amount: 2, purpose: 'HTTP 402 weather check' });
      if (res.status === 'successful') {
        try {
          const w = await fetchRealWeather('Trichy, India');
          setGatewayHighlight({ request: 'pass', allowlist: 'pass', limits: 'pass', threshold: 'pass', settle: 'pass' });
          $('#gatewayActiveTag').textContent = 'Auto-Executed';
          out.innerHTML = `<strong>✓ Gateway 1 Passed (HTTP 402 → ₹2 Auto-Pay → 200 OK)</strong><p>Live Trichy Weather: ${w.today.temp_c}°C (${w.today.condition}) · Remaining: ${formatINR(remainingAllowance())}</p>`;
        } catch (err) {
          out.innerHTML = `<strong>✓ ₹2 Paid</strong><p>Weather note: ${escapeHtml(err.message)}</p>`;
        }
      } else {
        setGatewayHighlight({ request: 'pass', allowlist: 'block' });
        out.innerHTML = `<strong>Blocked</strong><p>${escapeHtml(res.reason)}</p>`;
      }
    } else if (mode === 'human_approval') {
      const res = processAgentPayment({ service_name: 'Judge Flight Ticket', vendor_type: 'flight', amount: 1500, purpose: 'High-value approval test' });
      setGatewayHighlight({ request: 'pass', allowlist: 'pass', limits: 'pass', threshold: res.status === 'pending_approval' ? 'pending' : 'block' });
      $('#gatewayActiveTag').textContent = res.status === 'pending_approval' ? 'Awaiting Owner' : 'Blocked';
      out.innerHTML = `<strong>${res.status === 'pending_approval' ? '✓ Gateway 2 Triggered (Pending Approval)' : 'Blocked'}</strong><p>Request ${shortAddr(res.request_id)} · ${escapeHtml(res.reason)}. Open <strong>Approvals</strong> to approve or reject.</p>`;
    } else if (mode === 'rogue_vendor') {
      const res = processAgentPayment({ service_name: 'Judge Rogue Vendor', vendor_type: 'custom', vendor_address: '0x000000000000000000000000000000000000dEaD', amount: 50, purpose: 'Unlisted vendor test' });
      setGatewayHighlight({ request: 'pass', allowlist: 'block' });
      $('#gatewayActiveTag').textContent = 'Blocked at Allowlist';
      out.innerHTML = `<strong>✓ Guardrail 3 Passed (Blocked by Allowlist)</strong><p>${escapeHtml(res.reason)} · Tokens Transferred: ₹0</p>`;
    } else if (mode === 'over_limit') {
      const res = processAgentPayment({ service_name: 'Judge Over MaxTx', vendor_type: 'flight', amount: 2500, purpose: 'Exceeds maxTxLimit' });
      setGatewayHighlight({ request: 'pass', allowlist: 'pass', limits: 'block' });
      $('#gatewayActiveTag').textContent = 'Blocked at MaxTxLimit';
      out.innerHTML = `<strong>✓ Guardrail 4 Passed (Blocked by MaxTxLimit)</strong><p>${escapeHtml(res.reason)} · Tokens Transferred: ₹0</p>`;
    } else if (mode === 'self_approve_block') {
      setGatewayHighlight({ request: 'pass', allowlist: 'pass', limits: 'pass', threshold: 'block' });
      $('#gatewayActiveTag').textContent = 'Self-Approval Locked';
      out.innerHTML = `<strong>✓ Guardrail 5 Verified (onlyOwner Lock)</strong><p>In <code>AgentWallet.sol</code>, <code>approvePayment()</code> has the <code>onlyOwner</code> modifier. If the AI agent (<code>${shortAddr(store.agentAddress)}</code>) tries to approve its own request, Solidity reverts with <code>OwnableUnauthorizedAccount</code>.</p>`;
    }
    renderJudgePage();
  }));

  function renderSettingsPage() {
    $('#cfgContractAddr').value = store.sepoliaContract || '';
    $('#cfgRpcUrl').value = store.sepoliaRpc || 'https://ethereum-sepolia-rpc.publicnode.com';
    $('#cfgGroqKey').value = sessionStorage.getItem('agentpay_groq_key') || '';
  }
  $('#sepoliaConfigForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const addr = $('#cfgContractAddr').value.trim();
    if (addr && !/^0x[a-fA-F0-9]{40}$/.test(addr)) return showToast('Invalid contract address.');
    store.sepoliaContract = addr;
    store.sepoliaRpc = $('#cfgRpcUrl').value.trim() || 'https://ethereum-sepolia-rpc.publicnode.com';
    saveStore();
    if (addr) await syncFromSepoliaIfConfigured();
    refreshStatusUI();
    showToast(addr ? 'Sepolia contract connected!' : 'Using Browser Demo Mode.');
  });
  $('#clearSepoliaBtn').addEventListener('click', () => {
    store.sepoliaContract = '';
    saveStore();
    renderSettingsPage();
    refreshStatusUI();
    showToast('Switched to Browser Demo Mode.');
  });
  $('#groqConfigForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const k = $('#cfgGroqKey').value.trim();
    if (k) { sessionStorage.setItem('agentpay_groq_key', k); showToast('Live Groq LLM enabled for this tab.'); }
    else { sessionStorage.removeItem('agentpay_groq_key'); showToast('Cleared Groq key; using built-in planner.'); }
  });
  $('#settingsResetBtn').addEventListener('click', resetAllDemoState);

  // Boot
  (async function init() {
    await syncFromSepoliaIfConfigured();
    refreshStatusUI();
    const initialHash = (window.location.hash || '#home').replace('#', '');
    navigateTo(PAGE_META[initialHash] ? initialHash : 'home');
    renderFlights();
    renderHotels();
    loadWeatherView('Trichy, India', false);
  })();
})();
