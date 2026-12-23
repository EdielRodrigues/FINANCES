/* Finance IA Pro v10.3.0 — Clientes Pro + Firebase principal/cache local */
(() => {
  'use strict';

  function iniciarModulosV10() {
    try {

      const MODULES = {
        bankAccounts: { label: 'Contas bancárias', icon: '🏦' },
        subscriptions: { label: 'Assinaturas', icon: '🔁' },
        loans: { label: 'Empréstimos', icon: '🤝' },
        cashFlow: { label: 'Fluxo de caixa', icon: '📈' },
        wallets: { label: 'Carteiras', icon: '👨‍👩‍👧' },
        clients: { label: 'Clientes', icon: '👥' },
        suppliers: { label: 'Fornecedores', icon: '🚚' },
        receipts: { label: 'Recibos', icon: '🧾' },
        documents: { label: 'Documentos', icon: '📂' },
        planning: { label: 'Planejamento', icon: '🗓️' },
        audit: { label: 'Histórico', icon: '🛡️' },
        dashboardSettings: { label: 'Personalizar', icon: '⚙️' },
        monthlyClients: { label: 'Clientes mensais', icon: '📆' }
      };

      const safeRead = (key, fallback = []) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
      };
      const saveLocal = (type) => localStorage.setItem(`fia_v10_${type}`, JSON.stringify(state[type] || []));
      const mine = (list) => (list || []).filter(item => item.userId === state.user?.id);
      const uid = () => state.user?.id;
      const id = () => (crypto.randomUUID ? crypto.randomUUID() : `v10_${Date.now()}_${Math.random().toString(36).slice(2)}`);
      const brDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR') : '—';
      const esc = value => typeof escapeHtml === 'function' ? escapeHtml(value) : String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      const numberValue = value => typeof parseBRMoney === 'function' ? parseBRMoney(value) : Number(String(value).replace(/\./g,'').replace(',','.')) || 0;
      const moneyText = value => typeof money === 'function' ? money(value) : Number(value || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

      Object.keys(MODULES).forEach(type => {
        if (!Array.isArray(state[type])) state[type] = safeRead(`fia_v10_${type}`);
      });
      state.v10Preferences = safeRead('fia_v10_preferences', { hidden: [] });
      if (Array.isArray(state.v10Preferences)) state.v10Preferences = { hidden: [] };

      async function cloudSet(type, item) {
        if (!cloudReady || !uid()) return;
        const { id: itemId, userId, ...data } = item;
        await cloudDb.ref(`finance/${uid()}/v10/${type}/${itemId}`).set(data);
      }
      async function cloudRemove(type, itemId) {
        if (!cloudReady || !uid()) return;
        await cloudDb.ref(`finance/${uid()}/v10/${type}/${itemId}`).remove();
      }
      async function addItem(type, data) {
        const item = { id: id(), userId: uid(), createdAt: Date.now(), ...data };
        state[type].push(item);
        saveLocal(type);
        await cloudSet(type, item);
        addAudit(`Criou registro em ${MODULES[type]?.label || type}`, item.id, auditDetails(type,null,item));
        return item;
      }
      async function deleteItem(type, itemId) {
        const previous = mine(state[type]).find(x=>x.id===itemId);
        state[type] = (state[type] || []).filter(x => x.id !== itemId);
        saveLocal(type);
        await cloudRemove(type, itemId);
        addAudit(`Excluiu registro de ${MODULES[type]?.label || type}`, itemId, auditDetails(type,previous,null));
      }
      async function updateItem(type, itemId, changes) {
        const item = (state[type] || []).find(x => x.id === itemId);
        if (!item) return null;
        const previous = JSON.parse(JSON.stringify(item));
        Object.assign(item, changes, { updatedAt: Date.now() });
        saveLocal(type);
        await cloudSet(type, item);
        const details=auditDetails(type,previous,item);
        if(details.changes.length) addAudit(`Editou registro em ${MODULES[type]?.label || type}`, itemId,details);
        return item;
      }
      function nextMonthDate(value, fallbackDay = 1) {
        const base = value ? new Date(`${value}T12:00:00`) : new Date();
        const originalDay = Number(fallbackDay || base.getDate() || 1);
        const next = new Date(base.getFullYear(), base.getMonth() + 1, 1, 12, 0, 0);
        const max = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(originalDay, max));
        return next.toISOString().slice(0, 10);
      }
      function bindMoneyInput(el) {
        if (!el) return;
        if (typeof enableLiveMoneyMask === 'function') enableLiveMoneyMask(el);
      }
      function bindV10MoneyInputs(...ids) { ids.forEach(key => bindMoneyInput($(key))); }
      const auditLabels={name:'Nome',phone:'Telefone / WhatsApp',category:'Categoria',nextClosingDate:'Data de pagamento combinada',closingDay:'Dia de pagamento',whatsappConsent:'Cobrança automática',whatsappDailyConsent:'Lembrete diário de atraso',notes:'Observações',status:'Status',value:'Valor',description:'Descrição',date:'Data',dueDate:'Vencimento',entries:'Lançamentos',settlements:'Pagamentos',orderHistory:'Histórico de pedidos',email:'E-mail',receiver:'Beneficiário',totalValue:'Valor total',balance:'Saldo'};
      const auditIgnored=/^(id|userId|clientId|orderId|entryId|settlementId|createdAt|updatedAt|whatsappConsentUpdatedAt|whatsappDailyConsentUpdatedAt|historyMigratedAt|cpf|document|password|token|logo|url|dataUrl|file|base64)$/i;
      function auditValue(key,v){
        if(v==null||v==='')return 'Não informado';
        if(typeof v==='boolean')return v?'Sim':'Não';
        if(Array.isArray(v))return v.map(x=>auditValue('',x)).join(' • ')||'Nenhum';
        if(typeof v==='object')return Object.entries(v).filter(([k])=>!auditIgnored.test(k)).map(([k,x])=>(auditLabels[k]||k)+': '+auditValue(k,x)).join('; ')||'Nenhum';
        if(typeof v==='number'&&/^(value|totalValue|balance|amount|price|paidValue)$/i.test(key))return moneyText(v);
        if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v))return brDate(v);
        return String(v).slice(0,2000);
      }
      function auditDetails(type,before,after){
        const changes=[], unchanged=[];
        for(const key of new Set([...Object.keys(before||{}),...Object.keys(after||{})])){
          if(auditIgnored.test(key))continue;
          const old=auditValue(key,before?.[key]), next=auditValue(key,after?.[key]);
          const label=auditLabels[key]||key;
          if(old!==next)changes.push({label,before:old,after:next});else if(before&&after)unchanged.push(label);
        }
        return {module:type,name:String(after?.name||before?.name||after?.description||before?.description||'Registro'),kind:!before?'create':!after?'delete':'edit',changes,unchanged};
      }
      function addAudit(action, targetId = '', details = null) {
        const item = { id: id(), userId: uid(), action, targetId, createdAt: Date.now(), ...(details?{details}:{}) };
        state.audit = state.audit || [];
        state.audit.unshift(item);
        state.audit = state.audit.slice(0, 300);
        saveLocal('audit');
        if (cloudReady && uid()) cloudSet('audit', item).catch(() => {});
      }

      async function deleteAuditItem(itemId) {
        state.audit = (state.audit || []).filter(item => !(item.userId === uid() && item.id === itemId));
        saveLocal('audit');
        if (cloudReady && uid()) await cloudRemove('audit', itemId);
      }
      async function clearAuditHistory() {
        state.audit = (state.audit || []).filter(item => item.userId !== uid());
        saveLocal('audit');
        if (cloudReady && uid()) await cloudDb.ref(`finance/${uid()}/v10/audit`).remove();
      }

      const previousSubscribe = subscribeCloudData;
      subscribeCloudData = function(userId) {
        previousSubscribe(userId);
        Object.keys(MODULES).forEach(type => {
          const ref = cloudDb.ref(`finance/${userId}/v10/${type}`);
          const listener = ref.on('value', snap => {
            const value = snap.val() || {};
            const remote = Object.entries(value).map(([itemId, data]) => ({ id: itemId, userId, ...data }));
            const local = mine(state[type]);
            if (remote.length || !local.length) {
              state[type] = [...(state[type] || []).filter(x => x.userId !== userId), ...remote];
              saveLocal(type);
              render();
            }
          });
          cloudUnsubs.push(() => ref.off('value', listener));
        });
      };

      function quickButtonHtml(key, icon, label) {
        return `<button id="v10_${key}"><span>${icon}</span>${label}</button>`;
      }

      function installDashboard() {
        const quick = document.querySelector('.quick-actions');
        if (!quick || document.getElementById('v10_bankAccounts')) return;
        const items = [
          ['bankAccounts','🏦','Bancos'], ['subscriptions','🔁','Assinaturas'],
          ['loans','🤝','Empréstimos'], ['cashFlow','📈','Fluxo de caixa'],
          ['wallets','👨‍👩‍👧','Carteiras'], ['clients','👥','Clientes'],
          ['suppliers','🚚','Fornecedores'], ['receipts','🧾','Recibos'],
          ['documents','📂','Documentos'], ['planning','🗓️','Planejamento'],
          ['monthlyClients','📆','Clientes mensais'], ['audit','🛡️','Histórico'],
          ['dashboardSettings','⚙️','Personalizar']
        ];
        quick.insertAdjacentHTML('beforeend', items.map(x => quickButtonHtml(...x)).join(''));
        items.forEach(([key]) => {
          const btn = document.getElementById(`v10_${key}`);
          if (btn) btn.onclick = () => openModule(key);
        });
        applyDashboardPreferences();
        addV10Summary();
      }

      function applyDashboardPreferences() {
        const hidden = new Set(state.v10Preferences?.hidden || []);
        Object.keys(MODULES).forEach(key => {
          const button = document.getElementById(`v10_${key}`);
          if (button) button.style.display = hidden.has(key) ? 'none' : '';
        });
      }

      function addV10Summary() {
        const summary = document.querySelector('.summary-grid');
        if (!summary || document.getElementById('v10BankBalance')) return;
        summary.insertAdjacentHTML('beforeend', `
          <article class="summary"><span>Saldo em bancos</span><strong id="v10BankBalance">R$ 0,00</strong></article>
          <article class="summary"><span>Assinaturas/mês</span><strong id="v10SubscriptionsTotal">R$ 0,00</strong></article>
          <article class="summary"><span>Dívidas abertas</span><strong id="v10LoansTotal">R$ 0,00</strong></article>
          <article class="summary"><span>Previsão 30 dias</span><strong id="v10Forecast">R$ 0,00</strong></article>`);
      }

      function renderV10Summary() {
        if (!uid()) return;
        const banks = mine(state.bankAccounts).reduce((s,x)=>s+Number(x.balance||0),0);
        const subscriptions = mine(state.subscriptions).filter(x=>x.active!==false).reduce((s,x)=>s+Number(x.value||0),0);
        const loans = mine(state.loans).filter(x=>x.status!=='paid').reduce((s,x)=>s+Number(x.balance||x.value||0),0);
        const upcomingBills = mine(state.bills || []).filter(x=>!['paid','received'].includes(x.status));
        const toReceive = upcomingBills.filter(x=>x.kind==='receivable').reduce((s,x)=>s+Number(x.value||0),0);
        const toPay = upcomingBills.filter(x=>x.kind==='payable').reduce((s,x)=>s+Number(x.value||0),0);
        const monthlyOpen = mine(state.monthlyClients || []).reduce((sum,client)=>sum+(client.entries||[]).reduce((s,entry)=>s+Number(entry.value||0),0),0);
        const forecast = banks + toReceive + monthlyOpen - toPay - subscriptions;
        const put=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=moneyText(value)};
        put('v10BankBalance',banks); put('v10SubscriptionsTotal',subscriptions); put('v10LoansTotal',loans); put('v10Forecast',forecast);
      }

      const previousRender = render;
      render = function() {
        previousRender();
        installDashboard();
        renderV10Summary();
      };

      function openModule(type) {
        if (typeof canUsePremiumApp === 'function' && !canUsePremiumApp()) return paymentModal();
        const handlers = {
          bankAccounts: bankAccountsModal, subscriptions: subscriptionsModal, loans: loansModal,
          cashFlow: cashFlowModal, wallets: walletsModal, clients: clientsModal,
          suppliers: suppliersModal, receipts: receiptsModal, documents: documentsModal,
          planning: planningModal, monthlyClients: monthlyClientsModal, audit: auditModal, dashboardSettings: dashboardSettingsModal
        };
        handlers[type]?.();
      }

      function listHtml(type, empty = 'Nenhum registro cadastrado.') {
        const list = mine(state[type]);
        return list.length ? list.map(item => `
          <article class="v10-row">
            <div><b>${esc(item.name || item.description || item.title || 'Registro')}</b>
            <small>${item.value != null ? moneyText(item.value) : item.balance != null ? moneyText(item.balance) : ''}${item.date ? ` • ${brDate(item.date)}` : ''}${item.dueDate ? ` • vence ${brDate(item.dueDate)}` : ''}${item.status ? ` • ${esc(item.status)}` : ''}</small></div>
            <div class="v10-row-actions"><button class="secondary v10-edit" data-type="${type}" data-id="${item.id}">Editar</button><button class="danger-button v10-delete" data-type="${type}" data-id="${item.id}">Excluir</button></div>
          </article>`).join('') : `<div class="empty-state">${empty}</div>`;
      }
      function bindRowActions(reopen) {
        document.querySelectorAll('.v10-delete').forEach(btn => btn.onclick = async () => {
          if (!confirm('Excluir este registro?')) return;
          await deleteItem(btn.dataset.type, btn.dataset.id);
          reopen();
          toast('Registro excluído.');
        });
        document.querySelectorAll('.v10-edit').forEach(btn => btn.onclick = () => genericEditModal(btn.dataset.type, btn.dataset.id, reopen));
      }
      const bindDeletes = bindRowActions;
      function genericEditModal(type, itemId, reopen) {
        const item = (state[type] || []).find(x => x.id === itemId);
        if (!item) return;
        const hasValue = item.value != null;
        const hasBalance = item.balance != null;
        const hasDate = item.date != null || item.dueDate != null;
        openModal(`<h2>Editar ${esc(MODULES[type]?.label || 'registro')}</h2><form id="v10GenericEdit" class="form-grid">
          <label>Nome/descrição<input id="v10EditName" value="${esc(item.name || item.description || item.title || '')}" required></label>
          ${hasValue ? `<label>Valor<input id="v10EditValue" inputmode="decimal" value="${esc(moneyText(item.value).replace(/[^0-9,.-]/g,''))}"></label>` : ''}
          ${hasBalance ? `<label>Saldo/valor<input id="v10EditBalance" inputmode="decimal" value="${esc(moneyText(item.balance).replace(/[^0-9,.-]/g,''))}"></label>` : ''}
          ${hasDate ? `<label>Data<input id="v10EditDate" type="date" value="${esc(item.dueDate || item.date || '')}"></label>` : ''}
          <label>Categoria<select id="v10EditCategory">${sharedCategoryOptions(item.category || '',['Serviços','Outros'])}</select></label>
          <label>Status<select id="v10EditStatus"><option value="active" ${item.status==='active'?'selected':''}>Ativo</option><option value="pending" ${item.status==='pending'?'selected':''}>Pendente</option><option value="paid" ${item.status==='paid'?'selected':''}>Pago</option><option value="received" ${item.status==='received'?'selected':''}>Recebido</option><option value="paused" ${item.status==='paused'?'selected':''}>Pausado</option></select></label>
          <label>Observações<textarea id="v10EditNotes">${esc(item.notes || '')}</textarea></label>
          <button class="primary">Salvar alterações</button></form>`);
        bindV10MoneyInputs('v10EditValue','v10EditBalance');
        $('v10GenericEdit').onsubmit = async e => { e.preventDefault(); const changes={};
          const name=$('v10EditName').value.trim(); if ('description' in item && !('name' in item)) changes.description=name; else if ('title' in item && !('name' in item)) changes.title=name; else changes.name=name;
          if (hasValue) changes.value=numberValue($('v10EditValue').value);
          if (hasBalance) changes.balance=numberValue($('v10EditBalance').value);
          if (hasDate) { if (item.dueDate != null) changes.dueDate=$('v10EditDate').value; else changes.date=$('v10EditDate').value; }
          changes.category=$('v10EditCategory').value.trim(); changes.status=$('v10EditStatus').value; changes.notes=$('v10EditNotes').value.trim();
          await updateItem(type,itemId,changes); reopen(); toast('Registro atualizado.'); };
      }

      function bankAccountsModal() {
        openModal(`<h2>Contas bancárias e caixas</h2>
          <form id="v10BankForm" class="form-grid">
            <label>Nome da conta<input id="v10BankName" required placeholder="Ex.: Banco, carteira, caixa"></label>
            <label>Tipo<select id="v10BankType"><option>Conta corrente</option><option>Poupança</option><option>Carteira</option><option>Caixa da empresa</option><option>Investimentos</option></select></label>
            <label>Saldo atual<input id="v10BankBalanceInput" inputmode="decimal" required placeholder="0,00"></label>
            <button class="primary">Adicionar conta</button>
          </form><div class="v10-list">${listHtml('bankAccounts')}</div>`);
        bindV10MoneyInputs('v10BankBalanceInput');
        $('v10BankForm').onsubmit = async e => { e.preventDefault(); await addItem('bankAccounts',{name:$('v10BankName').value,type:$('v10BankType').value,balance:numberValue($('v10BankBalanceInput').value)}); bankAccountsModal(); toast('Conta adicionada.'); };
        bindDeletes(bankAccountsModal);
      }

      function subscriptionsModal(editId = null) {
        const editing = editId ? (state.subscriptions || []).find(x => x.id === editId) : null;
        const rows = mine(state.subscriptions).map(item => `<article class="v10-row subscription-row"><div><b>${esc(item.name)}</b><small>${moneyText(item.value)} • Próxima cobrança: ${brDate(item.dueDate || nextMonthDate('', item.day || 1))}${item.lastPaidAt ? ` • Último pagamento: ${new Date(item.lastPaidAt).toLocaleDateString('pt-BR')}` : ''}</small></div><div class="v10-row-actions"><button class="primary v10-sub-pay" data-id="${item.id}">Dar como paga</button><button class="secondary v10-sub-edit" data-id="${item.id}">Editar</button><button class="danger-button v10-delete" data-type="subscriptions" data-id="${item.id}">Excluir</button></div></article>`).join('');
        openModal(`<h2>Assinaturas e contas mensais</h2>
          <form id="v10SubscriptionForm" class="form-grid">
            <label>Serviço/conta<input id="v10SubName" required placeholder="Ex.: Internet, água, aluguel" value="${esc(editing?.name || '')}"></label>
            <label>Valor mensal<input id="v10SubValue" inputmode="decimal" required value="${editing ? esc(moneyText(editing.value).replace(/[^0-9,.-]/g,'')) : ''}"></label>
            <label>Próxima cobrança<input id="v10SubDue" type="date" required value="${esc(editing?.dueDate || todayISO())}"></label>
            <label>Categoria<select id="v10SubCategory">${sharedCategoryOptions(editing?.category || '',['Serviços','Outros'])}</select></label>
            <button class="primary">${editing ? 'Salvar alteração' : 'Adicionar assinatura'}</button>
          </form><div class="v10-list">${rows || '<div class="empty-state">Nenhuma assinatura cadastrada.</div>'}</div>`);
        bindV10MoneyInputs('v10SubValue');
        $('v10SubscriptionForm').onsubmit = async e => { e.preventDefault(); const data={name:$('v10SubName').value.trim(),value:numberValue($('v10SubValue').value),dueDate:$('v10SubDue').value,day:Number($('v10SubDue').value.slice(8,10)),category:$('v10SubCategory').value.trim(),active:true,status:'pending'}; if(editing) await updateItem('subscriptions',editing.id,data); else await addItem('subscriptions',data); subscriptionsModal(); toast(editing?'Assinatura atualizada.':'Assinatura adicionada.'); };
        document.querySelectorAll('.v10-sub-edit').forEach(btn=>btn.onclick=()=>subscriptionsModal(btn.dataset.id));
        document.querySelectorAll('.v10-sub-pay').forEach(btn=>btn.onclick=()=>paySubscription(btn.dataset.id));
        bindDeletes(subscriptionsModal);
      }
      async function paySubscription(itemId) {
        const item=(state.subscriptions||[]).find(x=>x.id===itemId); if(!item)return;
        if(!confirm(`Confirmar pagamento de ${item.name} no valor de ${moneyText(item.value)}?`))return;
        const paidAt=Date.now(); const oldDue=item.dueDate || todayISO(); const nextDue=nextMonthDate(oldDue,item.day || Number(oldDue.slice(8,10)) || 1);
        const tx={id:id(),userId:uid(),type:'expense',description:item.name,value:Number(item.value||0),category:item.category||'Assinaturas',date:todayISO(),createdAt:paidAt,sourceSubscriptionId:item.id};
        state.transactions.push(tx); item.lastPaidAt=paidAt; item.lastPaidDate=todayISO(); item.dueDate=nextDue; item.day=Number(nextDue.slice(8,10)); item.status='pending'; item.paymentCount=Number(item.paymentCount||0)+1; item.updatedAt=paidAt;
        saveLocal('subscriptions'); if(typeof persist==='function')persist(); await cloudSet('subscriptions',item);
        if(cloudReady){const {id:txId,userId,...data}=tx;await cloudDb.ref(`finance/${uid()}/transactions/${txId}`).set(data)}
        addAudit(`Pagou assinatura ${item.name}`,item.id); subscriptionsModal(); if(typeof render==='function')render(); toast(`Pagamento registrado. Próxima cobrança: ${brDate(nextDue)}.`);
      }

      function loansModal() {
        openModal(`<h2>Empréstimos e financiamentos</h2>
          <form id="v10LoanForm" class="form-grid">
            <label>Descrição<input id="v10LoanName" required></label>
            <label>Saldo devedor<input id="v10LoanBalance" inputmode="decimal" required></label>
            <label>Valor da parcela<input id="v10LoanInstallment" inputmode="decimal" required></label>
            <label>Próximo vencimento<input id="v10LoanDate" type="date" required></label>
            <label>Quantidade de parcelas restantes<input id="v10LoanCount" type="number" min="1" required></label>
            <button class="primary">Adicionar empréstimo</button>
          </form><div class="v10-list">${listHtml('loans')}</div>`);
        bindV10MoneyInputs('v10LoanBalance','v10LoanInstallment');
        $('v10LoanForm').onsubmit = async e => { e.preventDefault(); await addItem('loans',{name:$('v10LoanName').value,balance:numberValue($('v10LoanBalance').value),installment:numberValue($('v10LoanInstallment').value),date:$('v10LoanDate').value,remaining:Number($('v10LoanCount').value),status:'active'}); loansModal(); };
        bindDeletes(loansModal);
      }

      function cashFlowModal() {
        const tx = userTx();
        const bills = mine(state.bills || []);
        const monthlyClients = mine(state.monthlyClients || []);
        const months = {};
        tx.forEach(x => {
          const month=String(x.date||'').slice(0,7)||'Sem data';
          months[month]=months[month]||{income:0,expense:0};
          months[month][x.type==='income'?'income':'expense'] += Number(x.value||0);
        });
        const rows = Object.entries(months).sort((a,b)=>b[0].localeCompare(a[0])).map(([month,v])=>`<div class="v10-flow-row"><b>${esc(month)}</b><span class="income">+ ${moneyText(v.income)}</span><span class="expense">− ${moneyText(v.expense)}</span><strong>${moneyText(v.income-v.expense)}</strong></div>`).join('');
        const pending = bills.filter(x=>!['paid','received'].includes(x.status));
        const pendingPay = pending.filter(x=>x.kind==='payable').reduce((s,x)=>s+Number(x.value||0),0);
        const pendingReceive = pending.filter(x=>x.kind==='receivable').reduce((s,x)=>s+Number(x.value||0),0);
        const monthlyOpen = monthlyClients.reduce((sum,client)=>sum+(client.entries||[]).reduce((s,entry)=>s+Number(entry.value||0),0),0);
        const monthlyRows = monthlyClients.filter(c=>(c.entries||[]).length).map(c=>{
          const total=(c.entries||[]).reduce((s,e)=>s+Number(e.value||0),0);
          return `<article class="v10-row"><div><b>${esc(c.name)}</b><small>${(c.entries||[]).length} lançamento(s) em aberto • fechamento dia ${c.closingDay||30}</small></div><strong>${moneyText(total)}</strong></article>`;
        }).join('');
        openModal(`<h2>Fluxo de caixa consolidado</h2>
          <p class="muted">Receitas, despesas, contas e clientes mensais usam o mesmo histórico financeiro.</p>
          <div class="v10-metrics">
            <article><span>Meses analisados</span><strong>${Object.keys(months).length}</strong></article>
            <article><span>Contas a pagar</span><strong>${moneyText(pendingPay)}</strong></article>
            <article><span>Contas a receber</span><strong>${moneyText(pendingReceive)}</strong></article>
            <article><span>Clientes mensais em aberto</span><strong>${moneyText(monthlyOpen)}</strong></article>
          </div>
          <h3>Movimentação realizada</h3>
          <div class="v10-flow">${rows||'<div class="empty-state">Cadastre lançamentos para gerar o fluxo de caixa.</div>'}</div>
          <h3>Valores ainda em aberto</h3>
          <div class="v10-list">${monthlyRows||'<div class="empty-state">Nenhum acerto mensal em aberto.</div>'}</div>`);
      }

      async function familyWalletList() {
        if (!cloudReady || !BACKEND_URL || !cloudAuth?.currentUser) return [];
        try { const r=await apiFetch('/familyWallet/list'); return Array.isArray(r.wallets)?r.wallets:[]; }
        catch(e){ console.warn('Carteiras compartilhadas:',e.message); return []; }
      }

      function familyWalletCard(w) {
        const members=Object.values(w.members||{});
        const total=Object.values(w.entries||{}).reduce((sum,e)=>sum+(e.kind==='expense'?-Number(e.value||0):Number(e.value||0)),0);
        return `<article class="family-wallet-card">
          <div class="family-wallet-head"><div><span class="family-wallet-badge">👨‍👩‍👧 Compartilhada</span><h3>${esc(w.name||'Família')}</h3><small>${members.length} membro(s) • código ${esc(w.inviteCode||'—')}</small></div><strong>${moneyText(total)}</strong></div>
          <div class="family-wallet-members">${members.slice(0,5).map(m=>`<span title="${esc(m.email||'')}">${esc((m.name||m.email||'U').slice(0,1).toUpperCase())}</span>`).join('')}${members.length>5?`<i>+${members.length-5}</i>`:''}</div>
          <div class="family-wallet-actions"><button class="primary family-open" data-id="${esc(w.id)}">Abrir compartilhada</button><button class="secondary family-copy" data-code="${esc(w.inviteCode||'')}">Copiar código</button></div>
        </article>`;
      }

      async function walletsModal() {
        const shared=await familyWalletList();
        const personal=mine(state.wallets);
        openModal(`<div class="wallets-advanced-head"><div><h2>Carteiras e centros de controle</h2><p class="muted">Organize finanças pessoais, empresariais e compartilhe uma carteira com toda a família em tempo real.</p></div></div>
          <div class="v10-metrics wallet-metrics"><article><span>Minhas carteiras</span><strong>${personal.length}</strong></article><article><span>Compartilhadas</span><strong>${shared.length}</strong></article><article><span>Limites pessoais</span><strong>${moneyText(personal.reduce((s,x)=>s+Number(x.value||0),0))}</strong></article></div>
          <div class="wallet-tabs"><button id="walletTabPersonal" class="secondary">＋ Carteira pessoal</button><button id="walletTabFamily" class="primary">👨‍👩‍👧 Criar família</button><button id="walletJoinBtn" class="secondary">🔗 Entrar com código</button></div>
          <section id="walletCreateBox" class="wallet-create-box hidden"></section>
          <label class="wallet-search">Pesquisar carteira<input id="walletSearch" placeholder="Nome, responsável ou código"></label>
          <h3>Carteiras compartilhadas</h3><div id="familyWalletList" class="family-wallet-grid">${shared.length?shared.map(familyWalletCard).join(''):'<div class="empty-state">Nenhuma carteira familiar compartilhada ainda.</div>'}</div>
          <h3>Carteiras pessoais</h3><div id="personalWalletList" class="v10-list">${listHtml('wallets')}</div>`);

        const showPersonal=()=>{ $('walletCreateBox').classList.remove('hidden'); $('walletCreateBox').innerHTML=`<form id="v10WalletForm" class="form-grid"><label>Nome da carteira<input id="v10WalletName" required placeholder="Ex.: Casa, Empresa"></label><label>Responsável<input id="v10WalletOwner" required value="${esc(state.user?.name||'')}"></label><label>Limite mensal<input id="v10WalletLimit" inputmode="decimal" required placeholder="0,00"></label><button class="primary">Criar carteira pessoal</button></form>`; bindV10MoneyInputs('v10WalletLimit'); $('v10WalletForm').onsubmit=async e=>{e.preventDefault();await addItem('wallets',{name:$('v10WalletName').value.trim(),owner:$('v10WalletOwner').value.trim(),value:numberValue($('v10WalletLimit').value),scope:'personal'});walletsModal();}; };
        const showFamily=()=>{ $('walletCreateBox').classList.remove('hidden'); $('walletCreateBox').innerHTML=`<form id="familyWalletForm" class="form-grid"><label>Nome da família/carteira<input id="familyWalletName" required placeholder="Ex.: Família Rodrigues"></label><label>Limite mensal compartilhado<input id="familyWalletLimit" inputmode="decimal" required placeholder="0,00"></label><p class="muted">Ao criar, será gerado um código. Cada familiar entra com sua própria conta do Finance IA Pro e usa o código para visualizar a mesma carteira.</p><button class="primary">Criar e gerar código</button></form>`; bindV10MoneyInputs('familyWalletLimit'); $('familyWalletForm').onsubmit=async e=>{e.preventDefault();try{const r=await apiFetch('/familyWallet/create',{method:'POST',body:JSON.stringify({name:$('familyWalletName').value.trim(),monthlyLimit:numberValue($('familyWalletLimit').value)})});toast(`Carteira criada. Código: ${r.inviteCode}`);walletsModal();}catch(err){toast(err.message)}}; };
        $('walletTabPersonal').onclick=showPersonal; $('walletTabFamily').onclick=showFamily;
        $('walletJoinBtn').onclick=()=>{ $('walletCreateBox').classList.remove('hidden'); $('walletCreateBox').innerHTML=`<form id="familyJoinForm" class="form-grid"><label>Código compartilhado<input id="familyJoinCode" required maxlength="12" placeholder="Ex.: FAM8K2P4"></label><button class="primary">Entrar na carteira da família</button></form>`; $('familyJoinForm').onsubmit=async e=>{e.preventDefault();try{await apiFetch('/familyWallet/join',{method:'POST',body:JSON.stringify({code:$('familyJoinCode').value.trim().toUpperCase()})});toast('Você entrou na carteira compartilhada.');walletsModal();}catch(err){toast(err.message)}}; };
        $('walletSearch').oninput=e=>{const q=e.target.value.trim().toLowerCase();document.querySelectorAll('.family-wallet-card,.v10-row').forEach(card=>card.style.display=card.textContent.toLowerCase().includes(q)?'':'none')};
        document.querySelectorAll('.family-copy').forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText(b.dataset.code);toast('Código copiado.')}catch{toast(`Código: ${b.dataset.code}`)}});
        document.querySelectorAll('.family-open').forEach(b=>b.onclick=()=>familyWalletDetail(b.dataset.id));
        bindDeletes(walletsModal);
      }

      async function familyWalletDetail(walletId) {
        let wallet; try{wallet=(await apiFetch(`/familyWallet/get?id=${encodeURIComponent(walletId)}`)).wallet;}catch(e){return toast(e.message)}
        if(!wallet)return;
        const entries=Object.entries(wallet.entries||{}).map(([entryId,x])=>({entryId,...x})).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
        const income=entries.filter(x=>x.kind==='income').reduce((s,x)=>s+Number(x.value||0),0), expense=entries.filter(x=>x.kind==='expense').reduce((s,x)=>s+Number(x.value||0),0);
        const members=Object.values(wallet.members||{});
        openModal(`<h2>👨‍👩‍👧 ${esc(wallet.name)}</h2><p class="muted">Tudo que qualquer membro adicionar aqui aparece para a família inteira.</p>
          <div class="v10-metrics"><article><span>Saldo compartilhado</span><strong>${moneyText(income-expense)}</strong></article><article><span>Receitas</span><strong>${moneyText(income)}</strong></article><article><span>Despesas</span><strong>${moneyText(expense)}</strong></article><article><span>Membros</span><strong>${members.length}</strong></article></div>
          <div class="family-invite-box"><div><small>Código para compartilhar</small><b>${esc(wallet.inviteCode||'—')}</b></div><button id="familyDetailCopy" class="secondary">Copiar</button></div>
          <form id="familyEntryForm" class="form-grid family-entry-form"><label>Tipo<select id="familyEntryKind"><option value="expense">Despesa</option><option value="income">Receita</option></select></label><label>Descrição<input id="familyEntryDesc" required placeholder="Ex.: Mercado"></label><label>Valor<input id="familyEntryValue" required inputmode="decimal" placeholder="0,00"></label><button class="primary">Adicionar para toda família</button></form>
          <h3>Membros</h3><div class="family-member-list">${members.map(m=>`<div><span>${esc(m.name||'Usuário')}</span><small>${esc(m.email||'')}</small></div>`).join('')}</div>
          <h3>Movimentações compartilhadas</h3><div class="v10-list">${entries.length?entries.map(x=>`<article class="v10-row"><div><b>${esc(x.description||'Lançamento')}</b><small>${esc(x.memberName||'Família')} • ${new Date(x.createdAt||Date.now()).toLocaleDateString('pt-BR')}</small></div><strong class="${x.kind==='income'?'safe-text':'danger-text'}">${x.kind==='income'?'+':'−'} ${moneyText(x.value)}</strong></article>`).join(''):'<div class="empty-state">Nenhuma movimentação compartilhada.</div>'}</div>`);
        bindV10MoneyInputs('familyEntryValue'); $('familyDetailCopy').onclick=async()=>{try{await navigator.clipboard.writeText(wallet.inviteCode);toast('Código copiado.')}catch{toast(wallet.inviteCode)}};
        $('familyEntryForm').onsubmit=async e=>{e.preventDefault();try{await apiFetch('/familyWallet/addEntry',{method:'POST',body:JSON.stringify({walletId,kind:$('familyEntryKind').value,description:$('familyEntryDesc').value.trim(),value:numberValue($('familyEntryValue').value)})});toast('Movimentação sincronizada com a família.');familyWalletDetail(walletId);}catch(err){toast(err.message)}};
      }

      function contactModal(type,title) {
        openModal(`<h2>${title}</h2><form id="v10ContactForm" class="form-grid"><label>Nome<input id="v10ContactName" required></label><label>Telefone<input id="v10ContactPhone" inputmode="tel"></label><label>E-mail<input id="v10ContactEmail" type="email"></label><label>CPF/CNPJ<input id="v10ContactDocument"></label><label>Observações<textarea id="v10ContactNotes"></textarea></label><button class="primary">Salvar</button></form><div class="v10-list">${listHtml(type)}</div>`);
        $('v10ContactForm').onsubmit=async e=>{e.preventDefault();await addItem(type,{name:$('v10ContactName').value,phone:$('v10ContactPhone').value,email:$('v10ContactEmail').value,document:$('v10ContactDocument').value,notes:$('v10ContactNotes').value,status:'active'});contactModal(type,title);}; bindDeletes(()=>contactModal(type,title));
      }

      function clientMovement(c,pay){
        if(!c||c.userId!==uid())return;
        const paid=userTx().filter(t=>t.clientId===c.id&&t.sourceType==='clientPayment').reduce((n,t)=>n+Math.round(Number(t.value)*100),0);
        const total=(c.charges||[]).reduce((n,t)=>n+Math.round(Number(t.value)*100),0);
        openModal(`<h2>${pay?'Registrar pagamento':'Novo lançamento'}</h2><p>${esc(c.name)} • Saldo ${moneyText(Math.max(0,total-paid)/100)}</p><form id="clientMovement" class="form-grid"><label>Valor (R$)<input id="cmValue" inputmode="decimal" required></label><label>Descrição<input id="cmDesc" required value="${pay?'Pagamento':''}"></label><label>Categoria<select id="cmType">${sharedCategoryOptions('',['Serviço','Venda','Notinha','Outros'])}</select></label><label>Data<input id="cmDate" type="date" required value="${todayISO()}"></label>${pay?'':`<label>Vencimento<input id="cmDue" type="date" required value="${todayISO()}"></label>`}<label>Observações<textarea id="cmNotes"></textarea></label><button class="primary" type="submit">Salvar</button><button type="button" id="cmBack" class="secondary">Voltar</button></form>`);
        bindMoneyInput($('cmValue'));$('cmBack').onclick=()=>clientsModal();
        $('clientMovement').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button');if(btn.disabled)return;const cents=Math.round(numberValue($('cmValue').value)*100);if(!Number.isSafeInteger(cents)||cents<=0)return toast('Informe um valor válido.');if(pay&&cents>total-paid)return toast('Valor superior ao saldo pendente.');if(pay&&!canUseTrialTransactions())return paymentModal();const item={id:id(),value:cents/100,description:$('cmDesc').value.trim(),date:$('cmDate').value,category:$('cmType').value,notes:$('cmNotes').value,createdAt:Date.now()};if(!item.description)return toast('Informe a descrição.');btn.disabled=true;try{if(pay){const tx={...item,userId:uid(),clientId:c.id,clientName:c.name,type:'income',sourceType:'clientPayment'};state.transactions.push(tx);markPending('transactions',tx);persist();if(cloudReady){try{const {id:tid,userId,...data}=tx;await cloudDb.ref(`finance/${userId}/transactions/${tid}`).set(data);}catch(err){console.error(err);}}}else{item.due=$('cmDue').value;await updateItem('clients',c.id,{charges:[...(c.charges||[]),item]});}if(typeof render==='function')render();clientsModal();toast('Registro salvo.');}catch(err){console.error(err);clientsModal();toast('Confira o registro local e a sincronização antes de repetir.');}};
      }
      function clientsModal(editId = null, create = false) {
        const all = mine(state.clients || []);
        const editing = editId ? all.find(x => x.id === editId) : null;
        const tx = typeof userTx === 'function' ? userTx() : [];
        const clientStats = client => {
          const linked=tx.filter(t=>t.clientId===client.id);
          const income=linked.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.value||0),0);
          const entries=client.charges||[];
          const payments=linked.filter(t=>t.sourceType==='clientPayment');
          const paid=payments.reduce((s,t)=>s+Number(t.value||0),0);
          const total=entries.reduce((s,t)=>s+Number(t.value||0),0);
          const overdue=entries.reduce((s,t)=>s+(t.due<todayISO()?Number(t.value):0),0);
          return {linked,income,total,paid,balance:Math.max(0,total-paid),overdue:Math.max(0,overdue-paid),entries};
        };
        const active=all.filter(x=>x.status!=='inactive').length;
        const withPhone=all.filter(x=>String(x.phone||'').replace(/\D/g,'').length>=10).length;
        const totalReceived=all.reduce((s,c)=>s+clientStats(c).income,0);

        openModal(`<div class="v10-clients-shell">
          <div class="v10-clients-head">
            <div><small>FINANCE IA PRO • GESTÃO PREMIUM</small><h2>Central de Clientes</h2><p class="muted">Cadastro, busca, contato e histórico financeiro em um só lugar.</p></div>
          </div>
          <div class="v10-client-stats">
            <article><span>A receber</span><strong>${moneyText(all.reduce((n,c)=>n+clientStats(c).balance,0))}</strong></article>
            <article><span>Ativos</span><strong>${active}</strong></article>
            <article><span>Em atraso</span><strong>${moneyText(all.reduce((n,c)=>n+clientStats(c).overdue,0))}</strong></article>
            <article><span>Recebido</span><strong>${moneyText(totalReceived)}</strong></article>
          </div>
          <div class="v10-client-tools">
            <input id="v10ClientSearch" type="search" autocomplete="off" placeholder="🔎 Pesquisar nome, telefone, e-mail ou CPF/CNPJ">
            <select id="v10ClientFilter"><option value="all">Todos</option><option value="active">Ativos</option><option value="inactive">Inativos</option></select>
          </div>
          <button id="clientNew" class="primary" type="button">＋ Cadastrar novo cliente</button><form ${editing||create?'':'hidden style="display:none"'} id="v10ContactForm" class="form-grid v10-client-form">
            <h3>${editing?'Editar cliente':'Novo cliente'}</h3>
            <label>Nome<input id="v10ContactName" required value="${esc(editing?.name||'')}"></label>
            <label>Telefone / WhatsApp<input id="v10ContactPhone" inputmode="tel" value="${esc(editing?.phone||'')}"></label>
            <label>E-mail<input id="v10ContactEmail" type="email" value="${esc(editing?.email||'')}"></label>
            <label>CPF/CNPJ<input id="v10ContactDocument" value="${esc(editing?.document||'')}"></label>
            <label>Status<select id="v10ContactStatus"><option value="active" ${editing?.status!=='inactive'?'selected':''}>Ativo</option><option value="inactive" ${editing?.status==='inactive'?'selected':''}>Inativo</option></select></label>
            <label>Observações<textarea id="v10ContactNotes">${esc(editing?.notes||'')}</textarea></label>
            <div class="v10-client-form-actions">
              <button class="primary">${editing?'Salvar alterações':'➕ Salvar cliente'}</button>
              ${editing?'<button id="v10ClientCancelEdit" type="button" class="secondary">Cancelar edição</button>':''}
            </div>
          </form>
          <div id="v10ClientsList" class="v10-client-list"></div>
        </div>`);

        const renderClientList = () => {
          const q=String($('v10ClientSearch')?.value||'').trim().toLowerCase();
          const filter=$('v10ClientFilter')?.value||'all';
          const list=all.filter(c=>{
            const hay=`${c.name||''} ${c.phone||''} ${c.email||''} ${c.document||''} ${c.notes||''}`.toLowerCase();
            const status=c.status||'active';
            return (!q||hay.includes(q)) && (filter==='all'||status===filter);
          }).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'pt-BR'));
          const box=$('v10ClientsList');
          box.innerHTML=list.length?list.map(c=>{
            const s=clientStats(c);
            const digits=String(c.phone||'').replace(/\D/g,'');
            return `<article class="v10-client-card">
              <div class="v10-client-card-top">
                <div class="v10-client-avatar">${esc(String(c.name||'?').trim().charAt(0).toUpperCase()||'?')}</div>
                <div class="v10-client-main"><b>${esc(c.name||'Sem nome')}</b><span class="v10-client-status ${c.status==='inactive'?'inactive':'active'}">${c.status==='inactive'?'Inativo':'Ativo'}</span><small>${esc(c.phone||'Sem telefone')}${c.email?' • '+esc(c.email):''}</small>${c.document?`<small>CPF/CNPJ: ${esc(c.document)}</small>`:''}</div>
              </div>
              <div class="v10-client-finance"><span>Total lançado <b>${moneyText(s.total)}</b></span><span>Recebido <b>${moneyText(s.income)}</b></span><span>Saldo a receber <b>${moneyText(s.balance)}</b></span></div>
              ${c.notes?`<p class="v10-client-notes">📝 ${esc(c.notes)}</p>`:''}
              <div style="display:grid;gap:8px;margin:12px 0"><button class="primary" data-charge="${esc(c.id)}">＋ Adicionar valor</button><button class="secondary" data-pay="${esc(c.id)}">Registrar pagamento</button></div><div class="v10-client-actions"><button class="secondary" data-collect="${esc(c.id)}">Cobrar cliente</button>
                ${digits.length>=10?`<button type="button" class="success-button" data-client-wa="${c.id}">WhatsApp</button>`:''}
                <button type="button" class="secondary" data-client-edit="${c.id}">Editar</button>
                <button type="button" class="secondary" data-client-history="${c.id}">Movimentações</button>
                <button type="button" class="danger-button" data-client-delete="${c.id}">Excluir</button>
              </div>
            </article>`;
          }).join(''):'<div class="empty-state">Nenhum cliente encontrado.</div>';

          box.querySelectorAll('[data-charge],[data-pay]').forEach(b=>b.onclick=()=>clientMovement(all.find(c=>c.id===(b.dataset.charge||b.dataset.pay)),!!b.dataset.pay));
          box.querySelectorAll('[data-collect]').forEach(b=>b.onclick=()=>{const c=all.find(x=>x.id===b.dataset.collect);const p=String(c.phone||'').replace(/\D/g,'');if(p.length<10)return toast('Cadastre o telefone.');window.open('https://wa.me/'+(p.length<=11?'55':'')+p+'?text='+encodeURIComponent(`Olá, ${c.name}! Seu saldo pendente é ${moneyText(clientStats(c).balance)}. Entre em contato para combinar o pagamento. Finance IA Pro`),'_blank');});
          box.querySelectorAll('[data-client-edit]').forEach(b=>b.onclick=()=>clientsModal(b.dataset.clientEdit));
          box.querySelectorAll('[data-client-wa]').forEach(b=>b.onclick=()=>{
            const c=all.find(x=>x.id===b.dataset.clientWa); if(!c)return;
            const p=String(c.phone||'').replace(/\D/g,''); window.open(`https://wa.me/55${p}`,'_blank');
          });
          box.querySelectorAll('[data-client-history]').forEach(b=>b.onclick=()=>{
            const c=all.find(x=>x.id===b.dataset.clientHistory); if(!c)return;
            const s=clientStats(c);
            openModal(`<h2>Movimentações de ${esc(c.name)}</h2><div class="v10-client-stats"><article><span>Lançamentos</span><strong>${s.linked.length+s.entries.length}</strong></article><article><span>Receitas</span><strong>${moneyText(s.income)}</strong></article><article><span>Total lançado</span><strong>${moneyText(s.total)}</strong></article><article><span>Saldo</span><strong>${moneyText(s.balance)}</strong></article></div><div class="v10-list">${s.entries.map(t=>`<div class="v10-row"><div><b>${esc(t.description)}</b><small>${brDate(t.date)} • Vence ${brDate(t.due)}</small></div><strong>${moneyText(t.value)}</strong></div>`).join('')}${s.linked.length?s.linked.map(t=>`<div class="v10-row"><div><b>${esc(t.description||'Lançamento')}</b><small>${esc(t.category||'')} • ${brDate(t.date)}</small></div><strong>${t.type==='expense'?'- ':'+ '}${moneyText(t.value)}</strong></div>`).join(''):'<div class="empty-state">Nenhuma movimentação vinculada encontrada.</div>'}</div><button id="v10BackClients" class="secondary">← Voltar aos clientes</button>`);
            $('v10BackClients').onclick=()=>clientsModal();
          });
          box.querySelectorAll('[data-client-delete]').forEach(b=>b.onclick=async()=>{
            const c=all.find(x=>x.id===b.dataset.clientDelete); if(!c)return;
            if(clientStats(c).entries.length||clientStats(c).linked.length)return toast('Cliente possui histórico financeiro; marque como inativo.');
            if(!confirm(`Excluir definitivamente o cliente ${c.name||''}?`))return;
            await deleteItem('clients',c.id); clientsModal(); toast('Cliente excluído.');
          });
        };

        $('clientNew').onclick=()=>clientsModal(null,true);
        $('v10ClientSearch').oninput=renderClientList;
        $('v10ClientFilter').onchange=renderClientList;
        if($('v10ClientCancelEdit')) $('v10ClientCancelEdit').onclick=()=>clientsModal();
        $('v10ContactForm').onsubmit=async e=>{
          e.preventDefault();
          const data={name:$('v10ContactName').value.trim(),phone:$('v10ContactPhone').value.trim(),email:$('v10ContactEmail').value.trim(),document:$('v10ContactDocument').value.trim(),status:$('v10ContactStatus').value,notes:$('v10ContactNotes').value.trim()};
          if(editing){await updateItem('clients',editing.id,data);toast('Cliente atualizado.');}
          else {await addItem('clients',data);toast('Cliente salvo no Firebase + cache local.');}
          clientsModal();
        };
        renderClientList();
      }
      const suppliersModal=()=>contactModal('suppliers','Fornecedores');

      const cpfDigits = v => String(v||'').replace(/\D/g,'');
      const cpfFormat = v => cpfDigits(v).slice(0,11).replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1-$2');
      const cpfValid = v => {const d=cpfDigits(v);return d.length===11&&!/^(\d)\1{10}$/.test(d)&&[9,10].every(n=>{let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*(n+1-i);return (sum*10%11)%10===Number(d[n]);});};
      const bindCpf = id => {const el=$(id);el.addEventListener('input',()=>{el.value=cpfFormat(el.value);el.setCustomValidity(el.value&&!cpfValid(el.value)?'Informe um CPF válido.':'');});};
      const receiptColor = c => /^#[0-9a-f]{6}$/i.test(c||'') ? c : '#075b46';
      const receiptLogo = l => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(l||'') && l.length<200000 ? l : '';
      const receiptPrefsKey = () => `fia_receipt_theme_${uid()}`;
      const receiptPrefs = () => safeRead(receiptPrefsKey(), {} ) || {};
      const receiptInk = c => {const a=c.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]>.179?'#142334':'#ffffff';};
      function receiptMarkup(item){
        const c=receiptColor(item.color), ink=receiptInk(c), logo=receiptLogo(item.logo);
        const field=(label,value)=>`<div style="padding:12px 0;border-bottom:1px solid #e2e8ef"><div style="font-size:11px;color:#526579;letter-spacing:1px">${label}</div><div style="font-size:19px;font-weight:750;color:#142334;margin-top:5px">${esc(value||'Não informado')}</div></div>`;
        return `<section style="background:white;color:#142334;border-radius:20px;overflow:hidden;overflow-wrap:anywhere;text-align:left"><header style="background:${c};color:${ink};padding:24px"><div style="display:flex;align-items:center;gap:12px">${logo?`<img src="${logo}" style="width:48px;height:48px;object-fit:contain;background:white;border-radius:8px">`:''}<div><b>FINANCE IA PRO</b><div style="font-size:10px;letter-spacing:1px">GESTÃO FINANCEIRA DIGITAL</div></div></div><div style="border-top:1px solid currentColor;opacity:.5;margin:20px 0"></div><div style="font-size:12px;letter-spacing:1px">RECIBO DE PAGAMENTO</div><div style="font-size:13px;margin-top:8px">${brDate(item.date)}</div><div style="font-size:36px;font-weight:800;margin:8px 0">${esc(moneyText(item.value))}</div><div>✓ Pagamento recebido</div></header><div style="padding:22px"><div style="font-size:11px;color:#526579;letter-spacing:1px">IDENTIFICAÇÃO DO PAGAMENTO</div>${field('RECEBIDO DE · PAGADOR',item.name)}${item.showCpf&&cpfValid(item.cpf)?field('CPF DO PAGADOR',cpfFormat(item.cpf)):""}<div style="color:${c};font-size:22px;text-align:center">↓</div>${field('RECEBIDO POR · BENEFICIÁRIO',item.receiver)}${field('DESCRIÇÃO DO PAGAMENTO',item.description)}<div style="background:#f1f5f4;border-left:4px solid ${c};padding:15px;margin:20px 0;border-radius:8px"><small style="color:#526579">VALOR TOTAL RECEBIDO</small><div style="font-size:26px;font-weight:800;color:#142334">${esc(moneyText(item.value))}</div></div><p style="font-size:13px;color:#475569">Confirmo o recebimento do valor informado neste documento, referente ao pagamento descrito acima.</p><div style="text-align:center;padding:16px 0"><b>${esc(item.receiver||'Não informado')}</b><div style="border-top:1px solid #cbd5e1;margin:6px auto;width:75%"></div><small>Identificação do recebedor</small></div><div style="font-size:10px;color:#526579">IDENTIFICAÇÃO DO RECIBO<br>${esc(item.id||'Prévia')}</div></div><footer style="background:${c};color:${ink};padding:18px;text-align:center"><b>Obrigado pela preferência!</b><div style="font-size:11px">Documento emitido pelo Finance IA Pro</div></footer></section>`;
      }
      function receiptsModal(editId = null) {
        const list = mine(state.receipts);
        const editing = list.find(x => x.id === editId);
        const prefs=receiptPrefs(); let logo=receiptLogo(editing ? editing.logo : prefs.logo);
        const rows = list.map(item => `<article class="v10-row" style="display:grid;gap:12px"><div><b>${esc(item.name)}</b><small>${moneyText(item.value)} • ${brDate(item.date)} • ${item.status==='active'||!item.status?'Emitido':esc(({paid:'Pago',received:'Recebido',pending:'Pendente',paused:'Pausado'})[item.status]||item.status)}</small></div><button type="button" class="primary v10-receipt-open" data-id="${esc(item.id)}">Abrir recibo</button><div class="v10-row-actions" style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button class="secondary v10-receipt-edit" data-id="${esc(item.id)}">Editar</button><button class="danger-button v10-delete" data-type="receipts" data-id="${esc(item.id)}">Excluir</button></div></article>`).join('');
        openModal(`<h2>${editing?'Editar recibo':'Gerador de recibos'}</h2><form id="v10ReceiptForm" class="form-grid"><label>Cliente mensal (opcional)<select id="receiptMonthlyClient"><option value="">Preenchimento manual</option>${mine(state.monthlyClients).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><label>Recebido de<input id="v10ReceiptName" required value="${esc(editing?.name||'')}"></label><label>CPF do pagador (opcional)<input id="receiptCpf" inputmode="numeric" maxlength="14" value="${esc(cpfFormat(editing?.cpf))}"></label><label><input type="checkbox" id="receiptShowCpf" ${editing?.showCpf?'checked':''}> Exibir CPF no recibo e PDF</label><label>Recebido por (beneficiário)<input id="v10ReceiptReceiver" required value="${esc(editing ? editing.receiver||'' : prefs.receiver||state.user?.name||'')}"></label><label>Cor do recibo<input id="v10ReceiptColor" type="color" value="${receiptColor(editing?.color||prefs.color)}"></label><div style="display:flex;gap:8px;flex-wrap:wrap">${['#075b46','#1746a2','#7029a8','#17212e','#a67b29','#a32140','#087e8b'].map(c=>`<button type="button" class="receipt-swatch" data-color="${c}" aria-label="Cor ${c}" style="background:${c};width:34px;height:34px;border-radius:50%;border:1px solid #aaa"></button>`).join('')}</div><label>Logotipo opcional<input id="v10ReceiptLogo" type="file" accept="image/*"></label><button type="button" class="secondary" id="receiptRemoveLogo">Remover logotipo</button><label><input type="checkbox" id="receiptDefault"> Salvar personalização como padrão neste dispositivo</label><label>Valor<input id="v10ReceiptValue" inputmode="decimal" required value="${editing?esc(moneyText(editing.value).replace(/[^0-9,.-]/g,'')):''}"></label><label>Referente a<input id="v10ReceiptDescription" required value="${esc(editing?.description||'')}"></label><label>Data<input id="v10ReceiptDate" type="date" value="${esc(editing?.date||todayISO())}" required></label><div id="receiptLivePreview"></div><button class="primary">${editing?'Salvar alterações':'Gerar recibo'}</button>${editing?'<button type="button" id="receiptCancelEdit" class="secondary">Cancelar edição</button>':''}</form><div class="v10-list">${rows||'<div class="empty-state">Nenhum recibo cadastrado.</div>'}</div>`);
        bindV10MoneyInputs('v10ReceiptValue');
        bindCpf('receiptCpf');
        $('receiptMonthlyClient').onchange=()=>{const c=mine(state.monthlyClients).find(x=>x.id===$('receiptMonthlyClient').value);if(c){$('v10ReceiptName').value=c.name||'';$('receiptCpf').value=cpfFormat(c.cpf);$('receiptCpf').dispatchEvent(new Event('input',{bubbles:true}));}};
        const formData=()=>({cpf:cpfDigits($('receiptCpf').value),showCpf:$('receiptShowCpf').checked,name:$('v10ReceiptName').value.trim(),receiver:$('v10ReceiptReceiver').value.trim(),color:receiptColor($('v10ReceiptColor').value),logo,value:numberValue($('v10ReceiptValue').value),description:$('v10ReceiptDescription').value.trim(),date:$('v10ReceiptDate').value});
        const preview=()=>{$('receiptLivePreview').innerHTML=receiptMarkup({...formData(),id:editing?.id});};
        $('v10ReceiptForm').addEventListener('input',preview);
        document.querySelectorAll('.receipt-swatch').forEach(b=>b.onclick=()=>{$('v10ReceiptColor').value=b.dataset.color;preview();});
        let logoJob=0;
        $('receiptRemoveLogo').onclick=()=>{logoJob++;logo='';$('v10ReceiptLogo').value='';preview();};
        $('v10ReceiptLogo').onchange=async e=>{const f=e.target.files[0];if(!f)return;const job=++logoJob;const url=URL.createObjectURL(f);try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});if(job!==logoJob)return;const canvas=document.createElement('canvas'), scale=Math.min(1,320/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);logo=receiptLogo(canvas.toDataURL('image/jpeg',.8));preview();}catch(err){toast('Não foi possível carregar o logotipo.');}finally{URL.revokeObjectURL(url);}};
        preview();
        if(editing) $('receiptCancelEdit').onclick=()=>receiptsModal();
        document.querySelectorAll('.v10-receipt-open').forEach(b=>b.onclick=()=>viewReceipt(b.dataset.id));
        document.querySelectorAll('.v10-receipt-edit').forEach(b=>b.onclick=()=>receiptsModal(b.dataset.id));
        bindDeletes(()=>receiptsModal());
        $('v10ReceiptForm').onsubmit=async e=>{
          e.preventDefault(); const button=e.target.querySelector('button[type=submit],button.primary');
          const data=formData();
          if(data.cpf&&!cpfValid(data.cpf))return toast('Informe um CPF válido.');
          if(!data.name||!data.receiver||!data.description||!Number.isFinite(data.value)||data.value<=0||!data.date)return toast('Preencha os dados e informe um valor positivo.');
          button.disabled=true;
          try{if($('receiptDefault').checked){try{localStorage.setItem(receiptPrefsKey(),JSON.stringify({color:data.color,receiver:data.receiver,logo:data.logo}));}catch(e){toast('Não foi possível salvar o tema padrão.');}}const item=editing?await updateItem('receipts',editing.id,data):await addItem('receipts',data);if(item)viewReceipt(item.id);}
          catch(err){toast('Não foi possível confirmar a sincronização. Confira a lista antes de tentar novamente.');receiptsModal();}
          finally{button.disabled=false;}
        };
      }
      function receiptPdf(item) {
        const Pdf=window.jspdf?.jsPDF;if(!Pdf)throw new Error('Gerador PDF indisponível.');
        const doc=new Pdf();const c=receiptColor(item.color),ink=receiptInk(c),logo=receiptLogo(item.logo);let y=87;
        doc.setFillColor(c);doc.rect(0,0,210,72,'F');doc.setTextColor(ink);doc.setFontSize(13);doc.setFont('helvetica','bold');doc.text('FINANCE IA PRO',20,17);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('GESTÃO FINANCEIRA DIGITAL',20,23);if(logo){const p=doc.getImageProperties(logo), k=Math.min(22/p.width,22/p.height);doc.addImage(logo,'JPEG',166,10,p.width*k,p.height*k);}doc.setFontSize(14);doc.text('RECIBO DE PAGAMENTO',20,35);doc.setFontSize(11);doc.text(brDate(item.date),20,43);doc.setFontSize(29);doc.setFont('helvetica','bold');doc.text(moneyText(item.value).replace(/\s/g,' '),20,57);doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text('Pagamento recebido',20,66);
        function room(h){if(y+h>270){doc.addPage();y=20;}}
        function field(label,value){room(20);doc.setFontSize(9);doc.setTextColor('#526579');doc.text(label,20,y);y+=7;doc.setFontSize(15);doc.setFont('helvetica','bold');doc.setTextColor('#142334');for(const line of doc.splitTextToSize(String(value||'Não informado'),170)){room(8);doc.text(line,20,y);y+=7;}doc.setFont('helvetica','normal');doc.setDrawColor('#dce4eb');doc.line(20,y,190,y);y+=10;}
        field('RECEBIDO DE - PAGADOR',item.name);if(item.showCpf&&cpfValid(item.cpf))field('CPF DO PAGADOR',cpfFormat(item.cpf));field('RECEBIDO POR - BENEFICIÁRIO',item.receiver);field('DESCRIÇÃO DO PAGAMENTO',item.description);
        room(22);doc.setFillColor('#f1f5f4');doc.roundedRect(20,y-5,170,20,2,2,'F');doc.setFillColor(c);doc.rect(20,y-5,2,20,'F');doc.setTextColor('#526579');doc.setFontSize(9);doc.text('VALOR TOTAL RECEBIDO',25,y+1);doc.setTextColor('#142334');doc.setFontSize(18);doc.text(moneyText(item.value).replace(/\s/g,' '),25,y+10);y+=25;
        doc.setFontSize(10);for(const line of doc.splitTextToSize('Confirmo o recebimento do valor informado neste documento, referente ao pagamento descrito acima.',170)){room(6);doc.text(line,20,y);y+=5;}y+=8;field('IDENTIFICAÇÃO DO RECEBEDOR',item.receiver);field('IDENTIFICAÇÃO DO RECIBO',item.id);room(16);doc.setFillColor(c);doc.rect(0,280,210,17,'F');doc.setTextColor(ink);doc.setFontSize(10);doc.text('Obrigado pela preferência! | Finance IA Pro',105,290,{align:'center'});
        return doc;
      }
      function viewReceipt(itemId){
        const item=mine(state.receipts).find(x=>x.id===itemId);if(!item)return receiptsModal();
        openModal(`<h2>Visualizar recibo</h2>${receiptMarkup(item)}<div class="form-grid" style="margin-top:16px"><button id="receiptShare" class="primary" style="background:#16834c;color:white">Compartilhar recibo</button><button id="receiptSave" class="secondary">Salvar em PDF</button><button id="receiptCustomize" class="secondary">Personalizar / editar recibo</button><button id="receiptBack" class="secondary">Voltar aos recibos</button></div>`);
        const filename='recibo-'+String(item.id).replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf';
        $('receiptBack').onclick=()=>receiptsModal();
        $('receiptCustomize').onclick=()=>receiptsModal(item.id);
        $('receiptSave').onclick=()=>{try{const doc=receiptPdf(item);if(window.FinanceAndroid?.saveReceipt){window.FinanceAndroid.saveReceipt(doc.output('datauristring').split(',')[1],filename);}else if(window.FinanceAndroid?.saveReport){window.FinanceAndroid.saveReport(doc.output('datauristring').split(',')[1],filename,'application/pdf');}else doc.save(filename);}catch(e){toast('Não foi possível gerar o PDF.');}};
        $('receiptShare').onclick=async()=>{try{const doc=receiptPdf(item);if(window.FinanceAndroid?.shareReceipt){window.FinanceAndroid.shareReceipt(doc.output('datauristring').split(',')[1],filename);return;}if(window.FinanceAndroid?.saveReport){window.FinanceAndroid.saveReport(doc.output('datauristring').split(',')[1],filename,'application/pdf');return;}const file=new File([doc.output('blob')],filename,{type:'application/pdf'});if(navigator.canShare?.({files:[file]})&&navigator.share){await navigator.share({files:[file],title:'Recibo de pagamento'});return;}if(window.FinanceAndroid?.saveReport){window.FinanceAndroid.saveReport(doc.output('datauristring').split(',')[1],filename,'application/pdf');return;}doc.save(filename);toast('PDF baixado. Anexe o arquivo no WhatsApp.');}catch(e){if(e.name!=='AbortError')toast('Não foi possível compartilhar o recibo.');}};
      }

      function documentsModal(editId = null) {
        const docs = mine(state.documents).slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
        const editing = editId ? docs.find(x=>x.id===editId) : null;
        const types = ['Todos','Comprovante','Contrato','Nota fiscal','Garantia','Recibo','Boleto','Outro'];
        const totalFiles = docs.filter(x=>x.storagePath || x.storageUrl || x.fileName).length;
        const storageFiles = docs.filter(x=>x.storagePath).length;
        const monthKey = todayISO().slice(0,7);
        const thisMonth = docs.filter(x=>String(x.date||'').slice(0,7)===monthKey).length;
        const storageReady = !!(window.firebase && firebase.storage && cloudReady && uid());

        const cleanFileName = name => String(name||'arquivo')
          .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
          .replace(/[^a-zA-Z0-9._-]+/g,'_').slice(-120);

        const storageRefFor = (docId, fileName) =>
          firebase.storage().ref(`userDocuments/${uid()}/${docId}/${Date.now()}_${cleanFileName(fileName)}`);

        async function uploadToStorage(file, docId, oldPath = '') {
          if(!storageReady) throw new Error('Firebase Storage não está disponível.');
          if(file.size > 25*1024*1024) throw new Error('O arquivo deve ter no máximo 25 MB.');

          const ref = storageRefFor(docId, file.name);
          const task = ref.put(file, {
            contentType: file.type || 'application/octet-stream',
            customMetadata: {
              userId: String(uid()),
              documentId: String(docId),
              originalName: String(file.name)
            }
          });

          const progress = $('v10DocUploadProgress');
          const progressBar = $('v10DocUploadBar');
          const progressText = $('v10DocUploadText');
          if(progress) progress.classList.remove('hidden');

          await new Promise((resolve,reject)=>{
            task.on('state_changed', snap=>{
              const pct = snap.totalBytes ? Math.round((snap.bytesTransferred/snap.totalBytes)*100) : 0;
              if(progressBar) progressBar.style.width = `${pct}%`;
              if(progressText) progressText.textContent = `Enviando para o Firebase Storage... ${pct}%`;
            }, reject, resolve);
          });

          const url = await ref.getDownloadURL();

          // Só apaga o arquivo antigo depois que o novo terminou de subir.
          if(oldPath && oldPath !== ref.fullPath){
            try { await firebase.storage().ref(oldPath).delete(); }
            catch(err) { console.warn('Arquivo antigo não pôde ser removido:', err); }
          }

          return {
            fileName: file.name,
            fileType: file.type || 'application/octet-stream',
            fileSize: file.size,
            storagePath: ref.fullPath,
            storageUrl: url,
            storageUploadedAt: Date.now()
          };
        }

        async function deleteStorageFile(doc) {
          if(!doc?.storagePath || !window.firebase?.storage) return true;
          try {
            await firebase.storage().ref(doc.storagePath).delete();
            return true;
          } catch(err) {
            // object-not-found significa que já foi apagado; seguimos limpando o banco.
            if(String(err?.code||'').includes('object-not-found')) return true;
            console.error('Falha ao excluir no Storage:', err);
            throw err;
          }
        }

        async function migrateLegacyFile(doc) {
          if(!doc?.fileDataUrl || doc.storagePath || !storageReady) return false;
          try {
            const blob = await (await fetch(doc.fileDataUrl)).blob();
            const file = new File([blob], doc.fileName || `documento_${doc.id}`, {type: doc.fileType || blob.type || 'application/octet-stream'});
            const uploaded = await uploadToStorage(file, doc.id);
            const changes = {...uploaded, fileDataUrl:null, migratedToStorageAt:Date.now()};
            await updateItem('documents', doc.id, changes);
            return true;
          } catch(err) {
            console.warn('Migração de documento antigo:', err);
            return false;
          }
        }

        openModal(`<div class="doc-pro-head"><div><span class="doc-pro-kicker">☁️ FIREBASE DOCUMENTOS</span><h2>Central de documentos Pro</h2><p class="muted">Fotos, PDFs e arquivos ficam no Firebase Storage. As informações do documento ficam no Realtime Database e o aparelho mantém apenas cache dos dados.</p></div></div>
          <div class="doc-pro-stats doc-storage-stats">
            <div><small>Documentos</small><b>${docs.length}</b></div>
            <div><small>No Storage</small><b>${storageFiles}</b></div>
            <div><small>Neste mês</small><b>${thisMonth}</b></div>
          </div>
          <div class="doc-storage-status ${storageReady?'online':'offline'}">
            <span>${storageReady?'● Storage conectado':'● Storage indisponível'}</span>
            <small>${storageReady?'Arquivo real na nuvem + metadados no banco':'Confira conexão/login e as regras do Firebase Storage'}</small>
          </div>
          <div class="doc-pro-tools">
            <input id="v10DocSearch" placeholder="🔎 Buscar título, tipo, arquivo ou observação">
            <select id="v10DocFilter">${types.map(t=>`<option>${t}</option>`).join('')}</select>
          </div>
          <form id="v10DocumentForm" class="form-grid doc-pro-form">
            <label>Título<input id="v10DocTitle" required value="${esc(editing?.title||editing?.name||'')}" placeholder="Ex.: Aluguel, contrato, nota fiscal"></label>
            <label>Tipo<select id="v10DocType">${types.slice(1).map(t=>`<option ${editing?.type===t?'selected':''}>${t}</option>`).join('')}</select></label>
            <label>Data<input id="v10DocDate" type="date" required value="${editing?.date||todayISO()}"></label>
            <label>Arquivo / foto / PDF
              <input id="v10DocFile" type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.txt">
              <small class="doc-file-help">${editing?.fileName?`Arquivo atual: ${esc(editing.fileName)}. Escolha outro somente para substituir.`:'Arquivo de até 25 MB. Será enviado ao Firebase Storage.'}</small>
            </label>
            <div id="v10DocUploadProgress" class="doc-upload-progress hidden">
              <div><i id="v10DocUploadBar"></i></div>
              <small id="v10DocUploadText">Preparando envio...</small>
            </div>
            <label>Observações<textarea id="v10DocNotes" placeholder="Informações importantes do documento">${esc(editing?.notes||'')}</textarea></label>
            <button id="v10DocSaveBtn" class="primary">${editing?'💾 Salvar alterações':'☁️ Salvar documento'}</button>
            ${editing?'<button id="v10DocCancelEdit" class="secondary" type="button">Cancelar edição</button>':''}
          </form>
          <div class="doc-pro-list-head"><b>Meus documentos</b><span id="v10DocResultCount">${docs.length}</span></div>
          <div id="v10DocList" class="v10-list doc-pro-list"></div>`);

        const formatBytes = bytes => {
          const n=Number(bytes||0); if(!n)return '';
          if(n<1024)return `${n} B`;
          if(n<1024*1024)return `${(n/1024).toFixed(1)} KB`;
          return `${(n/1024/1024).toFixed(1)} MB`;
        };
        const iconFor = item => {
          const n=String(item.fileName||'').toLowerCase();
          if(n.endsWith('.pdf'))return '📕';
          if(/\.(png|jpe?g|webp|gif)$/.test(n))return '🖼️';
          if(/\.(docx?|txt)$/.test(n))return '📄';
          if(/\.(xlsx?|csv)$/.test(n))return '📊';
          return item.type==='Contrato'?'📝':item.type==='Garantia'?'🛡️':item.type==='Nota fiscal'?'🧾':'📎';
        };

        const renderDocs = () => {
          const q=String($('v10DocSearch')?.value||'').trim().toLowerCase();
          const filter=$('v10DocFilter')?.value||'Todos';
          const list=docs.filter(d=>{
            const hay=`${d.title||''} ${d.name||''} ${d.type||''} ${d.notes||''} ${d.fileName||''}`.toLowerCase();
            return (!q||hay.includes(q)) && (filter==='Todos'||d.type===filter);
          });
          if($('v10DocResultCount'))$('v10DocResultCount').textContent=String(list.length);

          $('v10DocList').innerHTML=list.length?list.map(d=>`
            <article class="doc-pro-card">
              <div class="doc-pro-icon">${iconFor(d)}</div>
              <div class="doc-pro-info">
                <div class="doc-title-line"><b>${esc(d.title||d.name||'Documento')}</b>${d.storagePath?'<span class="doc-cloud-badge">☁ Storage</span>':d.fileDataUrl?'<span class="doc-legacy-badge">Local antigo</span>':''}</div>
                <small>${esc(d.type||'Outro')} • ${brDate(d.date)}</small>
                ${d.fileName?`<small>📎 ${esc(d.fileName)}${d.fileSize?` • ${formatBytes(d.fileSize)}`:''}</small>`:''}
                ${d.notes?`<p>${esc(d.notes)}</p>`:''}
              </div>
              <div class="doc-pro-actions">
                ${(d.storageUrl||d.fileDataUrl)?`<button class="secondary doc-open" data-id="${d.id}">Abrir</button><button class="secondary doc-share" data-id="${d.id}">Compartilhar</button>`:''}
                <button class="secondary doc-edit" data-id="${d.id}">Editar</button>
                <button class="danger-button doc-delete" data-id="${d.id}">🗑 Excluir tudo</button>
              </div>
            </article>`).join(''):`<div class="empty-state">Nenhum documento encontrado.</div>`;

          document.querySelectorAll('.doc-edit').forEach(b=>b.onclick=()=>documentsModal(b.dataset.id));

          document.querySelectorAll('.doc-delete').forEach(b=>b.onclick=async()=>{
            const d=docs.find(x=>x.id===b.dataset.id); if(!d)return;
            if(!confirm(`Excluir "${d.title||d.name}"?\n\nIsso apagará o cadastro do banco e também o arquivo/foto/PDF do Firebase Storage.`))return;

            const btn=b; btn.disabled=true; btn.textContent='Excluindo...';
            try{
              // 1. Apaga o arquivo real da nuvem.
              await deleteStorageFile(d);

              // 2. Apaga o registro do Realtime Database e do cache local.
              await deleteItem('documents',d.id);

              documentsModal();
              toast('Documento e arquivo apagados do Firebase.');
            }catch(err){
              btn.disabled=false; btn.textContent='🗑 Excluir tudo';
              toast('Não foi possível excluir do Storage. Nada foi removido do cadastro.');
            }
          });

          document.querySelectorAll('.doc-open').forEach(b=>b.onclick=async()=>{
            const d=docs.find(x=>x.id===b.dataset.id); if(!d)return;
            try{
              let url=d.storageUrl||d.fileDataUrl;
              if(d.storagePath && window.firebase?.storage){
                // Pega URL atual, evitando URL antiga/expirada salva no banco.
                url=await firebase.storage().ref(d.storagePath).getDownloadURL();
              }
              if(!url)return toast('Arquivo não disponível.');
              const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();
            }catch(_){toast('Não foi possível abrir o arquivo.');}
          });

          document.querySelectorAll('.doc-share').forEach(b=>b.onclick=async()=>{
            const d=docs.find(x=>x.id===b.dataset.id); if(!d)return;
            try{
              let url=d.storageUrl||d.fileDataUrl;
              if(d.storagePath && window.firebase?.storage) url=await firebase.storage().ref(d.storagePath).getDownloadURL();

              // Para compartilhamento de arquivo, baixa somente quando o usuário pedir.
              if(url && navigator.share){
                try{
                  const blob=await (await fetch(url)).blob();
                  const file=new File([blob],d.fileName||'documento',{type:d.fileType||blob.type||'application/octet-stream'});
                  if(!navigator.canShare || navigator.canShare({files:[file]})){
                    await navigator.share({title:d.title||'Documento',text:`${d.type||'Documento'} - ${brDate(d.date)}`,files:[file]});
                    return;
                  }
                }catch(_){}
              }
              if(navigator.share) await navigator.share({title:d.title||'Documento',text:`${d.type||'Documento'} - ${brDate(d.date)}\n${d.notes||''}`,url:url||undefined});
              else if(url){await navigator.clipboard?.writeText(url);toast('Link do arquivo copiado.');}
              else toast('Compartilhamento não suportado.');
            }catch(e){if(e?.name!=='AbortError')toast('Não foi possível compartilhar.');}
          });
        };

        $('v10DocSearch').oninput=renderDocs;
        $('v10DocFilter').onchange=renderDocs;
        if($('v10DocCancelEdit'))$('v10DocCancelEdit').onclick=()=>documentsModal();

        $('v10DocumentForm').onsubmit=async e=>{
          e.preventDefault();
          const saveBtn=$('v10DocSaveBtn');
          const file=$('v10DocFile').files?.[0];
          const newId=editing?.id || id();

          if(file && !storageReady) return toast('Firebase Storage não está conectado.');
          saveBtn.disabled=true;
          saveBtn.textContent=file?'Enviando arquivo...':'Salvando...';

          let uploaded={};
          try{
            if(file) uploaded=await uploadToStorage(file,newId,editing?.storagePath||'');

            const data={
              title:$('v10DocTitle').value.trim(),
              name:$('v10DocTitle').value.trim(),
              type:$('v10DocType').value,
              date:$('v10DocDate').value,
              notes:$('v10DocNotes').value.trim(),
              ...uploaded
            };

            // Quando um arquivo novo foi para o Storage, remove Base64 legado do banco/cache.
            if(file) data.fileDataUrl=null;

            if(editing){
              await updateItem('documents',editing.id,data);
            }else{
              const item={id:newId,userId:uid(),createdAt:Date.now(),...data};
              state.documents.push(item);
              saveLocal('documents');
              await cloudSet('documents',item);
              addAudit(`Criou registro em ${MODULES.documents?.label || 'Documentos'}`, item.id);
            }

            documentsModal();
            toast(file?'Documento e arquivo salvos no Firebase.':'Documento salvo.');
          }catch(err){
            console.error('Salvar documento:',err);
            saveBtn.disabled=false;
            saveBtn.textContent=editing?'💾 Salvar alterações':'☁️ Salvar documento';
            toast(err?.message||'Não foi possível salvar o documento.');
          }
        };

        renderDocs();

        // Migração silenciosa: documentos antigos que ainda têm Base64 são enviados
        // para o Storage e o Base64 é removido do Realtime Database/cache.
        const legacy=docs.filter(d=>d.fileDataUrl&&!d.storagePath);
        if(storageReady && legacy.length){
          setTimeout(async()=>{
            let migrated=0;
            for(const d of legacy.slice(0,3)){
              if(await migrateLegacyFile(d)) migrated++;
            }
            if(migrated){documentsModal();toast(`${migrated} arquivo(s) antigo(s) migrado(s) para o Storage.`);}
          },600);
        }
      }

      function planningModal() {
        openModal(`<h2>Planejamento anual</h2><form id="v10PlanningForm" class="form-grid"><label>Objetivo<input id="v10PlanName" required></label><label>Valor desejado<input id="v10PlanValue" inputmode="decimal" required></label><label>Prazo<input id="v10PlanDate" type="date" required></label><label>Prioridade<select id="v10PlanPriority"><option>Alta</option><option>Média</option><option>Baixa</option></select></label><button class="primary">Adicionar objetivo</button></form><div class="v10-list">${listHtml('planning')}</div>`);
        bindV10MoneyInputs('v10PlanValue');
        $('v10PlanningForm').onsubmit=async e=>{e.preventDefault();await addItem('planning',{name:$('v10PlanName').value,value:numberValue($('v10PlanValue').value),date:$('v10PlanDate').value,priority:$('v10PlanPriority').value,status:'planejado'});planningModal();}; bindDeletes(planningModal);
      }

      function monthlyClientsModal(editId = null) {
        const editing=editId?(state.monthlyClients||[]).find(x=>x.id===editId):null;
        const allClients=mine(state.monthlyClients);
        const pixStorageKey=`fia_monthly_manual_pix_${uid()}`;
        const pixConfig=safeRead(pixStorageKey, {}) || {};


        const monthlyInfo=c=>{
          const entries=Array.isArray(c.entries)?c.entries:[];
          const total=entries.reduce((sum,e)=>sum+Number(e.value||0),0);
          const now=new Date(); now.setHours(0,0,0,0);
          const closeDay=Math.min(31,Math.max(1,Number(c.closingDay||30)));
          let closeDate=new Date(now.getFullYear(),now.getMonth(),Math.min(closeDay,new Date(now.getFullYear(),now.getMonth()+1,0).getDate()),12);
          if(c.nextClosingDate){
            const d=new Date(`${c.nextClosingDate}T12:00:00`);
            if(!Number.isNaN(d.getTime())) closeDate=d;
          }
          const days=Math.round((Date.UTC(closeDate.getFullYear(),closeDate.getMonth(),closeDate.getDate())-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000);
          let status='ok',label='Em dia';
          if(total>0 && days<0){status='overdue';label='Vencido';}
          else if(total>0){status='open';label='Em aberto';}
          return {entries,total,days,closeDate,status,label};
        };

        const infos=allClients.map(c=>({client:c,...monthlyInfo(c)}));
        const openCount=infos.filter(x=>x.status==='open'||x.status==='overdue').length;
        const okCount=infos.filter(x=>x.status==='ok').length;
        const overdueCount=infos.filter(x=>x.status==='overdue').length;
        const totalOpen=infos.reduce((s,x)=>s+x.total,0);

        openModal(`<div class="monthly-pro-shell">
          <div class="monthly-pro-head">
            <small>COBRANÇA MENSAL</small>
            <h2>📆 Clientes com acerto mensal</h2>
            <p class="muted">Clientes que acumulam serviços durante o mês e pagam tudo no fechamento.</p>
          </div>

          <div class="monthly-pro-stats">
            <article><span>Clientes</span><strong>${allClients.length}</strong></article>
            <article class="open"><span>Em aberto</span><strong>${openCount}</strong></article>
            <article class="ok"><span>Em dia</span><strong>${okCount}</strong></article>
            <article class="overdue"><span>Vencidos</span><strong>${overdueCount}</strong></article>
          </div>
          <div class="monthly-pro-total"><span>Total a receber</span><strong>${moneyText(totalOpen)}</strong></div>

          <details class="monthly-pro-new">
            <summary>🔑 Configurar Pix para cobrança manual</summary>
            <form id="monthlyPixForm" class="form-grid">
              <label>Chave Pix<input id="monthlyPixKey" maxlength="140" value="${esc(pixConfig.key||'')}"></label>
              <label>Beneficiário<input id="monthlyPixName" maxlength="100" value="${esc(pixConfig.name||'')}"></label>
              <small>Salvo neste aparelho, por conta. Usado apenas no WhatsApp manual. Para cobranças automáticas, mantenha os dados iguais no GitHub. A baixa continua manual.</small>
              <button class="primary">Salvar Pix</button>
            </form>
          </details>
          <div class="monthly-pro-tools">
            <input id="monthlySearch" type="search" autocomplete="off" placeholder="🔎 Pesquisar cliente, categoria ou telefone">
            <select id="monthlyFilter">
              <option value="all">Todos</option>
              <option value="open">Em aberto</option>
              <option value="ok">Em dia</option>
              <option value="overdue">Vencidos</option>
            </select>
            <select id="monthlySort">
              <option value="name">Nome A–Z</option>
              <option value="value">Maior valor</option>
              <option value="closing">Fechamento mais próximo</option>
            </select>
          </div>

          <details class="monthly-pro-new" ${editing?'open':''}>
            <summary>${editing?'✏️ Editar cliente mensal':'＋ Cadastrar novo cliente mensal'}</summary>
            <form id="monthlyClientForm" class="form-grid">
              <label>Nome do cliente<input id="monthlyClientName" required value="${esc(editing?.name||'')}"></label>
              <label>Telefone / WhatsApp<input id="monthlyClientPhone" inputmode="tel" value="${esc(editing?.phone||'')}"></label>
              <label>Data de pagamento combinado<input id="monthlyClientDay" type="date" required value="${esc(editing ? (editing.nextClosingDate || monthlyInfo(editing).closeDate.toISOString().slice(0,10)) : todayISO())}"></label>
              <label>Categoria<select id="monthlyClientCategory">${sharedCategoryOptions(editing?.category||'',['Serviços','Outros'])}</select></label>
              <label>Cobrança automática pelo WhatsApp<select id="monthlyWhatsappConsent"><option value="no" ${editing?.whatsappConsent!==true?'selected':''}>Desativada</option><option value="yes" ${editing?.whatsappConsent===true?'selected':''}>Ativada — cliente autorizou</option></select><small>Somente com autorização do cliente. Envio automático na data de pagamento combinada. O envio manual continua disponível.</small></label>
              <label>Lembretes diários de atraso pelo WhatsApp<select id="monthlyWhatsappDailyConsent" ${editing?.whatsappConsent===true?'':'disabled'}><option value="no" ${!(editing?.whatsappConsent===true&&editing?.whatsappDailyConsent===true)?'selected':''}>Desativados</option><option value="yes" ${editing?.whatsappConsent===true&&editing?.whatsappDailyConsent===true?'selected':''}>Ativados — cliente autorizou</option></select><small>Opcional: com autorização específica, até uma mensagem por dia após o vencimento enquanto houver saldo pendente, inclusive após um mês. Desative para interromper os próximos lembretes.</small></label>
              <label>Observações<textarea id="monthlyClientNotes">${esc(editing?.notes||'')}</textarea></label>
              <button class="primary">${editing?'Salvar cliente':'Adicionar cliente mensal'}</button>
              ${editing?'<button id="monthlyCancelEdit" type="button" class="secondary">Cancelar edição</button>':''}
            </form>
          </details>

          <div class="monthly-pro-list-head">
            <div><b>Lista de clientes</b><small id="monthlyResultText">${allClients.length} cliente(s)</small></div>
            <span id="monthlyResultCount">${allClients.length}</span>
          </div>
          <div id="monthlyClientsList" class="monthly-pro-list"></div>
        </div>`);

        $('monthlyPixForm').onsubmit=e=>{
          e.preventDefault();
          const key=$('monthlyPixKey').value.trim(), name=$('monthlyPixName').value.trim();
          if(Boolean(key)!==Boolean(name)||/[\r\n\t]/.test(key+name))return toast('Informe a chave e o beneficiário, ou deixe ambos vazios.');
          try{localStorage.setItem(pixStorageKey,JSON.stringify({key,name}));monthlyClientsModal(editId);toast('Configuração Pix salva neste aparelho.');}catch(err){toast('Não foi possível salvar o Pix.');}
        };

        const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

        const renderMonthlyList=()=>{
          const q=normalize($('monthlySearch')?.value);
          const filter=$('monthlyFilter')?.value||'all';
          const sort=$('monthlySort')?.value||'name';

          let list=infos.filter(({client, status})=>{
            const hay=normalize(`${client.name||''} ${client.phone||''} ${client.category||''} ${client.notes||''}`);
            return (!q||hay.includes(q)) && (filter==='all'||status===filter);
          });

          list.sort((a,b)=>{
            if(sort==='value') return b.total-a.total;
            if(sort==='closing') return a.closeDate-b.closeDate;
            return String(a.client.name||'').localeCompare(String(b.client.name||''),'pt-BR');
          });

          $('monthlyResultCount').textContent=String(list.length);
          $('monthlyResultText').textContent=`${list.length} de ${allClients.length} cliente(s)`;

          $('monthlyClientsList').innerHTML=list.length?list.map(({client:c,total,entries,days,status,label,closeDate})=>`
            <article class="monthly-pro-card ${status}">
              <div class="monthly-pro-card-top">
                <div class="monthly-avatar">${esc(String(c.name||'?').charAt(0).toUpperCase())}</div>
                <div class="monthly-pro-main">
                  <div class="monthly-pro-title"><b>${esc(c.name||'Sem nome')}</b><span class="monthly-status ${status}">${label}</span></div>
                  <small>${esc(c.phone||'Sem telefone')}${c.category?' • '+esc(c.category):''}</small>
                  <small>${entries.length} lançamento(s) • vence ${brDate(c.nextClosingDate)||c.closingDay||30}</small>
                </div>
              </div>
              <div class="monthly-pro-values">
                <div><span>Total aberto</span><strong>${moneyText(total)}</strong></div>
                <div><span>Próximo fechamento</span><strong>${closeDate.toLocaleDateString('pt-BR')}</strong></div>
                <div><span>Situação</span><strong>${status==='overdue'?`Atrasado ${Math.abs(days)} dia(s)`:status==='open'?(days===0?'Vence hoje':`Faltam ${Math.max(0,days)} dia(s)`):'Sem saldo aberto'}</strong></div>
              </div>
              <p class="monthly-pro-note">${c.whatsappConsent===true?'🟢 Cobrança automática autorizada':'⚪ Cobrança automática desativada'}</p>
              <p class="monthly-pro-note">${c.whatsappConsent===true&&c.whatsappDailyConsent===true?'🟢 Lembretes diários de atraso autorizados':'⚪ Lembretes diários de atraso desativados'}</p>
              ${c.notes?`<p class="monthly-pro-note">📝 ${esc(c.notes)}</p>`:''}
              <div class="monthly-pro-actions">
                <button class="primary monthly-open" data-id="${c.id}">Abrir conta</button>
                ${String(c.phone||'').replace(/\D/g,'').length>=10?`<button class="secondary monthly-wa" data-id="${c.id}">WhatsApp</button>`:''}
                <button class="secondary monthly-edit" data-id="${c.id}">Editar</button>
                <button class="danger-button monthly-delete" data-id="${c.id}">Excluir</button>
              </div>
            </article>`).join(''):'<div class="empty-state">Nenhum cliente encontrado com esse filtro.</div>';

          document.querySelectorAll('.monthly-open').forEach(b=>b.onclick=()=>monthlyClientDetails(b.dataset.id));
          document.querySelectorAll('.monthly-edit').forEach(b=>b.onclick=()=>monthlyClientsModal(b.dataset.id));
          document.querySelectorAll('.monthly-wa').forEach(b=>b.onclick=()=>{
            const c=allClients.find(x=>x.id===b.dataset.id); if(!c)return;
            const digits=String(c.phone||'').replace(/\D/g,'');
            const p=digits.length===10||digits.length===11?'55'+digits:digits;
            if(!/^55\d{10,11}$/.test(p))return toast('Confira o telefone do cliente.');
            const inf=monthlyInfo(c);
            const issued=new Date().toLocaleDateString('pt-BR');
            const due=inf.closeDate.toLocaleDateString('pt-BR');
            const late=inf.total>0?Math.max(0,-inf.days):0;
            const situation=inf.total<=0?'🟢 Sem saldo em aberto':late>0?'🔴 Em atraso':inf.days===0?'🟡 Vence hoje':'🟢 Dentro do prazo';
            const daysText=late>0?`${late} ${late===1?'dia':'dias'}`:'0 dias';
            const orders=[...inf.entries].sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
            const count=String(orders.length).padStart(2,'0');
            const details=orders.length?orders.map((e,i)=>`*Fatura ${String(i+1).padStart(2,'0')}*\n📆 Data: ${brDate(e.date)}\n📝 Serviço: ${e.description||'Pedido'}\n💵 Valor: ${moneyText(e.value)}`).join('\n\n'):'Nenhuma fatura em aberto.';
            const msg=[
              '╔══════════════════╗','💎 *FINANCE IA PRO*','*DEMONSTRATIVO MENSAL*','╚══════════════════╝','',
              `Olá, ${c.name}! 👋`,'Confira abaixo o detalhamento atualizado da sua conta mensal.','',
              '━━━━━━━━━━━━━━━━━','*👤 IDENTIFICAÇÃO DO CLIENTE*','',
              `▪ Cliente: ${c.name}`,`▪ Categoria: ${c.category||'Serviços'}`,`▪ Emissão: ${issued}`,'',
              '━━━━━━━━━━━━━━━━━','*📅 CICLO DE FATURAMENTO*','',
              `▪ Fechamento: ${due}`,`▪ Vencimento: ${due}`,`▪ Situação: ${situation}`,`▪ Dias de atraso: ${daysText}`,
              ...(inf.total>0&&inf.days>0?[`▪ Faltam ${inf.days} ${inf.days===1?'dia':'dias'} para vencer`]:[]),'',
              '━━━━━━━━━━━━━━━━━','*📑 FATURAS PENDENTES*','',details,'',
              '━━━━━━━━━━━━━━━━━','*📊 RESUMO FINANCEIRO*','',`▪ Faturas pendentes: ${count}`,`▪ Total em aberto: ${moneyText(inf.total)}`,`▪ Dias de atraso: ${daysText}`,'',
              '╔══════════════════╗','*💰 TOTAL A PAGAR*',`*${moneyText(inf.total)}*`,'╚══════════════════╝','',
              ...(inf.total>0&&pixConfig.key&&pixConfig.name?['*🔑 PAGAMENTO VIA PIX*',`Chave Pix: ${pixConfig.key}`,`Beneficiário: ${pixConfig.name}`,'']:[]),
              '🤝 Agradecemos pela preferência e pela confiança em nosso trabalho.','',
              'Caso já tenha efetuado o pagamento, por gentileza, desconsidere esta cobrança.','',
              '━━━━━━━━━━━━━━━━━','*FINANCE IA PRO*','_Gestão financeira inteligente_'
            ].join('\n');
            window.location.href=`intent://send?phone=${p}&text=${encodeURIComponent(msg)}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;end`;
          });
          document.querySelectorAll('.monthly-delete').forEach(b=>b.onclick=async()=>{
            const c=allClients.find(x=>x.id===b.dataset.id); if(!c)return;
            if(!confirm(`Excluir o cliente mensal ${c.name} e os lançamentos abertos?`))return;
            await deleteItem('monthlyClients',c.id);
            monthlyClientsModal();
            toast('Cliente mensal excluído.');
          });
        };

        $('monthlySearch').oninput=renderMonthlyList;
        $('monthlyFilter').onchange=renderMonthlyList;
        $('monthlySort').onchange=renderMonthlyList;
        if($('monthlyCancelEdit'))$('monthlyCancelEdit').onclick=()=>monthlyClientsModal();

        $('monthlyWhatsappConsent').onchange=()=>{
          const daily=$('monthlyWhatsappDailyConsent');
          daily.disabled=$('monthlyWhatsappConsent').value!=='yes';
          if(daily.disabled)daily.value='no';
        };
        $('monthlyClientForm').onsubmit=async e=>{
          e.preventDefault();
          const consent=$('monthlyWhatsappConsent').value==='yes';
          const dailyConsent=consent && $('monthlyWhatsappDailyConsent').value==='yes';
          const phone=$('monthlyClientPhone').value.trim();
          const digits=phone.replace(/\D/g,'');
          const normalized=digits.length===10||digits.length===11?'55'+digits:digits;
          if(consent && !/^55\d{10,11}$/.test(normalized))return toast('Informe um WhatsApp válido para autorizar a cobrança automática.');
          if(!/^\d{4}-\d{2}-\d{2}$/.test($('monthlyClientDay').value))return toast('Informe a data combinada.');
          if((consent || dailyConsent || editing?.whatsappConsent===true || editing?.whatsappDailyConsent===true) && (!cloudReady || !uid()))return toast('Conecte-se ao Firebase para alterar a autorização.');
          const oldDigits=String(editing?.phone||'').replace(/\D/g,'');
          const oldNormalized=oldDigits.length===10||oldDigits.length===11?'55'+oldDigits:oldDigits;
          const phoneChanged=oldNormalized!==normalized;
          if(consent && (editing?.whatsappConsent!==true || phoneChanged) && !confirm('Confirma que este cliente autorizou receber a cobrança na data combinada por WhatsApp neste número?'))return;
          if(dailyConsent && (editing?.whatsappDailyConsent!==true || editing?.whatsappConsent!==true || phoneChanged) && !confirm('Confirma que este cliente autorizou receber até um lembrete de pagamento em atraso POR DIA neste número, enquanto houver saldo em aberto?'))return;
          const data={
            whatsappConsent:consent,
            whatsappConsentUpdatedAt:Date.now(),
            whatsappDailyConsent:dailyConsent,
            whatsappDailyConsentUpdatedAt:editing && editing.whatsappDailyConsent===dailyConsent && !phoneChanged ? (editing.whatsappDailyConsentUpdatedAt||null) : Date.now(),
            name:$('monthlyClientName').value.trim(),
            phone:$('monthlyClientPhone').value.trim(),
            closingDay:Number($('monthlyClientDay').value.slice(8,10)),
            nextClosingDate:$('monthlyClientDay').value,
            category:$('monthlyClientCategory').value.trim()||'Serviços',
            notes:$('monthlyClientNotes').value.trim(),
            entries:editing?.entries||[],
            settlements:editing?.settlements||[],
            status:'active'
          };
          try {
            if(editing)await updateItem('monthlyClients',editing.id,data);else await addItem('monthlyClients',data);
          } catch(err) { return toast('Não foi possível confirmar a gravação no Firebase. Confira a conexão e tente novamente.'); }
          monthlyClientsModal();
          toast('Cliente mensal salvo.');
        };

        renderMonthlyList();
      }
      function monthlyClientDetails(clientId) {
        const client=(state.monthlyClients||[]).find(x=>x.id===clientId);
        if(!client)return;

        client.entries=Array.isArray(client.entries)?client.entries:[];
        client.settlements=Array.isArray(client.settlements)?client.settlements:[];
        client.orderHistory=Array.isArray(client.orderHistory)?client.orderHistory:[];

        // Migra automaticamente os pedidos antigos para um histórico permanente por ID.
        const historyMap=new Map();
        client.orderHistory.forEach(h=>h?.id&&historyMap.set(String(h.id),h));

        client.settlements.forEach(s=>{
          (s.entries||[]).forEach(e=>{
            if(!e?.id)return;
            const key=String(e.id);
            if(!historyMap.has(key)){
              historyMap.set(key,{
                ...e,
                clientId:client.id,
                status:'received',
                settledAt:s.createdAt||Date.now(),
                settlementId:s.id||null
              });
            }
          });
        });

        client.entries.forEach(e=>{
          if(!e?.id)return;
          const key=String(e.id);
          const previous=historyMap.get(key)||{};
          historyMap.set(key,{
            ...previous,
            ...e,
            clientId:client.id,
            status:'open'
          });
        });

        client.orderHistory=[...historyMap.values()]
          .sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));

        const entries=client.entries;
        const total=entries.reduce((s,e)=>s+Number(e.value||0),0);
        const receivedTotal=client.settlements.reduce((s,x)=>s+Number(x.value||0),0);
        const allOrders=client.orderHistory.length;
        const receivedOrders=client.orderHistory.filter(x=>x.status==='received').length;

        openModal(`<div class="monthly-detail-pro">
          <div class="monthly-detail-head">
            <div><small>CLIENTE MENSAL • ID ${esc(client.id)}</small><h2>${esc(client.name)}</h2><p>Todos os pedidos desse ID ficam guardados aqui, inclusive depois do recebimento.</p></div>
          </div>

          <div class="monthly-detail-stats">
            <article><span>Em aberto</span><strong>${entries.length}</strong><small>${moneyText(total)}</small></article>
            <article><span>Pedidos no histórico</span><strong>${allOrders}</strong><small>${receivedOrders} recebido(s)</small></article>
            <article><span>Total já recebido</span><strong>${moneyText(receivedTotal)}</strong><small>${client.settlements.length} fechamento(s)</small></article>
          </div>

          <form id="monthlyEntryForm" class="form-grid monthly-entry-form">
            <h3>＋ Novo pedido / serviço</h3>
            <label>Descrição<input id="monthlyEntryDescription" required placeholder="Ex.: Serviço da semana"></label>
            <label>Valor<input id="monthlyEntryValue" inputmode="decimal" required></label>
            <label>Data<input id="monthlyEntryDate" type="date" value="${todayISO()}" required></label>
            <button class="primary">Adicionar ao mês</button>
          </form>

          <section class="monthly-open-section">
            <div class="monthly-section-head"><div><b>Pedidos em aberto</b><small>Ainda entram no próximo acerto.</small></div><span>${entries.length}</span></div>
            <div class="v10-list">${entries.length?entries.map(e=>`
              <article class="monthly-order-row open">
                <div>
                  <b>${esc(e.description)}</b>
                  <small>${brDate(e.date)} • ${moneyText(e.value)}</small>
                  <small>ID do pedido: ${esc(e.id)}</small>
                </div>
                <button class="danger-button monthly-entry-delete" data-id="${e.id}">Remover do aberto</button>
              </article>`).join(''):'<div class="empty-state">Nenhum pedido em aberto.</div>'}</div>
          </section>

          <section class="monthly-history-section">
            <div class="monthly-section-head"><div><b>📚 Histórico completo deste ID</b><small>Pedidos continuam aqui mesmo depois de receber o total.</small></div><span>${allOrders}</span></div>
            <div class="monthly-history-tools">
              <input id="monthlyHistorySearch" type="search" autocomplete="off" placeholder="🔎 Pesquisar pedido">
              <select id="monthlyHistoryFilter">
                <option value="all">Todos</option>
                <option value="open">Em aberto</option>
                <option value="received">Recebidos</option>
              </select>
            </div>
            <div id="monthlyHistoryList" class="monthly-history-list"></div>
          </section>

          <section class="monthly-settlement-section">
            <div class="monthly-section-head"><div><b>💰 Fechamentos / pagamentos</b><small>Histórico dos acertos já recebidos.</small></div><span>${client.settlements.length}</span></div>
            <div class="monthly-settlement-list">${client.settlements.length?client.settlements.map(s=>`
              <article class="monthly-settlement-card" style="position:relative;padding-right:48px">
                <button type="button" class="monthly-settlement-delete" data-id="${esc(s.id)}" aria-label="Excluir fechamento" title="Excluir fechamento" style="position:absolute;top:6px;right:6px;width:36px;min-width:0;min-height:0;height:36px;padding:0;border:0;background:transparent;color:#ff6578;font-size:20px;line-height:1;box-shadow:none">×</button>
                <div><b>${moneyText(s.value)}</b><small>Recebido em ${brDate(s.date)}</small><small>${(s.entries||[]).length} pedido(s) • ID ${esc(s.id)}</small></div>
              </article>`).join(''):'<div class="empty-state">Nenhum fechamento recebido ainda.</div>'}</div>
          </section>

          <div class="modal-actions">
            <button id="monthlyChargeNow" type="button" class="success-button" ${total<=0||client.status!=='active'?'disabled':''}>Cobrar agora</button>
            <button id="monthlyReceiveAll" class="primary" ${total<=0?'disabled':''}>Receber total ${moneyText(total)}</button>
            <button id="monthlyBack" class="secondary">Voltar</button>
          </div>
        </div>`);

        bindV10MoneyInputs('monthlyEntryValue');

        const renderHistory=()=>{
          const q=String($('monthlyHistorySearch')?.value||'').trim().toLowerCase();
          const filter=$('monthlyHistoryFilter')?.value||'all';
          let list=(client.orderHistory||[]).filter(x=>{
            const hay=`${x.description||''} ${x.date||''} ${x.value||''} ${x.id||''}`.toLowerCase();
            return (!q||hay.includes(q)) && (filter==='all'||x.status===filter);
          }).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));

          $('monthlyHistoryList').innerHTML=list.length?list.map(x=>`
            <article class="monthly-history-card ${x.status==='received'?'received':'open'}">
              <div>
                <div class="monthly-history-title"><b>${esc(x.description||'Pedido')}</b><span>${x.status==='received'?'Recebido':'Em aberto'}</span></div>
                <small>${brDate(x.date)} • ${moneyText(x.value)}</small>
                <small>ID do pedido: ${esc(x.id)}</small>
                ${x.status==='received'&&x.settledAt?`<small>Baixa: ${new Date(x.settledAt).toLocaleDateString('pt-BR')}</small>`:''}
              </div>
            </article>`).join(''):'<div class="empty-state">Nenhum pedido encontrado.</div>';
        };

        $('monthlyHistorySearch').oninput=renderHistory;
        $('monthlyHistoryFilter').onchange=renderHistory;

        $('monthlyEntryForm').onsubmit=async e=>{
          e.preventDefault();

          const order={
            id:id(),
            clientId:client.id,
            description:$('monthlyEntryDescription').value.trim(),
            value:numberValue($('monthlyEntryValue').value),
            date:$('monthlyEntryDate').value,
            createdAt:Date.now(),
            status:'open'
          };

          client.entries.push({...order});
          client.orderHistory.unshift({...order});

          await updateItem('monthlyClients',client.id,{
            entries:client.entries,
            orderHistory:client.orderHistory
          });

          monthlyClientDetails(client.id);
          toast('Pedido salvo neste cliente e no histórico permanente.');
        };

        document.querySelectorAll('.monthly-entry-delete').forEach(b=>b.onclick=async()=>{
          const orderId=b.dataset.id;
          client.entries=client.entries.filter(e=>e.id!==orderId);

          // Não apaga o histórico do pedido. Apenas retira do saldo em aberto.
          client.orderHistory=client.orderHistory.map(h=>
            h.id===orderId ? {...h,status:'removed',removedFromOpenAt:Date.now()} : h
          );

          await updateItem('monthlyClients',client.id,{
            entries:client.entries,
            orderHistory:client.orderHistory
          });

          monthlyClientDetails(client.id);
          toast('Pedido removido do aberto, mas preservado no histórico.');
        });

        document.querySelectorAll('.monthly-settlement-delete').forEach(b=>b.onclick=async()=>{
          const current=mine(state.monthlyClients).find(c=>c.id===client.id);
          if(!current)return;
          const settlements=Array.isArray(current.settlements)?current.settlements:[];
          const target=settlements.find(s=>String(s.id)===b.dataset.id);
          if(!target)return;
          if(!confirm(`Excluir do histórico o fechamento de ${moneyText(target.value)}? Os lançamentos financeiros não serão estornados.`))return;
          if(!cloudReady || !uid())return toast('Conecte-se ao Firebase para excluir o histórico.');
          const remaining=settlements.filter(s=>String(s.id)!==b.dataset.id);
          const removedIds=new Set((target.entries||[]).filter(e=>e?.id).map(e=>String(e.id)));
          const protectedIds=new Set([...(current.entries||[]),...remaining.flatMap(s=>s.entries||[])].filter(e=>e?.id).map(e=>String(e.id)));
          const history=(current.orderHistory||[]).filter(h=>protectedIds.has(String(h.id)) || !(String(h.settlementId)===b.dataset.id || removedIds.has(String(h.id))));
          b.disabled=true;
          try{
            const changes={settlements:remaining,orderHistory:history,updatedAt:Date.now()};
            await cloudDb.ref(`finance/${uid()}/v10/monthlyClients/${current.id}`).update(changes);
            const latest=mine(state.monthlyClients).find(c=>c.id===current.id);
            if(latest)Object.assign(latest,changes);
            saveLocal('monthlyClients');
            addAudit('Excluiu fechamento do histórico mensal',current.id);
            monthlyClientDetails(current.id);
            toast('Fechamento excluído do histórico.');
          }catch(err){
            b.disabled=false;
            toast('Não foi possível excluir o fechamento. Tente novamente.');
          }
        });

        $('monthlyBack').onclick=()=>monthlyClientsModal();

        $('monthlyChargeNow').onclick=async()=>{
          const btn=$('monthlyChargeNow');
          if(btn.disabled)return;
          if(!cloudReady || !cloudAuth?.currentUser)return toast('Conecte-se ao Firebase.');
          if(!confirm(`Enviar cobrança pelo WhatsApp para ${client.name}? Confirme que o cliente autorizou receber mensagens. O servidor verificará o saldo atual.`))return;
          btn.disabled=true; btn.textContent='Enviando...';
          try{
            const sendCharge=resendConfirmed=>apiFetch('/whatsapp/monthly/charge',{method:'POST',body:JSON.stringify({clientId:client.id,consentConfirmed:true,resendConfirmed})});
            try{await sendCharge(false);}catch(err){
              if(!String(err.message||'').includes('Já existe cobrança neste vencimento.'))throw err;
              if(!confirm('Este cliente já recebeu uma cobrança. Deseja reenviar com o valor atualizado?'))return;
              await sendCharge(true);
            }
            toast('Cobrança aceita pela Meta. Confira o WhatsApp.');
          }catch(e){toast(e.message||'Não foi possível confirmar o envio.');}
          finally{btn.disabled=false;btn.textContent='Cobrar agora';}
        };
        $('monthlyReceiveAll').onclick=async()=>{
          if(total<=0)return;
          if(!confirm(`Confirmar recebimento total de ${moneyText(total)} de ${client.name}?`))return;

          const now=Date.now();
          const settlementId=id();
          const tx={
            id:id(),
            userId:uid(),
            type:'income',
            description:`Acerto mensal - ${client.name}`,
            value:total,
            category:client.category||'Serviços',
            date:todayISO(),
            createdAt:now,
            sourceMonthlyClientId:client.id,
            sourceType:'monthlyClient',
            itemsCount:entries.length,
            status:'received'
          };

          state.transactions.push(tx);

          const settledEntries=entries.map(e=>({...e,status:'received',settledAt:now,settlementId}));
          client.settlements.unshift({
            id:settlementId,
            value:total,
            date:todayISO(),
            createdAt:now,
            entries:settledEntries
          });

          const settledIds=new Set(entries.map(e=>String(e.id)));
          client.orderHistory=client.orderHistory.map(h=>
            settledIds.has(String(h.id))
              ? {...h,status:'received',settledAt:now,settlementId}
              : h
          );

          client.entries=[];
          client.lastReceivedAt=now;
          client.nextClosingDate=nextMonthDate(client.nextClosingDate && client.nextClosingDate>todayISO()?client.nextClosingDate:todayISO(),client.closingDay||30);

          await updateItem('monthlyClients',client.id,{
            entries:[],
            settlements:client.settlements,
            orderHistory:client.orderHistory,
            lastReceivedAt:now,
            nextClosingDate:client.nextClosingDate
          });

          if(typeof persist==='function')persist();

          if(cloudReady){
            const {id:txId,userId,...data}=tx;
            await cloudDb.ref(`finance/${uid()}/transactions/${txId}`).set(data);
          }

          monthlyClientDetails(client.id);
          if(typeof render==='function')render();
          toast('Acerto recebido. Todos os pedidos continuam salvos no histórico deste ID.');
        };

        // Salva a migração do histórico antigo uma única vez, sem apagar nada.
        if(client.orderHistory.length && !client.historyMigratedAt){
          client.historyMigratedAt=Date.now();
          updateItem('monthlyClients',client.id,{
            orderHistory:client.orderHistory,
            historyMigratedAt:client.historyMigratedAt
          }).catch(()=>{});
        }

        renderHistory();
      }


      function renderCard(x){
 const d=x.details,k=d?.kind||'other', meta=({create:['Cadastro','+','#39d6ad'],edit:['Edição','✎','#55c9ef'],delete:['Exclusão','−','#ff7890']})[k]||['Atividade','•','#aab9d2'];
 const clean=v=>String(v??'Não informado').replace(/\b(?:clientId|userId|orderId|entryId|settlementId):\s*[\w-]+;?\s*/gi,'').replace(/Status:\s*(open|active|paid|pending|cancelled)\b/gi,(_,s)=>'Status: '+({open:'Em aberto',active:'Ativo',paid:'Pago',pending:'Pendente',cancelled:'Cancelado'})[s.toLowerCase()]);
 const changes=(d?.changes||[]).map(v=>({...v,before:clean(v.before),after:clean(v.after)}));
 const rows=changes.filter(v=>v.label!=='Histórico de pedidos'||!changes.some(w=>w.label==='Lançamentos'&&w.before===v.before&&w.after===v.after));
 const value=v=>esc(v).replace(/;\s*/g,'<br>');
 return `<article class="audit-card" style="--accent:${meta[2]}"><div class="audit-top"><span class="audit-icon">${meta[1]}</span><div class="audit-main"><small>${meta[0]} · ${esc(MODULES[d?.module]?.label||'Histórico')}</small><strong>${esc(d?.name||x.action)}</strong><time>${new Date(x.createdAt).toLocaleString('pt-BR')}</time></div><button type="button" class="v10-audit-delete audit-remove" data-id="${esc(x.id)}" aria-label="Excluir atividade">×</button></div>${d?`<div class="audit-chips">${rows.slice(0,3).map(v=>`<span>${esc(v.label)}</span>`).join('')}${rows.length>3?`<span>+${rows.length-3}</span>`:''}</div><details class="audit-details"><summary>Ver detalhes <span>${rows.length} campos</span></summary>${rows.map(v=>`<section class="audit-field"><b>${esc(v.label)}</b><div class="audit-values">${k!=='create'?`<div class="audit-before"><small>${k==='delete'?'Excluído':'Antes'}</small>${value(v.before)}</div>`:''}${k!=='delete'?`<div class="audit-after"><small>${k==='create'?'Cadastrado':'Depois'}</small>${value(v.after)}</div>`:''}</div></section>`).join('')}${d.unchanged?.length?`<details class="audit-unchanged"><summary>Campos sem alterações (${d.unchanged.length})</summary>${esc(d.unchanged.join(' · '))}</details>`:''}</details>`:'<p class="audit-muted">Detalhes não disponíveis neste registro.</p>'}</article>`;
}
      function auditModal(){
        const list=mine(state.audit).sort((a,b)=>Number(b.createdAt)-Number(a.createdAt));
        openModal("<style>.audit-head{padding:8px 0 16px;display:grid;gap:8px}.audit-head h2{margin:0;font-size:1.4rem}.audit-muted{color:#94a9bd;font-size:.8rem}.audit-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.audit-tools input{flex:1;min-width:130px}.audit-tools select{width:auto;max-width:100%}.audit-clear{width:auto!important;min-height:34px!important;padding:7px 12px!important;font-size:.8rem!important}.audit-list{display:grid;gap:12px}.audit-card{border:1px solid #284052;border-radius:16px;background:#0c1928;padding:14px;color:#eaf3fb;min-width:0}.audit-top{display:flex;align-items:flex-start;gap:10px}.audit-icon{flex:0 0 36px;height:36px;display:grid;place-items:center;border-radius:11px;background:#203344;color:var(--accent);font-size:21px;font-weight:bold}.audit-main{flex:1;min-width:0;display:grid;gap:4px}.audit-main small{color:var(--accent);font-size:.73rem;font-weight:700}.audit-main strong{font-size:1rem;overflow-wrap:anywhere}.audit-main time{color:#91a7bd;font-size:.75rem}.audit-remove{flex:0 0 30px!important;width:30px!important;height:30px!important;min-height:30px!important;padding:0!important}.audit-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:12px}.audit-chips span{font-size:.72rem;padding:4px 8px;background:#172b3d;border-radius:8px;color:#b9ccdc}.audit-details{border-top:1px solid #26394b;margin-top:10px;padding-top:9px}.audit-details summary,.audit-unchanged summary{cursor:pointer;color:#62d9d0;font-size:.85rem;font-weight:600}.audit-details summary span{float:right;color:#91a7bd;font-size:.72rem}.audit-field{padding:10px 0;border-bottom:1px solid #26394b}.audit-field b{font-size:.82rem}.audit-values{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:7px;margin-top:6px}.audit-values>div{padding:9px;border-radius:8px;font-size:.8rem;overflow-wrap:anywhere;line-height:1.5}.audit-values small{display:block;font-size:.67rem;font-weight:bold;margin-bottom:4px}.audit-before{background:#26303d;color:#c4cbd5}.audit-after{background:#123b38;color:#b8f4dc}.audit-unchanged{margin-top:12px;font-size:.75rem;color:#91a7bd}</style>"+'<header class="audit-head"><h2>Histórico de atividades</h2><p class="audit-muted">Acompanhe as alterações da sua conta.</p><div class="audit-tools"><input id="auditSearch" type="search" placeholder="Buscar cliente ou atividade"><select id="auditFilter"><option value="all">Todas</option><option value="create">Cadastros</option><option value="edit">Edições</option><option value="delete">Exclusões</option></select></div><div class="audit-tools"><span id="auditCount" class="audit-muted"></span>'+(list.length?'<button id="clearAuditHistory" class="danger-button audit-clear">Excluir tudo</button>':'')+'</div></header><div id="auditList" class="audit-list"></div>');
        const draw=()=>{const q=$('auditSearch').value.toLowerCase().trim(),f=$('auditFilter').value;const rows=list.filter(x=>(f==='all'||x.details?.kind===f)&&(!q||[x.action,x.details?.name].join(' ').toLowerCase().includes(q)));$('auditCount').textContent=rows.length+' atividades';$('auditList').innerHTML=rows.map(renderCard).join('')||'<p class="audit-muted">Nenhuma atividade encontrada.</p>';};
        $('auditSearch').oninput=draw;$('auditFilter').onchange=draw;draw();
        $('auditList').onclick=async event=>{
          const btn=event.target.closest('.v10-audit-delete');if(!btn)return;
          if(!confirm('Tem certeza que quer excluir esta atividade?'))return;
          await deleteAuditItem(btn.dataset.id);
          auditModal();
          toast('Atividade excluída.');
        };
        const clearBtn=$('clearAuditHistory');
        if(clearBtn) clearBtn.onclick=async()=>{
          if(!confirm('Tem certeza que quer excluir todo o histórico?'))return;
          clearBtn.disabled=true; clearBtn.textContent='Excluindo...';
          await clearAuditHistory();
          auditModal();
          toast('Histórico excluído.');
        };
      }

      function dashboardSettingsModal() {
        const hidden=new Set(state.v10Preferences?.hidden||[]);
        openModal(`<h2>Personalizar atalhos</h2><p class="muted">Escolha quais módulos aparecem na tela inicial.</p><div class="v10-settings">${Object.entries(MODULES).filter(([k])=>k!=='dashboardSettings').map(([key,m])=>`<label class="v10-toggle"><input type="checkbox" data-v10-module="${key}" ${hidden.has(key)?'':'checked'}><span>${m.icon} ${m.label}</span></label>`).join('')}</div><button id="v10SavePreferences" class="primary">Salvar configuração</button>`);
        $('v10SavePreferences').onclick=()=>{const newHidden=[];document.querySelectorAll('[data-v10-module]').forEach(x=>{if(!x.checked)newHidden.push(x.dataset.v10Module)});state.v10Preferences={hidden:newHidden};localStorage.setItem('fia_v10_preferences',JSON.stringify(state.v10Preferences));applyDashboardPreferences();closeModal();toast('Tela inicial personalizada.');};
      }

      // Inicialização segura: não observar toda a página.
      // O observador anterior reagia às próprias alterações de texto e criava
      // um ciclo infinito, travando o aplicativo na tela inicial.
      const bootV10 = () => {
        try {
          installDashboard();
          renderV10Summary();
        } catch (erro) {
          console.error('Finance IA Pro v10: falha ao atualizar os módulos.', erro);
        }
      };
      setTimeout(bootV10, 150);
      window.addEventListener('financeia:render', bootV10);
    } catch (erro) {
      console.error('Finance IA Pro v10: módulos avançados não foram carregados.', erro);
    }
  }

  const iniciar = () => setTimeout(iniciarModulosV10, 0);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  } else {
    iniciar();
  }
})();
