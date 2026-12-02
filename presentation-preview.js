(() => {
  const MAX_FILE = 50 * 1024 * 1024;
  const MAX_EXPANDED = 60 * 1024 * 1024;
  const SLIDE = /^ppt\/slides\/slide\d+\.xml$/i;
  const REL = /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/i;
  const MEDIA = /^ppt\/media\/[^/]+\.(png|jpe?g|gif|webp)$/i;
  const WORD_MEDIA = /^word\/media\/[^/]+\.(png|jpe?g|gif|webp)$/i;
  let library;
  const unzipLibrary = () => library ||= import('https://cdn.jsdelivr.net/npm/fflate@0.8.3/esm/browser.js').catch(error => {
    library = undefined;
    throw error;
  });
  const elements = (xml, name) => [...xml.getElementsByTagNameNS('*', name)];
  const relationshipId = (node, name) => [...node.attributes].find(attr => attr.localName === name && attr.namespaceURI?.endsWith('/relationships'))?.value;
  const relations = xml => new Map(elements(xml, 'Relationship')
    .filter(node => node.getAttribute('TargetMode') !== 'External')
    .map(node => [node.getAttribute('Id'), node.getAttribute('Target')]));
  const resolvePath = (base, target, allowed) => {
    if (!target) return null;
    try {
      const url = new URL(target, 'https://pptx.invalid/' + base);
      const path = decodeURIComponent(url.pathname.slice(1));
      return url.origin === 'https://pptx.invalid' && allowed.test(path) ? path : null;
    } catch { return null; }
  };
  const readOfficeArchive = async (url, include) => {
    const [zip, response] = await Promise.all([unzipLibrary(), fetch(url)]);
    if (!response.ok) throw new Error('Impossible de charger le document.');
    if (Number(response.headers.get('Content-Length')) > MAX_FILE) throw new Error('Document trop volumineux.');
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_FILE) throw new Error('Document trop volumineux.');
    let expanded = 0, count = 0;
    const entries = zip.unzipSync(new Uint8Array(buffer), {filter: ({name, originalSize}) => {
      if (!include(name)) return false;
      expanded += originalSize;
      if (expanded > MAX_EXPANDED || ++count > 1500 || originalSize > 15 * 1024 * 1024) throw new Error('Document trop volumineux pour l’aperçu.');
      return true;
    }});
    const parser = new DOMParser(), decoder = new TextDecoder();
    const read = path => Object.hasOwn(entries, path)
      ? parser.parseFromString(decoder.decode(entries[path]), 'application/xml')
      : parser.parseFromString('<empty/>', 'application/xml');
    return {entries, read};
  };
  const make = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const embeddedImage = (entries, path, alt) => {
    if (!path || !Object.hasOwn(entries, path)) return null;
    const extension = path.split('.').pop().toLowerCase();
    const image = make('img');
    const imageUrl = URL.createObjectURL(new Blob([entries[path]], {type:'image/' + (extension === 'jpg' ? 'jpeg' : extension)}));
    image.onload = image.onerror = () => URL.revokeObjectURL(imageUrl);
    image.src = imageUrl;
    image.alt = alt;
    return image;
  };
  const display = async (host, url) => {
    const {entries, read} = await readOfficeArchive(url, name =>
      SLIDE.test(name) || REL.test(name) || MEDIA.test(name) || name === 'ppt/presentation.xml' || name === 'ppt/_rels/presentation.xml.rels');
    if (!host.isConnected) return;
    const order = relations(read('ppt/_rels/presentation.xml.rels'));
    const slideIds = elements(read('ppt/presentation.xml'), 'sldId');
    const slides = slideIds.map(node => resolvePath('ppt/presentation.xml', order.get(relationshipId(node, 'id')), SLIDE)).filter(path => path && Object.hasOwn(entries, path));
    if (!slides.length) throw new Error('Aucune diapositive PPTX lisible.');

    const page = make('article');
    const picker = make('select');
    picker.setAttribute('aria-label', 'Diapositive');
    slides.forEach((_, i) => {
      const option = make('option', 'Diapositive ' + (i + 1) + ' / ' + slides.length);
      option.value = String(i);
      picker.appendChild(option);
    });
    const render = i => {
      const path = slides[i], xml = read(path);
      const slideRelations = relations(read(path.replace('/slides/', '/slides/_rels/') + '.rels'));
      const content = [];
      const tree = elements(xml, 'spTree')[0];
      if (tree) for (const shape of tree.children) {
        for (const p of elements(shape, 'p')) {
          const text = elements(p, 't').map(run => run.textContent).join('');
          if (text.trim()) content.push(make('p', text));
        }
        const imagePaths = new Set(elements(shape, 'blip').map(blip => resolvePath(path, slideRelations.get(relationshipId(blip, 'embed')), MEDIA)));
        for (const imagePath of imagePaths) {
          const image = embeddedImage(entries, imagePath, 'Image de la diapositive ' + (i + 1));
          if (image) content.push(image);
        }
      }
      page.replaceChildren(...(content.length ? content : [make('p', 'Aucun texte ou image compatible sur cette diapositive.')]));
    };
    picker.addEventListener('change', () => render(Number(picker.value)));
    host.replaceChildren(make('p', 'Aperçu simplifié : texte et images, sans mise en page ni animations.'), picker, page);
    render(0);
  };
  const displayWord = async (host, url) => {
    const path = 'word/document.xml';
    const relationPath = 'word/_rels/document.xml.rels';
    const {entries, read} = await readOfficeArchive(url, name => name === path || name === relationPath || WORD_MEDIA.test(name));
    if (!host.isConnected) return;
    const body = elements(read(path), 'body')[0];
    if (!body) throw new Error('Aucun contenu Word lisible.');
    const targets = relations(read(relationPath));
    const paragraph = source => {
      const node = make('p');
      for (const part of source.querySelectorAll('*')) {
        switch (part.localName) {
          case 't': node.append(part.textContent); break;
          case 'tab': node.append('\t'); break;
          case 'br': node.append(make('br')); break;
          case 'blip': {
            const imagePath = resolvePath(path, targets.get(relationshipId(part, 'embed')), WORD_MEDIA);
            const image = embeddedImage(entries, imagePath, 'Image du document');
            if (image) node.append(image);
            break;
          }
        }
      }
      return node;
    };
    const table = source => {
      const node = make('table');
      for (const row of source.children) {
        if (row.localName !== 'tr') continue;
        const outputRow = node.insertRow();
        for (const cell of row.children) {
          if (cell.localName !== 'tc') continue;
          const paragraphs = [...cell.children].filter(child => child.localName === 'p').map(paragraph);
          outputRow.insertCell().append(...paragraphs);
        }
      }
      return node;
    };
    const page = make('article');
    for (const block of body.children) {
      if (block.localName === 'p') page.append(paragraph(block));
      if (block.localName === 'tbl') page.append(table(block));
    }
    if (!page.textContent.trim() && !page.querySelector('img')) throw new Error('Aucun texte ou image compatible dans ce document.');
    host.replaceChildren(make('p', 'Aperçu simplifié du document Word.'), page);
  };
  window.ToolPresentationPreview = {display, displayWord};
})();
