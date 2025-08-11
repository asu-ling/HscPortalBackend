/* ====== localStorage 工具 ====== */
const store = {
  get(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  set(key, val) { localStorage.setItem(key, JSON.stringify(val)); }
};

/* ====== 狀態 ====== */
let slides = store.get('admin.slides', []);

/* ====== DOM ====== */
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];

const tbody        = $('#slide-tbody');
const checkAll     = $('#slide-check-all');
const batchDelBtn  = $('#slide-batch-del');
const searchInput  = $('#slide-search');
const pageSizeSel  = $('#page-size');
const pgInfo       = $('#pg-info');

const form         = $('#form-slide');
const addBtn       = $('#slide-add');
const clearBtn     = $('#slide-clear');
const fileInput    = $('#slide-file');

const visualWrapper = $('#visual-wrapper');
let visualSwiper;

/* ====== 審查 Modal（若頁面有放 Modal HTML，就能使用） ====== */
const modal     = $('#slide-modal');
const modalTit  = $('#slide-modal-title');
const modalMeta = $('#slide-modal-meta');
const modalBody = $('#slide-modal-content');

/* ====== 分頁 ====== */
let PAGE_SIZE = parseInt(pageSizeSel?.value ?? '20', 10) || 20;
let currentPage = 1;
$('#pg-first')?.addEventListener('click', ()=>{ currentPage=1; render(); });
$('#pg-prev') ?.addEventListener('click', ()=>{ if(currentPage>1){ currentPage--; render(); }});
$('#pg-next') ?.addEventListener('click', ()=>{ const {totalPages}=getFiltered(); if(currentPage<totalPages){ currentPage++; render(); }});
$('#pg-last') ?.addEventListener('click', ()=>{ const {totalPages}=getFiltered(); currentPage=totalPages; render(); });
pageSizeSel?.addEventListener('change', ()=>{
  PAGE_SIZE = parseInt(pageSizeSel.value, 10) || 20;
  currentPage = 1;
  render();
});

/* ====== 工具 ====== */
const today = () => new Date().toISOString().slice(0,10);
const uid = () =>
  (crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);

/* ====== 舊資料補欄位 ====== */
(function upgrade(){
  let changed = false;
  slides = (slides || []).filter(s => s && (s.title ?? '').toString().trim() !== '');
  slides = slides.map(s=>{
    const t = {...s};
    if (!t.id)                 { t.id = uid(); changed = true; }
    if (t.order === undefined) { t.order = 0; changed = true; }
    if (!t.lastModified)       { t.lastModified = t.start || today(); changed = true; }
    if (t.imgData === undefined) { t.imgData = ''; changed = true; }
    if (t.owner   === undefined) { t.owner = ''; changed = true; }
    return t;
  });
  if (changed) store.set('admin.slides', slides);
})();

