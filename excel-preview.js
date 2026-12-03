(() => {
  const MAX_FILE_SIZE = 50 * 1024 * 1024;
  const PAGE_ROWS = 50;
  const PAGE_COLUMNS = 30;
  let library;
  const getLibrary = () => library ||= import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs').catch(() => {
    library = undefined;
    throw new Error('Impossible de charger le lecteur Excel.');
  });

  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  };

  async function display(host, url) {
    const [xlsx, response] = await Promise.all([getLibrary(), fetch(url)]);
    if (!response.ok) throw new Error('Impossible de charger le classeur.');
    if (Number(response.headers.get('Content-Length')) > MAX_FILE_SIZE) throw new Error('Classeur trop volumineux.');
    const buffer = await response.arrayBuffer();
    if (!host.isConnected) return;
    if (buffer.byteLength > MAX_FILE_SIZE) throw new Error('Classeur trop volumineux.');
    const workbook = xlsx.read(buffer, {type: 'array', cellHTML: false, cellFormula: false});
    if (!workbook.SheetNames.length) throw new Error('Aucune feuille lisible dans ce classeur.');

    const controls = element('div');
    controls.className = 'excel-preview-controls';
    const sheetLabel = element('label', 'Feuille ');
    const sheets = element('select');
    workbook.SheetNames.forEach((name, index) => {
      const option = element('option', name);
      option.value = String(index);
      sheets.append(option);
    });
    sheetLabel.append(sheets);
    const status = element('span');
    status.setAttribute('aria-live', 'polite');
    const scroller = element('div');
    scroller.className = 'excel-preview-grid';
    scroller.tabIndex = 0;
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', 'Cellules de la feuille');
    let rowOffset = 0;
    let columnOffset = 0;
    const nav = (label, move) => {
      const button = element('button', label);
      button.type = 'button';
      button.className = 'secondary';
      button.addEventListener('click', () => { move(); render(); });
      return button;
    };
    const previousRows = nav('↑ Lignes', () => { rowOffset -= PAGE_ROWS; });
    const nextRows = nav('↓ Lignes', () => { rowOffset += PAGE_ROWS; });
    const previousColumns = nav('← Colonnes', () => { columnOffset -= PAGE_COLUMNS; });
    const nextColumns = nav('→ Colonnes', () => { columnOffset += PAGE_COLUMNS; });
    const buttons = [previousRows, nextRows, previousColumns, nextColumns];
    controls.append(sheetLabel, ...buttons, status);

    function render() {
      const name = workbook.SheetNames[Number(sheets.value)];
      const sheet = Object.hasOwn(workbook.Sheets, name) ? workbook.Sheets[name] : null;
      if (!sheet?.['!ref']) {
        buttons.forEach(button => { button.disabled = true; });
        status.textContent = 'Feuille vide';
        scroller.replaceChildren();
        return;
      }

      const range = xlsx.utils.decode_range(sheet['!ref']);
      const firstRow = range.s.r + rowOffset;
      const lastRow = Math.min(range.e.r, firstRow + PAGE_ROWS - 1);
      const firstColumn = range.s.c + columnOffset;
      const lastColumn = Math.min(range.e.c, firstColumn + PAGE_COLUMNS - 1);
      previousRows.disabled = rowOffset === 0;
      nextRows.disabled = lastRow >= range.e.r;
      previousColumns.disabled = columnOffset === 0;
      nextColumns.disabled = lastColumn >= range.e.c;
      const columnLabel = xlsx.utils.encode_col;
      status.textContent = `Lignes ${firstRow + 1}–${lastRow + 1} · Colonnes ${columnLabel(firstColumn)}–${columnLabel(lastColumn)}`;
      const table = element('table');
      table.setAttribute('aria-label', name);
      const headings = table.createTHead().insertRow();
      headings.append(element('td'));
      for (let column = firstColumn; column <= lastColumn; column++) {
        const heading = element('th', columnLabel(column));
        heading.scope = 'col';
        headings.append(heading);
      }
      const body = table.createTBody();
      for (let row = firstRow; row <= lastRow; row++) {
        const line = body.insertRow();
        const heading = element('th', row + 1);
        heading.scope = 'row';
        line.append(heading);
        for (let column = firstColumn; column <= lastColumn; column++) {
          const cell = sheet[xlsx.utils.encode_cell({r: row, c: column})];
          line.insertCell().textContent = cell?.w ?? cell?.v ?? '';
        }
      }
      scroller.replaceChildren(table);
      scroller.scrollTop = 0;
      scroller.scrollLeft = 0;
    }

    sheets.addEventListener('change', () => { rowOffset = 0; columnOffset = 0; render(); });
    host.replaceChildren(controls, scroller);
    render();
  }

  window.ToolExcelPreview = {display};
})();
