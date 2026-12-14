/* BẾP BÁNH BA MỠ — Supabase + IndexedDB offline-first client */
const SUPABASE_URL = 'https://yqdacuxfhfepndjsnbco.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_TUBUNO3rqpSaKFWp0aqPkQ_kfegTf-o';
const DB_NAME='bep-banh-ba-mo';const DB_VERSION=1;
const seedIngredients=['Bột mì số 8','Bột mì số 11','Bột mì số 13','Bột bắp','Bột năng','Bột gạo','Bột nếp','Bột cacao','Đường cát trắng','Đường nâu','Đường bột','Trứng gà','Sữa tươi','Sữa đặc','Bơ lạt','Dầu ăn','Whipping Cream','Cream Cheese','Baking Powder','Baking Soda','Men nở','Gelatin','Vani','Chocolate đen','Chocolate chip','Chuối','Dâu tây','Xoài','Đậu xanh','Muối'];
const $=id=>document.getElementById(id);let db,client=null,recipes=[],ingredients=[],picked=new Set(),formPicked=[],favorites=new Set(),filter='all',syncBusy=false;
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,DB_VERSION);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('recipes',{keyPath:'id'});d.createObjectStore('meta',{keyPath:'key'});d.createObjectStore('queue',{keyPath:'id'});d.createObjectStore('ingredients',{keyPath:'name'});d.createObjectStore('prefs',{keyPath:'key'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function store(name,mode='readonly'){return db.transaction(name,mode).objectStore(name)}
function req(r){return new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
const getAll=n=>req(store(n).getAll());const put=(n,v)=>req(store(n,'readwrite').put(v));const del=(n,k)=>req(store(n,'readwrite').delete(k));const get=(n,k)=>req(store(n).get(k));
function uuid(){return crypto.randomUUID?crypto.randomUUID():'local-'+Date.now()+'-'+Math.random().toString(16).slice(2)}
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)}
function configured(){return window.supabase&&SUPABASE_URL.startsWith('https://')&&SUPABASE_ANON_KEY.length>30&&!SUPABASE_URL.includes('PASTE_')&&!SUPABASE_ANON_KEY.includes('PASTE_')}
function setNet(){const on=navigator.onLine;$('netState').className='net '+(on?'online':'offline');$('netState').querySelector('span').textContent=on?(client?'Đang trực tuyến':'Chưa cấu hình máy chủ'):'Ngoại tuyến';$('footerStatus').textContent=on?'Kết nối Internet':'Đang dùng dữ liệu đã lưu'}
async function init(){db=await openDB();ingredients=await getAll('ingredients');if(!ingredients.length){for(const name of seedIngredients)await put('ingredients',{name,personal:false});ingredients=await getAll('ingredients')}const fav=await get('prefs','favorites');favorites=new Set(fav?.value||[]);recipes=await getAll('recipes');if(configured())client=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:false}});setNet();renderAll();if(client&&navigator.onLine){await syncCommunity();await flushQueue()}if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);window.addEventListener('online',async()=>{setNet();if(client){await syncCommunity();await flushQueue()}});window.addEventListener('offline',setNet)}
async function syncCommunity() {
  if (!client || !navigator.onLine) return;

  // Nếu đang có tiến trình đồng bộ, chờ tiến trình đó hoàn tất
  if (syncBusy) {
    while (syncBusy) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return;
  }

  syncBusy = true;;$('syncText').textContent='Đang đồng bộ thư viện...';try{let cursor=await get('meta','lastSync');let total=0,keepGoing=true;while(keepGoing&&navigator.onLine){let query=client.from('recipes').select('id,name,author,description,ingredients,steps,time_minutes,image_url,created_at,updated_at').order('updated_at',{ascending:true}).order('id',{ascending:true}).range(0,499);if(cursor?.value){const c=cursor.value;query=query.or(`updated_at.gt.${c.updated_at},and(updated_at.eq.${c.updated_at},id.gt.${c.id})`)}const {data,error}=await query;if(error)throw error;for(const row of data||[])await put('recipes',{...row,source:'community',synced:true});total+=(data||[]).length;if(data?.length){const last=data[data.length-1];cursor={key:'lastSync',value:{updated_at:last.updated_at,id:last.id}};await put('meta',cursor)}keepGoing=(data||[]).length===500}recipes=await getAll('recipes');renderAll();$('syncText').textContent=`Đã đồng bộ ${total} công thức mới/cập nhật · ${recipes.length} công thức trên thiết bị`; }catch(e){console.error(e);$('syncText').textContent='Không đồng bộ được · đang dùng bản đã lưu';}finally{syncBusy=false}}
