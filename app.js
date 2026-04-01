/* =========================================
   1. 設定與變數
========================================= */
const CONFIG = {
  CLIENT_ID:
    '789027219353-4tals24qk6b2psi92dpuoltcml9opm45.apps.googleusercontent.com',
  SPREADSHEET_ID: '1As_n0RslGOLP9vUfXw9jpIx8z7XGpq0PPlMZ-nI-c68',
  SHEET_RECORDS: '記帳紀錄',
  SHEET_FIELDS: '欄位表',
  SCOPES: 'https://www.googleapis.com/auth/spreadsheets',
};

const FIXED_INCOME_CATEGORIES = ['薪資', '家人贊助', '其他'];
const CATEGORY_ICONS = { 薪資: '💰', 家人贊助: '🎁', 其他: '✨' };
const CHART_COLORS = [
  '#6c5ce7',
  '#a29bfe',
  '#81ecec',
  '#fab1a0',
  '#ff7675',
  '#fdcb6e',
  '#00b894',
];

let accessToken = '';
let tokenClient = null;
let myChart = null;
let fieldOptions = { expenseCategories: [], paymentMethods: [] };
let currentMonth = '';
let records = [];

const $ = (sel) => document.querySelector(sel);
const els = {
  btnSignIn: $('#btnSignIn'),
  btnSignOut: $('#btnSignOut'),
  btnRefresh: $('#btnRefresh'),
  btnSubmit: $('#btnSubmit'),
  status: $('#status'),
  form: $('#recordForm'),
  fDate: $('#fDate'),
  fType: $('#fType'),
  fCategory: $('#fCategory'),
  fPayment: $('#fPayment'),
  fAmount: $('#fAmount'),
  fDescription: $('#fDescription'),
  monthPicker: $('#monthPicker'),
  sumIncome: $('#sumIncome'),
  sumExpense: $('#sumExpense'),
  sumNet: $('#sumNet'),
  tbody: $('#recordsTbody'),
};

/* =========================================
   2. 核心函式定義 (放在初始化之前)
========================================= */

// 關鍵修正：將函式掛載到 window，並確保它在 IIFE 之前就存在
window.initGisClient = function () {
  if (typeof google === 'undefined') return;

  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.CLIENT_ID,
    scope: CONFIG.SCOPES,
    callback: (resp) => {
      if (resp.error) {
        showStatus(`登入失敗: ${resp.error}`, 'error');
        return;
      }
      accessToken = resp.access_token;
      afterSignedIn();
    },
  });
  els.btnSignIn.disabled = false;
  console.log('GIS Client 已經就緒');
};

async function afterSignedIn() {
  toggleUiState(true);
  showStatus('🔑 登入成功！', 'success');
  try {
    await loadFieldSettings();
    populatePaymentDropdown();
    populateCategoryDropdown(els.fType.value);
    await fetchAndRenderData();
  } catch (err) {
    showStatus(`載入失敗: ${err.message}`, 'error');
  }
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  headers.set('Content-Type', 'application/json');
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) throw new Error(`API 錯誤 ${res.status}`);
  return res.json();
}

async function loadFieldSettings() {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${CONFIG.SPREADSHEET_ID}/values/${encodeURIComponent(CONFIG.SHEET_FIELDS + '!A:C')}`;
  const data = await apiFetch(url);
  const rows = data.values || [];
  fieldOptions.expenseCategories = [];
  fieldOptions.paymentMethods = [];
  for (let i = 1; i < rows.length; i++) {
    const [type, cat, pay] = rows[i];
    if (cat && (type === '支出' || !type))
      fieldOptions.expenseCategories.push(cat.trim());
    if (pay) fieldOptions.paymentMethods.push(pay.trim());
  }
}

function populateCategoryDropdown(type) {
  const options =
    type === '收入' ? FIXED_INCOME_CATEGORIES : fieldOptions.expenseCategories;
  els.fCategory.innerHTML = options
    .map((cat) => `<option value="${cat}">${cat}</option>`)
    .join('');
}

function populatePaymentDropdown() {
  els.fPayment.innerHTML = fieldOptions.paymentMethods
    .map((p) => `<option value="${p}">${p}</option>`)
    .join('');
}

async function fetchAndRenderData() {
  showStatus('🔄 更新中...', 'success');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${CONFIG.SPREADSHEET_ID}/values/${encodeURIComponent(CONFIG.SHEET_RECORDS + '!A:G')}`;
  try {
    const data = await apiFetch(url);
    const rows = data.values || [];
    records = rows
      .slice(1)
      .map((r) => ({
        Date: r[1],
        Type: r[2],
        Category: r[3],
        Amount: Number(r[4]) || 0,
        Description: r[5],
        Payment: r[6],
      }))
      .filter((r) => r.Date && r.Date.startsWith(currentMonth));
    renderUI();
    showStatus('✅ 已同步', 'success');
  } catch (err) {
    showStatus('同步失敗', 'error');
  }
}

