(() => {
  const MAX_SIZE = 10 * 1024 * 1024;
  let invoiceLibraryOpen = false;
  let uploadingInvoices = false;
  const acceptedExtensions = /\.(pdf|jpe?g|png|webp)$/i;
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const ensureInvoices = () => {
    data.invoices = Array.isArray(data.invoices) ? data.invoices : [];
    return data.invoices;
  };
  const formatSize = bytes => {
    const size = Number(bytes) || 0;
    return size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(size / 1024))} Ko`;
  };
  const invoiceIdsForPurchase = purchase => [...new Set((Array.isArray(purchase?.invoiceFileIds)
    ? purchase.invoiceFileIds : [purchase?.invoiceFileId]).filter(Boolean))];
  const invoicesForPurchase = purchase => {
    const ids = new Set(invoiceIdsForPurchase(purchase));
    return ensureInvoices().filter(invoice => ids.has(invoice.id));
  };
  const setInvoiceIds = (purchase, ids) => {
    purchase.invoiceFileIds = ids;
    purchase.invoiceFileId = ids[0] || '';
  };
  const nextInvoiceId = () => {
    const highest = ensureInvoices().reduce((max, invoice) => {
      const number = Number(String(invoice.id || '').match(/\d+/)?.[0] || 0);
      return Math.max(max, number);
    }, 0);
    return `FAC-${String(highest + 1).padStart(4, '0')}`;
  };
  const assignedPurchases = invoiceId => data.purchases.filter(purchase => invoiceIdsForPurchase(purchase).includes(invoiceId));
  const countLinkedPurchases = () => data.purchases.filter(purchase => invoiceIdsForPurchase(purchase).length).length;

  ensureInvoices();
  window.addEventListener('moldflow-cloud-ready', () => ensureInvoices());

  const openModalBeforeInvoices = openModal;
  openModal = (type, record = null) => {
    openModalBeforeInvoices(type, record);
    if (type !== 'purchases') return;
    const number = $('#entityForm').elements.namedItem('invoiceNumber');
    if (!number) return;
    const selected = invoiceIdsForPurchase(record);
    const editable = window.MoldCloud?.canManageAttachments();
    const options = editable ? ensureInvoices().map(invoice => `<label style="display:flex;align-items:center;gap:8px;overflow-wrap:anywhere"><input type="checkbox" data-invoice-choice value="${escapeHtml(invoice.id)}" ${selected.includes(invoice.id) ? 'checked' : ''} style="width:auto">${escapeHtml(`${invoice.id} · ${invoice.name || 'Facture'}`)}</label>`).join('') : '';
    const selectedNames = invoicesForPurchase(record).map(invoice => invoice.name || invoice.id).join(', ');
    number.closest('.field')?.insertAdjacentHTML('afterend', `<div class="field full"><fieldset style="border:1px solid #dce7e0;border-radius:8px;padding:10px;min-width:0" data-invoice-choices><legend>Factures associées</legend>
      ${editable ? `<input type="hidden" name="purchaseInvoiceIds" value="${escapeHtml(JSON.stringify(selected))}">` : ''}
      <div style="display:grid;gap:6px;max-height:170px;overflow:auto">${options || `<span class="sub">${escapeHtml(selectedNames || (editable ? 'Ajoutez d’abord des factures à la bibliothèque.' : 'Aucune facture associée.'))}</span>`}</div></fieldset></div>`);
  };

  $('#entityForm').addEventListener('change', event => {
    if (!event.target.matches('[data-invoice-choice]') || !window.MoldCloud?.canManageAttachments()) return;
    const choices = event.target.closest('[data-invoice-choices]');
    const ids = [...choices.querySelectorAll('[data-invoice-choice]:checked')].map(input => input.value);
    choices.querySelector('[name="purchaseInvoiceIds"]').value = JSON.stringify(ids);
  });

  function invoiceLibrarySection() {
    const invoices = ensureInvoices();
    const linkedCount = countLinkedPurchases();
    const cards = invoices.length ? `<div class="invoice-library-grid">${invoices.map(invoice => {
      const linked = assignedPurchases(invoice.id);
      return `<article class="invoice-library-item"><span class="invoice-library-icon">${/\.pdf$/i.test(invoice.name || '') ? 'PDF' : 'IMG'}</span><div class="invoice-library-info"><span>${escapeHtml(invoice.id)}</span><b title="${escapeHtml(invoice.name || 'Facture')}">${escapeHtml(invoice.name || 'Facture')}</b><small>${formatSize(invoice.size)} · Ajoutée le ${escapeHtml(invoice.createdAt || '—')}</small><div class="invoice-purchase-links">${linked.length ? linked.map(purchase => `<button type="button" data-purchase-link="${escapeHtml(purchase.id)}">${escapeHtml(purchase.id)}</button>`).join('') : '<em>Non associée</em>'}</div></div><button type="button" class="invoice-open-button" data-open-invoice="${escapeHtml(invoice.id)}">Lire</button>${window.MoldCloud?.canManageAttachments() ? `<button type="button" class="invoice-delete-button" data-delete-invoice="${escapeHtml(invoice.id)}">Supprimer</button>` : ''}</article>`;
    }).join('')}</div>` : '<div class="invoice-library-empty">Aucune facture enregistrée. Ajoutez un PDF ou une image de facture.</div>';
    return `<section class="card invoice-library-card"><div class="card-head"><div><span class="section-kicker">FACTURES</span><h3>Bibliothèque des factures</h3><span class="sub">Ajoutez les fichiers, puis associez-les aux achats concernés</span></div><div class="invoice-library-actions"><span>${invoices.length} fichier${invoices.length > 1 ? 's' : ''} · ${linkedCount} achat${linkedCount > 1 ? 's' : ''} lié${linkedCount > 1 ? 's' : ''}</span>${window.MoldCloud?.canManageAttachments() ? '<button type="button" class="primary" data-add-invoices>＋ Ajouter des factures</button>' : ''}</div></div>${cards}</section>`;
  }

  function invoiceLibraryLauncher() {
    const invoices = ensureInvoices();
    const linkedCount = countLinkedPurchases();
    return `<button type="button" class="card invoice-library-launcher" data-open-invoice-library><span class="invoice-library-launcher-icon">FAC</span><span class="invoice-library-launcher-copy"><span class="section-kicker">FACTURES</span><strong>Bibliothèque des factures</strong><small>Ouvrir le dossier, ajouter des factures et consulter les fichiers</small></span><span class="invoice-library-launcher-count"><b>${invoices.length}</b><small>fichier${invoices.length > 1 ? 's' : ''}</small></span><span class="invoice-library-launcher-linked">${linkedCount} achat${linkedCount > 1 ? 's' : ''} lié${linkedCount > 1 ? 's' : ''}</span><span class="invoice-library-launcher-action">Ouvrir</span></button>`;
  }

  function invoiceLibraryArchive() {
    const invoices = ensureInvoices();
    return `<div class="invoice-library-archive"><button type="button" class="back-btn invoice-library-back" data-close-invoice-library>Retour aux achats</button><section class="card invoice-library-archive-hero"><div><span class="section-kicker">ARCHIVES DES FACTURES</span><h2>Fichiers de factures</h2><p>Ajoutez vos factures, consultez-les en ligne et associez-les aux achats correspondants.</p></div><span class="invoice-library-archive-badge">${invoices.length} fichier${invoices.length > 1 ? 's' : ''}</span></section>${invoiceLibrarySection()}</div>`;
  }

  const listPageBeforeInvoices = listPage;
  listPage = type => {
    if (type !== 'purchases') return listPageBeforeInvoices(type);
    if (invoiceLibraryOpen) return invoiceLibraryArchive();
    const html = listPageBeforeInvoices(type);
    const launcher = invoiceLibraryLauncher();
    return html.includes('<div class="toolbar">') ? html.replace('<div class="toolbar">', `${launcher}<div class="toolbar">`) : `${launcher}${html}`;
  };

  const purchaseRowBeforeInvoices = defs.purchases.row;
  const invoiceButtons = (invoices, className) => invoices.map(invoice => `<button type="button" class="${className}" data-open-invoice="${escapeHtml(invoice.id)}" title="Lire ${escapeHtml(invoice.name || invoice.id)}">${escapeHtml(invoice.name || invoice.id)}</button>`).join('');
  defs.purchases.row = purchase => {
    const html = purchaseRowBeforeInvoices(purchase);
    const invoices = invoicesForPurchase(purchase);
    if (!invoices.length) return html;
    const tone = purchase.invoicePaid === 'Oui' ? 'paid' : 'unpaid';
    const status = purchase.invoicePaid === 'Oui' ? 'Payée' : 'Non payée';
    const cell = `<td><span class="invoice-${tone}">${status} · ${invoices.length} facture${invoices.length > 1 ? 's' : ''}</span><div class="invoice-purchase-links">${invoiceButtons(invoices, `invoice-cell-button ${tone}`)}</div></td>`;
    const lastCell = html.lastIndexOf('<td>');
    return lastCell === -1 ? html : `${html.slice(0, lastCell)}${cell}`;
  };

  const purchaseDashboardBeforeInvoices = purchaseDashboard;
  purchaseDashboard = () => {
    const html = purchaseDashboardBeforeInvoices();
    const purchase = data.purchases.find(item => item.id === selectedPurchaseId);
    if (!purchase) return html;
    const invoices = invoicesForPurchase(purchase);
    const tone = purchase.invoicePaid === 'Oui' ? 'paid' : 'unpaid';
    const add = window.MoldCloud?.canManageAttachments() ? `<button type="button" class="link-btn" data-add-invoices data-invoice-purchase="${escapeHtml(purchase.id)}">＋ Ajouter des factures</button>` : '';
    return html.replace(/<b class="invoice-(?:paid|unpaid)">[\s\S]*?<\/b>/, status => `${status}<div class="invoice-purchase-links">${invoiceButtons(invoices, `invoice-detail-button ${tone}`)}${add}</div>`);
  };

  document.body.insertAdjacentHTML('beforeend', `<input type="file" id="invoiceFileInput" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" hidden><div class="invoice-viewer" id="invoiceViewer" aria-hidden="true"><section class="invoice-viewer-panel" role="dialog" aria-modal="true" aria-labelledby="invoiceViewerTitle"><header><div><span class="section-kicker">LECTURE DE LA FACTURE</span><h3 id="invoiceViewerTitle">Facture</h3></div><div><a id="invoiceViewerExternal" target="_blank" rel="noopener">Ouvrir dans un nouvel onglet</a><button type="button" data-close-invoice-viewer aria-label="Fermer">×</button></div></header><div class="invoice-viewer-content" id="invoiceViewerContent"></div></section></div>`);
  const input = document.querySelector('#invoiceFileInput');
  const viewer = document.querySelector('#invoiceViewer');
  const viewerTitle = document.querySelector('#invoiceViewerTitle');
  const viewerExternal = document.querySelector('#invoiceViewerExternal');
  const viewerContent = document.querySelector('#invoiceViewerContent');

  const closeViewer = () => {
    viewer.classList.remove('open');
    viewer.setAttribute('aria-hidden', 'true');
    viewerContent.replaceChildren();
    viewerExternal.removeAttribute('href');
  };
  async function openInvoice(invoiceId) {
    const invoice = ensureInvoices().find(item => item.id === invoiceId);
    if (!invoice) return toast('Facture introuvable');
    try {
      const url = await window.MoldCloud.achatAttachmentUrl(invoice.path);
      if (!url) throw new Error('Fichier de facture introuvable');
      viewerTitle.textContent = `${invoice.id} · ${invoice.name || 'Facture'}`;
      viewerExternal.href = url;
      if (/\.pdf$/i.test(invoice.name || '')) {
        const frame = document.createElement('iframe');
        frame.src = url;
        frame.title = invoice.name || invoice.id;
        viewerContent.appendChild(frame);
      } else {
        const image = document.createElement('img');
        image.src = url;
        image.alt = invoice.name || invoice.id;
        viewerContent.appendChild(image);
      }
      viewer.classList.add('open');
      viewer.setAttribute('aria-hidden', 'false');
      viewer.querySelector('[data-close-invoice-viewer]').focus();
    } catch (error) {
      toast(error.message || 'Impossible d’ouvrir la facture');
    }
  }

  document.addEventListener('click', async event => {
    if (event.target.closest('[data-open-invoice-library]')) {
      invoiceLibraryOpen = true;
      render();
      return;
    }
    if (event.target.closest('[data-close-invoice-library]')) {
      invoiceLibraryOpen = false;
      render();
      return;
    }
    const add = event.target.closest('[data-add-invoices]');
    if (add) {
      if (!window.MoldCloud?.canManageAttachments() || uploadingInvoices) return;
      input.dataset.purchaseId = add.dataset.invoicePurchase || '';
      input.value = '';
      input.click();
      return;
    }
    const open = event.target.closest('[data-open-invoice]');
    if (open) {
      event.preventDefault();
      event.stopPropagation();
      await openInvoice(open.dataset.openInvoice);
      return;
    }
    if (event.target.closest('[data-close-invoice-viewer]') || event.target === viewer) {
      closeViewer();
      return;
    }
    const remove = event.target.closest('[data-delete-invoice]');
    if (!remove || !window.MoldCloud?.canManageAttachments()) return;
    const invoice = ensureInvoices().find(item => item.id === remove.dataset.deleteInvoice);
    if (!invoice) return;
    const linked = assignedPurchases(invoice.id);
    const warning = linked.length ? ` Cette facture est liée à ${linked.length} achat(s) ; les associations seront retirées.` : '';
    if (!confirm(`Supprimer définitivement ${invoice.name || invoice.id} ?${warning}`)) return;
    remove.disabled = true;
    try {
      await window.MoldCloud.removeAchatAttachment(invoice.path);
      data.invoices = ensureInvoices().filter(item => item.id !== invoice.id);
      assignedPurchases(invoice.id).forEach(purchase => setInvoiceIds(purchase, invoiceIdsForPurchase(purchase).filter(id => id !== invoice.id)));
      save();
      render();
      toast('Facture supprimée');
    } catch (error) {
      remove.disabled = false;
      toast(error.message || 'Impossible de supprimer la facture');
    }
  });
  document.addEventListener('click', event => {
    const navigation = event.target.closest('[data-view]');
    if (navigation && navigation.dataset.view !== 'purchases') invoiceLibraryOpen = false;
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && viewer.classList.contains('open')) closeViewer();
  });

  input.addEventListener('change', async () => {
    const files = [...(input.files || [])];
    if (!files.length || !window.MoldCloud?.canManageAttachments() || uploadingInvoices) return;
    if (files.some(file => file.size > MAX_SIZE)) return toast('Chaque facture doit faire au maximum 10 Mo');
    if (files.some(file => !acceptedExtensions.test(file.name))) return toast('Format accepté : PDF, JPG, PNG ou WEBP');
    const purchaseId = input.dataset.purchaseId;
    const button = document.querySelector('[data-add-invoices]');
    uploadingInvoices = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'Envoi des factures…';
    }
    const uploaded = [];
    let purchase, previousIds;
    try {
      for (const file of files) {
        const stored = await window.MoldCloud.uploadAchatAttachment('invoice-library', file);
        const invoice = {...stored, id: nextInvoiceId(), createdAt: new Date().toLocaleDateString('fr-FR')};
        uploaded.push(invoice);
        ensureInvoices().unshift(invoice);
      }
      if (purchaseId) {
        purchase = data.purchases.find(item => item.id === purchaseId);
        if (!purchase) throw new Error('Achat introuvable.');
        previousIds = invoiceIdsForPurchase(purchase);
        setInvoiceIds(purchase, [...previousIds, ...uploaded.map(invoice => invoice.id)]);
      }
      save();
      render();
      toast(`${uploaded.length} facture${uploaded.length > 1 ? 's' : ''} ajoutée${uploaded.length > 1 ? 's' : ''}`);
    } catch (error) {
      if (purchase && previousIds) setInvoiceIds(purchase, previousIds);
      uploaded.forEach(invoice => { data.invoices = ensureInvoices().filter(item => item.id !== invoice.id); });
      await Promise.all(uploaded.map(invoice => window.MoldCloud.removeAchatAttachment(invoice.path).catch(() => null)));
      if (button) {
        button.disabled = false;
        button.textContent = '＋ Ajouter des factures';
      }
      toast(error.message || 'Impossible d’envoyer les factures');
    } finally {
      uploadingInvoices = false;
    }
  });
})();
