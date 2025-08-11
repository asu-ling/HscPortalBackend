/* ====== localStorage ====== */
const store = {
    get(key, fallback = []) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
      catch { return fallback; }
    },
    set(key, val) { localStorage.setItem(key, JSON.stringify(val)); }
  };
  
  /* ====== 狀態 ====== */
  let announcements = store.get('admin.announcements', []);
  
  /* ====== DOM ====== */
  const $  = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  
  const annTbody     = $('#ann-tbody');
  const annSearchInp = $('#ann-search');
  const checkAll     = $('#ann-check-all');
  const batchDelBtn  = $('#ann-batch-del');
  const form         = $('#form-ann');
  const clearBtn     = $('#ann-clear');
  
  const edArea       = $('#ann-editor');
  const edFile       = $('#ed-img-file');
  
  /* ====== 分頁 ====== */
  const PAGE_SIZE = 20;
  let currentPage = 1;
  const pgInfo = $('#pg-info');
  $('#pg-first')?.addEventListener('click', ()=>{ currentPage=1; renderAnnouncements(); });
  $('#pg-prev') ?.addEventListener('click', ()=>{ if(currentPage>1){ currentPage--; renderAnnouncements(); }});
  $('#pg-next') ?.addEventListener('click', ()=>{ const {totalPages}=getFiltered(); if(currentPage<totalPages){ currentPage++; renderAnnouncements(); }});
  $('#pg-last') ?.addEventListener('click', ()=>{ const {totalPages}=getFiltered(); currentPage=totalPages; renderAnnouncements(); });
  
  /* ====== 小工具 ====== */
  const today = () => new Date().toISOString().slice(0,10);
  const uid = () =>
    (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : ('id-' + Date.now().toString(36) + Math.random().toString(36).slice(2,8));
  
  /* ====== 資料升級（舊資料補上架日=公告日） ====== */
  function upgradeAnnouncements() {
    let changed = false;
    announcements = (announcements || [])
      .filter(a => a && (a.title ?? '').toString().trim() !== '')
      .map(a => {
        const b = { ...a };
        if (!b.id)           { b.id = uid(); changed = true; }
        if (!b.type)         { b.type = '公告'; changed = true; }
        if (!b.owner)        { b.owner = ''; changed = true; }
        if (!b.date)         { b.date = today(); changed = true; }
        if (!b.lastModified) { b.lastModified = b.date; changed = true; }
  
        // 關鍵：沒有上架日就用公告日，確保列表能看到日期
        if (b.publishStart === undefined || b.publishStart === '') {
          b.publishStart = b.date || '';
          changed = true;
        }
        if (b.publishEnd === undefined) {
          b.publishEnd = '';
          changed = true;
        }
        return b;
      });
    if (changed) store.set('admin.announcements', announcements);
  }
  upgradeAnnouncements();
  
  /* ====== 檢索 + 分頁 ====== */
  function getFiltered(){
    const kw = (annSearchInp?.value || '').trim();
    const list = announcements
      .map(a => ({...a}))
      .filter(a => !kw || (a.title || '').includes(kw));
  
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);
    const start = (currentPage-1)*PAGE_SIZE;
    const pageRows = list.slice(start, start + PAGE_SIZE);
    return { list, totalPages, pageRows };
  }
  
  /* ====== 渲染 ====== */
  function renderAnnouncements(){
    if (!annTbody) return;
  
    const { totalPages, pageRows } = getFiltered();
  
    annTbody.innerHTML = pageRows.map(a => `
      <tr>
        <td><input type="checkbox" class="ann-row-check" data-id="${a.id}"></td>
        <td>${a.title}</td>
        <td>${a.type || '公告'}</td>
        <td>${a.date || ''}</td>
        <td>${a.publishStart || a.date || ''}</td>
        <td>${a.publishEnd || ''}</td>
        <td>${a.owner || '—'}</td>
        <td>${a.lastModified ? `最後異動：${a.lastModified}` : '—'}</td>
        <td>
          <button class="btn" data-view="${a.id}">審查</button>
          <button class="btn btn-danger" data-del="${a.id}">刪除</button>
        </td>
      </tr>
    `).join('') || `<tr><td colspan="9" style="color:#8aa2a5;">目前沒有公告</td></tr>`;
  
    if (pgInfo) {
      const total = getFiltered().list.length;
      pgInfo.textContent = `第 ${currentPage} / ${totalPages} 頁（共 ${total} 筆）`;
    }
  
    if (checkAll) checkAll.checked = false;
    updateBatchDelState();
  }
  
  /* ====== 新增 ====== */
  form?.addEventListener('submit', e=>{
    e.preventDefault();
  
    // 將編輯器 HTML 寫回隱藏欄位
    $('#ann-content').value = (edArea?.innerHTML || '').trim();
  
    const data = {
      id: uid(),
      date: $('#ann-date')?.value || today(),
      type: $('#ann-type')?.value || '公告',
      owner: ($('#ann-owner')?.value || '').trim(),      // 可留空
      title: $('#ann-title')?.value.trim(),
      // 若沒填上架日，預設等於公告日期（這裡一併處理）
      publishStart: $('#ann-pub-start')?.value || $('#ann-date')?.value || today(),
      publishEnd:   $('#ann-pub-end')?.value   || '',
      content: $('#ann-content')?.value || '',
      lastModified: today()
    };
    if (!data.title) return;
  
    announcements.unshift(data);
  
    // 容量保護：localStorage 超額時還原並提示
    try{
      store.set('admin.announcements', announcements);
    }catch(err){
      announcements.shift(); // 還原 UI 狀態
      alert('內容過大，無法儲存。請改用較小張的圖片。');
      return;
    }
  
    renderAnnouncements();
    form.reset();
    if (edArea) edArea.innerHTML = '';
  });
  
  /* ====== 清空欄位 ====== */
  clearBtn?.addEventListener('click', ()=>{
    form?.reset();
    if (edArea) edArea.innerHTML = '';
    if (annSearchInp) annSearchInp.value = '';
    if (checkAll) checkAll.checked = false;
    updateBatchDelState();
  });
  
  /* ====== 搜尋 ====== */
  annSearchInp?.addEventListener('input', ()=>{ currentPage=1; renderAnnouncements(); });
  
  /* ====== 列表操作：審查/刪除 ====== */
  annTbody?.addEventListener('click', (e)=>{
    const target = e.target;
    const delId  = target?.dataset?.del;
    const viewId = target?.dataset?.view;
  
    if (delId){
      announcements = announcements.filter(a => a.id !== delId);
      store.set('admin.announcements', announcements);
      renderAnnouncements();
      return;
    }
    if (viewId){
      const a = announcements.find(x => x.id === viewId);
      if (a) openAnnModal(a);
      return;
    }
  });
  
  /* ====== 勾選 & 批次刪除 ====== */
  annTbody?.addEventListener('change', (e)=>{
    if (e.target.classList.contains('ann-row-check')) updateBatchDelState();
  });
  checkAll?.addEventListener('change', ()=>{
    $$('.ann-row-check').forEach(c => c.checked = checkAll.checked);
    updateBatchDelState();
  });
  batchDelBtn?.addEventListener('click', ()=>{
    const ids = $$('.ann-row-check:checked').map(c => c.dataset.id);
    if (!ids.length) return;
    if (!confirm(`確定要刪除已選取的 ${ids.length} 筆公告嗎？`)) return;
    announcements = announcements.filter(a => !ids.includes(a.id));
    store.set('admin.announcements', announcements);
    renderAnnouncements();
  });
  function updateBatchDelState(){
    if (!batchDelBtn) return;
    const n = $$('.ann-row-check:checked').length;
    batchDelBtn.disabled = n === 0;
  }
  
  /* ====== Modal（審查） ====== */
  const modal    = $('#ann-modal');
  const modalMet = $('#ann-modal-meta');
  const modalCnt = $('#ann-modal-content');
  
  function openAnnModal(a){
    if (!modal) return;
    $('#ann-modal-title').textContent = a.title || '公告審查';
    if (modalMet)
      modalMet.textContent =
        `類型：${a.type || '公告'}　｜　上傳日期：${a.date || ''}　｜　上架：${a.publishStart || a.date || '—'}　｜　下架：${a.publishEnd || '—'}　｜　建立者：${a.owner || '—'}　｜　${a.lastModified ? '最後異動：'+a.lastModified : ''}`;
    if (modalCnt)
      modalCnt.innerHTML = a.content || '<em style="color:#8aa2a5;">（無內文）</em>';
    modal.setAttribute('aria-hidden','false');
  }
  modal?.addEventListener('click', (e)=>{
    if (e.target.dataset.close !== undefined || e.target.classList.contains('modal__backdrop')){
      modal.setAttribute('aria-hidden','true');
    }
  });
  
  /* ====== HTML 編輯器：基本工具（只保留 B/I/U） ====== */
  function exec(cmd, val=null){
    document.execCommand(cmd, false, val);
    edArea?.focus();
  }
  $$('.ed-btn[data-cmd]').forEach(btn=>{
    btn.addEventListener('click', ()=> exec(btn.dataset.cmd));
  });
  
  /* === 圖片壓縮插入（選檔 / 貼上 / 拖拉）=== */
  /** 將檔案壓縮成 DataURL（降低 localStorage 爆掉機率） */
  function fileToDataURLResized(file, maxW=1400, maxH=1400, quality=0.85){
    return new Promise((resolve, reject)=>{
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          const ratio = Math.min(maxW/width, maxH/height, 1);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
  
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
  
          // JPEG 補白
          if (!file.type || file.type.startsWith('image/jpeg')) {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0,0,width,height);
          }
          ctx.drawImage(img, 0, 0, width, height);
  
          const mime = file.type && file.type.startsWith('image/png') ? 'image/png' : 'image/jpeg';
          try{
            const dataUrl = canvas.toDataURL(mime, quality);
            resolve(dataUrl);
          }catch(err){
            reject(err);
          }
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  
  /** 在游標位置插入節點 */
  function insertNodeAtCursor(node){
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) { edArea?.appendChild(node); return; }
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    edArea?.focus();
  }
  
  /* 檔案選擇 → 壓縮 → 插入 */
  edFile?.addEventListener('change', async (e)=>{
    const file = e.target.files?.[0];
    if (!file) return;
    try{
      const dataUrl = await fileToDataURLResized(file, 1400, 1400, 0.85);
      const img = document.createElement('img');
      img.src = dataUrl;
      insertNodeAtCursor(img);
    }catch(err){
      alert('圖片處理失敗，請改用較小張的圖片。');
      console.error(err);
    }finally{
      edFile.value = '';
    }
  });
  
  /* 貼上圖片（如螢幕截圖） */
  edArea?.addEventListener('paste', async (e)=>{
    if (!e.clipboardData) return;
    const item = [...e.clipboardData.items].find(it => it.type.startsWith('image/'));
    if (!item) return;
    e.preventDefault();
    const file = item.getAsFile();
    if (!file) return;
    try{
      const dataUrl = await fileToDataURLResized(file, 1400, 1400, 0.85);
      const img = document.createElement('img');
      img.src = dataUrl;
      insertNodeAtCursor(img);
    }catch(err){
      alert('貼上圖片失敗，請改用「插入圖片檔」。');
    }
  });
  
  /* 拖拉圖片到編輯器 */
  edArea?.addEventListener('dragover', e=>{ e.preventDefault(); });
  edArea?.addEventListener('drop', async (e)=>{
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try{
      const dataUrl = await fileToDataURLResized(file, 1400, 1400, 0.85);
      const img = document.createElement('img');
      img.src = dataUrl;
      insertNodeAtCursor(img);
    }catch{
      alert('拖拉圖片失敗，請改用「插入圖片檔」。');
    }
  });
  
  /* ====== 初始 ====== */
  renderAnnouncements();