async function handleSubmit(e) {
  e.preventDefault();
  els.btnSubmit.disabled = true;
  const row = [
    Date.now().toString(),
    els.fDate.value,
    els.fType.value,
    els.fCategory.value,
    els.fAmount.value,
    els.fDescription.value,
    els.fPayment.value,
  ];
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${CONFIG.SPREADSHEET_ID}/values/${encodeURIComponent(CONFIG.SHEET_RECORDS + '!A:G')}:append?valueInputOption=USER_ENTERED`;
  try {
    await apiFetch(url, {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    });
    els.fAmount.value = '';
    els.fDescription.value = '';
    await fetchAndRenderData();
    showStatus('🎉 記帳成功！', 'success');
  } catch (err) {
    showStatus('新增失敗', 'error');
  } finally {
    els.btnSubmit.disabled = false;
  }
}

function renderUI() {
  const sorted = [...records].sort((a, b) => b.Date.localeCompare(a.Date));
  els.tbody.innerHTML = sorted
    .map(
      (r) => `
    <tr>
      <td>${r.Date}</td>
      <td><span class="${r.Type === '收入' ? 'income-tag' : 'expense-tag'}">${r.Type}</span></td>
      <td>${r.Category}</td>
      <td>${r.Amount.toLocaleString()}</td>
      <td>${r.Description}</td>
      <td>${r.Payment}</td>
    </tr>`,
    )
    .join('');

  let inc = 0,
    exp = 0;
  records.forEach((r) =>
    r.Type === '收入' ? (inc += r.Amount) : (exp += r.Amount),
  );
  els.sumIncome.textContent = inc.toLocaleString();
  els.sumExpense.textContent = exp.toLocaleString();
  els.sumNet.textContent = (inc - exp).toLocaleString();

  renderChart(records.filter((r) => r.Type === '支出'));
}

function renderChart(expRecords) {
  const ctx = $('#expenseChart').getContext('2d');
  if (myChart) myChart.destroy();
  const map = {};
  expRecords.forEach(
    (r) => (map[r.Category] = (map[r.Category] || 0) + r.Amount),
  );
  myChart = new Chart(ctx, {
    type: 'pie',
    data: {
      labels: Object.keys(map),
      datasets: [{ data: Object.values(map), backgroundColor: CHART_COLORS }],
    },
    options: { responsive: true, maintainAspectRatio: false },
  });
}

function showStatus(msg, type) {
  els.status.textContent = msg;
  els.status.className = `status ${type}`;
}
function toggleUiState(signedIn) {
  els.btnSignIn.style.display = signedIn ? 'none' : 'block';
  els.btnSignOut.style.display = signedIn ? 'block' : 'none';
  els.btnRefresh.disabled = !signedIn;
  els.btnSubmit.disabled = !signedIn;
  els.monthPicker.disabled = !signedIn;
}

/* =========================================
   3. 頁面初始化執行 (最後跑)
========================================= */
(() => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  els.fDate.value = `${yyyy}-${mm}-${String(now.getDate()).padStart(2, '0')}`;
  currentMonth = `${yyyy}-${mm}`;
  els.monthPicker.value = currentMonth;

  // 綁定按鈕事件
  els.btnSignIn.addEventListener('click', () =>
    tokenClient.requestAccessToken({ prompt: 'consent' }),
  );
  els.btnSignOut.addEventListener('click', () =>
    google.accounts.oauth2.revoke(accessToken, () => location.reload()),
  );
  els.fType.addEventListener('change', () =>
    populateCategoryDropdown(els.fType.value),
  );
  els.monthPicker.addEventListener('change', (e) => {
    currentMonth = e.target.value;
    fetchAndRenderData();
  });
  els.btnRefresh.addEventListener('click', fetchAndRenderData);
  els.form.addEventListener('submit', handleSubmit);

  // 檢查是否 Google GIS 已經先載入好了
  if (window.gisReady) {
    window.initGisClient();
  }
})();
