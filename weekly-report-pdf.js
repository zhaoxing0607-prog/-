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

  async function build(report, loadPhoto) {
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
      text(report.week, margin, 90, 13, true, green);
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
    function lines(value, size, bold = false, color = ink, indent = 0) {
      font(size, bold);
      const available = width - margin * 2 - indent;
      const step = size + 5;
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
      for (const line of output) {
        ensure(step);
        text(line, margin + indent, y, size, bold, color);
        y += step;
      }
    }
    async function photo(attachment) {
      const bitmap = await loadPhoto(attachment).catch(() => null);
      if (!bitmap || !bitmap.width || !bitmap.height) {
        lines(`Image indisponible (${attachment.name || 'photo'})`, 9, false, muted, 12);
        return;
      }
      try {
        const ratio = Math.min(300 / bitmap.width, 168 / bitmap.height, 1);
        const imageHeight = bitmap.height * ratio;
        ensure(imageHeight + 22);
        context.drawImage(bitmap, margin + 12, y, bitmap.width * ratio, imageHeight);
        y += imageHeight + 14;
        if (attachment.name) lines(attachment.name, 9, false, muted, 12);
      } finally { bitmap.close?.(); }
    }

    newPage();
    for (const group of report.groups) {
      ensure(78);
      y += 7;
      lines(group.label, 17, true, green);
      rule(y - 9);
      y += 4;
      if (!group.meetings.length) lines('Aucun compte rendu enregistré pour cette semaine.', 10, false, muted);
      for (const meeting of group.meetings) {
        ensure(85);
        lines(meeting.subject, 14, true);
        lines(`Réunion du ${meeting.date}`, 10, true, green);
        lines(`Participants : ${meeting.attendees.join(', ') || 'Non renseignés'}`, 10, false, muted);
        y += 4;
        if (!meeting.problems.length) lines('Aucun problème renseigné.', 10, false, muted);
        for (const [index, problem] of meeting.problems.entries()) {
          ensure(58);
          lines(`Problème ${index + 1} · ${problem.title || 'Sans intitulé'}`, 11, true);
          for (const field of problem.fields) {
            if (!field.value && !field.photos.length) continue;
            ensure(field.value ? 32 : 208);
            lines(field.label, 9, true, green, 12);
            if (field.value) lines(field.value, 10, false, ink, 12);
            for (const attachment of field.photos) await photo(attachment);
          }
          y += 7;
        }
        y += 9;
      }
    }
    sealPage();
    return encodePdf(pages);
  }

  async function download(report, photoUrl) {
    const pdf = await build(report, async attachment => {
      const url = await photoUrl(attachment.path);
      if (!url) return null;
      const response = await fetch(url);
      if (!response.ok) return null;
      return createImageBitmap(await response.blob());
    });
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
