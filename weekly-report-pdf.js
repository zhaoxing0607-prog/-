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
    function table(headers, columns, rows, caption = '') {
      const step = 14;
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
        if (caption) lines(caption,11,true,green);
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
      postponed:['Reportée', '#a34300', '#ffe6c2']
    };
    if (report.schedule) {
      states.late = ['En retard', '#a34300', '#ffe6c2'];
      states.todo = ['À faire', ink, '#edf1f5'];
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
    const size = (area - 16) / 3;
    Object.entries(states).forEach(([key,[label,color,background]],index) => {
      const x = margin + index * (size + 8);
      context.fillStyle = background;
      context.fillRect(x,y-8,size,34);
      text(report.counts[key],x+9,y+15,16,true,color);
      text(label+'s',x+48,y+13,10,true,color);
    });
    y += 52;
    if (!report.groups.length) lines('Aucune action cette semaine.',11,false,muted);
    for (const group of report.groups) {
      if (report.groups.length > 1) {
        ensure(150);
        lines(group.label,15,true,green);
        y += 6;
      }
      for (const subject of group.subjects) {
        ensure(subject.actions.length || subject.journal.length ? 125 : 76);
        lines(subject.name,13,true,green);
        if (subject.actions.length) {
          lines('Actions de la semaine',11,true,ink);
          table(['Action','Responsable','État','Commentaire'],[165,98,84,area-347],
            subject.actions.map(item => {
              const [name,color,background] = states[item.status];
              const label = name + (item.postponedTo ? '\nà '+item.postponedTo : '');
              return [item.text,item.actor,{label,color,background},item.comment || '—'];
            }));
        }
        if (subject.journal.length) {
          if (y + 98 > height - 58) { sealPage(); newPage(); lines(subject.name,13,true,green); }
          lines('Journal de la semaine',11,true,ink);
          table(['Date','Rédacteur','Événement'],[80,115,area-195],subject.journal.map(entry => [
            entry.date,entry.author,[entry.text,entry.photos ? `${entry.photos} photo${entry.photos > 1 ? 's' : ''} dans le journal` : ''].filter(Boolean).join('\n')
          ]));
        }
        if (subject.production) {
          const {progress, reminders, total} = subject.production;
          if (y + 60 > height - 58) { sealPage(); newPage(); lines(subject.name,13,true,green); }
          lines('Production',11,true,ink);
          for (const row of total ? [total, ...progress] : progress) {
            const ratio = row.produced !== null && row.target > 0 ? row.produced / row.target : null;
            const quantity = row.produced === null ? 'Sans relevé' : row.produced.toLocaleString('fr-FR');
            const percent = ratio === null ? '' : '   ·   '+ratio.toLocaleString('fr-FR',{style:'percent',maximumFractionDigits:1});
            const label = row.reference+'   ·   '+quantity+' / '+row.target.toLocaleString('fr-FR')+' pièces'+percent;
            const deadline = row.deadline ? 'Délai : ' + row.deadline : '';
            font(10,true);
            const deadlineWidth = context.measureText(deadline).width;
            const captions = wrap(label,deadline ? area - deadlineWidth - 14 : area,10,true);
            ensure(captions.length * 15 + 18);
            if (deadline) text(deadline,width-margin-deadlineWidth,y,10,true,'#24567c');
            for (const caption of captions) {
              text(caption,margin,y,10,true,ink);
              y += 15;
            }
            context.fillStyle = '#e3efe7';
            context.fillRect(margin,y-6,area,7);
            if (ratio > 0) {
              context.fillStyle = '#16835e';
              context.fillRect(margin,y-6,area * Math.min(1,ratio),7);
            }
            y += 18;
          }
          for (const reminder of reminders) lines(reminder,10,true,'#894506');
        }
        y += 8;
        rule(y-5);
        y += 16;
      }
    }
    ensure(report.nextActions.length ? 135 : 56);
    lines('Planning des actions de la semaine prochaine',14,true,green);
    lines(`${report.nextWeek}  ·  du ${report.nextPeriod}  ·  ${report.nextActions.length} action${report.nextActions.length > 1 ? 's' : ''}`,10,true,muted);
    if (report.nextActions.length) {
      const byPerimeter = new Map();
      for (const item of report.nextActions) {
        if (!byPerimeter.has(item.perimeter)) byPerimeter.set(item.perimeter, []);
        byPerimeter.get(item.perimeter).push([item.text,item.actor,item.subject,item.postponed
          ? {label:'Reportée',color:states.postponed[1],background:states.postponed[2]} : 'À faire']);
      }
      for (const [label, rows] of byPerimeter) {
        table(['Action','Responsable','Projet','État'],[190,108,124,area-422],rows,label);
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
