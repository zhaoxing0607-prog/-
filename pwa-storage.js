// Only business state uses this adapter. Supabase session handling is unchanged.
(() => {
  const isMobile = navigator.standalone === true ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    matchMedia('(max-width: 720px), (max-width: 960px) and (max-height: 520px) and (pointer: coarse)').matches;
  const memory = new Map();
  window.ToolManagerBusinessStorage = isMobile ? {
    volatile: true,
    get length() { return memory.size; },
    key(index) { return [...memory.keys()][index] ?? null; },
    getItem(key) { return memory.get(key) ?? null; },
    setItem(key, value) { memory.set(key, String(value)); },
    removeItem(key) { memory.delete(key); },
    clear() { memory.clear(); }
  } : localStorage;
})();
