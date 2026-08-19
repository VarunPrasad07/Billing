/* ====================================================
   DC SOLUTIONS – PAYMENT RECEIPT GENERATOR
   app.js — Complete Application Logic
   ==================================================== */

'use strict';

// ════════════════════════════════════════════════════
// STATE
// ════════════════════════════════════════════════════
const STATE = {
  receiptNo: '',
  date: '',
  receivedFrom: '',
  contact: '',
  paymentOf: '',
  desc: '',
  items: [],
  sigReceiverData: null,
  sigDcData: null,
};

let nextReceiptCounter = 1;
let sigDrawing = {};  // { receiver: {canvas, ctx, drawing}, dc: {canvas, ctx, drawing} }

// ════════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  loadCounter();
  initSignaturePads();
  loadDraftOrNew();
  setupItemsContainer(10); // default 10 rows
  renderAll();
});

function loadDraftOrNew() {
  const draft = localStorage.getItem('dc_receipt_draft');
  if (draft) {
    try {
      const parsed = JSON.parse(draft);
      Object.assign(STATE, parsed);
      fillFormFromState();
      loadDefaultDcSig(true);
      showToast('Draft loaded ✓');
    } catch(e) {
      generateNewReceipt(false);
    }
  } else {
    generateNewReceipt(false);
  }
}

// ════════════════════════════════════════════════════
// RECEIPT NUMBER & DATE
// ════════════════════════════════════════════════════
function loadCounter() {
  const saved = localStorage.getItem('dc_receipt_counter');
  nextReceiptCounter = saved ? parseInt(saved, 10) : 1;
}

function saveCounter() {
  localStorage.setItem('dc_receipt_counter', nextReceiptCounter.toString());
}

function generateReceiptNo() {
  const year = new Date().getFullYear();
  const num  = String(nextReceiptCounter).padStart(4, '0');
  return `DC-${year}-${num}`;
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// ════════════════════════════════════════════════════
// ITEMS MANAGEMENT
// ════════════════════════════════════════════════════
function setupItemsContainer(count) {
  if (STATE.items.length === 0) {
    STATE.items = Array.from({ length: count }, (_, i) => ({ id: i + 1, particular: '', amount: '' }));
  }
  renderItemRows();
}

function renderItemRows() {
  const container = document.getElementById('items-container');
  container.innerHTML = '';
  STATE.items.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'item-row';
    row.id = `item-row-${item.id}`;
    row.innerHTML = `
      <div class="item-row-num">${idx + 1}</div>
      <div class="item-row-inputs">
        <input type="text" class="item-input" placeholder="Particulars" value="${escHtml(item.particular)}"
          oninput="updateItem(${item.id}, 'particular', this.value)" />
        <input type="number" class="item-input amount-input" placeholder="Amount ₹" value="${item.amount}"
          min="0" step="0.01"
          oninput="updateItem(${item.id}, 'amount', this.value)" />
      </div>
      <button class="btn-remove-row" title="Remove row" onclick="removeRow(${item.id})">
        <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
      </button>
    `;
    container.appendChild(row);
  });
  renderReceiptTable();
  calcTotal();
}

function updateItem(id, field, value) {
  const item = STATE.items.find(i => i.id === id);
  if (!item) return;
  item[field] = value;
  renderReceiptTable();
  calcTotal();
}

function addRow() {
  const maxId = STATE.items.reduce((m, i) => Math.max(m, i.id), 0);
  STATE.items.push({ id: maxId + 1, particular: '', amount: '' });
  renderItemRows();
}

function removeRow(id) {
  if (STATE.items.length <= 1) { showToast('At least one row required'); return; }
  STATE.items = STATE.items.filter(i => i.id !== id);
  renderItemRows();
}

