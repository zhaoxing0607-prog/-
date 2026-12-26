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
      text(report.schedule ? 'Planning des actions par acteur' : 'Compte rendu hebdomadaire', margin, 66, 23, true);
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
    function table(headers, columns, rows, caption = '', captionSize = 11) {
      const step = report.schedule ? 14 : 13;
      const end = height - 58;
      const wrapped = rows.map(row => row.map((cell, index) =>
        wrap(cell.label ?? cell, columns[index] - 14, 10, Boolean(cell.color))));
      function tableRow(cells, offset, count, background, bold, row = []) {
        const rowHeight = count * step + 10;
        context.fillStyle = background;
        context.fillRect(margin, y, width - margin * 2, rowHeight);
        let x = margin;
        cells.forEach((cell, index) => {
          const visible = cell.slice(offset, offset + count);
          const style = row[index];
          if (style?.background && visible.length) {
            context.fillStyle = style.background;
            context.fillRect(x + 2, y + 2, columns[index] - 4, visible.length * step + 6);
          }
          visible.forEach((value, line) =>
            text(value, x + 7, y + 15 + line * step, 10, bold || Boolean(style?.color), style?.color || (bold ? green : ink)));
          x += columns[index];
        });
        y += rowHeight;
        rule(y);
      }
      function header() {
        if (caption) lines(caption,captionSize,true,green);
        const cells = headers.map((value, index) => wrap(value, columns[index] - 14, 10, true));
        tableRow(cells, 0, Math.max(...cells.map(cell => cell.length)), '#e3efe7', true);
      }
      ensure((caption ? 50 : 34) + Math.min(Math.max(...wrapped[0].map(cell => cell.length)), 3) * step);
      header();
      wrapped.forEach((cells, index) => {
        const count = Math.max(...cells.map(cell => cell.length));
        if (index && count * step + 10 < 250 && y + count * step + 10 > end) { sealPage(); newPage(); header(); }
        for (let offset = 0; offset < count;) {
          const available = Math.floor((end - y - 10) / step);
          if (available < 1) { sealPage(); newPage(); header(); continue; }
          const part = Math.min(count - offset, available);
          tableRow(cells, offset, part, index % 2 ? '#f4f8f5' : '#fff', false, rows[index]);
          offset += part;
        }
      });
      y += 13;
    }

    newPage();
    const area = width - 2 * margin;
    const states = {
      done:['Terminée', green, '#e3f3eb'],
      unfinished:['Non réalisée', '#b42318', '#fee4e2'],
      postponed:report.schedule ? ['Reportée', '#a34300', '#ffe6c2'] : ['Reportée', '#56338a', '#f4efff'],
      incoming:['Replanifiée', '#a34300', '#ffe6c2'],
      late:['En retard', '#a34300', '#ffe6c2'],
      todo:report.schedule ? ['À faire', ink, '#edf1f5'] : ['À faire', '#164e89', '#e3efff']
    };
    if (report.schedule) {
      for (const {name, rows} of report.schedule) {
        if (y > 124) y += 12;
        table(['Début','Échéance','Projet','Action','État'], [70,73,108,area-334,83],
          rows.map(row => {
            const [label,color,background] = states[row.status];
            return [row.start || '—',row.week || '—',row.project,row.text,{label,color,background}];
          }), name);
      }
      sealPage();
      return encodePdf(pages);
    }
    const size = (area - 10) / 2;
    ['done','postponed'].forEach((key,index) => {
      const [,color,background] = states[key];
      const count = report.counts[key];
      const label = key === 'done' ? 'terminée' : 'reportée';
      const x = margin + index * (size + 10);
      context.fillStyle = background;
      context.fillRect(x,y-8,size,38);
      text(count,x+12,y+17,19,true,color);
      const offset = context.measureText(String(count)).width + 22;
      text(count === 1 ? 'action '+label : 'actions '+label+'s',x+offset,y+15,12,true,color);
    });
    y += 56;
    if (report.production.length) {
      const quantity = value => value == null ? '—' : value.toLocaleString('fr-FR');
      table(['Projet','Référence','Pièces fabriquées','Pièces à produire','Avancement'],[126,85,101,99,area-411],
        report.production.map(({name,perimeter,reference,produced,target,ratio}) => {
          const project = report.scope === perimeter ? name : perimeter + '  ·  ' + name;
          return [project,reference,quantity(produced),quantity(target),
            target && produced !== null ? {label:ratio,color:green,background:'#e3f3eb'} : ratio];
        }), 'Avancement de la production par référence',14);
      y += 9;
    }
    ensure(report.groups.length ? 115 : 35);
    lines('Actions de la semaine',14,true,green);
    if (!report.groups.length) lines('Aucune action cette semaine.',11,false,muted);
    for (const group of report.groups) {
      for (const subject of group.subjects) {
        const caption = report.scope === group.label ? subject.name : group.label + '  ·  ' + subject.name;
        table(['Action','Responsable','État','Commentaire'],[148,88,89,area-325],
          subject.actions.map(item => {
            const [name,color,background] = states[item.status];
            const label = name + (item.postponedTo ? '\nà '+item.postponedTo : '');
            return [item.text,item.actor,{label,color,background},item.comment || '—'];
          }),caption);
      }
    }
    y += 8;
    ensure(report.nextActions.length ? 135 : 56);
    lines('Planning des actions de la semaine prochaine',14,true,green);
    lines(`${report.nextWeek}  ·  du ${report.nextPeriod}  ·  ${report.nextActions.length} action${report.nextActions.length > 1 ? 's' : ''}`,10,true,muted);
    if (report.nextActions.length) {
      const byPerimeter = new Map();
      for (const item of report.nextActions) {
        if (!byPerimeter.has(item.perimeter)) byPerimeter.set(item.perimeter, []);
        byPerimeter.get(item.perimeter).push([item.text,item.actor,item.subject,item.postponed
          ? {label:'Reportée',color:states.incoming[1],background:states.incoming[2]} : 'À faire']);
      }
      for (const [label, rows] of byPerimeter) {
        table(['Action','Responsable','Projet','État'],[190,108,124,area-422],rows,`Planning ${report.nextWeek}  ·  ${label}`);
      }
    } else lines('Aucune action prévue pour la semaine prochaine.',10,false,muted);
    sealPage();
    return encodePdf(pages);
  }

  function download(report) {
    const pdf = build(report);
    const url = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = url;
    link.download = report.schedule ? `EXPEDIT-Planning-${report.fileTag}.pdf` : `EXPEDIT-Compte-rendu-${report.week}.pdf`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  window.WeeklyReportPdf = {build, download};
})();
