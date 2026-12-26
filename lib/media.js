// The kinds of file the site keeps. The type is decided by the first bytes, never by the name.
import { Halt } from './halt.js';
export const MEDIA = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf' };
export const mediaName = /^[a-f0-9]{32}\.(jpg|png|webp|mp4|webm|pdf)$/;
export const LIMITS = { video: 700 * 2 ** 20, image: 15 * 2 ** 20, pdf: 15 * 2 ** 20 };
export const tooBig = kind => kind === 'video' ? 'Keep videos under 700 MB.' : kind === 'pdf' ? 'Keep the PDF under 15 MB.' : 'Keep images under 15 MB.';
const sniff = b => {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 10) === 'qt' ? 'mov' : 'mp4';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
};
export function judge(head, kind) {
  const ext = head.length >= 12 ? sniff(head) : null;
  if (ext === 'mov') throw new Halt(400, 'This is a .mov file. Export it as an MP4 (H.264) and upload that.');
  if (!(kind === 'video' ? ['mp4', 'webm'] : kind === 'pdf' ? ['pdf'] : ['jpg', 'png', 'webp']).includes(ext)) throw new Halt(400, kind === 'video' ? 'Upload an MP4 or WebM video.' : kind === 'pdf' ? 'Upload a PDF.' : 'Upload a JPG, PNG or WebP image.');
  return ext;
}
// Which bytes a video player asked for. null means the whole file, false means there is nothing there.
export function range(header, size) {
  const x = String(header || '').match(/^bytes=(\d*)-(\d*)$/); if (!x || (!x[1] && !x[2])) return null;
  let start, end = size - 1;
  if (x[1]) { start = +x[1]; if (x[2]) end = Math.min(end, +x[2]); } else start = Math.max(0, size - +x[2]);
  return start > end || start >= size ? false : { start, end };
}