// ════════════════════════════════════════════════════
// RECEIPT TABLE RENDER
// ════════════════════════════════════════════════════
function renderReceiptTable() {
  const tbody = document.getElementById('receipt-tbody');
  tbody.innerHTML = '';
  STATE.items.forEach((item, idx) => {
    const tr = document.createElement('tr');
    const amtDisplay = item.amount !== '' ? formatINR(parseFloat(item.amount) || 0) : '';
    tr.innerHTML = `
      <td class="td-sno">${idx + 1}.</td>
      <td>${escHtml(item.particular)}</td>
      <td class="td-amount">${amtDisplay}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ════════════════════════════════════════════════════
// TOTAL CALCULATION & AMOUNT IN WORDS
// ════════════════════════════════════════════════════
function calcTotal() {
  const total = STATE.items.reduce((sum, item) => {
    const v = parseFloat(item.amount);
    return sum + (isNaN(v) ? 0 : v);
  }, 0);

  const formatted = formatINR(total);
  setDisp('disp-total', `${formatted}`);
  setDisp('disp-total-box', formatted);

  const words = amountToWords(total);
  setDisp('disp-words', words);
}

function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

// ── Amount to Words (Indian Numbering) ──
function amountToWords(amount) {
  if (isNaN(amount) || amount < 0) return 'Zero Rupees Only';

  const paise = Math.round((amount % 1) * 100);
  const rupees = Math.floor(amount);

  let result = '';
  if (rupees > 0) {
    result += `Rupees ${toWords(rupees)}`;
  }
  if (paise > 0) {
    result += (result ? ' and ' : '') + `${toWords(paise)} Paise`;
  }
  if (!result) result = 'Zero Rupees';
  return result + ' Only';
}

const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
              'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
              'Seventeen', 'Eighteen', 'Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function toWords(n) {
  if (n === 0) return 'Zero';
  if (n < 0) return 'Negative ' + toWords(-n);
  if (n < 20) return ones[n];
  if (n < 100) return tens[Math.floor(n/10)] + (n%10 ? ' ' + ones[n%10] : '');
  if (n < 1000) return ones[Math.floor(n/100)] + ' Hundred' + (n%100 ? ' ' + toWords(n%100) : '');
  if (n < 100000) return toWords(Math.floor(n/1000)) + ' Thousand' + (n%1000 ? ' ' + toWords(n%1000) : '');
  if (n < 10000000) return toWords(Math.floor(n/100000)) + ' Lakh' + (n%100000 ? ' ' + toWords(n%100000) : '');
  return toWords(Math.floor(n/10000000)) + ' Crore' + (n%10000000 ? ' ' + toWords(n%10000000) : '');
}

// ════════════════════════════════════════════════════
// FIELD SYNC  (sidebar → receipt preview)
// ════════════════════════════════════════════════════
function syncField(key, value) {
  const map = {
    'receipt-no': 'receiptNo',
    'received-from': 'receivedFrom',
    'contact': 'contact',
    'payment-of': 'paymentOf',
    'desc': 'desc',
  };
  const stateKey = map[key] || key;
  STATE[stateKey] = value;
  renderMetaFields();
}

function syncDate(isoDate) {
  STATE.date = isoDate;
  renderMetaFields();
}

function renderMetaFields() {
  setDisp('disp-receipt-no', STATE.receiptNo);
  setDisp('disp-date', formatDate(STATE.date));
  setDisp('disp-received-from', STATE.receivedFrom);
  setDisp('disp-contact', STATE.contact);
  setDisp('disp-payment-of', STATE.paymentOf);
  setDisp('disp-desc', STATE.desc);

  // Toggle desc row visibility
  const descRow = document.getElementById('disp-desc-row');
  if (descRow) descRow.style.display = STATE.desc ? 'flex' : 'none';
}

function renderAll() {
  renderMetaFields();
  renderReceiptTable();
  calcTotal();
  embedSigsToReceipt();
}

// ════════════════════════════════════════════════════
// FORM ↔ STATE SYNC
// ════════════════════════════════════════════════════
function fillFormFromState() {
  setInput('inp-receipt-no', STATE.receiptNo);
  setInput('inp-date', STATE.date);
  setInput('inp-received-from', STATE.receivedFrom);
  setInput('inp-contact', STATE.contact);
  setInput('inp-payment-of', STATE.paymentOf);
  setInput('inp-desc', STATE.desc);
  renderItemRows();
}

// ════════════════════════════════════════════════════
// ACTION BUTTONS
// ════════════════════════════════════════════════════

/* ── New Receipt ── */
function newReceipt() {
  nextReceiptCounter++;
  saveCounter();
  generateNewReceipt(true);
}

function generateNewReceipt(showMsg) {
  STATE.receiptNo     = generateReceiptNo();
  STATE.date          = todayISO();
  STATE.receivedFrom  = '';
  STATE.contact       = '';
  STATE.paymentOf     = '';
  STATE.desc          = '';
  STATE.items         = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, particular: '', amount: '' }));
  STATE.sigReceiverData = null;
  STATE.sigDcData       = null;

  fillFormFromState();
  clearSig('receiver', true);
  clearSig('dc', true);
  loadDefaultDcSig(true);
  renderAll();

  if (showMsg) showToast('New receipt created ✓');
}

/* ── Save Draft ── */
function saveDraft() {
  // Capture signature data before saving
  const rcvCanvas = document.getElementById('sig-receiver');
  const dcCanvas  = document.getElementById('sig-dc');
  STATE.sigReceiverData = rcvCanvas ? rcvCanvas.toDataURL() : null;
  STATE.sigDcData       = dcCanvas  ? dcCanvas.toDataURL()  : null;

  localStorage.setItem('dc_receipt_draft', JSON.stringify(STATE));
  const now = new Date().toLocaleTimeString('en-IN');
  document.getElementById('draft-status').textContent = `Draft saved at ${now}`;
  showToast('Draft saved ✓');
}

/* ── Print ── */
function printReceipt() {
  // Embed sig images into receipt display areas
  embedSigsToReceipt();
  window.print();
}

/* ── Reset ── */
function resetReceipt() {
  if (!confirm('Are you sure you want to reset all data? This cannot be undone.')) return;
  localStorage.removeItem('dc_receipt_draft');
  nextReceiptCounter = 1;
  saveCounter();
  generateNewReceipt(true);
  document.getElementById('draft-status').textContent = 'No draft saved';
  showToast('Receipt reset');
}

/* ── Download PDF ── */
async function downloadPDF() {
  embedSigsToReceipt();
  showLoading('Generating PDF…');

  try {
    const { jsPDF } = window.jspdf;
    const canvas = await captureReceiptCanvas(2);

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297);

    pdf.save(`DC-Solutions-Receipt-${STATE.receiptNo || 'receipt'}.pdf`);
    showToast('PDF downloaded ✓');
  } catch(err) {
    console.error(err);
    showToast('PDF generation failed. Try Print instead.');
  } finally {
    hideLoading();
  }
}

/* ── Download PNG ── */
async function downloadPNG() {
  embedSigsToReceipt();
  showLoading('Generating PNG…');

  try {
    const canvas = await captureReceiptCanvas(3);
    const link = document.createElement('a');
    link.download = `DC-Solutions-Receipt-${STATE.receiptNo || 'receipt'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('PNG downloaded ✓');
  } catch(err) {
    console.error(err);
    showToast('PNG generation failed.');
  } finally {
    hideLoading();
  }
}

/* ── Shared off-screen capture helper ── */
async function captureReceiptCanvas(scale) {
  const W = 794, H = 1123;

  // Deep-clone the receipt
  const original = document.getElementById('receipt');
  const clone = original.cloneNode(true);

  // Replace ONLY the logo images with the embedded base64 data URL.
  // Signature images are already data URLs (set by embedSigsToReceipt) — do NOT touch them.
  function swapLogos(root) {
    if (typeof LOGO_DATA_URL === 'undefined') return;
    root.querySelectorAll('img').forEach(img => {
      const s = img.getAttribute('src') || '';
      // Replace only if src is a file reference (not already a data: URL)
      if (!s.startsWith('data:')) {
        img.src = LOGO_DATA_URL;
      }
    });
  }
  swapLogos(clone);

  // Style the clone for exact A4 pixel dimensions
  Object.assign(clone.style, {
    width: W + 'px',
    maxWidth: W + 'px',
    minHeight: H + 'px',
    height: H + 'px',
    overflow: 'hidden',
    position: 'absolute',
    top: '0',
    left: '0',
    boxShadow: 'none',
    borderRadius: '0',
    zIndex: '-9999',
    pointerEvents: 'none',
  });

  // Use a wrapper that is in-DOM but invisible so mobile browsers render it fully
  const wrapper = document.createElement('div');
  Object.assign(wrapper.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: W + 'px',
    height: H + 'px',
    overflow: 'hidden',
    opacity: '0',
    pointerEvents: 'none',
    zIndex: '-9999',
    background: '#ffffff',
  });
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  // Allow browser to fully paint the clone (longer wait for mobile)
  await new Promise(r => setTimeout(r, 300));

  const canvas = await html2canvas(clone, {
    scale,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    scrollX: 0,
    scrollY: 0,
    windowWidth: W,
    windowHeight: H,
    x: 0,
    y: 0,
    width: W,
    height: H,
    logging: false,
    imageTimeout: 15000,
    onclone: (clonedDoc) => {
      // 1. Ensure logo images use embedded base64 in the cloned document too.
      if (typeof LOGO_DATA_URL !== 'undefined') {
        clonedDoc.querySelectorAll('img').forEach(img => {
          const s = img.getAttribute('src') || '';
          if (!s.startsWith('data:')) {
            img.src = LOGO_DATA_URL;
          }
        });
      }

      // 2. Guarantee DC signature image exists in cloned doc
      const clonedDispDc = clonedDoc.getElementById('disp-sig-dc');
      if (clonedDispDc && typeof SIGN_DATA_URL !== 'undefined') {
        const dcCanvas = document.getElementById('sig-dc');
        if (dcCanvas && !isCanvasEmpty(dcCanvas)) {
          clonedDispDc.innerHTML = `<img src="${dcCanvas.toDataURL()}" alt="DC Solutions Signature" />`;
        } else {
          clonedDispDc.innerHTML = `<img src="${SIGN_DATA_URL}" alt="DC Solutions Signature" />`;
        }
      }

      // 3. Guarantee Receiver signature image/text exists in cloned doc
      const clonedDispRcv = clonedDoc.getElementById('disp-sig-receiver');
      if (clonedDispRcv) {
        const rcvCanvas = document.getElementById('sig-receiver');
        if (rcvCanvas && !isCanvasEmpty(rcvCanvas)) {
          clonedDispRcv.innerHTML = `<img src="${rcvCanvas.toDataURL()}" alt="Receiver Signature" />`;
        } else if (STATE.receivedFrom) {
          clonedDispRcv.innerHTML = `<span class="sig-text">${escHtml(STATE.receivedFrom)}</span>`;
        }
      }
    },
  });

  document.body.removeChild(wrapper);
  return canvas;
}

// ════════════════════════════════════════════════════
// SIGNATURE PADS
// ════════════════════════════════════════════════════
function initSignaturePads() {
  setupSigPad('sig-receiver', 'receiver');
  setupSigPad('sig-dc', 'dc');
  loadDefaultDcSig();
}

function loadDefaultDcSig(silent = false) {
  if (typeof SIGN_DATA_URL === 'undefined') return;
  const dcCanvas = document.getElementById('sig-dc');
  if (!dcCanvas) return;

  const img = new Image();
  img.onload = () => {
    const ctx = dcCanvas.getContext('2d');
    ctx.clearRect(0, 0, dcCanvas.width, dcCanvas.height);
    ctx.drawImage(img, 0, 0, dcCanvas.width, dcCanvas.height);
    STATE.sigDcData = dcCanvas.toDataURL();
    embedSigsToReceipt();
    if (!silent) showToast('Loaded default DC signature');
  };
  img.src = SIGN_DATA_URL;
}

function setupSigPad(canvasId, key) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#1a3a8f';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  sigDrawing[key] = { canvas, ctx, drawing: false, lastX: 0, lastY: 0 };

  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches ? e.touches[0] : e;
    return {
      x: (touch.clientX - rect.left) * (canvas.width / rect.width),
      y: (touch.clientY - rect.top)  * (canvas.height / rect.height),
    };
  }

  canvas.addEventListener('mousedown', (e) => {
    const pos = getPos(e);
    sigDrawing[key].drawing = true;
    sigDrawing[key].lastX = pos.x;
    sigDrawing[key].lastY = pos.y;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  });
  canvas.addEventListener('mousemove', (e) => {
    if (!sigDrawing[key].drawing) return;
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    sigDrawing[key].lastX = pos.x;
    sigDrawing[key].lastY = pos.y;
  });
  canvas.addEventListener('mouseup', () => { sigDrawing[key].drawing = false; });
  canvas.addEventListener('mouseleave', () => { sigDrawing[key].drawing = false; });

  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const pos = getPos(e);
    sigDrawing[key].drawing = true;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (!sigDrawing[key].drawing) return;
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  }, { passive: false });
  canvas.addEventListener('touchend', () => { sigDrawing[key].drawing = false; });
}

