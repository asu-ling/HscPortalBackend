/* ========= 基礎工具 ========= */
const store = {
  get(k, f = []) {
    try { return JSON.parse(localStorage.getItem(k)) ?? f; }
    catch { return f; }
  },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
};
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const uid = () =>
  (crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);

/* ========= 本頁設定（焦點新書） ========= */
const KEY     = 'books.focus';      // 資料 key
const KEY_UI  = 'books.focus.ui';   // UI 狀態 key（每頁/搜尋）
let books     = store.get(KEY, []);
let uiState   = Object.assign({ pageSize: 20, search: '' }, store.get(KEY_UI, {}));

/* ========= DOM ========= */
const form     = $('#book-form');
const titleI   = $('#book-title');
const authorI  = $('#book-author');
const yearI    = $('#book-year');
const publI    = $('#book-publisher');
const callnoI  = $('#book-callno');
const locI     = $('#book-location');
const barcodeI = $('#book-barcode');
const coverI   = $('#book-cover');
const fileI    = $('#book-file');
const btnClear = $('#btn-clear');

const searchI  = $('#search');
const pageSel  = $('#page-size');
const batchBtn = $('#batch-del');
const checkAll = $('#check-all');

const tbody    = $('#tbody');
const pgInfo   = $('#pg-info');

let PAGE_SIZE   = parseInt(uiState.pageSize, 10) || 20;
let currentPage = 1;

/* ========= 圖片壓縮（上傳檔） ========= */
function fileToDataURLResized(file, maxW=1200, maxH=1600, quality=0.85){
  return new Promise((resolve, reject)=>{
    if (!file || !file.type?.startsWith('image/')) return resolve('');
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const ratio = Math.min(maxW/width, maxH/height, 1);
        width  = Math.round(width  * ratio);
        height = Math.round(height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0,0,width,height);
        ctx.drawImage(img, 0, 0, width, height);
        try{
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        }catch{ resolve(''); }
      };
      img.onerror = () => resolve('');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ========= 初始化 UI 狀態 ========= */
(function initUI(){
  if (pageSel) pageSel.value = String(PAGE_SIZE);
  if (searchI) searchI.value = uiState.search || '';
})();

/* ========= 分頁控制 ========= */
$('#pg-first')?.addEventListener('click', ()=>{ currentPage = 1; render(); });
$('#pg-prev') ?.addEventListener('click', ()=>{ if(currentPage>1){ currentPage--; render(); }});
$('#pg-next') ?.addEventListener('click', ()=>{ const {totalPages}=getFiltered(); if(currentPage<totalPages){ currentPage++; render(); }});
$('#pg-last') ?.addEventListener('click', ()=>{ const {totalPages}=getFiltered(); currentPage = totalPages; render(); });

pageSel?.addEventListener('change', ()=>{
  PAGE_SIZE = parseInt(pageSel.value,10) || 20;
  uiState.pageSize = PAGE_SIZE;
  store.set(KEY_UI, uiState);
  currentPage = 1;
  render();
});

/* ========= 小工具 ========= */
function debounce(fn, wait=240){
  let t = null;
  return (...args)=>{
    clearTimeout(t);
    t = setTimeout(()=>fn(...args), wait);
  };
}

/* ========= 渲染 ========= */
function getFiltered(){
  const kw = (searchI?.value || '').trim();
  let list = books.slice().sort((a,b)=> (b.createdAt||'').localeCompare(a.createdAt||''));
  if (kw){
    list = list.filter(b=>{
      const bag = [
        b.title, b.author, b.publisher, b.callno,
        b.location, b.barcode, String(b.year || '')
      ].join(' ').toLowerCase();
      return bag.includes(kw.toLowerCase());
    });
  }
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1,currentPage), totalPages);
  const start = (currentPage-1)*PAGE_SIZE;
  const pageRows = list.slice(start, start+PAGE_SIZE);
  return { list, totalPages, pageRows };
}

