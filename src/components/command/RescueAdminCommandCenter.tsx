import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Ambulance,
  Bell,
  CheckCircle2,
  Clock,
  Compass,
  FileDown,
  FileText,
  Home,
  Hospital,
  Languages,
  LogOut,
  MapPin,
  Moon,
  PhoneCall,
  Plus,
  RefreshCw,
  Route,
  ShieldAlert,
  Sun,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ALL_INDIAN_STATES,
  getDistrictsForState,
  isValidIndiaCoordinate,
} from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatLocalizedNumber,
  translateRescueCategory,
  translateRescueStatus,
  translateRescueUnitStatus,
  translateRoadObstruction,
  translateRoadVerification,
  translateUrgency,
} from '../../i18n/translations';
import { exportShiftHandoverPdf } from '../../services/handoverPdf';
import {
  createRoadDisruption,
  fetchCommandCenterOverview,
  fetchRoadAwareAssistance,
  fetchShiftHandoverReport,
  requestFacilityCapacityUpdate,
  transitionRescueRequest,
  updateRoadDisruptionStatus,
} from '../../services/surakshaApi';
import type {
  CommandCenterOverviewPayload,
  HandoverReportData,
  RequestStatus,
  RescueRequest,
  RescueUnit,
  RoadAwareAssistancePayload,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadDisruptionVerificationStatus,
  StaffUser,
} from '../../types/suraksha';
import { getFacilityCapacityFreshness } from '../../utils/capacityReadiness';
import { CenteredModal } from '../ui/CenteredModal';
import { DistrictDataReadiness } from '../ui/DistrictDataReadiness';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { DashboardSkeleton, ErrorState } from '../ui/StateViews';
import { SurakshaLogo } from '../ui/SurakshaLogo';

interface RescueAdminCommandCenterProps {
  user: StaffUser;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => Promise<void>;
  onBackToLanding?: () => void;
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  trainingIncidentId?: string | null;
  topBanner?: React.ReactNode;
}

type RoadObstructionOption = RoadDisruption['obstructionType'];

interface PendingConfirmationAction {
  kind: 'dispatch' | 'road_status';
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'teal' | 'red' | 'orange' | 'slate';
  onConfirm: () => Promise<void>;
}

const INDIA_CENTER = { lat: 22.5937, lng: 78.9629 };

function roadLineStyle(
  road: RoadDisruption,
  tr: (enText: string, hiText: string) => string
): {
  color: string;
  label: string;
  dashed: boolean;
  badgeTextClass: string;
} {
  if (road.verificationStatus === 'Reopened') {
    return {
      color: '#64748B',
      label: tr('Cleared', 'साफ़ / खुला'),
      dashed: false,
      badgeTextClass: 'text-white',
    };
  }
  if (road.verificationStatus === 'Confirmed blocked') {
    return {
      color: '#D94B4B',
      label: tr('Confirmed Blocked', 'पुष्ट अवरुद्ध'),
      dashed: false,
      badgeTextClass: 'text-white',
    };
  }
  if (
    road.verificationStatus === 'Reported — awaiting verification' ||
    road.verificationStatus === 'Reported blocked' ||
    road.verificationStatus === 'Under verification' ||
    road.verificationStatus === 'Unknown' ||
    road.severity === 'caution'
  ) {
    return {
      color: '#EAB308',
      label: tr('Caution / Unverified', 'सावधानी / असत्यापित'),
      dashed: true,
      badgeTextClass: 'text-[#102A43]',
    };
  }
  return {
    color: '#F28C38',
    label: tr('Partially Open', 'आंशिक खुला'),
    dashed: true,
    badgeTextClass: 'text-white',
  };
}

function requestStatusBadge(status: RequestStatus): string {
  if (status === 'completed') return 'bg-[#26966F]/12 text-[#1E7A5A] dark:text-[#6EE7B7] border-[#26966F]/30';
  if (status === 'rejected') return 'bg-slate-200 dark:bg-[#173B57] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-[#234B6E]';
  if (status === 'submitted') return 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30';
  if (status === 'verified' || status === 'unit_assigned') return 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30';
  return 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#5EEAD4] border-[#087E8B]/30';
}

function requestSortWeight(req: RescueRequest): number {
  const statusRank =
    req.status === 'submitted'
      ? 0
      : req.status === 'verified'
        ? 1
        : ['unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(req.status)
          ? 2
          : 3;
  const urgencyRank =
    req.urgency === 'critical' ? 0 : req.urgency === 'high' ? 1 : 2;
  return statusRank * 10 + urgencyRank;
}

function CommandPolyline({
  path,
  color,
  dashed = false,
  weight = 5,
  zIndex = 30,
  onClick,
}: {
  path: Array<{ lat: number; lng: number }>;
  color: string;
  dashed?: boolean;
  weight?: number;
  zIndex?: number;
  onClick?: () => void;
}) {
  const map = useMap();
  const onClickRef = useRef(onClick);
  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  useEffect(() => {
    if (!map || path.length < 2 || typeof google === 'undefined') return;
    const line = new google.maps.Polyline({
      map,
      path,
      strokeColor: color,
      strokeOpacity: dashed ? 0 : 0.92,
      strokeWeight: weight,
      icons: dashed
        ? [
            {
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.92, scale: 3.2 },
              offset: '0',
              repeat: '14px',
            },
          ]
        : undefined,
      zIndex,
    });
    const listener = line.addListener('click', () => onClickRef.current?.());
    return () => {
      listener.remove();
      line.setMap(null);
    };
  }, [map, path, color, dashed, weight, zIndex]);
  return null;
}

function CommandMapAutoResize() {
  const map = useMap();
  useEffect(() => {
    if (!map || typeof google === 'undefined') return;
    const div = map.getDiv?.();
    if (!div || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        google.maps.event.trigger(map, 'resize');
      });
    });
    ro.observe(div);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [map]);
  return null;
}

function CommandMapFocusController({
  points,
}: {
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || points.length === 0 || typeof google === 'undefined') return;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(12);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const pt of points) bounds.extend(pt);
    map.fitBounds(bounds, { top: 52, right: 52, bottom: 52, left: 52 });
  }, [map, points]);
  return null;
}

function playIncomingRequestChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [
      { freq: 587.33, start: 0, dur: 0.14 },
      { freq: 880, start: 0.14, dur: 0.22 },
    ];
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, now + tone.start);
      gain.gain.setValueAtTime(0.001, now + tone.start);
      gain.gain.exponentialRampToValueAtTime(0.04, now + tone.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.dur + 0.02);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay/WebAudio restrictions cleanly
  }
}

