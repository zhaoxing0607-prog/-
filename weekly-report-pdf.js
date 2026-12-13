(() => {
  const width = 595;
  const height = 842;
  const margin = 44;
  const scale = 2;
  const green = '#155740';
  const ink = '#172c24';
  const muted = '#52645c';

  function encodePdf(pages) {
    const encoder = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    let offset = 0;
    const append = value => {
      const bytes = typeof value === 'string' ? encoder.encode(value) : value;
      chunks.push(bytes);
      offset += bytes.byteLength;
    };
    const object = (id, ...content) => {
      offsets[id] = offset;
      append(`${id} 0 obj\n`);
      content.forEach(append);
      append('\nendobj\n');
    };
    append('%PDF-1.4\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
    object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
    pages.forEach((jpeg, index) => {
      const pageId = 3 + index * 3;
      const paint = `q ${width} 0 0 ${height} 0 0 cm /PageImage Do Q`;
      object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /PageImage ${pageId + 1} 0 R >> >> /Contents ${pageId + 2} 0 R >>`);
      object(pageId + 1, `<< /Type /XObject /Subtype /Image /Width ${width * scale} /Height ${height * scale} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
      object(pageId + 2, `<< /Length ${paint.length} >>\nstream\n${paint}\nendstream`);
    });
    const crossReference = offset;
    append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    offsets.slice(1).forEach(position => append(`${String(position).padStart(10, '0')} 00000 n \n`));
    append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${crossReference}\n%%EOF\n`);
    return new Blob(chunks, {type: 'application/pdf'});
  }

  function build(report) {
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Le navigateur ne peut pas générer le PDF.');
    context.scale(scale, scale);
    const pages = [];
    let y;
    const font = (size, bold) => { context.font = `${bold ? 'bold ' : ''}${size}px "Segoe UI", "Microsoft YaHei", sans-serif`; };
    const text = (value, x, baseline, size, bold, color = ink) => {
      font(size, bold);
      context.fillStyle = color;
      context.fillText(value, x, baseline);
    };
    const rule = baseline => {
      context.fillStyle = '#dce7e0';
      context.fillRect(margin, baseline, width - margin * 2, 1);
    };
    function newPage() {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
      context.fillStyle = green;
      context.fillRect(0, 0, width, 8);
      text('EXPEDIT TOOLMANAGER', margin, 37, 10, true, green);
      text('Compte rendu hebdomadaire', margin, 66, 23, true);
      text(`${report.week}  ·  ${report.scope}`, margin, 90, 12, true, green);
      rule(103);
      y = 124;
    }
    function sealPage() {
      rule(height - 43);
      text(report.week, margin, height - 25, 9, false, muted);
      text(`Page ${pages.length + 1}`, width - margin - 45, height - 25, 9, false, muted);
      const jpeg = atob(canvas.toDataURL('image/jpeg', .91).split(',')[1]);
      pages.push(Uint8Array.from(jpeg, character => character.charCodeAt(0)));
    }
    function ensure(space) {
      if (y + space > height - 58) { sealPage(); newPage(); }
    }
    function wrap(value, available, size, bold = false) {
      font(size, bold);
      const output = [];
      for (const paragraph of String(value).replace(/\r/g, '').split('\n')) {
        let line = '';
        for (const token of paragraph.split(/(\s+)/u)) {
          if (!token) continue;
          const addition = line ? token : token.trimStart();
          if (context.measureText(line + addition).width <= available) { line += addition; continue; }
          if (line.trim()) output.push(line.trimEnd());
          line = '';
          for (const character of token.trimStart()) {
            if (line && context.measureText(line + character).width > available) { output.push(line); line = ''; }
            line += character;
          }
        }
        output.push(line.trimEnd());
      }
      return output;
    }
    function lines(value, size, bold = false, color = ink, indent = 0) {
      const step = size + 5;
      for (const line of wrap(value, width - margin * 2 - indent, size, bold)) {
        ensure(step);
        text(line, margin + indent, y, size, bold, color);
        y += step;
      }
    }
    function conclusionHeading(problem) {
      const badge = problem.resolved ? 'Résolu' : 'En cours de résolution';
      const available = width - margin * 2;
      const titleLines = wrap(`${problem.number} · ${problem.title}`, available, 11, true);
      const lastLine = context.measureText(titleLines.at(-1)).width;
      font(9, true);
      const badgeWidth = context.measureText(badge).width + 12;
      const inline = lastLine + 9 + badgeWidth <= available;
      ensure(Math.min(titleLines.length * 16 + (inline ? 0 : 16) + 22, height - 58 - 124));
      for (const [index, title] of titleLines.entries()) {
        ensure(index === titleLines.length - 1 ? (inline ? 36 : 52) : 16);
        text(title, margin, y, 11, true);
        y += 16;
      }
      const x = inline ? margin + lastLine + 9 : margin;
      const baseline = inline ? y - 16 : y;
      context.fillStyle = problem.resolved ? '#e5f1e8' : '#fff0d9';
      context.fillRect(x, baseline - 10, badgeWidth, 14);
      text(badge, x + 6, baseline, 9, true, problem.resolved ? green : '#78420c');
      if (!inline) y += 16;
    }
    function schema(operations) {
      const gap = 18;
      const perRow = 4;
      const cardWidth = (width - margin * 2 - gap * (perRow - 1)) / perRow;
      const rows = [];
      for (let i = 0; i < operations.length; i += perRow) {
        rows.push(operations.slice(i, i + perRow).map(operation => {
          const names = wrap(operation.name, cardWidth - 14, 11, true);
          const refs = operation.openProblems.length
            ? wrap(operation.openProblems.join(' · '), cardWidth - 14, 9, true)
            : ['Sans problème'];
          return {...operation, names, refs, cardHeight:28 + names.length * 14 + refs.length * 12};
        }));
      }
      const rowHeight = row => Math.max(...row.map(card => card.cardHeight));
      ensure(rowHeight(rows[0]) + 45);
      lines('Schéma cinématique', 12, true, green);
      for (const [rowIndex, row] of rows.entries()) {
        const cardHeight = rowHeight(row);
        ensure(cardHeight + 22);
        if (rowIndex) {
          text('↓ Suite du schéma', margin, y, 9, true, muted);
          y += 14;
        }
        for (const [column, operation] of row.entries()) {
          const x = margin + column * (cardWidth + gap);
          const active = operation.openProblems.length > 0;
          const color = active ? '#8b2a25' : green;
          context.fillStyle = active ? '#fbe5e1' : '#e5f1e8';
          context.fillRect(x, y, cardWidth, cardHeight);
          text(operation.label, x + 7, y + 13, 9, true, color);
          operation.names.forEach((name, i) => text(name, x + 7, y + 28 + i * 14, 11, true));
          operation.refs.forEach((ref, i) => text(ref, x + 7, y + 28 + operation.names.length * 14 + i * 12, 9, true, color));
          if (column < row.length - 1) text('→', x + cardWidth + 3, y + cardHeight / 2 + 4, 12, true, green);
        }
        y += cardHeight + 8;
      }
      y += 8;
    }

    function table(headers, columns, rows) {
      const step = 14;
      const end = height - 58;
      const wrapped = rows.map(row => row.map((value, index) => wrap(value, columns[index] - 14, 10)));
      function tableRow(cells, offset, count, background, bold) {
        const rowHeight = count * step + 10;
        context.fillStyle = background;
        context.fillRect(margin, y, width - margin * 2, rowHeight);
        let x = margin;
        cells.forEach((cell, index) => {
          cell.slice(offset, offset + count).forEach((value, line) =>
            text(value, x + 7, y + 15 + line * step, 10, bold, bold ? green : ink));
          x += columns[index];
        });
        y += rowHeight;
        rule(y);
      }
      function header() {
        const cells = headers.map((value, index) => wrap(value, columns[index] - 14, 10, true));
        tableRow(cells, 0, Math.max(...cells.map(cell => cell.length)), '#e3efe7', true);
      }
      ensure(34 + Math.min(Math.max(...wrapped[0].map(cell => cell.length)), 3) * step);
      header();
      wrapped.forEach((cells, index) => {
        const count = Math.max(...cells.map(cell => cell.length));
        if (index && count * step + 10 < 250 && y + count * step + 10 > end) { sealPage(); newPage(); header(); }
        for (let offset = 0; offset < count;) {
          const available = Math.floor((end - y - 10) / step);
          if (available < 1) { sealPage(); newPage(); header(); continue; }
          const part = Math.min(count - offset, available);
          tableRow(cells, offset, part, index % 2 ? '#f4f8f5' : '#fff', false);
          offset += part;
        }
      });
      y += 13;
    }

    newPage();
    lines('Synthèse des actions', 15, true, green);
    const statWidth = (width - margin * 2 - 12) / 2;
    const stats = [
      [report.completedCount, 'Terminées cette semaine', report.week],
      [report.actions.length, 'À terminer la semaine prochaine', report.nextWeek]
    ];
    stats.forEach(([count, label, week], index) => {
      const x = margin + index * (statWidth + 12);
      context.fillStyle = '#e5f1e8';
      context.fillRect(x, y, statWidth, 55);
      text(String(count), x + 11, y + 24, 21, true, green);
      text(label, x + 11, y + 40, 10, true);
      text(week, x + statWidth - 66, y + 20, 9, true, muted);
    });
    y += 71;
    if (report.completedByTargetCount) {
      const count = report.completedByTargetCount;
      lines(`Dont ${count} sans date de clôture : comptée${count === 1 ? '' : 's'} selon la semaine cible.`, 9, false, muted);
    }
    for (const group of report.groups) {
      ensure(78);
      y += 7;
      lines(group.label, 17, true, green);
      rule(y - 9);
      y += 4;
      for (const subject of group.subjects) {
        ensure(subject.schema.length ? 148 : 100);
        lines(subject.name, 14, true);
        if (subject.date) lines(`Compte rendu du ${subject.date}`, 10, false, muted);
        y += 4;
        if (subject.schema.length) schema(subject.schema);
        if (subject.conclusions.length) {
          ensure(66);
          lines('Conclusions des points de discussion', 12, true, green);
          for (const problem of subject.conclusions) {
            conclusionHeading(problem);
            lines(problem.conclusion, 10, false, ink, 10);
            y += 5;
          }
        }
        if (subject.readings.length) {
          ensure(89);
          lines('Relevés de production', 12, true, green);
          table(['Référence', 'Quantité produite', 'Date et heure'], [190, 145, width - margin * 2 - 335], subject.readings);
        }
        y += 9;
      }
    }
    if (report.remaining.length) {
      ensure(112);
      lines('Autres actions non terminées', 15, true, green);
      lines('Hors actions de la semaine prochaine, détaillées dans le tableau suivant.', 9, false, muted);
      table(['Semaine cible', 'Responsable', 'Sujet', 'Action non terminée'], [82, 102, 110, width - margin * 2 - 294],
        report.remaining.map(item => [item.targetWeek || 'Non planifiée', item.actor, item.subject, item.action]));
    }
    ensure(108);
    lines('Actions à réaliser la semaine prochaine', 15, true, green);
    lines(`${report.nextWeek}  ·  du ${report.nextPeriod}`, 10, true, muted);
    if (report.actions.length) {
      table(['Responsable', 'Sujet', 'Action à réaliser'], [119, 131, width - margin * 2 - 250],
        report.actions.map(item => [item.actor, item.subject, item.action]));
    } else {
      lines('Aucune action à réaliser pour cette semaine.', 10, false, muted);
    }
    sealPage();
    return encodePdf(pages);
  }

  function download(report) {
    const pdf = build(report);
    const url = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = url;
    link.download = `EXPEDIT-Compte-rendu-${report.week}.pdf`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  window.WeeklyReportPdf = {build, download};
})();