function render(){
  const { list, totalPages, pageRows } = getFiltered();

  tbody.innerHTML = pageRows.map(b => {
    const coverSrc = b.imgData || b.cover || '';
    const coverCell = coverSrc
      ? `
        <img src="${coverSrc}" alt=""
             onclick="window.open('${coverSrc}','_blank')"
             onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';">
        <span class="no-cover" style="color:#9bb2b6;display:none">（無封面）</span>
      `
      : `<span style="color:#9bb2b6">（無封面）</span>`;

    return `
      <tr>
        <td><input type="checkbox" class="row-check" data-id="${b.id}"></td>
        <td>${coverCell}</td>
        <td>${b.title || '-'}</td>
        <td>${b.author || '-'}</td>
        <td>${b.year || '-'}</td>
        <td>${b.publisher || '-'}</td>
        <td>${b.callno || '-'}</td>
        <td>${b.location || '-'}</td>
        <td>${b.barcode || '-'}</td>
        <td>
          <button class="btn btn-danger" data-del="${b.id}">刪除</button>
        </td>
      </tr>
    `;
  }).join('') || `<tr><td colspan="10" style="color:#8aa2a5;">目前沒有資料</td></tr>`;

  pgInfo.textContent = `第 ${currentPage} / ${totalPages} 頁（共 ${list.length} 筆）`;
  if (checkAll) checkAll.checked = false;
  updateBatchState();
}

/* ========= 事件：新增 ========= */
form?.addEventListener('submit', async (e)=>{
  e.preventDefault();

  // 優先使用上傳圖片；若沒有則使用網址；都沒有就空
  let imgData = '';
  try { imgData = await fileToDataURLResized(fileI?.files?.[0]); } catch {}
  const cover = coverI.value.trim();

  const data = {
    id: uid(),
    title:     titleI.value.trim(),
    author:    authorI.value.trim(),
    year:      yearI.value ? parseInt(yearI.value, 10) : '',
    publisher: publI.value.trim(),
    callno:    callnoI.value.trim(),
    location:  locI.value.trim(),
    barcode:   barcodeI.value.trim(),
    cover,              // 網址（可空）
    imgData,            // 上傳圖片的 dataURL（可空）
    createdAt: new Date().toISOString()
  };

  if (!data.title) { alert('請輸入書名'); titleI.focus(); return; }

  books.unshift(data);
  try{
    store.set(KEY, books);
  }catch{
    // localStorage 可能爆滿：移除剛加入的並提示
    books.shift();
    alert('儲存失敗：本機儲存空間不足（localStorage）。請改用較小張圖片或僅填圖片網址。');
    return;
  }

  form.reset();
  titleI.focus();
  render();
});

btnClear?.addEventListener('click', ()=>{
  form?.reset();
  titleI?.focus();
});

/* ========= 查詢（debounce + 狀態保存） ========= */
const onSearch = debounce(()=>{
  uiState.search = (searchI?.value || '').trim();
  store.set(KEY_UI, uiState);
  currentPage=1;
  render();
}, 240);
searchI?.addEventListener('input', onSearch);

/* ========= 列表操作 ========= */
tbody?.addEventListener('click', e=>{
  const delId = e.target?.dataset?.del;
  if (delId){
    if (!confirm('確定要刪除此筆資料？')) return;
    books = books.filter(b => b.id !== delId);
    store.set(KEY, books);
    render();
  }
});

/* ========= 批次刪除 ========= */
tbody?.addEventListener('change', e=>{
  if (e.target.classList.contains('row-check')) updateBatchState();
});
checkAll?.addEventListener('change', ()=>{
  $$('.row-check').forEach(c => c.checked = checkAll.checked);
  updateBatchState();
});
batchBtn?.addEventListener('click', ()=>{
  const ids = $$('.row-check:checked').map(c => c.dataset.id);
  if (!ids.length) return;
  if (!confirm(`確定要刪除已選取的 ${ids.length} 筆嗎？`)) return;
  books = books.filter(b => !ids.includes(b.id));
  store.set(KEY, books);
  render();
});
function updateBatchState(){
  const n = $$('.row-check:checked').length;
  if (batchBtn) batchBtn.disabled = (n === 0);
}

/* ========= 快捷鍵：Delete 直接刪除已勾選 ========= */
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Delete'){
    const ids = $$('.row-check:checked').map(c => c.dataset.id);
    if (!ids.length) return;
    if (!confirm(`確定要刪除已選取的 ${ids.length} 筆嗎？`)) return;
    books = books.filter(b => !ids.includes(b.id));
    store.set(KEY, books);
    render();
  }
});

/* 初始 */
render();
