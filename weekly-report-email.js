(() => {
  const encoder = new TextEncoder();
  const crlf = '\r\n';
  const attachmentLimit = 18 * 1024 * 1024;
  const validAddress = value => /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(value) && value.length <= 254;
  const safeFilename = value => String(value).normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-zA-Z0-9_.-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 100) || 'document';

  function base64(bytes) {
    let result = '';
    // Multiples of three prevent padding in the middle; 57 bytes yield 76 MIME characters.
    for (let offset = 0; offset < bytes.length; offset += 57) {
      result += btoa(String.fromCharCode(...bytes.subarray(offset, offset + 57))) + crlf;
    }
    return result;
  }

  function subjectHeader(subject) {
    const words = [];
    let current = '';
    for (const character of subject.replace(/[\r\n]/g, ' ')) {
      if (encoder.encode(current + character).length > 42) {
        words.push(current);
        current = '';
      }
      current += character;
    }
    if (current) words.push(current);
    return words.map(word => `=?UTF-8?B?${base64(encoder.encode(word)).trim()}?=`).join(crlf + ' ');
  }

  async function build({from, recipients, subject, body, attachments}) {
    if (!validAddress(from) || !recipients.length || recipients.some(email => !validAddress(email))) {
      throw new Error('Vérifiez les adresses de l’expéditeur et des destinataires.');
    }
    if (attachments.reduce((total, file) => total + file.size, 0) > attachmentLimit) {
      throw new Error('Les pièces jointes ne doivent pas dépasser 18 Mo au total.');
    }
    const boundary = `expedit-${Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')}`;
    const parts = [[
      'X-Unsent: 1', `From: ${from}`, `To: ${recipients.join(',' + crlf + ' ')}`, `Subject: ${subjectHeader(subject)}`,
      'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
      base64(encoder.encode(body.replace(/\r?\n/g, crlf)))
    ].join(crlf)];
    for (const file of attachments) {
      const filename = safeFilename(file.name);
      parts.push([
        `--${boundary}`, `Content-Type: ${file.type === 'application/pdf' ? 'application/pdf' : 'application/octet-stream'}`,
        `Content-Disposition: attachment; filename="${filename}"`, 'Content-Transfer-Encoding: base64', '',
        base64(new Uint8Array(await file.arrayBuffer()))
      ].join(crlf));
    }
    parts.push(`--${boundary}--${crlf}`);
    return new Blob(parts, {type:'message/rfc822'});
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeFilename(name)}.eml`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  window.WeeklyReportEmail = {build, download, safeFilename, validAddress};
})();
