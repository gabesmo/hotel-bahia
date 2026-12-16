import PDFDocument from 'pdfkit';
import { type Account, formatCop } from './account.js';

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  CHECKED_IN: 'En curso',
  COMPLETED: 'Finalizada',
  CANCELLED: 'Cancelada',
};

const SEA = '#0b3a53';
const MUTED = '#5f6b76';

/** Genera la cuenta de la estadía en PDF (RF-06). Las fuentes estándar de PDF cubren tildes y eñes. */
export function renderAccountPdf(account: Account): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'LETTER', margin: 50, info: { Title: `Cuenta ${account.reservation.code}`, Author: 'Hotel Bahía' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const r = account.reservation;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;

  doc.fillColor(SEA).font('Helvetica-Bold').fontSize(20).text('Hotel Bahía');
  doc.fillColor(MUTED).font('Helvetica').fontSize(10).text('Cuenta de la estadía');
  doc.moveDown(1.2);

  const info: [string, string][] = [
    ['Reserva', `${r.code} · ${STATUS_LABEL[r.status] ?? r.status}`],
    ['Huésped', r.guest ? `${r.guest.name} (${r.guest.email})` : '-'],
    ['Habitación', r.room ? `${r.room.number}${r.room.type ? ` · ${r.room.type.name}` : ''}` : '-'],
    ['Fechas', `${r.checkIn} a ${r.checkOut} · ${r.nights} ${r.nights === 1 ? 'noche' : 'noches'} · ${r.guests} ${r.guests === 1 ? 'huésped' : 'huéspedes'}`],
    ['Emitida', new Date(account.issuedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })],
  ];
  for (const [label, value] of info) {
    const y = doc.y;
    doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(label, left, y, { width: 90 });
    doc.fillColor('#1d2730').text(value, left + 95, y, { width: width - 95 });
    doc.moveDown(0.3);
  }

  // Tabla de conceptos
  const cols = { description: left, quantity: left + width - 230, unit: left + width - 170, amount: left + width - 80 };
  const header = (y: number) => {
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(9);
    doc.text('CONCEPTO', cols.description, y);
    doc.text('CANT.', cols.quantity, y, { width: 50, align: 'right' });
    doc.text('VALOR UNIT.', cols.unit, y, { width: 80, align: 'right' });
    doc.text('TOTAL', cols.amount, y, { width: 80, align: 'right' });
    doc.moveTo(left, y + 14).lineTo(left + width, y + 14).strokeColor('#e2ddd4').stroke();
  };
  doc.moveDown(1.2);
  header(doc.y);
  let y = doc.y + 22;
  doc.font('Helvetica').fontSize(10).fillColor('#1d2730');
  for (const line of account.lines) {
    if (y > doc.page.height - 140) {
      doc.addPage();
      header(doc.page.margins.top);
      y = doc.page.margins.top + 22;
      doc.font('Helvetica').fontSize(10).fillColor('#1d2730');
    }
    const height = doc.heightOfString(line.description, { width: cols.quantity - left - 10 });
    doc.text(line.description, cols.description, y, { width: cols.quantity - left - 10 });
    doc.text(String(line.quantity), cols.quantity, y, { width: 50, align: 'right' });
    doc.text(formatCop(line.unitPrice), cols.unit, y, { width: 80, align: 'right' });
    doc.text(formatCop(line.amount), cols.amount, y, { width: 80, align: 'right' });
    y += Math.max(height, 12) + 8;
  }
  doc.moveTo(left, y).lineTo(left + width, y).strokeColor('#e2ddd4').stroke();
  y += 10;

  const totals: [string, number, boolean][] = [
    ['Hospedaje', account.lodgingAmount, false],
    ['Consumos', account.chargesAmount, false],
    ['Total', account.total, true],
  ];
  for (const [label, value, strong] of totals) {
    doc.font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 12 : 10).fillColor(strong ? SEA : '#1d2730');
    doc.text(label, cols.unit - 60, y, { width: 140, align: 'right' });
    doc.text(formatCop(value), cols.amount, y, { width: 80, align: 'right' });
    y += strong ? 20 : 16;
  }

  if (account.roomChanges.length > 0) {
    doc.font('Helvetica-Bold').fontSize(10).fillColor(SEA).text('Cambios de habitación', left, y + 16);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    for (const change of account.roomChanges) {
      const when = new Date(change.changedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' });
      doc.text(`${when}: ${change.fromRoom} a ${change.toRoom}${change.reason ? ` (${change.reason})` : ''}`, left);
    }
  }

  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text('Valores en pesos colombianos. Documento generado por el sistema de gestión del Hotel Bahía.', left, doc.page.height - 70, { width, align: 'center' });
  doc.end();
  return done;
}
