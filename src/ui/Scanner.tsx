import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

type Det = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }; type DetClass = { new (o: { formats: string[] }): Det; getSupportedFormats: () => Promise<string[]> };
/** Kameraskannar. Android brukar den innebygde lesaren; iPhone får ein som følgjer med appen og blir henta først når ho trengst. Biletet forlèt aldri telefonen. */
export function Scanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const { t } = useI18n(); const vid = useRef<HTMLVideoElement>(null); const [bad, setBad] = useState(''); const cb = useRef(onCode); cb.current = onCode;
  useEffect(() => {
    let on = true, stream: MediaStream | null = null, stop = () => {}; const hit = (c: string) => { if (!on) return; on = false; try { navigator.vibrate?.(60); } catch { /* */ } cb.current(c); };
    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); } catch { if (on) setBad(t('Får ikkje bruke kameraet. Gi appen løyve til kamera, eller søk etter vara i staden.', 'Får ikke bruke kameraet. Gi appen tillatelse til kamera, eller søk etter varen i stedet.', 'Cannot use the camera. Allow camera access, or search for the item instead.')); return; }
      if (!on || !vid.current) { stream.getTracks().forEach((x) => x.stop()); return; } const v = vid.current; v.srcObject = stream; try { await v.play(); } catch { /* */ }
      const BD = (window as unknown as { BarcodeDetector?: DetClass }).BarcodeDetector;
      try { const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128']; const sup = BD ? await BD.getSupportedFormats() : []; const use = want.filter((f) => sup.includes(f)); if (BD && use.length) { const d = new BD({ formats: use }); const tick = async () => { if (!on) return; try { const r = await d.detect(v); if (r.length) return hit(r[0].rawValue); } catch { /* */ } setTimeout(tick, 110); }; tick(); return; } } catch { /* prøv den andre */ }
      try { const { BrowserMultiFormatOneDReader } = await import('@zxing/browser'); if (!on) return; const c = await new BrowserMultiFormatOneDReader().decodeFromVideoElement(v, (r) => { if (r) hit(r.getText()); }); stop = () => c.stop(); if (!on) stop(); } catch { if (on) setBad(t('Skannaren kunne ikkje starte. Søk etter vara i staden.', 'Skanneren kunne ikke starte. Søk etter varen i stedet.', 'The scanner could not start. Search for the item instead.')); }
    })();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', key); const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { on = false; stop(); stream?.getTracks().forEach((x) => x.stop()); removeEventListener('keydown', key); document.body.style.overflow = o; };
  }, []); // eslint-disable-line
  return createPortal(<div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-white" role="dialog" aria-modal="true" aria-label={t('Skann strekkode', 'Skann strekkode', 'Scan barcode')}>
    <video ref={vid} playsInline muted className="absolute inset-0 h-full w-full object-cover" />{!bad && <div className="relative h-44 w-[82%] max-w-sm rounded-3xl border-[3px] border-white" style={{ boxShadow: '0 0 0 200vmax rgba(0,0,0,.5)' }} />}
    <p className="relative mt-6 max-w-xs px-6 text-center text-[1.0625rem] font-medium">{bad || t('Hald strekkoden inni ramma', 'Hold strekkoden inni rammen', 'Hold the barcode inside the frame')}</p>
    <button className="press absolute right-4 grid h-12 w-12 place-items-center rounded-full bg-white/20" style={{ top: 'calc(14px + env(safe-area-inset-top, 0px))' }} aria-label={t('Lukk', 'Lukk', 'Close')} onClick={onClose}><X size={24} /></button></div>, document.body);
}