async function flushQueue() {
  if (!client || !navigator.onLine) return;

  const queue = await getAll('queue');

  for (const item of queue) {
    try {
      const { data, error } = await client
        .from('recipes')
        .upsert(item.payload, {
          onConflict: 'id',
          ignoreDuplicates: true
        })
        .select()
        .maybeSingle();

      if (error) throw error;

      let savedData = data;

      // Nếu Supabase không trả dữ liệu sau upsert,
      // kiểm tra bản ghi đã tồn tại trên máy chủ chưa.
      if (!savedData) {
        const { data: existing, error: checkError } = await client
          .from('recipes')
          .select('*')
          .eq('id', item.id)
          .maybeSingle();

        if (checkError) throw checkError;
        if (!existing) throw new Error('Chưa xác nhận được dữ liệu trên máy chủ.');

        savedData = existing;
      }

      await put('recipes', {
        ...savedData,
        source: 'community',
        synced: true
      });

      await del('queue', item.id);

    } catch (e) {
      console.warn('Queue retained', e.message);
      break;
    }
  }

  recipes = await getAll('recipes');
  renderAll();
}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderIngredientChecks(target,search='',selectedSet=picked,click){const list=ingredients.filter(x=>x.name.toLowerCase().includes(search.toLowerCase()));$(target).innerHTML=list.map(x=>`<button class="ingredient-pill ${selectedSet.has(x.name)?'on':''}" data-ing="${esc(x.name)}">${esc(x.name)}</button>`).join('')||'<span class="meta">Không tìm thấy nguyên liệu.</span>';$(target).querySelectorAll('[data-ing]').forEach(b=>b.onclick=()=>{const n=b.dataset.ing;if(click)click(n);else{picked.has(n)?picked.delete(n):picked.add(n);renderAll()}})}
function renderIngredients(){renderIngredientChecks('ingredientChecks',$('ingredientSearch').value);$('pickedCount').textContent=picked.size?`${picked.size} nguyên liệu đang chọn`:'Chưa chọn nguyên liệu';renderIngredientChecks('formIngredientChecks',$('formIngredientSearch').value,new Set(formPicked.map(x=>x.name)),n=>{if(!formPicked.some(x=>x.name===n))formPicked.push({name:n,quantity:''});renderFormPicked();renderIngredientChecks('formIngredientChecks',$('formIngredientSearch').value,new Set(formPicked.map(x=>x.name)),formIngredientClick)});const q=$('allIngredientSearch').value.toLowerCase();$('allIngredients').innerHTML=ingredients.filter(x=>x.name.toLowerCase().includes(q)).map(x=>`<div class="manage-row"><span>${esc(x.name)}</span><button data-use="${esc(x.name)}">${picked.has(x.name)?'Đã chọn ✓':'Chọn +'}</button></div>`).join('');$('allIngredients').querySelectorAll('[data-use]').forEach(b=>b.onclick=()=>{const n=b.dataset.use;picked.has(n)?picked.delete(n):picked.add(n);renderAll()})}
function formIngredientClick(n){if(!formPicked.some(x=>x.name===n))formPicked.push({name:n,quantity:''});renderFormPicked();renderIngredients()}
function renderFormPicked(){$('chosenRecipeIngredients').innerHTML=formPicked.map((x,i)=>`<div class="chosen-item"><span>${esc(x.name)}${x.quantity?' · '+esc(x.quantity):''}</span><button type="button" data-remove="${i}" aria-label="Xóa">×</button></div>`).join('');$('chosenRecipeIngredients').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{formPicked.splice(+b.dataset.remove,1);renderFormPicked();renderIngredients()})}
function renderRecipes(){const q=$('recipeSearch').value.trim().toLocaleLowerCase('vi');const rows=recipes.filter(r=>r.name.toLocaleLowerCase('vi').includes(q)||(r.author||'').toLocaleLowerCase('vi').includes(q));const mapped=rows.map(r=>{const req=(r.ingredients||[]).map(i=>typeof i==='string'?i:i.name);const missing=req.filter(n=>!picked.has(n));return {...r,missing,ratio:req.length?(req.length-missing.length)/req.length:0}}).filter(r=>filter==='ready'?r.missing.length===0:filter==='near'?r.missing.length>0&&r.missing.length<=2:filter==='saved'?favorites.has(r.id):true).sort((a,b)=>a.missing.length-b.missing.length);$('recipeList').innerHTML=mapped.map(r=>`<article class="recipe-card"><div><div class="meta">${esc(r.author||'Tác giả chưa ghi')} · ${r.time_minutes?esc(r.time_minutes)+' phút':'Thời gian linh hoạt'}</div><h3>${esc(r.name)}</h3><p>${esc(r.description||'Công thức được chia sẻ bởi cộng đồng.')}</p><div class="card-actions"><button class="smallbtn" data-open="${esc(r.id)}">Xem công thức</button><button class="heart" data-fav="${esc(r.id)}" aria-label="Yêu thích">${favorites.has(r.id)?'♥':'♡'}</button></div></div><span class="status ${r.missing.length?'missing':''}">${r.missing.length?`Thiếu ${r.missing.length}`:'Có thể làm ngay'}</span></article>`).join('')||'<div class="empty">Chưa có công thức phù hợp. Hãy đổi từ khóa hoặc chọn thêm nguyên liệu.</div>';$('recipeList').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>showRecipe(b.dataset.open));$('recipeList').querySelectorAll('[data-fav]').forEach(b=>b.onclick=async()=>{const id=b.dataset.fav;favorites.has(id)?favorites.delete(id):favorites.add(id);await put('prefs',{key:'favorites',value:[...favorites]});renderRecipes()})}
function renderAll(){renderIngredients();renderRecipes()}
function showRecipe(id){const r=recipes.find(x=>x.id===id);if(!r)return;const ing=(r.ingredients||[]).map(i=>typeof i==='string'?{name:i,quantity:''}:i);$('detailContent').innerHTML=`${r.image_url?`<img class="detail-image" src="${esc(r.image_url)}" loading="lazy" alt="${esc(r.name)}">`:''}<div class="meta">Tác giả: ${esc(r.author||'Chưa rõ')} · ${r.time_minutes?esc(r.time_minutes)+' phút':'Thời gian linh hoạt'}</div><h2 class="detail-title">${esc(r.name)}</h2><p class="meta">${esc(r.description||'')}</p><section class="detail-section"><h3>Nguyên liệu</h3><ul>${ing.map(i=>`<li>${esc(i.name)}${i.quantity?' — '+esc(i.quantity):''}</li>`).join('')}</ul></section><section class="detail-section"><h3>Cách thực hiện</h3><ol>${(r.steps||[]).map(s=>`<li>${esc(s)}</li>`).join('')}</ol></section>`;$('detailModal').hidden=false}
function tabs(){document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id===b.dataset.tab));})}
async function addIngredient(name){name=name.trim().replace(/\s+/g,' ');if(!name)return;if(ingredients.some(x=>x.name.toLocaleLowerCase('vi')===name.toLocaleLowerCase('vi'))){toast('Nguyên liệu đã có trong danh sách.');return}await put('ingredients',{name,personal:true});ingredients=await getAll('ingredients');picked.add(name);renderAll();toast('Đã thêm nguyên liệu.')}
async function submitRecipe(e) {
  e.preventDefault();

  const inputName = $('fName').value.trim();
  const author = $('fAuthor').value.trim();
  const steps = $('fSteps').value.split('\n')
    .map(x => x.trim()).filter(Boolean);

  if (!inputName || !author || !steps.length || !formPicked.length) {
    toast('Vui lòng nhập tên, tác giả, nguyên liệu và cách làm.');
    return;
  }
// Đồng bộ thư viện trước khi đánh số phiên bản
if (client && navigator.onLine) {
  await syncCommunity();
}
recipes = await getAll('recipes');
const name = getNextRecipeName(inputName, recipes);
  const qty = $('fQty').value.trim();
  const ing = formPicked.map((x, i) => ({
    name: x.name,
    quantity: x.quantity || (i === 0 ? qty : '')
  }));
  const payload = {
    name,
    author,
    description: $('fDesc').value.trim(),
    ingredients: ing,
    steps,
    time_minutes: parseInt($('fTime').value, 10) || null,
    image_url: $('fImage').value.trim() || null
  };
  const id = uuid();

  const local = {
    id,
    ...payload,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    source: 'pending',
    synced: false
  };

  await put('recipes', local);

  const queueItem = {
    id,
    payload: {
      ...payload,
      id,
      created_at: local.created_at,
      updated_at: local.updated_at
    }
  };

  await put('queue', queueItem);

  recipes = await getAll('recipes');
  renderAll();

  $('recipeForm').reset();
  formPicked = [];
  renderFormPicked();

  if (client && navigator.onLine) {
    await flushQueue();
    toast(name === inputName
      ? 'Đã gửi công thức lên cộng đồng!'
      : `Đã lưu công thức với tên: ${name}`);
  } else {
    toast(`Đã lưu ${name}. Sẽ tự gửi khi có Internet.`);
  }

  document.querySelector('[data-tab="discover"]').click();
}
function getNextRecipeName(inputName, existingRecipes = []) {
  const baseName = inputName.trim().replace(/\s+v\d+\.0$/i, '').trim();
  const normalize = s => s.trim().toLocaleLowerCase('vi');

  const base = normalize(baseName);
  let hasExisting = false;
  let maxVersion = 0;

  existingRecipes.forEach(recipe => {
    const currentName = (recipe.name || '').trim();
    const match = currentName.match(/^(.*?)\s+v(\d+)\.0$/i);

    if (match && normalize(match[1]) === base) {
      hasExisting = true;
      maxVersion = Math.max(maxVersion, Number(match[2]));
    } else if (normalize(currentName) === base) {
      hasExisting = true;
    }
  });

  if (!hasExisting) return baseName;

  return `${baseName} v${maxVersion + 1}.0`;
}
function bind(){tabs();$('recipeSearch').oninput=renderRecipes;$('ingredientSearch').oninput=renderIngredients;$('allIngredientSearch').oninput=renderIngredients;$('formIngredientSearch').oninput=renderIngredients;$('clearIngredients').onclick=()=>{picked.clear();renderAll()};document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('selected',x===b));renderRecipes()});$('newIngredientForm').onsubmit=e=>{e.preventDefault();addIngredient($('newIngredient').value);$('newIngredient').value=''};$('addRecipeIngredient').onclick=()=>{const n=$('newIngredient').value.trim();if(n){addIngredient(n).then(()=>formIngredientClick(n));$('newIngredient').value=''}else{const qty=$('fQty').value.trim();if(!formPicked.length){toast('Chọn nguyên liệu trước.');return}formPicked[formPicked.length-1].quantity=qty;renderFormPicked();$('fQty').value=''}};$('recipeForm').onsubmit=submitRecipe;$('syncBtn').onclick=async()=>{if(!client){toast('Cần cấu hình Supabase trong app.js trước.');return}await syncCommunity();await flushQueue();toast('Đã kiểm tra đồng bộ.')};$('closeModal').onclick=()=>$('detailModal').hidden=true;$('detailModal').onclick=e=>{if(e.target===$('detailModal'))$('detailModal').hidden=true}}
document.addEventListener('DOMContentLoaded',()=>{bind();init().catch(e=>{console.error(e);toast('Không mở được bộ nhớ trên thiết bị.')})});

