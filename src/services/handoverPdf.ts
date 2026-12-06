import { jsPDF } from 'jspdf';
import type { HandoverReportData } from '../types/suraksha';

export function exportShiftHandoverPdf(report: HandoverReportData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 14;

  // Header band
  doc.setFillColor(16, 42, 67);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('SURAKSHA — ONE-PAGE SHIFT HANDOVER SUMMARY', 12, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Generated: ${new Date(report.generatedAt).toLocaleString('en-IN')} | Officer: ${report.generatedByName} (${report.generatedByRole})`,
    12,
    18
  );

  y = 30;
  if (report.isTraining) {
    doc.setFillColor(242, 140, 56);
    doc.rect(12, y - 4, pageWidth - 24, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('SIMULATION — NOT LIVE DATA (ISOLATED TRAINING DRILL)', 15, y + 1);
    y += 9;
  }

  // Section 1: Incident Context
  doc.setTextColor(16, 42, 67);
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('1. Active Incident & Official Warnings', 12, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (report.incident) {
    doc.text(
      `Location: ${report.incident.locationName} (${report.incident.districtName}, ${report.incident.stateName}) | Type: ${report.incident.disasterType} | Radius: ${report.incident.radiusKm} km`,
      12,
      y
    );
    y += 4.5;
    doc.text(
      `Coordinates: ${report.incident.lat.toFixed(4)}, ${report.incident.lng.toFixed(4)} | Active NDMA SACHET Alerts Matched: ${report.activeSachetAlertsCount}`,
      12,
      y
    );
  } else {
    doc.text(`National View (No specific incident selected) | Active NDMA SACHET Alerts: ${report.activeSachetAlertsCount}`, 12, y);
  }
  y += 7;

  // Section 2: Key Module Status Matrix
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('2. Healthcare Continuity & Response Snapshot', 12, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const rows = [
    `CareClock Continuity: Due Now = ${report.careClockSummary.dueNow} | Due Soon = ${report.careClockSummary.dueSoon} | Interrupted = ${report.careClockSummary.interrupted} | Completed = ${report.careClockSummary.completed}`,
    `Facilities & Corridors: Tracked = ${report.facilitySummary.totalOperationalTracked} | Constrained/Offline = ${report.facilitySummary.constrainedOrOffline} | Pending Check = ${report.facilitySummary.unverifiedImported} | Road Disruptions = ${report.roadDisruptionsCount ?? 0}`,
    `RescueTrack Queue: Open/Pending = ${report.rescueSummary.openRequests} | Dispatched/En Route = ${report.rescueSummary.dispatchedOrEnRoute} | Completed = ${report.rescueSummary.completed} | Available Units = ${report.rescueSummary.availableUnits}`,
    `FamilyLink Cases: Open = ${report.familyLinkSummary.openCases} | Pending Human Verification = ${report.familyLinkSummary.pendingHumanVerification} | Reunified = ${report.familyLinkSummary.reunified}`,
  ];
  for (const line of rows) {
    doc.text(line, 12, y);
    y += 5;
  }
  y += 3;

  // Section 3: Top Critical Risks
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('3. Top Critical Risks & Priority Queue', 12, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (report.topRisks.length === 0) {
    doc.text('No critical priority items queued in active scope.', 12, y);
    y += 5;
  } else {
    for (const risk of report.topRisks.slice(0, 6)) {
      const line = `#${risk.rank} [${risk.urgency.toUpperCase()}] ${risk.title} — ${risk.locationLabel} (${risk.reasons.slice(0, 2).join('; ')})`;
      const wrapped = doc.splitTextToSize(line, pageWidth - 24);
      doc.text(wrapped, 12, y);
      y += wrapped.length * 4 + 1;
    }
  }
  y += 3;

  // Section 4: Pending / Missing / Disconnected Data Warnings
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(180, 60, 40);
  doc.text('4. Pending Verification / Missing / Disconnected Data Warnings', 12, y);
  y += 5;
  doc.setTextColor(16, 42, 67);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (report.unverifiedOrMissingDataWarnings.length === 0) {
    doc.text('All configured feeds and hospital registries reporting normally.', 12, y);
    y += 5;
  } else {
    for (const w of report.unverifiedOrMissingDataWarnings.slice(0, 4)) {
      const wrapped = doc.splitTextToSize(`• ${w}`, pageWidth - 24);
      doc.text(wrapped, 12, y);
      y += wrapped.length * 4 + 1;
    }
  }
  y += 3;

  // Section 5: Immediate Next-Shift Actions
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('5. Immediate Actions for Incoming Shift', 12, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  for (const act of report.immediateNextShiftActions.slice(0, 5)) {
    const wrapped = doc.splitTextToSize(`-> ${act}`, pageWidth - 24);
    doc.text(wrapped, 12, y);
    y += wrapped.length * 4 + 1;
  }

  // Footer governance note
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'SURAKSHA Operational Continuity Handover — Excludes unnecessary patient PII. Always verify life-critical triage with 112 / 108 / DDMA.',
    12,
    doc.internal.pageSize.getHeight() - 10
  );

  const stamp = new Date(report.generatedAt).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  doc.save(`suraksha-shift-handover-${stamp}.pdf`);
}
