import { jsPDF } from 'jspdf';
import type { SituationReportPayload } from '../types/suraksha';

const DATE_RANGE_LABELS: Record<SituationReportPayload['dateRange'], string> = {
  all: 'All Recorded',
  '24h': 'Last 24 Hours',
  '7d': 'Last 7 Days',
};

function sanitizeReportText(input: string | null | undefined): string {
  if (!input) return '';
  // Redact phone-like sequences so citizen/contact digits are never exported
  return input
    .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, '[REDACTED]')
    .replace(/\b\d{10,12}\b/g, '[REDACTED]');
}

function fmtIso(iso: string | null | undefined): string {
  if (!iso) return 'Not reported';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return new Date(t).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildShareableSituationText(report: SituationReportPayload): string {
  const lines: string[] = [];
  lines.push('SURAKSHA — INCIDENT SITUATION REPORT');
  lines.push(`Scope: ${sanitizeReportText(report.scope.locationLabel)}${report.scope.isTraining ? ' [TRAINING DRILL]' : ''}`);
  lines.push(`Reporting Period: ${DATE_RANGE_LABELS[report.dateRange]}`);
  lines.push(`Last Updated: ${fmtIso(report.generatedAt)}`);
  lines.push('');
  lines.push('KEY SUMMARY INDICATORS');
  lines.push(
    `- Road Disruptions: ${report.kpis.roadDisruptions.confirmed} confirmed/partial · ${report.kpis.roadDisruptions.reportedUnverified} reported/unverified · ${report.kpis.roadDisruptions.cleared} cleared`
  );
  lines.push(
    `- Rescue Progress: ${report.kpis.rescueProgress.total} total · ${report.kpis.rescueProgress.submitted} submitted · ${report.kpis.rescueProgress.assigned} assigned · ${report.kpis.rescueProgress.enRoute} en route · ${report.kpis.rescueProgress.arrived} arrived · ${report.kpis.rescueProgress.completed} completed`
  );
  lines.push(
    `- FamilyLink & Welfare: ${report.kpis.familyLink.total} total · ${report.kpis.familyLink.received + report.kpis.familyLink.awaiting} awaiting · ${report.kpis.familyLink.matched} match found · ${report.kpis.familyLink.contacted} contact established · ${report.kpis.familyLink.resolved} resolved`
  );
  lines.push(
    `- Active Official Hazards: ${report.kpis.activeOfficialHazards.sachetMatched} SACHET alerts · ${report.kpis.activeOfficialHazards.imdWarnings} IMD warnings · ${report.kpis.activeOfficialHazards.recentEarthquakes} recorded seismic events`
  );
  lines.push('');
  lines.push('EXECUTIVE BRIEF & FINDINGS');
  lines.push(`- Current Situation: ${sanitizeReportText(report.brief.currentSituation)}`);
  lines.push(`- Road Impact: ${sanitizeReportText(report.brief.confirmedRoadDisruptions)}`);
  lines.push(`- Rescue Progress: ${sanitizeReportText(report.brief.rescueProgressSummary)}`);
  lines.push(`- Pending Requests: ${sanitizeReportText(report.brief.pendingEmergencyRequests)}`);
  lines.push(`- FamilyLink Queue: ${sanitizeReportText(report.brief.familyRequestsAwaiting)}`);
  lines.push(`- Hazard Outlook: ${sanitizeReportText(report.brief.activeHazardWarnings)}`);

  if (report.roadImpact.disruptions.length > 0) {
    lines.push('');
    lines.push('ROAD & CORRIDOR STATUS (TOP RECORDS)');
    for (const rd of report.roadImpact.disruptions.slice(0, 6)) {
      lines.push(
        `- ${sanitizeReportText(rd.roadName)} (${sanitizeReportText(rd.districtName)}): ${rd.verificationStatus} · ${sanitizeReportText(rd.segmentLabel)} · Updated ${fmtIso(rd.updatedAt)}`
      );
    }
  }

  lines.push('');
  lines.push('HAZARD OUTLOOK');
  lines.push(
    `- Flood Indicator (${report.hazardOutlook.flood.riskStatus.basis}): ${report.hazardOutlook.flood.riskStatus.label}`
  );
  if (report.hazardOutlook.flood.forecastValidityWindow) {
    lines.push(`- Forecast Validity: ${report.hazardOutlook.flood.forecastValidityWindow}`);
  }
  lines.push(`- Seismic Notice: ${report.hazardOutlook.earthquake.predictionDisclaimer}`);

  lines.push('');
  lines.push('RECOMMENDED OPERATIONAL PRIORITIES');
  report.brief.recommendedPriorities.forEach((p, idx) => {
    lines.push(`${idx + 1}. ${sanitizeReportText(p)}`);
  });

  lines.push('');
  lines.push('Privacy Note: Private citizen phone numbers and sensitive personal identifiers are strictly excluded.');
  return lines.join('\n');
}

export function exportSituationReportPdf(report: SituationReportPayload): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 14) {
      doc.addPage();
      y = 14;
    }
  };

  const addSectionHeading = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(244, 247, 250);
    doc.rect(margin, y - 4, contentWidth, 7, 'F');
    doc.setTextColor(8, 126, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(title, margin + 2, y + 1);
    y += 7;
    doc.setTextColor(16, 42, 67);
  };

  const addWrappedLine = (text: string, fontSize = 8.8, indent = 0) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    const wrapped = doc.splitTextToSize(sanitizeReportText(text), contentWidth - indent);
    ensureSpace(wrapped.length * 4.2 + 2);
    doc.text(wrapped, margin + indent, y);
    y += wrapped.length * 4.2 + 1.5;
  };

  // Top Header Band
  doc.setFillColor(16, 42, 67);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SURAKSHA — INCIDENT SITUATION REPORT', margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Scope: ${sanitizeReportText(report.scope.locationLabel)}  |  Period: ${DATE_RANGE_LABELS[report.dateRange]}  |  Updated: ${fmtIso(report.generatedAt)}`,
    margin,
    18.5
  );

  y = 33;
  if (report.scope.isTraining) {
    doc.setFillColor(242, 140, 56);
    doc.rect(margin, y - 4, contentWidth, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text('ISOLATED TRAINING DRILL — NOT LIVE OPERATIONAL DATA', margin + 3, y + 1);
    y += 9;
    doc.setTextColor(16, 42, 67);
  }

  // 1. Key Summary Indicators
  addSectionHeading('1. Executive Summary Indicators');
  addWrappedLine(
    `Road Disruptions: ${report.kpis.roadDisruptions.total} total (${report.kpis.roadDisruptions.confirmed} confirmed/partial, ${report.kpis.roadDisruptions.reportedUnverified} reported/unverified, ${report.kpis.roadDisruptions.cleared} cleared)`
  );
  addWrappedLine(
    `Rescue Progress: ${report.kpis.rescueProgress.total} total (${report.kpis.rescueProgress.submitted} submitted, ${report.kpis.rescueProgress.assigned} assigned, ${report.kpis.rescueProgress.enRoute} en route, ${report.kpis.rescueProgress.arrived} arrived, ${report.kpis.rescueProgress.completed} completed)`
  );
  addWrappedLine(
    `FamilyLink & Welfare: ${report.kpis.familyLink.total} total (${report.kpis.familyLink.received} received, ${report.kpis.familyLink.awaiting} awaiting, ${report.kpis.familyLink.matched} match found, ${report.kpis.familyLink.contacted} contact established, ${report.kpis.familyLink.resolved} resolved)`
  );
  addWrappedLine(
    `Active Official Hazards: ${report.kpis.activeOfficialHazards.total} items (${report.kpis.activeOfficialHazards.sachetMatched} SACHET alerts, ${report.kpis.activeOfficialHazards.imdWarnings} IMD warnings, ${report.kpis.activeOfficialHazards.recentEarthquakes} USGS/synced seismic observations)`
  );

  // 2. Road & Corridor Impact
  addSectionHeading('2. Road & Corridor Impact');
  if (report.roadImpact.disruptions.length === 0) {
    addWrappedLine('No road disruptions recorded in the selected scope and period.');
  } else {
    for (const rd of report.roadImpact.disruptions.slice(0, 12)) {
      addWrappedLine(
        `• ${rd.roadName} (${rd.districtName}) — ${rd.verificationStatus} · ${rd.obstructionType} · Corridor: ${rd.segmentLabel} · Updated ${fmtIso(rd.updatedAt)}`,
        8.4,
        1
      );
    }
  }

  // 3. Rescue Operations
  addSectionHeading('3. Rescue Operations Progress');
  if (report.rescueOperations.restrictedForCitizen) {
    addWrappedLine(
      `Citizen privacy view active: individual request records are restricted to authorised staff. Aggregate totals: ${report.kpis.rescueProgress.total} request(s) in scope.`
    );
  } else if (report.rescueOperations.requests.length === 0) {
    addWrappedLine('No rescue requests logged in the selected scope and period.');
  } else {
    for (const req of report.rescueOperations.requests.slice(0, 15)) {
      const unitInfo = req.assignedUnitCallSign ? `Unit ${req.assignedUnitCallSign}` : 'Awaiting unit';
      const gpsInfo = req.unitGpsAuthorised && req.unitLastLocationAt ? `GPS ${fmtIso(req.unitLastLocationAt)}` : 'No live GPS';
      addWrappedLine(
        `• ${req.referenceCode} [${req.urgency.toUpperCase()}] ${req.category} — ${req.zoneName}, ${req.district} · ${req.arrivalLabel} (${unitInfo} · ${gpsInfo})`,
        8.4,
        1
      );
    }
  }

  // 4. Hazard Outlook — Flood & Earthquake
  addSectionHeading('4. Hazard Outlook — Flood & Earthquake');
  addWrappedLine(
    `Flood Status (${report.hazardOutlook.flood.riskStatus.basis}): ${report.hazardOutlook.flood.riskStatus.label} — ${report.hazardOutlook.flood.riskStatus.explanation}`
  );
  if (report.hazardOutlook.flood.forecastValidityWindow) {
    addWrappedLine(`Weather Forecast Validity: ${report.hazardOutlook.flood.forecastValidityWindow}`);
  }
  if (report.hazardOutlook.flood.cwcStationTrends.length > 0) {
    const topCwc = report.hazardOutlook.flood.cwcStationTrends.slice(0, 4);
    for (const st of topCwc) {
      addWrappedLine(
        `• CWC Gauge ${st.station} (${st.river || st.district}): ${st.latestWaterLevelM != null ? `${st.latestWaterLevelM} m` : 'N/A'} · Trend: ${st.trend.replace(/_/g, ' ')} · Observed ${fmtIso(st.latestObservedAt)}`,
        8.3,
        1
      );
    }
  }
  addWrappedLine(
    `Earthquake Monitoring: ${report.hazardOutlook.earthquake.recentEvents.length} recent recorded seismic event(s). ${report.hazardOutlook.earthquake.predictionDisclaimer}`
  );
  for (const eq of report.hazardOutlook.earthquake.recentEvents.slice(0, 6)) {
    addWrappedLine(
      `• M${eq.magnitude ?? '?'} ${eq.epicentre} · Depth ${eq.depthKm != null ? `${eq.depthKm} km` : 'Not reported'}${eq.distanceKm != null ? ` · ${eq.distanceKm} km away` : ''} · ${fmtIso(eq.observedAt)}`,
      8.3,
      1
    );
  }

  // 5. FamilyLink & Welfare Summary
  addSectionHeading('5. FamilyLink & Welfare Requests');
  if (report.familyWelfare.restrictedForCitizen) {
    addWrappedLine(
      `Citizen privacy view active: individual welfare cases are restricted to authorised staff. Aggregate count: ${report.kpis.familyLink.total} case(s) in scope.`
    );
  } else if (report.familyWelfare.cases.length === 0) {
    addWrappedLine('No FamilyLink or welfare requests recorded in the selected scope and period.');
  } else {
    for (const c of report.familyWelfare.cases.slice(0, 12)) {
      addWrappedLine(
        `• ${c.trackingCode} (${c.requestType}) — ${c.locationLabel}, ${c.district} · Stage: ${c.stage} · Updated ${fmtIso(c.updatedAt)}`,
        8.4,
        1
      );
    }
  }

  // 6. Situation Summary & Recommended Actions
  addSectionHeading('6. Situation Brief & Operational Priorities');
  addWrappedLine(`Current Situation: ${report.brief.currentSituation}`);
  addWrappedLine(`Pending Requests: ${report.brief.pendingEmergencyRequests}`);
  addWrappedLine(`FamilyLink Status: ${report.brief.familyRequestsAwaiting}`);
  addWrappedLine(`Hazard Warnings: ${report.brief.activeHazardWarnings}`);
  report.brief.recommendedPriorities.forEach((p, idx) => {
    addWrappedLine(`${idx + 1}. ${p}`, 8.6, 2);
  });

  // Footer
  ensureSpace(10);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'SURAKSHA Incident Situation Report — Excludes private citizen phone numbers & personal identifiers. Verify live field alerts before critical transfers.',
    margin,
    pageHeight - 8
  );

  const safeSlug = report.scope.locationLabel.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  doc.save(`suraksha-situation-report-${safeSlug || 'india'}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