/* ===== NHAP HANG LOAT CONG THUC TU EXCEL ===== */

let excelImportRows = [];

function loadExcelLibrary() {
  return new Promise((resolve, reject) => {
    if (window.XLSX) return resolve();

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Không tải được thư viện Excel. Hãy kiểm tra Internet.'));
    document.head.appendChild(script);
  });
}

function setupExcelImport() {
  if ($('excelImportBtn')) return;

  const form = $('recipeForm');
  if (!form) return;

  const toolbar = document.createElement('div');
  toolbar.id = 'excelImportToolbar';
  toolbar.style.cssText = 'margin:16px 0;padding:14px;border:1px solid #ddd;border-radius:12px';

  toolbar.innerHTML = `
    <p style="font-size:13px;color:#777">
  Tải file Excel mẫu, điền công thức rồi nhập nhiều món bánh cùng lúc.
    </p>
<a href="./template-cong-thuc.xlsx"
   download="template-cong-thuc.xlsx"
   style="display:inline-block;margin:8px 0 12px;padding:10px 14px;background:#eaf0e9;color:#355b47;border-radius:10px;text-decoration:none;font-size:13px;font-weight:600">
 📥 Tải file công thức mẫu
 </button>
</a>

    <input id="excelFileInput" type="file"
      accept=".xlsx,.xls,.csv" hidden>
    <button type="button" id="excelImportBtn">
      📥 Tải lên công thức
    </button>
  `;

  form.parentElement.insertBefore(toolbar, form);

  const modal = document.createElement('div');
  modal.id = 'excelPreviewModal';
  modal.hidden = true;
  modal.style.cssText = `
    position:fixed;inset:0;z-index:9999;
    background:#0009;padding:16px;overflow:auto;
  `;

  modal.innerHTML = `
    <div style="background:white;max-width:850px;margin:30px auto;
      padding:20px;border-radius:12px;color:#222">
      <h2>Xem trước công thức Excel</h2>
      <p id="excelSummary"></p>
      <div style="overflow:auto;max-height:55vh">
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr>
              <th>Tên công thức</th>
              <th>Tác giả</th>
              <th>Nguyên liệu</th>
              <th>Cách làm</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody id="excelPreviewBody"></tbody>
        </table>
      </div>
      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
        <button type="button" id="excelConfirmBtn">Xác nhận nhập</button>
        <button type="button" id="excelCancelBtn">Hủy</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  $('excelImportBtn').onclick = () => $('excelFileInput').click();

  $('excelFileInput').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      toast('Đang đọc file Excel...');
      await loadExcelLibrary();

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: ''
      });

      excelImportRows = parseExcelRows(data);
      renderExcelPreview();
      modal.hidden = false;
    } catch (error) {
      console.error(error);
      toast(error.message || 'Không đọc được file Excel.');
    }

    e.target.value = '';
  };

  $('excelCancelBtn').onclick = () => {
    modal.hidden = true;
  };

  $('excelConfirmBtn').onclick = importExcelRecipes;
}
function parseExcelRows(data) {
  return data.slice(1).map((row, index) => {
    const name = String(row[0] || '').trim();
    const author = String(row[1] || '').trim();
    const description = String(row[2] || '').trim();
    const ingredientText = String(row[3] || '').trim();
    const stepText = String(row[4] || '').trim();
    const time = parseInt(row[5], 10);
    const image = String(row[6] || '').trim();

    const ingredients = ingredientText
      .split(/\r?\n/)
      .map(line => {
        const parts = line.split('|');
        return {
          name: (parts[0] || '').trim(),
          quantity: (parts.slice(1).join('|') || '').trim()
        };
      })
      .filter(x => x.name);

    const steps = stepText
      .split(/\r?\n/)
      .map(x => x.trim())
      .filter(Boolean);

    let error = '';

    if (!name || !author) {
      error = 'Thiếu tên bánh hoặc tác giả';
    } else if (!ingredients.length) {
      error = 'Chưa có nguyên liệu';
    } else if (!steps.length) {
      error = 'Chưa có cách làm';
    }

    return {
      rowNumber: index + 2,
      name,
      author,
      description,
      ingredients,
      steps,
      time_minutes: Number.isFinite(time) && time > 0 ? time : null,
      image_url: image || null,
      error
    };
  }).filter(x =>
    x.name || x.author || x.ingredients.length || x.steps.length
  );
}
function renderExcelPreview() {
  const valid = excelImportRows.filter(x => !x.error);
  const invalid = excelImportRows.filter(x => x.error);

  $('excelSummary').textContent =
    `Tổng ${excelImportRows.length} dòng · ${valid.length} hợp lệ · ${invalid.length} cần kiểm tra`;

  $('excelPreviewBody').innerHTML = excelImportRows.map(x => `
    <tr style="border-top:1px solid #ddd">
      <td>${esc(x.name)}</td>
      <td>${esc(x.author)}</td>
      <td>${x.ingredients.length}</td>
      <td>${x.steps.length}</td>
      <td style="color:${x.error ? '#c33' : '#16834a'}">
        ${x.error ? esc(x.error) : 'Hợp lệ'}
      </td>
    </tr>
  `).join('');

  $('excelConfirmBtn').disabled = valid.length === 0;
}
async function importExcelRecipes() {
  const valid = excelImportRows.filter(x => !x.error);

  if (!valid.length) {
    toast('Không có công thức hợp lệ để nhập.');
    return;
  }

  $('excelConfirmBtn').disabled = true;
  $('excelConfirmBtn').textContent = 'Đang nhập...';

  try {
    // Cập nhật thư viện trước khi đánh số phiên bản
    if (client && navigator.onLine) {
      await syncCommunity();
    }

    let existingRecipes = await getAll('recipes');

    for (const item of valid) {
      // Tạo tên phiên bản tiếp theo
      const finalName = getNextRecipeName(
        item.name,
        existingRecipes
      );

      const id = uuid();
      const now = new Date().toISOString();

      const payload = {
        id,
        name: finalName,
        author: item.author,
        description: item.description,
        ingredients: item.ingredients,
        steps: item.steps,
        time_minutes: item.time_minutes,
        image_url: item.image_url,
        created_at: now,
        updated_at: now
      };

      const local = {
        ...payload,
        source: 'pending',
        synced: false
      };

      await put('recipes', local);
      await put('queue', { id, payload });

      // Thêm ngay vào danh sách để dòng tiếp theo
      // trong cùng file Excel nhận phiên bản kế tiếp
      existingRecipes.push(local);
    }

    recipes = await getAll('recipes');
    renderAll();

    $('excelPreviewModal').hidden = true;
    excelImportRows = [];

    if (client && navigator.onLine) {
      await flushQueue();
      toast(`Đã nhập ${valid.length} công thức và gửi đồng bộ.`);
    } else {
      toast(`Đã lưu ${valid.length} công thức. Sẽ đồng bộ khi có Internet.`);
    }

  } catch (error) {
    console.error(error);
    toast('Có lỗi khi nhập Excel. Hãy kiểm tra lại dữ liệu.');
  } finally {
    $('excelConfirmBtn').disabled = false;
    $('excelConfirmBtn').textContent = 'Xác nhận nhập';
  }
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupExcelImport);
} else {
  setupExcelImport();
}

/* ===== KET THUC NHAP EXCEL ===== */