function clearSig(key, silent = false) {
  const pad = sigDrawing[key];
  if (!pad) return;
  pad.ctx.clearRect(0, 0, pad.canvas.width, pad.canvas.height);
  if (key === 'receiver') {
    STATE.sigReceiverData = null;
    const dispEl = document.getElementById(`disp-sig-${key}`);
    if (dispEl) dispEl.innerHTML = '';
    if (!silent) showToast('Receiver signature cleared');
    embedSigsToReceipt();
  } else {
    // Reset DC Solutions signature to default sign.png
    STATE.sigDcData = null;
    loadDefaultDcSig(true);
    if (!silent) showToast('Reset to default DC signature');
  }
}

function embedSigsToReceipt() {
  // Embed receiver sig
  const rcvCanvas = document.getElementById('sig-receiver');
  const dispRcv   = document.getElementById('disp-sig-receiver');
  if (rcvCanvas && dispRcv) {
    if (!isCanvasEmpty(rcvCanvas)) {
      dispRcv.innerHTML = `<img src="${rcvCanvas.toDataURL()}" alt="Receiver Signature" />`;
    } else if (STATE.receivedFrom) {
      dispRcv.innerHTML = `<span class="sig-text">${escHtml(STATE.receivedFrom)}</span>`;
    } else {
      dispRcv.innerHTML = '';
    }
  }

  // Embed DC sig - Always use default sign.png unless custom signature is drawn
  const dcCanvas = document.getElementById('sig-dc');
  const dispDc   = document.getElementById('disp-sig-dc');
  if (dispDc) {
    if (dcCanvas && !isCanvasEmpty(dcCanvas)) {
      dispDc.innerHTML = `<img src="${dcCanvas.toDataURL()}" alt="DC Solutions Signature" />`;
    } else if (typeof SIGN_DATA_URL !== 'undefined') {
      dispDc.innerHTML = `<img src="${SIGN_DATA_URL}" alt="DC Solutions Signature" />`;
    }
  }
}

function isCanvasEmpty(canvas) {
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return !data.some(ch => ch !== 0);
}

// ════════════════════════════════════════════════════
// UTILITIES
// ════════════════════════════════════════════════════
function setDisp(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val || '';
}

function setInput(id, val) {
  const el = document.getElementById(id);
  if (!el) return;
  el.value = val || '';
}

function escHtml(str) {
  return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function showLoading(msg) {
  document.getElementById('loading-text').textContent = msg;
  document.getElementById('loading-overlay').classList.add('active');
}
function hideLoading() {
  document.getElementById('loading-overlay').classList.remove('active');
}