export const RescueAdminCommandCenter: React.FC<RescueAdminCommandCenterProps> = ({
  user,
  darkMode,
  onToggleDarkMode,
  onLogout,
  onBackToLanding,
  mapsAvailable,
  quotaExhausted,
  trainingIncidentId = null,
  topBanner,
}) => {
  const { language, toggleLanguage, tr } = useLanguage();
  const trRef = useRef(tr);
  trRef.current = tr;

  const apiStatus = useApiLoadingStatus();
  const canRenderGoogleMap =
    mapsAvailable &&
    !quotaExhausted &&
    apiStatus !== APILoadingStatus.AUTH_FAILURE &&
    apiStatus !== APILoadingStatus.FAILED;

  const [overview, setOverview] = useState<CommandCenterOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Road Blockages State
  const [roadFilter, setRoadFilter] = useState<'all' | 'blocked' | 'partial' | 'cleared'>('all');
  const [selectedRoad, setSelectedRoad] = useState<RoadDisruption | null>(null);
  const [mapPopup, setMapPopup] = useState<
    | { kind: 'road'; road: RoadDisruption }
    | { kind: 'request'; req: RescueRequest }
    | { kind: 'unit'; unit: RescueUnit }
    | null
  >(null);
  const [roadUpdatingId, setRoadUpdatingId] = useState<string | null>(null);
  const [altRouteEditLabel, setAltRouteEditLabel] = useState('');
  const [showLogRoadModal, setShowLogRoadModal] = useState(false);
  const [newRoadName, setNewRoadName] = useState('');
  const [newSegmentLabel, setNewSegmentLabel] = useState('');
  const [newObstructionType, setNewObstructionType] = useState<RoadObstructionOption>('Landslide / debris');
  const [newRoadSeverity, setNewRoadSeverity] = useState<RoadDisruptionSeverity>('blocked');
  const [newStartLat, setNewStartLat] = useState('');
  const [newStartLng, setNewStartLng] = useState('');
  const [newEndLat, setNewEndLat] = useState('');
  const [newEndLng, setNewEndLng] = useState('');
  const [newRoadNotes, setNewRoadNotes] = useState('');
  const [creatingRoad, setCreatingRoad] = useState(false);

  // Incoming Rescue Requests + Road-Aware Assistance
  const [requestFilter, setRequestFilter] = useState<'all' | 'open' | 'active_dispatch' | 'completed'>('all');
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [roadAssist, setRoadAssist] = useState<RoadAwareAssistancePayload | null>(null);
  const [loadingAssist, setLoadingAssist] = useState(false);

  // Dispatch Form & Confirmation Modal
  const [assignUnitId, setAssignUnitId] = useState('');
  const [assignHospitalId, setAssignHospitalId] = useState('');
  const [nextReqStatus, setNextReqStatus] = useState<RequestStatus>('verified');
  const [rejectionReason, setRejectionReason] = useState('');
  const [transitioningReq, setTransitioningReq] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmationAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [retryMapSeed, setRetryMapSeed] = useState(0);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [scopeStateFilter, setScopeStateFilter] = useState<string>(user.stateName || 'India');
  const [scopeDistrictFilter, setScopeDistrictFilter] = useState<string>(user.districtName || 'All Districts');
  const [activeScopeQuery, setActiveScopeQuery] = useState<{ state?: string; district?: string }>({});
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [handoverReport, setHandoverReport] = useState<HandoverReportData | null>(null);
  const [loadingHandover, setLoadingHandover] = useState(false);
  const [requestingFacId, setRequestingFacId] = useState<string | null>(null);
  const [requestedFacMap, setRequestedFacMap] = useState<Record<string, string>>({});

  const inFlightOverviewRef = useRef(false);
  const selectedRequestIdRef = useRef<string | null>(null);
  const knownRequestIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedRequestsBaselineRef = useRef(false);
  const highlightTimersRef = useRef<number[]>([]);
  const [highlightedRequestIds, setHighlightedRequestIds] = useState<Record<string, boolean>>({});
  const [newRequestBanner, setNewRequestBanner] = useState<{ count: number; latest: RescueRequest } | null>(null);

  useEffect(() => {
    selectedRequestIdRef.current = selectedRequestId;
  }, [selectedRequestId]);

  useEffect(() => {
    knownRequestIdsRef.current = new Set();
    hasLoadedRequestsBaselineRef.current = false;
    setHighlightedRequestIds({});
    setNewRequestBanner(null);
    setSelectedRequestId(null);
  }, [trainingIncidentId]);

  useEffect(() => {
    return () => {
      for (const timerId of highlightTimersRef.current) window.clearTimeout(timerId);
      highlightTimersRef.current = [];
    };
  }, []);

  const loadAssistance = useCallback(
    async (requestId: string, preserveFormInputs = false) => {
      if (!preserveFormInputs) setLoadingAssist(true);
      try {
        const res = await fetchRoadAwareAssistance(requestId, trainingIncidentId);
        setRoadAssist(res);
        if (!preserveFormInputs) {
          setAssignUnitId(res.request.assignedUnitId || res.candidateUnits[0]?.unit.id || '');
          setAssignHospitalId(res.request.targetFacilityId || res.candidateHospitals[0]?.facility.id || '');
          setNextReqStatus(
            res.request.status === 'submitted'
              ? 'verified'
              : res.request.status === 'verified'
                ? 'unit_assigned'
                : res.request.status
          );
        }
      } catch (err) {
        if (!preserveFormInputs) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : trRef.current(
                  'Unable to load Road-Aware Rescue Assistance.',
                  'मार्ग-सचेत बचाव सहायता लोड करने में असमर्थ।'
                )
          );
        }
      } finally {
        if (!preserveFormInputs) setLoadingAssist(false);
      }
    },
    [trainingIncidentId]
  );

  const loadOverview = useCallback(
    async (mode: 'initial' | 'manual' | 'background' = 'initial') => {
      if (inFlightOverviewRef.current) return;
      inFlightOverviewRef.current = true;
      if (mode === 'manual') setRefreshing(true);
      else if (mode === 'initial') setLoading(true);
      if (mode !== 'background') setErrorMsg(null);
      try {
        const data = await fetchCommandCenterOverview(trainingIncidentId, activeScopeQuery);
        const reqs = data.rescueRequests || [];
        if (!hasLoadedRequestsBaselineRef.current) {
          knownRequestIdsRef.current = new Set(reqs.map((r) => r.id));
          hasLoadedRequestsBaselineRef.current = true;
        } else {
          const newlyArrived = reqs.filter((r) => !knownRequestIdsRef.current.has(r.id));
          for (const r of reqs) knownRequestIdsRef.current.add(r.id);
          if (newlyArrived.length > 0) {
            const sortedNew = [...newlyArrived].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
            setNewRequestBanner({ count: sortedNew.length, latest: sortedNew[0] });
            setHighlightedRequestIds((prev) => {
              const next = { ...prev };
              for (const nr of sortedNew) next[nr.id] = true;
              return next;
            });
            const timerId = window.setTimeout(() => {
              setHighlightedRequestIds((prev) => {
                const next = { ...prev };
                for (const nr of sortedNew) delete next[nr.id];
                return next;
              });
            }, 9_000);
            highlightTimersRef.current.push(timerId);
            playIncomingRequestChime();
          }
        }
        setOverview(data);
        if (!selectedRequestIdRef.current && reqs.length > 0) {
          const prioritized = [...reqs].sort((a, b) => {
            const diff = requestSortWeight(a) - requestSortWeight(b);
            if (diff !== 0) return diff;
            return Date.parse(b.createdAt) - Date.parse(a.createdAt);
          });
          setSelectedRequestId(prioritized[0].id);
        } else if (mode === 'background' && selectedRequestIdRef.current) {
          void loadAssistance(selectedRequestIdRef.current, true);
        }
      } catch (err) {
        if (mode !== 'background') {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : trRef.current(
                  'Unable to load Unified Command Center data.',
                  'एकीकृत कमांड सेंटर डेटा लोड करने में असमर्थ।'
                )
          );
        }
      } finally {
        inFlightOverviewRef.current = false;
        if (mode === 'initial') setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    [trainingIncidentId, activeScopeQuery, loadAssistance]
  );

  const openHandoverReportModal = async () => {
    setShowHandoverModal(true);
    setLoadingHandover(true);
    try {
      const res = await fetchShiftHandoverReport(trainingIncidentId);
      setHandoverReport(res.report);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to load Shift Handover Report.', 'शिफ्ट हैंडओवर रिपोर्ट लोड नहीं हो सकी।')
      );
    } finally {
      setLoadingHandover(false);
    }
  };

  const handleAskStaffToUpdate = async (facilityId: string, facilityName: string) => {
    setRequestingFacId(facilityId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await requestFacilityCapacityUpdate(facilityId);
      setRequestedFacMap((prev) => ({ ...prev, [facilityId]: res.requestedAt }));
      setSuccessMsg(
        tr(
          `Capacity update request logged for ${facilityName}. Hospital Staff will see the refresh alert.`,
          `${facilityName} के लिए क्षमता अपडेट अनुरोध दर्ज किया गया है।`
        )
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to send capacity update request.', 'क्षमता अपडेट अनुरोध भेजा नहीं जा सका।')
      );
    } finally {
      setRequestingFacId(null);
    }
  };

  useEffect(() => {
    void loadOverview('initial');
  }, [loadOverview]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadOverview('background');
    }, 3_500);
    return () => window.clearInterval(timer);
  }, [loadOverview]);

  useEffect(() => {
    if (selectedRequestId) {
      void loadAssistance(selectedRequestId, false);
    } else {
      setRoadAssist(null);
    }
  }, [selectedRequestId, loadAssistance]);

  const sortedRequests = useMemo(() => {
    const list = [...(overview?.rescueRequests || [])];
    list.sort((a, b) => {
      const weightDiff = requestSortWeight(a) - requestSortWeight(b);
      if (weightDiff !== 0) return weightDiff;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return list;
  }, [overview?.rescueRequests]);

  const filteredRequests = useMemo(() => {
    return sortedRequests.filter((r) => {
      if (requestFilter === 'all') return true;
      if (requestFilter === 'completed') return r.status === 'completed' || r.status === 'rejected';
      if (requestFilter === 'open') return r.status === 'submitted' || r.status === 'verified';
      return ['unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(r.status);
    });
  }, [sortedRequests, requestFilter]);

  const filteredRoads = useMemo(() => {
    const list = overview?.roadDisruptions || [];
    return list.filter((rd) => {
      if (roadFilter === 'all') return true;
      if (roadFilter === 'cleared') return rd.verificationStatus === 'Reopened';
      if (roadFilter === 'blocked') return rd.verificationStatus === 'Confirmed blocked';
      return (
        rd.verificationStatus === 'Partially disrupted' ||
        rd.verificationStatus === 'Reported — awaiting verification' ||
        rd.severity === 'partial' ||
        rd.severity === 'caution'
      );
    });
  }, [overview?.roadDisruptions, roadFilter]);

  const unitById = useMemo(() => {
    const map: Record<string, CommandCenterOverviewPayload['rescueUnits'][number]> = {};
    for (const u of overview?.rescueUnits || []) map[u.id] = u;
    return map;
  }, [overview?.rescueUnits]);

  const mapFocusPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (roadAssist?.request && isValidIndiaCoordinate(roadAssist.request.lat, roadAssist.request.lng)) {
      pts.push({ lat: roadAssist.request.lat!, lng: roadAssist.request.lng! });
    }
    if (selectedRoad && Array.isArray(selectedRoad.pathCoords)) {
      for (const p of selectedRoad.pathCoords) {
        if (isValidIndiaCoordinate(p.lat, p.lng)) pts.push(p);
      }
    }
    if (pts.length === 0) {
      for (const rd of filteredRoads) {
        if (rd.pathCoords?.[0] && isValidIndiaCoordinate(rd.pathCoords[0].lat, rd.pathCoords[0].lng)) {
          pts.push(rd.pathCoords[0]);
        }
      }
      for (const req of filteredRequests) {
        if (isValidIndiaCoordinate(req.lat, req.lng)) {
          pts.push({ lat: req.lat!, lng: req.lng! });
        }
      }
    }
    return pts;
  }, [roadAssist, selectedRoad, filteredRoads, filteredRequests]);

  const executeUpdateRoadStatus = async (
    road: RoadDisruption,
    nextStatus: RoadDisruptionVerificationStatus
  ) => {
    if (road.id.startsWith('SB-RD-')) return;
    setRoadUpdatingId(road.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateRoadDisruptionStatus(road.id, nextStatus, {
        alternateRouteLabel: altRouteEditLabel.trim() || road.alternateRouteLabel || undefined,
      });
      setSuccessMsg(
        tr(
          `Road "${road.roadName}" updated to ${nextStatus}.`,
          `सड़क "${road.roadName}" की स्थिति "${translateRoadVerification('hi', nextStatus)}" पर अपडेट की गई।`
        )
      );
      setAltRouteEditLabel('');
      await loadOverview('manual');
      if (selectedRequestId) await loadAssistance(selectedRequestId, false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to update road blockage status.', 'सड़क अवरोध स्थिति अपडेट करने में असमर्थ।')
      );
    } finally {
      setRoadUpdatingId(null);
    }
  };

  const requestConfirmRoadStatus = (
    road: RoadDisruption,
    nextStatus: RoadDisruptionVerificationStatus
  ) => {
    const label = translateRoadVerification(language, nextStatus);
    setPendingConfirm({
      kind: 'road_status',
      title: tr('Confirm Road Status Update', 'सड़क स्थिति अपडेट की पुष्टि करें'),
      description: tr(
        `Update "${road.roadName}" (${road.districtName}) to "${label}"? This updates safe routing immediately for Rescue Units and Citizens.`,
        `क्या "${road.roadName}" (${road.districtName}) की स्थिति "${label}" पर अपडेट करें? यह बचाव इकाइयों और नागरिकों के लिए मार्ग सूचना तुरंत अपडेट करेगा।`
      ),
      confirmLabel: tr('Confirm Update', 'अपडेट की पुष्टि करें'),
      tone: nextStatus === 'Confirmed blocked' ? 'red' : nextStatus === 'Reopened' ? 'slate' : 'orange',
      onConfirm: () => executeUpdateRoadStatus(road, nextStatus),
    });
  };

  const handleCreateRegionalRoad = async (e: React.FormEvent) => {
    e.preventDefault();
    const sLat = Number(newStartLat);
    const sLng = Number(newStartLng);
    const eLat = Number(newEndLat);
    const eLng = Number(newEndLng);
    if (!isValidIndiaCoordinate(sLat, sLng) || !isValidIndiaCoordinate(eLat, eLng)) {
      setErrorMsg(
        tr(
          'Provide valid India coordinates (lat 6-38.5, lng 68-98.5) for both start and end points.',
          'प्रारंभ और अंत दोनों बिंदुओं के लिए मान्य भारत निर्देशांक (अक्षांश 6–38.5, देशांतर 68–98.5) दर्ज करें।'
        )
      );
      return;
    }
    setCreatingRoad(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createRoadDisruption({
        incidentId: trainingIncidentId ?? null,
        roadName: newRoadName.trim(),
        segmentLabel: newSegmentLabel.trim() || newRoadName.trim(),
        districtName:
          user.districtName && !user.districtName.toLowerCase().includes('all')
            ? user.districtName
            : 'Regional Sector',
        stateName: user.stateName && user.stateName !== 'National' ? user.stateName : 'India',
        obstructionType: newObstructionType,
        severity: newRoadSeverity,
        verificationStatus:
          newRoadSeverity === 'blocked'
            ? 'Confirmed blocked'
            : newRoadSeverity === 'caution'
              ? 'Reported — awaiting verification'
              : 'Partially disrupted',
        pathCoords: [
          { lat: sLat, lng: sLng },
          { lat: eLat, lng: eLng },
        ],
        notes: newRoadNotes.trim(),
      });
      setShowLogRoadModal(false);
      setNewRoadName('');
      setNewSegmentLabel('');
      setNewRoadNotes('');
      setSuccessMsg(tr('Regional road blockage recorded and verified.', 'क्षेत्रीय सड़क अवरोध दर्ज और सत्यापित किया गया।'));
      await loadOverview('manual');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to log regional road blockage.', 'क्षेत्रीय सड़क अवरोध दर्ज करने में असमर्थ।')
      );
    } finally {
      setCreatingRoad(false);
    }
  };

  const executeTransitionRequest = async () => {
    if (!roadAssist?.request) return;
    setTransitioningReq(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const targetFac = roadAssist.candidateHospitals.find((h) => h.facility.id === assignHospitalId)?.facility;
      await transitionRescueRequest(roadAssist.request.id, {
        status: nextReqStatus,
        assignedUnitId: assignUnitId || undefined,
        targetFacilityId: targetFac?.id,
        targetFacilityName: targetFac?.name,
        rejectionReason: nextReqStatus === 'rejected' ? rejectionReason.trim() || 'Closed by Rescue Admin' : undefined,
      });
      setSuccessMsg(
        tr(
          `Request ${roadAssist.request.referenceCode} updated to ${translateRescueStatus('en', nextReqStatus)}.`,
          `अनुरोध ${roadAssist.request.referenceCode} की स्थिति "${translateRescueStatus('hi', nextReqStatus)}" पर अपडेट की गई।`
        )
      );
      await loadOverview('manual');
      await loadAssistance(roadAssist.request.id, false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to update rescue request status.', 'बचाव अनुरोध स्थिति अपडेट करने में असमर्थ।')
      );
    } finally {
      setTransitioningReq(false);
    }
  };

  const handleTransitionRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roadAssist?.request) return;
    const req = roadAssist.request;
    const selectedUnit = roadAssist.candidateUnits.find((c) => c.unit.id === assignUnitId)?.unit;
    const selectedHosp = roadAssist.candidateHospitals.find((h) => h.facility.id === assignHospitalId)?.facility;
    const statusText = translateRescueStatus(language, nextReqStatus);

    const requiresExplicitConfirm =
      ['unit_assigned', 'dispatched', 'en_route', 'completed', 'rejected'].includes(nextReqStatus) ||
      req.urgency === 'critical';

    if (!requiresExplicitConfirm) {
      void executeTransitionRequest();
      return;
    }

    setPendingConfirm({
      kind: 'dispatch',
      title: tr('Confirm Rescue Dispatch / Status Update', 'बचाव डिस्पैच / स्थिति अपडेट की पुष्टि करें'),
      description: tr(
        `Update ${req.referenceCode} (${req.zoneName}) to "${statusText}"${selectedUnit ? ` · Unit: ${selectedUnit.callSign}` : ''}${selectedHosp ? ` · Hospital: ${selectedHosp.name}` : ''}?`,
        `${req.referenceCode} (${req.zoneName}) को "${statusText}" पर अपडेट करें${selectedUnit ? ` · इकाई: ${selectedUnit.callSign}` : ''}${selectedHosp ? ` · अस्पताल: ${selectedHosp.name}` : ''}?`
      ),
      confirmLabel: tr('Confirm & Dispatch Update', 'पुष्टि करें और सहेजें'),
      tone: nextReqStatus === 'rejected' ? 'red' : 'teal',
      onConfirm: executeTransitionRequest,
    });
  };

  const regionLabel = overview?.regionScope
    ? overview.regionScope.isNationalScope
      ? tr('All India (National Command)', 'संपूर्ण भारत (राष्ट्रीय कमांड)')
      : `${overview.regionScope.districtName}, ${overview.regionScope.stateName}`
    : `${user.districtName}, ${user.stateName}`;

  const renderRouteSafetyNotice = (assist: RoadAwareAssistancePayload) => {
    if (language !== 'hi') return assist.routeSafetyNotice;
    if (assist.verifiedAlternateRoutes.length > 0) {
      return `${assist.verifiedAlternateRoutes.length} सत्यापित वैकल्पिक मार्ग उपलब्ध हैं। अवरुद्ध सड़कों से बचकर सुरक्षित कॉरिडोर का उपयोग करें।`;
    }
    if (assist.nearbyBlockages.length > 0) {
      return `चेतावनी: इस अनुरोध के पास ${assist.nearbyBlockages.length} सड़क अवरोध दर्ज हैं और कोई सत्यापित वैकल्पिक मार्ग अभी उपलब्ध नहीं है। अवरुद्ध मार्ग से बचें और फील्ड टीम से पुष्टि करें।`;
    }
    return 'इस अनुरोध के 40 किमी दायरे में कोई सड़क अवरोध दर्ज नहीं है। मानक मार्ग सावधानी के साथ डिस्पैच करें।';
  };

  const translateSeverityLabel = (sev: string | undefined) => {
    if (!sev) return tr('Not reported', 'दर्ज नहीं');
    if (language !== 'hi') return sev;
    if (sev === 'blocked') return 'पूर्ण अवरुद्ध';
    if (sev === 'partial') return 'आंशिक बाधित';
    if (sev === 'caution') return 'सावधानी';
    if (sev === 'cleared') return 'साफ़ / खुला';
    return sev;
  };

  const allRescueRequests = overview?.rescueRequests || [];
  const allRoads = overview?.roadDisruptions || [];

  const kpis = useMemo(() => {
    const newRequests = allRescueRequests.filter((r) => r.status === 'submitted').length;
    const immediateAction = allRescueRequests.filter(
      (r) =>
        (r.urgency === 'critical' || r.status === 'submitted' || r.status === 'verified') &&
        r.status !== 'completed' &&
        r.status !== 'rejected'
    ).length;
    const criticalActive = allRescueRequests.filter(
      (r) => r.urgency === 'critical' && r.status !== 'completed' && r.status !== 'rejected'
    ).length;
    const confirmedBlocked = allRoads.filter((r) => r.verificationStatus === 'Confirmed blocked').length;
    const activeBlockages = allRoads.filter((r) => r.verificationStatus !== 'Reopened').length;
    const availableUnits = (overview?.rescueUnits || []).filter((u) => u.status === 'available').length;
    return {
      newRequests,
      immediateAction,
      criticalActive,
      confirmedBlocked,
      activeBlockages,
      availableUnits,
    };
  }, [allRescueRequests, allRoads, overview?.rescueUnits]);

  const hasUrgentOperationalAlert =
    !loading && (kpis.criticalActive > 0 || kpis.newRequests > 0 || kpis.confirmedBlocked > 0);

  return (
    <div className="min-h-screen bg-[#EDF5FB] dark:bg-[#0B1929] text-[#102A43] dark:text-white flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white/88 dark:bg-[#0D2134]/92 backdrop-blur-md border-b border-[#DCE6EE] dark:border-[#1E3F5E]">
        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <SurakshaLogo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{tr('SURAKSHA · Unified Command Center', 'SURAKSHA · एकीकृत कमांड सेंटर')}</span>
              </div>
              <h1 className="suraksha-page-title text-[#102A43] dark:text-white truncate">
                {regionLabel}
              </h1>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 truncate">
                {tr('Rescue Admin:', 'रेस्क्यू एडमिन:')}{' '}
                <strong className="text-[#102A43] dark:text-white">{user.fullName}</strong> · {user.organization}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                title={tr('Back to Home', 'होम पेज पर वापस जाएँ')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#087E8B]/30 dark:border-[#12A6A0]/40 bg-[#EDF8FA] dark:bg-[#102A43] hover:bg-[#DDF2F6] dark:hover:bg-[#173B57] text-[#087E8B] dark:text-[#5EEAD4] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" />
                <span>{tr('Back to Home', 'होम पर वापस')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setScopeStateFilter(overview?.regionScope?.stateName || user.stateName || 'India');
                setScopeDistrictFilter(overview?.regionScope?.districtName || user.districtName || 'All Districts');
                setShowLocationModal(true);
              }}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-xs sm:text-sm font-semibold hover:border-[#087E8B] cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-[#087E8B]" />
              <span>{tr('Change Location', 'स्थान बदलें')}</span>
            </button>
            <button
              type="button"
              onClick={() => void openHandoverReportModal()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-xs sm:text-sm font-semibold hover:border-[#087E8B] cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#087E8B]" />
              <span>{tr('Handover Report', 'हैंडओवर रिपोर्ट')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLogRoadModal(true)}
              className="suraksha-gradient-pill inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('Log Road Blockage', 'सड़क अवरोध दर्ज करें')}</span>
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={tr('Switch language to Hindi', 'भाषा अंग्रेजी में बदलें')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-full border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-xs font-bold text-[#102A43] dark:text-white hover:border-[#087E8B] cursor-pointer"
            >
              <Languages className="w-4 h-4 text-[#087E8B]" />
              <span>{language === 'en' ? 'EN | हिन्दी' : 'हिन्दी | EN'}</span>
            </button>
            <a
              href="tel:112"
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-full bg-[#E04444] hover:bg-[#C93333] text-white text-xs font-bold whitespace-nowrap shadow-sm shadow-[#E04444]/30 transition-colors"
              title={tr('Emergency Helpline 112 / 108', 'आपातकालीन हेल्पलाइन 112 / 108')}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span className="tabular-nums">112 / 108</span>
            </a>
            <button
              type="button"
              onClick={() => void loadOverview('manual')}
              aria-label={tr('Refresh Unified Command Center', 'एकीकृत कमांड सेंटर रीफ़्रेश करें')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-xs sm:text-sm font-semibold hover:border-[#087E8B] cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#087E8B]' : ''}`} />
              <span>{tr('Refresh', 'रीफ़्रेश')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={tr('Toggle theme', 'थीम बदलें')}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-slate-600 dark:text-slate-200 hover:border-[#087E8B] cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#F28C38]" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D94B4B]/35 bg-[#D94B4B]/8 hover:bg-[#D94B4B]/15 text-[#B91C1C] dark:text-[#FCA5A5] text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{tr('Sign Out', 'लॉग आउट')}</span>
            </button>
          </div>
        </div>
      </header>

      {topBanner}

      <main className="flex-1 max-w-[1680px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Compact Decision-Focused KPI Header */}
        <section
          aria-label={tr('Operational Command Summary', 'परिचालन कमांड सारांश')}
          className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3"
        >
          <div className="suraksha-kpi-teal suraksha-card-hover rounded-2xl p-3.5">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('Region & Units', 'क्षेत्र और इकाइयाँ')}
            </div>
            <div className="text-sm sm:text-base font-bold text-[#102A43] dark:text-white truncate mt-1">
              {regionLabel}
            </div>
            <div className="text-xs text-[#087E8B] dark:text-[#5EEAD4] font-semibold tabular-nums mt-0.5">
              {formatLocalizedNumber(kpis.availableUnits, language)} {tr('units available', 'इकाइयाँ उपलब्ध')}
            </div>
          </div>

          <div className={`${kpis.newRequests > 0 ? 'suraksha-kpi-rose' : 'suraksha-card'} suraksha-card-hover rounded-2xl p-3.5`}>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('New Rescue Requests', 'नए बचाव अनुरोध')}
            </div>
            <div
              className={`text-2xl font-bold tabular-nums mt-0.5 ${
                kpis.newRequests > 0 ? 'text-[#D94B4B]' : 'text-[#102A43] dark:text-white'
              }`}
            >
              {formatLocalizedNumber(kpis.newRequests, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr('Awaiting verification', 'सत्यापन प्रतीक्षित')}
            </div>
          </div>

          <div className={`${kpis.confirmedBlocked > 0 ? 'suraksha-kpi-rose' : 'suraksha-kpi-amber'} suraksha-card-hover rounded-2xl p-3.5`}>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('Active Road Blockages', 'सक्रिय सड़क अवरोध')}
            </div>
            <div
              className={`text-2xl font-bold tabular-nums mt-0.5 ${
                kpis.confirmedBlocked > 0 ? 'text-[#D94B4B]' : 'text-[#F28C38]'
              }`}
            >
              {formatLocalizedNumber(kpis.activeBlockages, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {formatLocalizedNumber(kpis.confirmedBlocked, language)} {tr('confirmed blocked', 'पुष्ट अवरुद्ध')}
            </div>
          </div>

          <div className={`${kpis.immediateAction > 0 ? 'suraksha-kpi-amber' : 'suraksha-kpi-mint'} suraksha-card-hover rounded-2xl p-3.5`}>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('Immediate Action Needed', 'तत्काल कार्यवाही आवश्यक')}
            </div>
            <div
              className={`text-2xl font-bold tabular-nums mt-0.5 ${
                kpis.immediateAction > 0 ? 'text-[#B45309] dark:text-[#FDBA74]' : 'text-[#26966F] dark:text-[#3FC093]'
              }`}
            >
              {formatLocalizedNumber(kpis.immediateAction, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {formatLocalizedNumber(kpis.criticalActive, language)} {tr('critical active', 'अति गंभीर सक्रिय')}
            </div>
          </div>

          <div className={`${errorMsg ? 'suraksha-kpi-rose' : 'suraksha-kpi-mint'} suraksha-card-hover rounded-2xl p-3.5 col-span-2 md:col-span-1`}>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('Last Updated & Sync', 'अंतिम अपडेट और सिंक')}
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  errorMsg ? 'bg-[#D94B4B]' : 'bg-[#26966F]'
                }`}
              />
              <span className="text-sm font-bold text-[#102A43] dark:text-white">
                {errorMsg ? tr('Sync Issue', 'सिंक त्रुटि') : tr('Live Sync Active', 'लाइव सिंक सक्रिय')}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 truncate">
              {overview?.generatedAt
                ? formatTimestamp(overview.generatedAt, language)
                : tr('Connecting...', 'कनेक्ट हो रहा है...')}
            </div>
          </div>
        </section>

        {/* Top Severity Operational Banner + Start with #1 Action */}
        {!loading && (
          <div
            role="status"
            aria-live="polite"
            className={`px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              kpis.criticalActive > 0
                ? 'border-[#D94B4B]/45 bg-[#FDF2F2] dark:bg-[#3A161A]/80'
                : hasUrgentOperationalAlert
                  ? 'border-[#F28C38]/45 bg-[#FEF6EB] dark:bg-[#2C1B0D]/80'
                  : 'border-[#26966F]/40 bg-[#E8F6F0]/80 dark:bg-[#12382B]/70'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0 ${
                  kpis.criticalActive > 0
                    ? 'bg-[#D94B4B]'
                    : hasUrgentOperationalAlert
                      ? 'bg-[#F28C38]'
                      : 'bg-[#26966F]'
                }`}
              >
                {hasUrgentOperationalAlert ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#102A43] dark:text-white">
                  {kpis.criticalActive > 0
                    ? tr(
                        `${kpis.criticalActive} critical emergency request(s) & ${kpis.newRequests} unverified intake(s)`,
                        `${kpis.criticalActive} अति गंभीर आपात अनुरोध और ${kpis.newRequests} असत्यापित अनुरोध`
                      )
                    : kpis.newRequests > 0
                      ? tr(
                          `${kpis.newRequests} new rescue request(s) awaiting verification`,
                          `${kpis.newRequests} नए बचाव अनुरोध सत्यापन की प्रतीक्षा में हैं`
                        )
                      : kpis.confirmedBlocked > 0
                        ? tr(
                            `${kpis.confirmedBlocked} confirmed blocked road segment(s) impacting response corridors`,
                            `${kpis.confirmedBlocked} पुष्ट अवरुद्ध सड़क खंड बचाव मार्गों को प्रभावित कर रहे हैं`
                          )
                        : tr(
                            'Operational posture steady — no unverified critical intake pending',
                            'परिचालन स्थिति सामान्य — कोई गंभीर लंबित अनुरोध नहीं'
                          )}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {sortedRequests[0]
                    ? tr(
                        `Top priority #1: ${sortedRequests[0].referenceCode} (${sortedRequests[0].zoneName})`,
                        `शीर्ष प्राथमिकता #1: ${sortedRequests[0].referenceCode} (${sortedRequests[0].zoneName})`
                      )
                    : tr(
                        'Monitor regional corridors and nearby facility readiness below.',
                        'नीचे क्षेत्रीय सड़क मार्गों और अस्पतालों की स्थिति पर निगरानी रखें।'
                      )}
                </div>
              </div>
            </div>

            {sortedRequests[0] && (
              <button
                type="button"
                onClick={() => {
                  setRequestFilter('all');
                  setSelectedRequestId(sortedRequests[0].id);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
              >
                {tr('Start with #1', '#1 से शुरू करें')}
              </button>
            )}
          </div>
        )}

        {newRequestBanner && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 rounded-2xl bg-[#FDF2F2] dark:bg-[#3A161A]/85 border-2 border-[#D94B4B] shadow-md flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#D94B4B] text-white flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-[#B91C1C] dark:text-[#FCA5A5]">
                  {newRequestBanner.count > 1
                    ? tr(`${newRequestBanner.count} New Incoming Requests`, `${newRequestBanner.count} नए बचाव अनुरोध`)
                    : tr('New Incoming Rescue Request', 'नया बचाव अनुरोध प्राप्त')}
                </div>
                <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                  <span className="font-mono">{newRequestBanner.latest.referenceCode}</span> ·{' '}
                  {translateRescueCategory(language, newRequestBanner.latest.category)} ·{' '}
                  {newRequestBanner.latest.zoneName}, {newRequestBanner.latest.district}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRequestFilter('all');
                  setSelectedRequestId(newRequestBanner.latest.id);
                  setNewRequestBanner(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-xs font-bold cursor-pointer"
              >
                {tr('Inspect Now →', 'तुरंत देखें →')}
              </button>
              <button
                type="button"
                onClick={() => setNewRequestBanner(null)}
                aria-label={tr('Dismiss incoming alert', 'अलर्ट बंद करें')}
                className="p-2 rounded-xl border border-[#F2C6C6] dark:border-[#6B272E] bg-white dark:bg-[#102A43] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <ErrorState
            title={tr('Command Center Sync Error', 'कमांड सेंटर सिंक त्रुटि')}
            message={errorMsg}
            onRetry={() => void loadOverview('manual')}
          />
        )}

        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-[#26966F]/10 border border-[#26966F]/30 text-sm font-semibold text-[#1E7A5A] dark:text-[#6EE7B7] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {loading ? (
          <DashboardSkeleton />
        ) : (
          <div className="space-y-4">
            <DistrictDataReadiness
              compact
              scopeLabel={regionLabel}
              facilities={overview?.nearbyHospitals || []}
              roadDisruptions={allRoads}
            />

            {/* THREE-COLUMN UNIFIED COMMAND CENTER */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN: Incoming Rescue Requests */}
            <section
              aria-label={tr('Incoming Rescue Requests', 'प्राप्त बचाव अनुरोध')}
              className="xl:col-span-3 suraksha-card flex flex-col overflow-hidden"
            >
              <div className="p-3.5 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-gradient-to-r from-[#F4F9FC] to-[#EDF8FA] dark:from-[#0D2134] dark:to-[#102A43] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#102A43] dark:text-white">
                    {tr('Incoming Requests', 'प्राप्त अनुरोध')} ({filteredRequests.length})
                  </h2>
                  {kpis.newRequests > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[#D94B4B] text-white text-[11px] font-bold tabular-nums">
                      {kpis.newRequests} {tr('NEW', 'नए')}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-1 p-1 rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                  {(
                    [
                      { id: 'all', label: tr('All', 'सभी') },
                      { id: 'open', label: tr('New / Open', 'नए / खुले') },
                      { id: 'active_dispatch', label: tr('Dispatched', 'रवाना') },
                      { id: 'completed', label: tr('Closed', 'पूर्ण') },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRequestFilter(f.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        requestFilter === f.id
                          ? 'suraksha-gradient-pill'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 space-y-2.5 max-h-[680px] overflow-y-auto">
                {filteredRequests.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-center space-y-2">
                    <Ambulance className="w-7 h-7 text-[#087E8B] mx-auto" />
                    <div className="text-sm font-bold text-[#102A43] dark:text-white">
                      {tr(`No matching requests`, `कोई मेल खाता अनुरोध नहीं`)}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {tr(
                        'Citizen SOS submissions inside your region appear at the top automatically.',
                        'आपके क्षेत्र में नागरिकों के SOS अनुरोध यहाँ सबसे ऊपर स्वतः दिखेंगे।'
                      )}
                    </p>
                  </div>
                ) : (
                  filteredRequests.map((req) => {
                    const unit = req.assignedUnitId ? unitById[req.assignedUnitId] : null;
                    const isSelected = selectedRequestId === req.id;
                    const isNewlyArrived = Boolean(highlightedRequestIds[req.id]);
                    const isCritical = req.urgency === 'critical' && req.status !== 'completed' && req.status !== 'rejected';
                    return (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() => {
                          setSelectedRequestId(req.id);
                          setHighlightedRequestIds((prev) => {
                            if (!prev[req.id]) return prev;
                            const next = { ...prev };
                            delete next[req.id];
                            return next;
                          });
                        }}
                        className={`w-full text-left rounded-xl border p-3 transition-all space-y-1.5 cursor-pointer ${
                          isNewlyArrived
                            ? 'border-[#D94B4B] bg-[#FDF2F2] dark:bg-[#3A161A]/65 ring-2 ring-[#D94B4B]/30'
                            : isSelected
                              ? 'border-[#087E8B] bg-[#E7F0F4]/70 dark:bg-[#173B57]/75 ring-2 ring-[#087E8B]/25'
                              : isCritical
                                ? 'border-[#D94B4B]/55 bg-[#FDF2F2]/40 dark:bg-[#3A161A]/25 hover:border-[#D94B4B]'
                                : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/55 dark:bg-[#0D2134]/70 hover:border-[#087E8B]/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(isNewlyArrived || req.status === 'submitted') && (
                              <span className="px-1.5 py-0.5 rounded bg-[#D94B4B] text-white text-[10px] font-bold uppercase">
                                {tr('NEW', 'नया')}
                              </span>
                            )}
                            <span className="font-mono text-xs font-bold text-[#102A43] dark:text-white tabular-nums">
                              {req.referenceCode}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase ${
                              req.urgency === 'critical'
                                ? 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30'
                                : req.urgency === 'high'
                                  ? 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30'
                                  : 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] border-[#087E8B]/25'
                            }`}
                          >
                            {translateUrgency(language, req.urgency)}
                          </span>
                        </div>

                        <div className="text-sm font-bold text-[#102A43] dark:text-white leading-snug">
                          {translateRescueCategory(language, req.category)}
                        </div>

                        <div className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
                          <span className="truncate">
                            {req.zoneName}, {req.district}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-200/70 dark:border-[#1E3A56]">
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${requestStatusBadge(req.status)}`}>
                            {translateRescueStatus(language, req.status)}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatTimestamp(req.createdAt, language)}
                          </span>
                        </div>

                        {unit && (
                          <div className="text-[11px] font-semibold text-[#087E8B] dark:text-[#5EEAD4] truncate">
                            {tr('Unit:', 'इकाई:')} {unit.callSign}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* CENTRE COLUMN: Interactive Google Maps + Road Blockage Management */}
            <section
              aria-label={tr('Regional Map & Road Blockages', 'क्षेत्रीय मानचित्र और सड़क अवरोध')}
              className="xl:col-span-5 space-y-4"
            >
              <div className="suraksha-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-[#102A43] dark:text-white">
                      {tr('Live Regional Map & Corridors', 'लाइव क्षेत्रीय मानचित्र एवं मार्ग')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr(
                        'Click any road segment, SOS pin, or rescue unit marker for live details.',
                        'विवरण देखने के लिए किसी भी सड़क, SOS पिन या बचाव इकाई पर क्लिक करें।'
                      )}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#087E8B] dark:text-[#5EEAD4] tabular-nums">
                    {filteredRequests.length} {tr('requests', 'अनुरोध')} · {filteredRoads.length}{' '}
                    {tr('roads', 'सड़कें')}
                  </span>
                </div>

                <div className="relative w-full h-[380px] sm:h-[440px] rounded-2xl overflow-hidden border border-[#DCE6EE] dark:border-[#234B6E] bg-[#E7F0F4] dark:bg-[#0D2134]">
                  {canRenderGoogleMap ? (
                    <GoogleMap
                      key={`cmd-map-${retryMapSeed}`}
                      defaultCenter={INDIA_CENTER}
                      defaultZoom={5}
                      mapId="DEMO_MAP_ID"
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                      disableDefaultUI={false}
                      gestureHandling="greedy"
                      className="w-full h-full"
                    >
                      <CommandMapAutoResize />
                      <CommandMapFocusController points={mapFocusPoints} />

                      {filteredRoads
                        .filter(
                          (rd) =>
                            Array.isArray(rd.pathCoords) &&
                            rd.pathCoords.length > 0 &&
                            isValidIndiaCoordinate(rd.pathCoords[0].lat, rd.pathCoords[0].lng)
                        )
                        .map((rd) => {
                          const style = roadLineStyle(rd, tr);
                          return (
                            <React.Fragment key={rd.id}>
                              {rd.pathCoords.length >= 2 && (
                                <CommandPolyline
                                  path={rd.pathCoords}
                                  color={style.color}
                                  dashed={style.dashed}
                                  weight={selectedRoad?.id === rd.id ? 7 : 5}
                                  onClick={() => {
                                    setSelectedRoad(rd);
                                    setMapPopup({ kind: 'road', road: rd });
                                  }}
                                />
                              )}
                              {rd.verifiedByName &&
                                rd.alternateRouteLabel &&
                                Array.isArray(rd.alternatePathCoords) &&
                                rd.alternatePathCoords.length >= 2 && (
                                  <CommandPolyline
                                    path={rd.alternatePathCoords}
                                    color="#26966F"
                                    dashed={false}
                                    weight={5}
                                    zIndex={35}
                                  />
                                )}
                              <AdvancedMarker
                                position={rd.pathCoords[0]}
                                title={`${rd.roadName} (${style.label})`}
                                zIndex={selectedRoad?.id === rd.id ? 80 : 45}
                                onClick={() => {
                                  setSelectedRoad(rd);
                                  setMapPopup({ kind: 'road', road: rd });
                                }}
                              >
                                <div
                                  className={`px-2 py-0.5 rounded-md border border-white text-xs font-bold shadow cursor-pointer ${style.badgeTextClass}`}
                                  style={{ backgroundColor: style.color }}
                                >
                                  {rd.verificationStatus === 'Reopened'
                                    ? tr('CLEARED', 'साफ़')
                                    : tr('ROAD', 'मार्ग')}
                                </div>
                              </AdvancedMarker>
                            </React.Fragment>
                          );
                        })}

                      {filteredRequests
                        .filter((r) => isValidIndiaCoordinate(r.lat, r.lng))
                        .map((req) => {
                          const isSelected = selectedRequestId === req.id;
                          return (
                            <AdvancedMarker
                              key={`cmd-req-${req.id}`}
                              position={{ lat: req.lat!, lng: req.lng! }}
                              title={`${req.referenceCode} · ${translateRescueCategory(language, req.category)}`}
                              zIndex={isSelected ? 95 : 65}
                              onClick={() => {
                                setSelectedRequestId(req.id);
                                setMapPopup({ kind: 'request', req });
                              }}
                            >
                              <div
                                className={`px-2 h-7 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white text-xs font-extrabold cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#102A43] ring-4 ring-[#087E8B]/40 scale-110'
                                    : req.urgency === 'critical'
                                      ? 'bg-[#D94B4B]'
                                      : 'bg-[#087E8B]'
                                }`}
                              >
                                SOS
                              </div>
                            </AdvancedMarker>
                          );
                        })}

                      {(overview?.rescueUnits || [])
                        .filter((u) => isValidIndiaCoordinate(u.lastLat, u.lastLng))
                        .map((u) => {
                          const isSim = Boolean(u.incidentId?.startsWith('TRN-'));
                          return (
                            <AdvancedMarker
                              key={`cmd-unit-${u.id}`}
                              position={{ lat: u.lastLat!, lng: u.lastLng! }}
                              title={`${u.callSign} · ${u.unitType}`}
                              zIndex={58}
                              onClick={() => setMapPopup({ kind: 'unit', unit: u })}
                            >
                              <div className="flex flex-col items-center cursor-pointer">
                                <div className="px-2 py-0.5 rounded-lg bg-[#102A43] text-white border border-white shadow text-[11px] font-bold">
                                  {u.callSign}
                                </div>
                                {isSim && (
                                  <span className="mt-0.5 px-1.5 py-0.5 rounded bg-amber-50/95 text-amber-800 border border-amber-300 text-[10px] font-bold shadow-xs">
                                    {tr('DEMO · Simulated GPS', 'डेमो · सिम्युलेटेड GPS')}
                                  </span>
                                )}
                              </div>
                            </AdvancedMarker>
                          );
                        })}

                      {roadAssist?.verifiedAlternateRoutes.map((alt) => (
                        <CommandPolyline
                          key={`alt-${alt.disruptionId}`}
                          path={alt.alternatePathCoords}
                          color="#26966F"
                          dashed={false}
                          weight={6}
                          zIndex={45}
                        />
                      ))}

                      {mapPopup && (
                        <InfoWindow
                          position={
                            mapPopup.kind === 'road'
                              ? mapPopup.road.pathCoords[0]
                              : mapPopup.kind === 'unit'
                                ? { lat: mapPopup.unit.lastLat!, lng: mapPopup.unit.lastLng! }
                                : { lat: mapPopup.req.lat!, lng: mapPopup.req.lng! }
                          }
                          onCloseClick={() => setMapPopup(null)}
                        >
                          <div className="p-1.5 max-w-[260px] text-xs text-[#102A43] space-y-1">
                            {mapPopup.kind === 'road' ? (
                              <>
                                <div className="text-sm font-bold text-[#D94B4B]">{mapPopup.road.roadName}</div>
                                <div>
                                  {mapPopup.road.segmentLabel} · {mapPopup.road.districtName}
                                </div>
                                <div className="text-xs text-slate-600">
                                  {tr('Status:', 'स्थिति:')}{' '}
                                  <strong>{translateRoadVerification(language, mapPopup.road.verificationStatus)}</strong> ·{' '}
                                  {tr('Severity:', 'गंभीरता:')} <strong>{translateSeverityLabel(mapPopup.road.severity)}</strong>
                                </div>
                                <div className="text-xs text-slate-500">
                                  {tr('Updated:', 'अपडेट:')} {formatTimestamp(mapPopup.road.updatedAt, language)}
                                </div>
                              </>
                            ) : mapPopup.kind === 'unit' ? (
                              <>
                                <div className="text-sm font-bold text-[#087E8B]">{mapPopup.unit.callSign}</div>
                                <div>
                                  {mapPopup.unit.unitType} · {translateRescueUnitStatus(language, mapPopup.unit.status)}
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="text-sm font-bold text-[#087E8B]">
                                  {mapPopup.req.referenceCode} · {translateRescueCategory(language, mapPopup.req.category)}
                                </div>
                                <div>
                                  {mapPopup.req.zoneName}, {mapPopup.req.district}
                                </div>
                                <div className="text-xs text-slate-600">
                                  {tr('Severity:', 'गंभीरता:')} <strong>{translateUrgency(language, mapPopup.req.urgency)}</strong> ·{' '}
                                  {tr('Status:', 'स्थिति:')} <strong>{translateRescueStatus(language, mapPopup.req.status)}</strong>
                                </div>
                              </>
                            )}
                          </div>
                        </InfoWindow>
                      )}
                    </GoogleMap>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                      <WifiOff className="w-6 h-6 text-[#F28C38]" />
                      <div className="text-base font-bold text-[#102A43] dark:text-white">
                        {tr('Interactive Map Fallback Active', 'इंटरैक्टिव मानचित्र फ़ॉलबैक सक्रिय')}
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">
                        {tr(
                          'Regional road blockages, rescue coordinates, and dispatch controls remain fully operational.',
                          'क्षेत्रीय सड़क अवरोध, बचाव निर्देशांक और डिस्पैच नियंत्रण पूरी तरह सक्रिय हैं।'
                        )}
                      </p>
                      <button
                        type="button"
                        onClick={() => setRetryMapSeed((s) => s + 1)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-bold text-[#087E8B] dark:text-[#5EEAD4] hover:border-[#087E8B] transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{tr('Retry Map', 'मानचित्र पुनः प्रयास करें')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 5-Color Road + Incident Map Legend with explicit text labels */}
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 px-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-full bg-[#D94B4B]" />
                    <span>{tr('Red: Confirmed Blocked', 'लाल: पुष्ट अवरुद्ध')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-full bg-[#F28C38]" />
                    <span>{tr('Orange: Partially Open', 'नारंगी: आंशिक खुला')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-full bg-[#EAB308]" />
                    <span>{tr('Yellow: Caution / Unverified', 'पीला: सावधानी / असत्यापित')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-full bg-[#26966F]" />
                    <span>{tr('Green: Verified Safe Alt.', 'हरा: सुरक्षित वैकल्पिक मार्ग')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-full bg-[#64748B]" />
                    <span>{tr('Grey: Cleared', 'स्लेटी: साफ़ / खुला')}</span>
                  </span>
                </div>
              </div>

              {/* Road Blockages Verification List (Compact under map) */}
              <div className="suraksha-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#102A43] dark:text-white">
                    {tr('Regional Road Status & Verification', 'क्षेत्रीय सड़क स्थिति और सत्यापन')} ({filteredRoads.length})
                  </h3>
                  <div className="inline-flex flex-wrap rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] p-1 border border-slate-200 dark:border-[#234B6E]">
                    {(
                      [
                        { id: 'all', label: tr('All', 'सभी') },
                        { id: 'blocked', label: tr('Blocked', 'अवरुद्ध') },
                        { id: 'partial', label: tr('Caution', 'सावधानी') },
                        { id: 'cleared', label: tr('Cleared', 'खुला') },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRoadFilter(f.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          roadFilter === f.id
                            ? 'suraksha-gradient-pill'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#173B57]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredRoads.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-center text-xs text-slate-600 dark:text-slate-300">
                    {tr(
                      `No road blockages recorded in ${regionLabel}. Use "Log Road Blockage" if a disruption occurs.`,
                      `${regionLabel} में कोई सड़क अवरोध दर्ज नहीं है। बाधा होने पर "सड़क अवरोध दर्ज करें" का उपयोग करें।`
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {filteredRoads.map((rd) => {
                      const style = roadLineStyle(rd, tr);
                      const isReadOnlyExternal = rd.id.startsWith('SB-RD-');
                      const isSelected = selectedRoad?.id === rd.id;
                      return (
                        <div
                          key={rd.id}
                          onClick={() => {
                            setSelectedRoad(rd);
                            if (rd.pathCoords?.[0]) setMapPopup({ kind: 'road', road: rd });
                          }}
                          className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                            isSelected
                              ? 'border-[#087E8B] bg-[#F4F7FA] dark:bg-[#0D2134]'
                              : 'border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134]/70 hover:border-[#087E8B]/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold text-[#102A43] dark:text-white truncate">
                                {rd.roadName}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                {rd.segmentLabel} · {rd.districtName}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${style.badgeTextClass}`}
                              style={{ backgroundColor: style.color }}
                            >
                              {style.label}
                            </span>
                          </div>

                          {rd.alternateRouteLabel && (
                            <div className="text-xs text-[#26966F] dark:text-[#6EE7B7] font-semibold">
                              {tr('Safe Alternate:', 'सुरक्षित वैकल्पिक मार्ग:')} {rd.alternateRouteLabel}
                            </div>
                          )}

                          {!isReadOnlyExternal && isSelected && (
                            <div
                              className="pt-2 border-t border-slate-200 dark:border-[#234B6E] space-y-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={altRouteEditLabel}
                                onChange={(e) => setAltRouteEditLabel(e.target.value)}
                                placeholder={tr('Optional verified alternate route label', 'वैकल्पिक सुरक्षित मार्ग विवरण (वैकल्पिक)')}
                                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs"
                              />
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  disabled={roadUpdatingId === rd.id}
                                  onClick={() => requestConfirmRoadStatus(rd, 'Confirmed blocked')}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#D94B4B] text-white text-xs font-semibold cursor-pointer"
                                >
                                  {tr('Confirm Blocked', 'अवरुद्ध पुष्टि')}
                                </button>
                                <button
                                  type="button"
                                  disabled={roadUpdatingId === rd.id}
                                  onClick={() => requestConfirmRoadStatus(rd, 'Partially disrupted')}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#F28C38] text-white text-xs font-semibold cursor-pointer"
                                >
                                  {tr('Partially Open', 'आंशिक खुला')}
                                </button>
                                <button
                                  type="button"
                                  disabled={roadUpdatingId === rd.id}
                                  onClick={() => requestConfirmRoadStatus(rd, 'Reopened')}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#64748B] text-white text-xs font-semibold cursor-pointer"
                                >
                                  {tr('Mark Cleared', 'साफ़ / खुला')}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT COLUMN: Selected Request / Action Panel */}
            <section
              aria-label={tr('Selected Request & Dispatch Panel', 'चयनित अनुरोध और डिस्पैच पैनल')}
              className="xl:col-span-4 suraksha-card p-4 sm:p-5 space-y-4"
            >
              {!selectedRequestId ? (
                <div className="py-16 text-center space-y-2.5">
                  <Compass className="w-8 h-8 text-[#087E8B] mx-auto" />
                  <h2 className="text-base font-bold text-[#102A43] dark:text-white">
                    {tr('Select a Rescue Request', 'बचाव अनुरोध चुनें')}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-xs mx-auto leading-relaxed">
                    {tr(
                      'Click any request on the left or SOS pin on the map to review road safety, timeline, and dispatch a rescue unit.',
                      'सड़क सुरक्षा, समयरेखा देखने और बचाव इकाई भेजने के लिए बाईं ओर से अनुरोध या मानचित्र पर SOS पिन चुनें।'
                    )}
                  </p>
                </div>
              ) : loadingAssist || !roadAssist ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  {tr(
                    'Evaluating nearby road blockages & available units...',
                    'निकटतम सड़क अवरोध और उपलब्ध इकाइयों का मूल्यांकन हो रहा है...'
                  )}
                </div>
              ) : (
                <>
                  {/* Emergency Header */}
                  <div className="border-b border-slate-200 dark:border-[#234B6E] pb-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                        {roadAssist.request.referenceCode}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase ${
                            roadAssist.request.urgency === 'critical'
                              ? 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30'
                              : 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30'
                          }`}
                        >
                          {translateUrgency(language, roadAssist.request.urgency)}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${requestStatusBadge(roadAssist.request.status)}`}>
                          {translateRescueStatus(language, roadAssist.request.status)}
                        </span>
                      </div>
                    </div>

                    <h2 className="text-lg font-bold text-[#102A43] dark:text-white leading-snug">
                      {translateRescueCategory(language, roadAssist.request.category)}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#087E8B]" />
                        <span>
                          {roadAssist.request.zoneName}, {roadAssist.request.district}, {roadAssist.request.stateName}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Users className="w-3.5 h-3.5 text-[#087E8B]" />
                        <span>
                          {roadAssist.request.peopleCount} {tr('person(s)', 'व्यक्ति')}
                        </span>
                      </span>
                    </div>

                    {roadAssist.request.clinicalSummaryPublic && (
                      <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 bg-[#F4F7FA] dark:bg-[#0D2134] rounded-xl px-3 py-2 border border-slate-200/80 dark:border-[#234B6E]">
                        {roadAssist.request.clinicalSummaryPublic}
                      </p>
                    )}
                  </div>

                  {/* Route Safety Notice */}
                  <div
                    className={`p-3 rounded-xl border text-xs sm:text-[13px] font-medium flex items-start gap-2 leading-relaxed ${
                      roadAssist.routeVerificationAvailable
                        ? 'bg-[#26966F]/10 border-[#26966F]/30 text-[#1E7A5A] dark:text-[#6EE7B7]'
                        : 'bg-[#F28C38]/12 border-[#F28C38]/35 text-[#9A3412] dark:text-[#FDBA74]'
                    }`}
                  >
                    <Route className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{renderRouteSafetyNotice(roadAssist)}</span>
                  </div>

                  {/* Nearby Hazards + Safe Alternates */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#D94B4B]">
                        {tr('Nearby Blockages', 'निकटतम अवरोध')} ({roadAssist.nearbyBlockages.length})
                      </div>
                      {roadAssist.nearbyBlockages.length === 0 ? (
                        <div className="text-xs text-slate-500 dark:text-slate-300">
                          {tr('No blockages within 40 km.', '40 किमी में कोई अवरोध नहीं।')}
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-28 overflow-y-auto">
                          {roadAssist.nearbyBlockages.map((b) => (
                            <div key={b.disruption.id} className="text-xs">
                              <div className="font-semibold text-[#102A43] dark:text-white truncate">
                                {b.disruption.roadName}
                                {b.distanceKm !== null ? ` (${b.distanceKm} ${tr('km', 'किमी')})` : ''}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {b.severityStatus === 'confirmed_blocked'
                                  ? tr('Confirmed Blocked', 'पुष्ट अवरुद्ध')
                                  : translateRoadVerification(language, b.disruption.verificationStatus)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#26966F]">
                        {tr('Verified Alternates', 'वैकल्पिक मार्ग')} ({roadAssist.verifiedAlternateRoutes.length})
                      </div>
                      {roadAssist.verifiedAlternateRoutes.length === 0 ? (
                        <div className="text-xs text-slate-500 dark:text-slate-300">
                          {tr('None verified yet.', 'अभी कोई सत्यापित मार्ग नहीं।')}
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-28 overflow-y-auto">
                          {roadAssist.verifiedAlternateRoutes.map((alt) => (
                            <div key={alt.disruptionId} className="text-xs">
                              <div className="font-semibold text-[#26966F] dark:text-[#6EE7B7]">
                                {alt.alternateRouteLabel}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {tr(`Bypasses ${alt.roadName}`, `${alt.roadName} बाईपास`)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Nearby Facility Readiness Card */}
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                        <Hospital className="w-4 h-4 text-[#087E8B]" />
                        <span>{tr('Nearby Facility Readiness', 'निकटतम अस्पताल तैयारी स्थिति')}</span>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr('6h freshness check', '6घं ताज़गी जाँच')}
                      </span>
                    </div>

                    {roadAssist.candidateHospitals.length === 0 ? (
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('No nearby facilities recorded in this corridor.', 'इस मार्ग के पास कोई अस्पताल दर्ज नहीं है।')}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {roadAssist.candidateHospitals.slice(0, 3).map((ch) => {
                          const fac = ch.facility;
                          const freshness = getFacilityCapacityFreshness(fac);
                          const phoneClean = fac.phone?.trim() || '';
                          const requestedAt = requestedFacMap[fac.id];
                          return (
                            <div
                              key={fac.id}
                              className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-[#102A43] dark:text-white truncate">
                                    {fac.name}
                                    {ch.distanceKm !== null ? ` · ${ch.distanceKm} ${tr('km', 'किमी')}` : ''}
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                                    {tr('ICU:', 'ICU:')}{' '}
                                    {fac.icuBedsAvailable != null ? fac.icuBedsAvailable : tr('Not reported', 'दर्ज नहीं')} ·{' '}
                                    {tr('Ventilators:', 'वेंटिलेटर:')}{' '}
                                    {fac.ventilatorsAvailable != null ? fac.ventilatorsAvailable : tr('Not reported', 'दर्ज नहीं')} ·{' '}
                                    {tr('O₂:', 'O₂:')}{' '}
                                    {fac.oxygenAvailableHours != null
                                      ? `${fac.oxygenAvailableHours}h`
                                      : tr('Not reported', 'दर्ज नहीं')}
                                  </div>
                                </div>

                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                    freshness === 'fresh'
                                      ? 'bg-[#26966F]/14 text-[#1E7A5A] dark:text-[#6EE7B7]'
                                      : freshness === 'stale'
                                        ? 'bg-[#F28C38]/16 text-[#9A3412] dark:text-[#FDBA74]'
                                        : 'bg-slate-200 dark:bg-[#173B57] text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {freshness === 'fresh'
                                    ? tr('Fresh (<6h)', 'ताज़ा (<6घं)')
                                    : freshness === 'stale'
                                      ? tr('Stale (>6h)', 'पुराना (>6घं)')
                                      : tr('Unknown', 'अज्ञात')}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={requestingFacId === fac.id}
                                  onClick={() => void handleAskStaffToUpdate(fac.id, fac.name)}
                                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#087E8B]/12 hover:bg-[#087E8B]/20 text-[#087E8B] dark:text-[#5EEAD4] text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <Bell className="w-3 h-3" />
                                  <span>
                                    {requestingFacId === fac.id
                                      ? tr('Sending...', 'भेजा जा रहा है...')
                                      : requestedAt
                                        ? tr('Update Requested', 'अनुरोध भेजा गया')
                                        : tr('Ask Staff to Update', 'स्टाफ से अपडेट माँगें')}
                                  </span>
                                </button>

                                {phoneClean ? (
                                  <a
                                    href={`tel:${phoneClean.replace(/\s+/g, '')}`}
                                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[#102A43] dark:text-white text-[11px] font-semibold hover:border-[#087E8B]"
                                  >
                                    <PhoneCall className="w-3 h-3 text-[#26966F]" />
                                    <span>{tr('Call Facility', 'अस्पताल को कॉल करें')}</span>
                                  </a>
                                ) : (
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {tr('Phone number not reported', 'फ़ोन नंबर दर्ज नहीं')}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Dispatch & Status Action Form */}
                  <form
                    onSubmit={handleTransitionRequest}
                    className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-3"
                  >
                    <div className="text-xs sm:text-sm font-bold text-[#102A43] dark:text-white">
                      {tr('Assign Unit & Update Status', 'इकाई नियुक्त करें व स्थिति अपडेट करें')}
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {tr('Available Rescue Unit', 'उपलब्ध बचाव इकाई')} ({roadAssist.candidateUnits.length})
                        </label>
                        <select
                          value={assignUnitId}
                          onChange={(e) => setAssignUnitId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs sm:text-sm"
                        >
                          <option value="">{tr('No unit selected', 'कोई इकाई चयनित नहीं')}</option>
                          {roadAssist.candidateUnits.map((cu) => (
                            <option key={cu.unit.id} value={cu.unit.id}>
                              {cu.unit.callSign} · {cu.unit.unitType} ({translateRescueUnitStatus(language, cu.unit.status)}
                              {cu.distanceKm !== null ? `, ${cu.distanceKm} ${tr('km', 'किमी')}` : ''})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          <span className="inline-flex items-center gap-1">
                            <Hospital className="w-3.5 h-3.5 text-[#087E8B]" />
                            <span>
                              {tr('Receiving Hospital', 'प्राप्तकर्ता अस्पताल')} ({roadAssist.candidateHospitals.length})
                            </span>
                          </span>
                        </label>
                        <select
                          value={assignHospitalId}
                          onChange={(e) => setAssignHospitalId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs sm:text-sm"
                        >
                          <option value="">{tr('No hospital selected', 'कोई अस्पताल चयनित नहीं')}</option>
                          {roadAssist.candidateHospitals.map((ch) => (
                            <option key={ch.facility.id} value={ch.facility.id}>
                              {ch.facility.name}
                              {ch.distanceKm !== null ? ` (${ch.distanceKm} ${tr('km', 'किमी')})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            {tr('Next Status', 'अगली स्थिति')}
                          </label>
                          <select
                            value={nextReqStatus}
                            onChange={(e) => setNextReqStatus(e.target.value as RequestStatus)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs sm:text-sm font-semibold"
                          >
                            <option value="verified">{translateRescueStatus(language, 'verified')}</option>
                            <option value="unit_assigned">{translateRescueStatus(language, 'unit_assigned')}</option>
                            <option value="dispatched">{translateRescueStatus(language, 'dispatched')}</option>
                            <option value="en_route">{translateRescueStatus(language, 'en_route')}</option>
                            <option value="on_scene">{translateRescueStatus(language, 'on_scene')}</option>
                            <option value="completed">{translateRescueStatus(language, 'completed')}</option>
                            <option value="rejected">{tr('Rejected / Closed', 'अस्वीकृत / बंद')}</option>
                          </select>
                        </div>

                        <button
                          type="submit"
                          disabled={transitioningReq}
                          className="suraksha-gradient-pill w-full min-h-[44px] py-2 px-4 rounded-xl text-xs sm:text-sm font-bold hover:opacity-95 transition-opacity cursor-pointer"
                        >
                          {transitioningReq
                            ? tr('Updating...', 'अपडेट हो रहा है...')
                            : tr('Update & Dispatch', 'डिस्पैच / अपडेट करें')}
                        </button>
                      </div>

                      {nextReqStatus === 'rejected' && (
                        <input
                          type="text"
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          placeholder={tr('Reason for rejection / closure', 'अस्वीकृति / बंद करने का कारण')}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs sm:text-sm"
                        />
                      )}
                    </div>
                  </form>

                  {/* Request Audit Timeline */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Clock className="w-3.5 h-3.5 text-[#087E8B]" />
                      <span>{tr('Request Timeline', 'अनुरोध समयरेखा')}</span>
                    </div>
                    {roadAssist.request.auditHistory && roadAssist.request.auditHistory.length > 0 ? (
                      <ol className="space-y-2 max-h-40 overflow-y-auto pr-1 border-l-2 border-[#DCE6EE] dark:border-[#234B6E] pl-3 ml-1.5">
                        {[...roadAssist.request.auditHistory].reverse().map((entry, idx) => (
                          <li key={`${entry.timestamp}-${idx}`} className="text-xs">
                            <div className="font-semibold text-[#102A43] dark:text-white">{entry.action}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {entry.actorName} · {formatTimestamp(entry.timestamp, language)}
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('Submitted at', 'दर्ज समय:')} {formatTimestamp(roadAssist.request.createdAt, language)}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
            </div>
          </div>
        )}
      </main>

      {/* Centered Modal: Log Road Blockage */}
      <CenteredModal
        open={showLogRoadModal}
        onClose={() => setShowLogRoadModal(false)}
        maxWidthClass="max-w-2xl"
        busy={creatingRoad}
        icon={<Route className="w-5 h-5" />}
        title={tr('Log Regional Road Blockage', 'क्षेत्रीय सड़क अवरोध दर्ज करें')}
        subtitle={`${regionLabel} · ${tr(
          'Verified entries immediately appear across Command Center and Citizen Safe Routes.',
          'सत्यापित प्रविष्टियाँ कमांड सेंटर और नागरिक सुरक्षित मार्गों पर तुरंत दिखाई देती हैं।'
        )}`}
      >
        <form onSubmit={handleCreateRegionalRoad} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Road / Highway Name *', 'सड़क / राजमार्ग का नाम *')}
              </label>
              <input
                type="text"
                required
                value={newRoadName}
                onChange={(e) => setNewRoadName(e.target.value)}
                placeholder={tr('e.g. NH-7 Joshimath Corridor', 'जैसे: NH-7 जोशीमठ मार्ग')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Segment / Landmark', 'सड़क खंड / प्रमुख स्थान')}
              </label>
              <input
                type="text"
                value={newSegmentLabel}
                onChange={(e) => setNewSegmentLabel(e.target.value)}
                placeholder={tr('e.g. Near Pipalkoti Bridge', 'जैसे: पीपलकोटी पुल के पास')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Obstruction Type', 'बाधा का प्रकार')}
              </label>
              <select
                value={newObstructionType}
                onChange={(e) => setNewObstructionType(e.target.value as RoadObstructionOption)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
              >
                <option value="Landslide / debris">{translateRoadObstruction(language, 'Landslide / debris')}</option>
                <option value="Flooding / waterlogging">{translateRoadObstruction(language, 'Flooding / waterlogging')}</option>
                <option value="Bridge / culvert washout">{translateRoadObstruction(language, 'Bridge / culvert washout')}</option>
                <option value="Structural collapse">{translateRoadObstruction(language, 'Structural collapse')}</option>
                <option value="Traffic / fallen powerline">{translateRoadObstruction(language, 'Traffic / fallen powerline')}</option>
                <option value="Other">{translateRoadObstruction(language, 'Other')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Road Status', 'सड़क की स्थिति')}
              </label>
              <select
                value={newRoadSeverity}
                onChange={(e) => setNewRoadSeverity(e.target.value as RoadDisruptionSeverity)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
              >
                <option value="blocked">{tr('Confirmed Blocked', 'पुष्ट अवरुद्ध')}</option>
                <option value="partial">{tr('Partially Open', 'आंशिक खुला')}</option>
                <option value="caution">{tr('Caution / Unverified', 'सावधानी / असत्यापित')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Start Latitude *', 'प्रारंभ अक्षांश *')}
              </label>
              <input
                type="number"
                step="any"
                required
                value={newStartLat}
                onChange={(e) => setNewStartLat(e.target.value)}
                placeholder="30.402"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Start Longitude *', 'प्रारंभ देशांतर *')}
              </label>
              <input
                type="number"
                step="any"
                required
                value={newStartLng}
                onChange={(e) => setNewStartLng(e.target.value)}
                placeholder="79.321"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('End Latitude *', 'अंत अक्षांश *')}
              </label>
              <input
                type="number"
                step="any"
                required
                value={newEndLat}
                onChange={(e) => setNewEndLat(e.target.value)}
                placeholder="30.415"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('End Longitude *', 'अंत देशांतर *')}
              </label>
              <input
                type="number"
                step="any"
                required
                value={newEndLng}
                onChange={(e) => setNewEndLng(e.target.value)}
                placeholder="79.335"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr('Field Verification Notes', 'फील्ड सत्यापन टिप्पणी')}
            </label>
            <input
              type="text"
              value={newRoadNotes}
              onChange={(e) => setNewRoadNotes(e.target.value)}
              placeholder={tr('Surface condition, alternate access, or heavy vehicle restriction', 'सड़क की स्थिति या भारी वाहन प्रतिबंध')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
            <button
              type="button"
              onClick={() => setShowLogRoadModal(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] text-sm font-semibold cursor-pointer"
            >
              {tr('Cancel', 'रद्द करें')}
            </button>
            <button
              type="submit"
              disabled={creatingRoad}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-sm font-bold cursor-pointer"
            >
              {creatingRoad ? tr('Saving...', 'सहेजा जा रहा है...') : tr('Save Road Blockage', 'सड़क अवरोध सहेजें')}
            </button>
          </div>
        </form>
      </CenteredModal>

      {/* Centered Modal: Explicit Confirmation for Critical Actions */}
      <CenteredModal
        open={Boolean(pendingConfirm)}
        onClose={() => {
          if (!confirmBusy) setPendingConfirm(null);
        }}
        maxWidthClass="max-w-md"
        busy={confirmBusy}
        icon={<AlertTriangle className="w-5 h-5 text-[#D94B4B]" />}
        title={pendingConfirm?.title || ''}
      >
        {pendingConfirm && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {pendingConfirm.description}
            </p>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] text-sm font-semibold cursor-pointer"
              >
                {tr('Cancel', 'रद्द करें')}
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await pendingConfirm.onConfirm();
                    setPendingConfirm(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className={`min-h-[44px] px-5 py-2 rounded-xl text-white text-sm font-bold cursor-pointer ${
                  pendingConfirm.tone === 'red'
                    ? 'bg-[#D94B4B] hover:bg-[#B91C1C]'
                    : pendingConfirm.tone === 'orange'
                      ? 'bg-[#F28C38] hover:bg-[#d97724]'
                      : pendingConfirm.tone === 'slate'
                        ? 'bg-[#64748B] hover:bg-[#475569]'
                        : 'bg-[#087E8B] hover:bg-[#066974]'
                }`}
              >
                {confirmBusy ? tr('Applying...', 'सहेजा जा रहा है...') : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </CenteredModal>
      {/* Centered Modal: Change Operational Location Scope */}
      <CenteredModal
        open={showLocationModal}
        onClose={() => setShowLocationModal(false)}
        maxWidthClass="max-w-md"
        icon={<MapPin className="w-5 h-5 text-[#087E8B]" />}
        title={tr('Change Operational Location', 'संचालन स्थान बदलें')}
        subtitle={tr(
          'Filter command center map, incoming SOS queue, and readiness telemetry by state and district.',
          'राज्य और जिले के अनुसार कमांड सेंटर मानचित्र, SOS कतार और तत्परता डेटा फ़िल्टर करें।'
        )}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nextState = scopeStateFilter === 'India' || !scopeStateFilter ? undefined : scopeStateFilter;
            const nextDistrict =
              scopeDistrictFilter === 'All Districts' || !scopeDistrictFilter ? undefined : scopeDistrictFilter;
            setActiveScopeQuery({ state: nextState, district: nextDistrict });
            setSelectedRequestId(null);
            setShowLocationModal(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr('State / Territory', 'राज्य / केंद्रशासित प्रदेश')}
            </label>
            <select
              value={scopeStateFilter}
              disabled={!overview?.regionScope?.isNationalScope && Boolean(user.stateName)}
              onChange={(e) => {
                const nextSt = e.target.value;
                setScopeStateFilter(nextSt);
                setScopeDistrictFilter('All Districts');
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm disabled:opacity-65"
            >
              <option value="India">{tr('All India (National Scope)', 'सम्पूर्ण भारत (राष्ट्रीय स्तर)')}</option>
              {ALL_INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            {!overview?.regionScope?.isNationalScope && Boolean(user.stateName) && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {tr(
                  `Account scope is locked to ${user.stateName}.`,
                  `खाता क्षेत्र ${user.stateName} तक सीमित है।`
                )}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr('District', 'ज़िला')}
            </label>
            <select
              value={scopeDistrictFilter}
              disabled={!scopeStateFilter || scopeStateFilter === 'India'}
              onChange={(e) => setScopeDistrictFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm disabled:opacity-65"
            >
              <option value="All Districts">{tr('All Districts in State', 'राज्य के सभी जिले')}</option>
              {(scopeStateFilter && scopeStateFilter !== 'India' ? getDistrictsForState(scopeStateFilter) : []).map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
            <button
              type="button"
              onClick={() => setShowLocationModal(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] text-sm font-semibold cursor-pointer"
            >
              {tr('Cancel', 'रद्द करें')}
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold cursor-pointer"
            >
              {tr('Apply Location Scope', 'स्थान फ़िल्टर लागू करें')}
            </button>
          </div>
        </form>
      </CenteredModal>

      {/* Centered Modal: Shift Handover Situation Report */}
      <CenteredModal
        open={showHandoverModal}
        onClose={() => setShowHandoverModal(false)}
        maxWidthClass="max-w-2xl"
        icon={<FileText className="w-5 h-5 text-[#087E8B]" />}
        title={tr('Shift Handover Situation Report', 'शिफ्ट हैंडओवर स्थिति रिपोर्ट')}
        subtitle={
          handoverReport?.incident?.locationName
            ? handoverReport.incident.locationName
            : tr('Verified operational summary for shift change', 'शिफ्ट परिवर्तन के लिए सत्यापित संचालन सारांश')
        }
      >
        {loadingHandover ? (
          <div className="py-10 text-center text-sm text-slate-600 dark:text-slate-300">
            {tr('Compiling handover brief...', 'हैंडओवर रिपोर्ट तैयार की जा रही है...')}
          </div>
        ) : handoverReport ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-slate-50 dark:bg-[#0D2134] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {tr('Open Requests', 'खुले अनुरोध')}
                </div>
                <div className="text-xl font-black text-[#102A43] dark:text-white tabular-nums mt-0.5">
                  {formatLocalizedNumber(handoverReport.rescueSummary.openRequests, language)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-slate-50 dark:bg-[#0D2134] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {tr('Dispatched', 'प्रेषित')}
                </div>
                <div className="text-xl font-black text-[#087E8B] dark:text-[#2DD4BF] tabular-nums mt-0.5">
                  {formatLocalizedNumber(handoverReport.rescueSummary.dispatchedOrEnRoute, language)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-slate-50 dark:bg-[#0D2134] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {tr('Blocked Roads', 'अवरुद्ध सड़कें')}
                </div>
                <div className="text-xl font-black text-[#D94B4B] dark:text-[#FCA5A5] tabular-nums mt-0.5">
                  {formatLocalizedNumber(handoverReport.roadDisruptionsCount, language)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-slate-50 dark:bg-[#0D2134] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {tr('At-Risk Patients', 'जोखिम वाले मरीज़')}
                </div>
                <div className="text-xl font-black text-[#F28C38] tabular-nums mt-0.5">
                  {formatLocalizedNumber(
                    handoverReport.careClockSummary.dueNow + handoverReport.careClockSummary.interrupted,
                    language
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#2DD4BF]">
                {tr('Immediate Next-Shift Actions', 'अगली शिफ्ट के लिए प्राथमिकता कार्रवाई')}
              </div>
              {handoverReport.immediateNextShiftActions.length > 0 ? (
                <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200 list-disc pl-4">
                  {handoverReport.immediateNextShiftActions.map((act, idx) => (
                    <li key={idx}>{act}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {tr('No pending next-shift actions logged.', 'अगली शिफ्ट के लिए कोई लंबित कार्रवाई दर्ज नहीं है।')}
                </p>
              )}
              {handoverReport.unverifiedOrMissingDataWarnings.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-[#234B6E] text-xs text-[#B45309] dark:text-[#FDBA74] space-y-0.5">
                  <div className="font-bold">{tr('Data Readiness Warnings', 'डेटा सत्यापन चेतावनी')}:</div>
                  {handoverReport.unverifiedOrMissingDataWarnings.slice(0, 3).map((warn, idx) => (
                    <div key={idx}>• {warn}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Generated:', 'निर्मित:')} {formatTimestamp(handoverReport.generatedAt, language)}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowHandoverModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] text-sm font-semibold cursor-pointer"
                >
                  {tr('Close', 'बंद करें')}
                </button>
                <button
                  type="button"
                  onClick={() => exportShiftHandoverPdf(handoverReport)}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>{tr('Export PDF', 'PDF निर्यात करें')}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-slate-600 dark:text-slate-300">
            {tr('No handover summary available yet.', 'अभी कोई हैंडओवर सारांश उपलब्ध नहीं है।')}
          </div>
        )}
      </CenteredModal>
    </div>
  );
};