/* ====== 圖片壓縮（固定輸出 JPEG） ====== */
function fileToDataURLResized(file, maxW=1600, maxH=900, quality=0.85){
  return new Promise((resolve, reject)=>{
    if (!file || !file.type?.startsWith('image/')) return reject(new Error('請選擇圖片檔'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取檔案失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const ratio = Math.min(maxW/width, maxH/height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0,0,width,height);
        ctx.drawImage(img, 0, 0, width, height);
        try{
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        }catch(err){ reject(new Error('轉換圖片失敗')); }
      };
      img.onerror = () => reject(new Error('圖片載入失敗'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ====== 查詢 + 分頁 ====== */
function getFiltered(){
  const kw = (searchInput?.value || '').trim();
  let list = slides
    .slice()
    .sort((a,b)=> (a.order??0)-(b.order??0) || (b.lastModified||'').localeCompare(a.lastModified||''));
  if (kw) list = list.filter(s => (s.title || '').includes(kw));

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (currentPage-1)*PAGE_SIZE;
  const pageRows = list.slice(start, start + PAGE_SIZE);
  return { list, totalPages, pageRows };
}

/* ====== 渲染 ====== */
function render(){
  const { totalPages, pageRows, list } = getFiltered();

  tbody.innerHTML = pageRows.map(s=>`
    <tr>
      <td><input type="checkbox" class="row-check" data-id="${s.id}"></td>
      <td>${s.title || '-'}</td>
      <td>${s.imgData ? `<img src="${s.imgData}" alt="" />` : '<span style="color:#9bb2b6">（無圖）</span>'}</td>
      <td>${s.order ?? 0}</td>
      <td>${s.start || ''}</td>
      <td>${s.end   || ''}</td>
      <td>${s.owner || '—'}</td>
      <td>${s.lastModified ? `最後異動：${s.lastModified}` : '—'}</td>
      <td>
        <button class="btn" data-view="${s.id}">審查</button>
        <button class="btn btn-danger" data-del="${s.id}">刪除</button>
      </td>
    </tr>
  `).join('') || `<tr><td colspan="9" style="color:#8aa2a5;">目前沒有輪播圖片</td></tr>`;

  if (pgInfo) pgInfo.textContent = `第 ${currentPage} / ${totalPages} 頁（共 ${list.length} 筆）`;
  if (checkAll) checkAll.checked = false;
  updateBatchDelState();
  renderPreview(pageRows);
}

/* ====== 預覽（即時預覽用，完整顯示圖 + autoHeight） ====== */
function renderPreview(rows){
  visualWrapper.innerHTML = rows.map(s=> s.imgData && `
    <div class="swiper-slide">
      <figure class="slide-figure">
        <img src="${s.imgData}" alt="">
      </figure>
      ${s.caption ? `<div class="slide-caption">${s.caption}</div>` : ``}
    </div>
  `).filter(Boolean).join('') || '';

  if (visualSwiper) visualSwiper.destroy(true,true);
  visualSwiper = new Swiper('.visual-swiper', {
    loop: true,
    autoHeight: true,                 // 依圖片高度自動調整高度
    autoplay: { delay: 3500, disableOnInteraction: false }
    // arrows 已在 CSS 隱藏
  });
}

/* ====== 送出 ====== */
$('#slide-add')?.addEventListener('click', ()=>{
  form?.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', {cancelable:true}));
});

form?.addEventListener('submit', async (e)=>{
  e.preventDefault();

  const title = $('#slide-title')?.value.trim() || '';
  if (!title) { alert('請輸入標題'); $('#slide-title')?.focus(); return; }
  const file = fileInput?.files?.[0];
  if (!file) { alert('請先選擇一張圖片檔'); fileInput?.focus(); return; }

  let imgData = '';
  try { imgData = await fileToDataURLResized(file, 1600, 900, 0.85); }
  catch (err) { alert(err?.message || '圖片處理失敗'); return; }

  const data = {
    id: uid(),
    title,
    order:  parseInt($('#slide-order')?.value || '0', 10) || 0,
    start:  $('#slide-start')?.value || '',
    end:    $('#slide-end')?.value   || '',
    caption:$('#slide-caption')?.value.trim() || '',
    owner:  ($('#slide-owner')?.value || '').trim(),
    imgData,
    lastModified: today()
  };

  slides.unshift(data);
  try { store.set('admin.slides', slides); }
  catch {
    slides.shift();
    alert('圖片儲存失敗：localStorage 空間不足，請改用較小張的圖片。');
    return;
  }

  form.reset();
  render();
});

/* ====== 清空 ====== */
clearBtn?.addEventListener('click', ()=> form?.reset());

/* ====== 查詢 ====== */
searchInput?.addEventListener('input', ()=>{ currentPage=1; render(); });

/* ====== 列表操作 ====== */
tbody?.addEventListener('click', (e)=>{
  const t = e.target;
  const delId  = t?.dataset?.del;
  const viewId = t?.dataset?.view;

  if (delId){
    slides = slides.filter(s => s.id !== delId);
    store.set('admin.slides', slides);
    render();
    return;
  }
  if (viewId){
    const s = slides.find(x => x.id === viewId);
    if (s) openModal(s);      // ← 讓「審查」真的開啟
    return;
  }
});

/* ====== 批次刪除 ====== */
tbody?.addEventListener('change', e=>{
  if (e.target.classList.contains('row-check')) updateBatchDelState();
});
checkAll?.addEventListener('change', ()=>{
  $$('.row-check').forEach(c => c.checked = checkAll.checked);
  updateBatchDelState();
});
batchDelBtn?.addEventListener('click', ()=>{
  const ids = $$('.row-check:checked').map(c => c.dataset.id);
  if (!ids.length) return;
  if (!confirm(`確定要刪除已選取的 ${ids.length} 筆嗎？`)) return;
  slides = slides.filter(s => !ids.includes(s.id));
  store.set('admin.slides', slides);
  render();
});
function updateBatchDelState(){
  const n = $$('.row-check:checked').length;
  batchDelBtn.disabled = n === 0;
}

/* ====== 審查 Modal 開關 ====== */
function openModal(s){
  if (!modal) return;  // 頁面沒有放 modal 結構就略過
  if (modalTit)  modalTit.textContent = s.title || '輪播審查';
  if (modalMeta) modalMeta.textContent =
    `排序：${s.order ?? 0}　｜　上架：${s.start || '—'}　｜　下架：${s.end || '—'}　｜　建立者：${s.owner || '—'}　｜　${s.lastModified ? '最後異動：'+s.lastModified : ''}`;
  if (modalBody) modalBody.innerHTML = s.imgData
    ? `<img src="${s.imgData}" alt="" style="max-width:100%;height:auto;display:block;border-radius:10px;margin-bottom:8px;">${s.caption ? `<div style="color:#7b9da4">${s.caption}</div>`:''}`
    : `<em style="color:#8aa2a5;">（無圖）</em>`;
  modal.setAttribute('aria-hidden','false');
}
modal?.addEventListener('click', (e)=>{
  if (e.target.dataset.close !== undefined || e.target.classList.contains('modal__backdrop')){
    modal.setAttribute('aria-hidden','true');
  }
});
window.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape') modal?.setAttribute('aria-hidden','true');
});

/* ====== 初始 ====== */
render();
